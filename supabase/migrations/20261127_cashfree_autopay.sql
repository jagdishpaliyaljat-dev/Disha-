-- ============================================================================
-- CASHFREE UPI AUTOPAY / SUBSCRIPTION SUPPORT
-- Run this in Supabase SQL Editor AFTER 20261122_payment_security_hardening.sql
--
-- Adds:
--   1. Autopay columns on orders
--   2. cashfree_subscriptions + cashfree_subscription_charges tables
--   3. trial_weekly / weekly in the hardened activation RPC whitelist
--   4. Idempotent renewal activation RPC (service_role only)
--   5. Subscription status sync RPC (service_role only)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Orders: distinguish one-time orders from subscription mandates
-- ----------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS is_autopay BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cf_subscription_id TEXT,
  ADD COLUMN IF NOT EXISTS recurring_amount NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS next_charge_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS subscription_status TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_orders_cf_subscription_id
  ON public.orders (cf_subscription_id)
  WHERE cf_subscription_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Subscription state (server-side only writes)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cashfree_subscriptions (
    subscription_id TEXT PRIMARY KEY,              -- merchant-generated id
    cf_subscription_id TEXT UNIQUE,                -- Cashfree reference id
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    order_id TEXT NOT NULL UNIQUE REFERENCES public.orders(order_id) ON DELETE CASCADE,
    plan_id TEXT NOT NULL,
    recurring_amount NUMERIC(10, 2) NOT NULL,
    trial_days INTEGER NOT NULL DEFAULT 7,
    status TEXT NOT NULL DEFAULT 'INITIALIZED',
    authorization_status TEXT,
    next_charge_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.cashfree_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own cashfree subscriptions" ON public.cashfree_subscriptions;
CREATE POLICY "Users can view their own cashfree subscriptions"
    ON public.cashfree_subscriptions FOR SELECT
    USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_cashfree_subscriptions_user_id
    ON public.cashfree_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS idx_cashfree_subscriptions_status
    ON public.cashfree_subscriptions (status);

-- ----------------------------------------------------------------------------
-- 3. One row per successful recurring charge: this is the replay guard.
--    Cashfree cannot replay webhooks, so cf_payment_id uniqueness is our
--    idempotency key for renewal credits.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cashfree_subscription_charges (
    cf_payment_id TEXT PRIMARY KEY,
    subscription_id TEXT NOT NULL REFERENCES public.cashfree_subscriptions(subscription_id) ON DELETE CASCADE,
    amount NUMERIC(10, 2) NOT NULL,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.cashfree_subscription_charges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own subscription charges" ON public.cashfree_subscription_charges;
CREATE POLICY "Users can view their own subscription charges"
    ON public.cashfree_subscription_charges FOR SELECT
    USING (
      EXISTS (
        SELECT 1 FROM public.cashfree_subscriptions s
        WHERE s.subscription_id = cashfree_subscription_charges.subscription_id
          AND s.user_id = auth.uid()
      )
    );

-- ----------------------------------------------------------------------------
-- 4. Re-create the hardened activation RPC with the two trial plans added.
--    All ownership / status / amount / idempotency checks are unchanged.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.activate_user_subscription(
    p_user_id UUID,
    p_order_id TEXT,
    p_plan_id TEXT,
    p_cf_payment_id TEXT DEFAULT NULL,
    p_payment_method TEXT DEFAULT NULL,
    p_paid_amount NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order          public.orders%ROWTYPE;
    v_days           INTEGER;
    v_expected       NUMERIC;
    v_expires_at     TIMESTAMPTZ;
    v_updated        INTEGER := 0;
    v_existing       public.user_subscriptions%ROWTYPE;
BEGIN
    v_days := CASE p_plan_id
        WHEN 'trial_weekly' THEN 7
        WHEN 'weekly'       THEN 7
        WHEN 'monthly'      THEN 30
        WHEN 'yearly'       THEN 365
        WHEN 'lifetime'     THEN 3650
        ELSE NULL
    END;

    IF v_days IS NULL THEN
        RAISE EXCEPTION 'Invalid plan id: %', p_plan_id;
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE order_id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
    IF v_order.user_id <> p_user_id THEN RAISE EXCEPTION 'Order does not belong to this user'; END IF;

    SELECT * INTO v_existing FROM public.user_subscriptions WHERE order_id = p_order_id LIMIT 1;
    IF v_order.status = 'PAID' AND FOUND THEN
        RETURN jsonb_build_object(
            'success', true, 'already_active', true,
            'user_id', p_user_id, 'order_id', p_order_id,
            'plan_id', v_existing.plan_id, 'expires_at', v_existing.expires_at
        );
    END IF;

    IF v_order.status NOT IN ('PENDING', 'PENDING_VERIFICATION') THEN
        RAISE EXCEPTION 'Order is not in an activatable state: %', v_order.status;
    END IF;

    SELECT (elem ->> 'amount')::numeric INTO v_expected
      FROM public.app_settings s, jsonb_array_elements(s.value) AS elem
     WHERE s.key = 'premium_plans_config' AND elem ->> 'id' = p_plan_id
     LIMIT 1;

    IF v_expected IS NOT NULL AND v_order.amount < v_expected THEN
        RAISE EXCEPTION 'Paid amount is below the configured plan price';
    END IF;
    IF p_paid_amount IS NOT NULL AND abs(p_paid_amount - v_order.amount) > 1 THEN
        RAISE EXCEPTION 'Paid amount does not match the stored order amount';
    END IF;

    UPDATE public.orders
       SET status = 'PAID',
           cf_payment_id = COALESCE(p_cf_payment_id, cf_payment_id),
           payment_method = COALESCE(p_payment_method, payment_method),
           subscription_status = CASE WHEN is_autopay THEN 'ACTIVE' ELSE subscription_status END,
           paid_at = now(), updated_at = now()
     WHERE order_id = p_order_id AND status IN ('PENDING', 'PENDING_VERIFICATION');

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated = 0 THEN RAISE EXCEPTION 'Order was already activated by a concurrent request'; END IF;

    v_expires_at := now() + make_interval(days => v_days);

    INSERT INTO public.user_subscriptions (
        user_id, plan_id, order_id, status, starts_at, expires_at, created_at, updated_at
    )
    VALUES (p_user_id, p_plan_id, p_order_id, 'active', now(), v_expires_at, now(), now())
    ON CONFLICT (order_id) DO NOTHING;

    UPDATE public.profiles
       SET is_premium = true, premium_plan = p_plan_id,
           premium_until = v_expires_at, updated_at = now()
     WHERE id = p_user_id;

    RETURN jsonb_build_object(
        'success', true, 'already_active', false,
        'user_id', p_user_id, 'order_id', p_order_id, 'plan_id', p_plan_id,
        'is_premium', true, 'expires_at', v_expires_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.activate_user_subscription(uuid, text, text, text, text, numeric)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_user_subscription(uuid, text, text, text, text, numeric)
  TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Renewal activation: idempotent per cf_payment_id.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.activate_cashfree_subscription_renewal(
    p_subscription_id TEXT,
    p_cf_payment_id TEXT,
    p_paid_amount NUMERIC,
    p_next_charge_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sub        public.cashfree_subscriptions%ROWTYPE;
    v_inserted   INTEGER := 0;
    v_order_id   TEXT;
    v_expires_at TIMESTAMPTZ;
BEGIN
    IF p_cf_payment_id IS NULL OR length(p_cf_payment_id) < 3 THEN
        RAISE EXCEPTION 'Invalid payment reference';
    END IF;

    SELECT * INTO v_sub
      FROM public.cashfree_subscriptions
     WHERE subscription_id = p_subscription_id
     FOR UPDATE;

    IF NOT FOUND THEN RAISE EXCEPTION 'Subscription not found'; END IF;
    IF v_sub.status NOT IN ('ACTIVE', 'ON_HOLD') THEN
        RAISE EXCEPTION 'Subscription is not active: %', v_sub.status;
    END IF;
    IF p_paid_amount IS NULL OR p_paid_amount < v_sub.recurring_amount - 1 THEN
        RAISE EXCEPTION 'Renewal amount does not match the plan price';
    END IF;

    -- The unique cf_payment_id makes duplicate/replayed webhooks harmless.
    INSERT INTO public.cashfree_subscription_charges (cf_payment_id, subscription_id, amount)
    VALUES (p_cf_payment_id, p_subscription_id, p_paid_amount)
    ON CONFLICT (cf_payment_id) DO NOTHING;
    GET DIAGNOSTICS v_inserted = ROW_COUNT;

    UPDATE public.cashfree_subscriptions
       SET status = 'ACTIVE',
           next_charge_at = COALESCE(p_next_charge_at, next_charge_at),
           updated_at = now()
     WHERE subscription_id = p_subscription_id;

    IF v_inserted = 0 THEN
        RETURN jsonb_build_object('success', true, 'already_active', true,
                                  'subscription_id', p_subscription_id);
    END IF;

    v_order_id := 'RENEW_' || regexp_replace(p_cf_payment_id, '[^A-Za-z0-9_-]', '_', 'g');

    INSERT INTO public.orders (
        order_id, user_id, amount, currency, plan_id, status,
        payment_session_id, cf_payment_id, payment_method,
        is_autopay, cf_subscription_id, paid_at, created_at, updated_at
    )
    VALUES (
        v_order_id, v_sub.user_id, p_paid_amount, 'INR', 'monthly', 'PAID',
        NULL, p_cf_payment_id, 'UPI_AUTOPAY',
        true, v_sub.cf_subscription_id, now(), now(), now()
    )
    ON CONFLICT (order_id) DO NOTHING;

    v_expires_at := GREATEST(
        COALESCE((SELECT premium_until FROM public.profiles WHERE id = v_sub.user_id), now()),
        now()
    ) + make_interval(days => 30);

    INSERT INTO public.user_subscriptions (
        user_id, plan_id, order_id, status, starts_at, expires_at, created_at, updated_at
    )
    VALUES (
        v_sub.user_id, 'monthly', v_order_id, 'active', now(), v_expires_at, now(), now()
    )
    ON CONFLICT (order_id) DO NOTHING;

    UPDATE public.profiles
       SET is_premium = true, premium_plan = 'monthly',
           premium_until = v_expires_at, updated_at = now()
     WHERE id = v_sub.user_id;

    RETURN jsonb_build_object(
        'success', true, 'already_active', false,
        'subscription_id', p_subscription_id,
        'order_id', v_order_id,
        'expires_at', v_expires_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.activate_cashfree_subscription_renewal(text, text, numeric, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_cashfree_subscription_renewal(text, text, numeric, timestamptz)
  TO service_role;

-- ----------------------------------------------------------------------------
-- 6. Lifecycle status sync (no grant of premium; only records gateway state)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_cashfree_subscription(
    p_subscription_id TEXT,
    p_status TEXT,
    p_authorization_status TEXT DEFAULT NULL,
    p_next_charge_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE public.cashfree_subscriptions
       SET status = COALESCE(p_status, status),
           authorization_status = COALESCE(p_authorization_status, authorization_status),
           next_charge_at = COALESCE(p_next_charge_at, next_charge_at),
           cancelled_at = CASE
             WHEN UPPER(COALESCE(p_status, '')) IN
                  ('CANCELLED', 'CUSTOMER_CANCELLED', 'EXPIRED', 'COMPLETED')
                  THEN now() ELSE cancelled_at END,
           updated_at = now()
     WHERE subscription_id = p_subscription_id;

    IF NOT FOUND THEN RAISE EXCEPTION 'Subscription not found'; END IF;

    UPDATE public.orders
       SET subscription_status = p_status, updated_at = now()
     WHERE cf_subscription_id IS NOT NULL
       AND order_id = (SELECT order_id FROM public.cashfree_subscriptions
                        WHERE subscription_id = p_subscription_id);

    RETURN jsonb_build_object('success', true, 'subscription_id', p_subscription_id, 'status', p_status);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_cashfree_subscription(text, text, text, timestamptz)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_cashfree_subscription(text, text, text, timestamptz)
  TO service_role;

-- PostgREST must reload to see the new signatures.
SELECT pg_notify('pgrst', 'reload schema');
