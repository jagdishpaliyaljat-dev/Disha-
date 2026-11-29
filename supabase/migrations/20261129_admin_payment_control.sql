-- ============================================================================
-- ADMIN-CONTROLLED CASHFREE PAYMENTS (VIP PROGRAM)
--
-- Run this in the Supabase SQL Editor after 20261127_cashfree_autopay.sql.
--
-- Adds:
--   1. Missing order columns used by the UPI QR flow (email/name/UTR/notes)
--   2. RLS insert policy so a signed-in student can create their own pending
--      UPI order (previously the client insert always failed)
--   3. Master `monetization_config` row (VIP program OFF by default)
--   4. Admin-configurable plan duration in the activation RPC
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Orders: columns required by the UPI QR verification desk
-- ----------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS user_email TEXT,
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS utr_number TEXT,
  ADD COLUMN IF NOT EXISTS admin_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_utr_number ON public.orders (utr_number);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);

-- The activation RPC uses ON CONFLICT (order_id). The legacy table only had a
-- foreign key, so add the missing unique constraint (NULLs stay distinct).
CREATE UNIQUE INDEX IF NOT EXISTS user_subscriptions_order_id_key
  ON public.user_subscriptions (order_id);

-- ----------------------------------------------------------------------------
-- 2. Students may create ONLY their own pending UPI order.
--    Status is pinned to PENDING_VERIFICATION; paid/activated states are only
--    writable by the service role (Edge Functions / RPC).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can create their own pending UPI orders" ON public.orders;
CREATE POLICY "Users can create their own pending UPI orders"
  ON public.orders
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'PENDING_VERIFICATION'
    AND amount > 0
    AND amount <= 100000
  );

-- ----------------------------------------------------------------------------
-- 3. Master monetization switch. Default OFF = the app stays 100% free until
--    an admin enables it from the admin panel.
-- ----------------------------------------------------------------------------
INSERT INTO public.app_settings (key, value, description, updated_by)
VALUES (
  'monetization_config',
  jsonb_build_object('vip_enabled', false, 'announcement', ''),
  'Master VIP / payment program switch controlled by the admin panel',
  'migration'
)
ON CONFLICT (key) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. Activation RPC: duration comes from the admin-configured plan
--    (`durationDays`), with the legacy plan ids kept as a safe fallback.
-- ----------------------------------------------------------------------------
-- Remove the legacy 5-arg overload so PostgREST never sees an ambiguous RPC.
DROP FUNCTION IF EXISTS public.activate_user_subscription(uuid, text, text, text, text);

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
    -- 4a. Admin-configured duration first.
    SELECT (elem ->> 'durationDays')::int INTO v_days
      FROM public.app_settings s, jsonb_array_elements(s.value) AS elem
     WHERE s.key = 'premium_plans_config' AND elem ->> 'id' = p_plan_id
     LIMIT 1;

    -- 4b. Legacy fallback for the built-in plans.
    IF v_days IS NULL THEN
        v_days := CASE p_plan_id
            WHEN 'trial_weekly' THEN 7
            WHEN 'weekly'       THEN 7
            WHEN 'monthly'      THEN 30
            WHEN 'yearly'       THEN 365
            WHEN 'lifetime'     THEN 3650
            ELSE NULL
        END;
    END IF;

    IF v_days IS NULL OR v_days < 1 OR v_days > 36500 THEN
        RAISE EXCEPTION 'Invalid plan id or duration: %', p_plan_id;
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE order_id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
    IF v_order.user_id <> p_user_id THEN RAISE EXCEPTION 'Order does not belong to this user'; END IF;
    IF v_order.plan_id <> p_plan_id THEN RAISE EXCEPTION 'Plan does not match the stored order'; END IF;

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

    -- Never charge less than the admin-configured price.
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
