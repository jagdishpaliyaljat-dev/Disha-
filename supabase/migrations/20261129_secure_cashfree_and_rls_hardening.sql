-- ============================================================================
-- SECURE CASHFREE CREDENTIALS, RLS HARDENING & SERVER-SIDE PLAN PRICING
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Scrub any stored Cashfree secrets from app_settings
-- ----------------------------------------------------------------------------
UPDATE public.app_settings
SET value = (value #- '{cashfree,secretKey}') #- '{cashfree,appId}'
WHERE key = 'payment_gateway_config'
  AND (value -> 'cashfree' ? 'secretKey' OR value -> 'cashfree' ? 'appId');

-- Ensure public config mirror is clean
UPDATE public.app_settings
SET value = (value #- '{cashfree,secretKey}') #- '{cashfree,appId}'
WHERE key = 'payment_gateway_public_config'
  AND (value -> 'cashfree' ? 'secretKey' OR value -> 'cashfree' ? 'appId');

-- ----------------------------------------------------------------------------
-- 2. Server-side Plan Pricing Table / Config (Monthly ₹10, Yearly ₹149)
-- ----------------------------------------------------------------------------
INSERT INTO public.app_settings (key, value, description, updated_by)
VALUES (
  'premium_plans_config',
  '[
    {"id": "monthly", "name": "1 Month Pass", "amount": 10.00, "durationDays": 30, "isActive": true},
    {"id": "yearly", "name": "1 Year Super Pass", "amount": 149.00, "durationDays": 365, "isActive": true, "isPopular": true},
    {"id": "lifetime", "name": "Lifetime VIP Pass", "amount": 249.00, "durationDays": 3650, "isActive": true},
    {"id": "trial_weekly", "name": "1 Week Trial AutoPay Pass", "amount": 1.00, "durationDays": 7, "isActive": false}
  ]'::jsonb,
  'Authoritative server-side plan pricing and duration configuration',
  'system_migration'
)
ON CONFLICT (key) DO UPDATE
SET value = '[
    {"id": "monthly", "name": "1 Month Pass", "amount": 10.00, "durationDays": 30, "isActive": true},
    {"id": "yearly", "name": "1 Year Super Pass", "amount": 149.00, "durationDays": 365, "isActive": true, "isPopular": true},
    {"id": "lifetime", "name": "Lifetime VIP Pass", "amount": 249.00, "durationDays": 3650, "isActive": true},
    {"id": "trial_weekly", "name": "1 Week Trial AutoPay Pass", "amount": 1.00, "durationDays": 7, "isActive": false}
  ]'::jsonb,
    updated_at = now();

-- ----------------------------------------------------------------------------
-- 3. Payments View (Aliases public.orders for backward & forward compatibility)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.payments AS
SELECT
  id,
  order_id,
  user_id,
  plan_id,
  amount,
  currency,
  status,
  payment_session_id,
  cf_payment_id,
  payment_method,
  created_at,
  updated_at,
  paid_at
FROM public.orders;

-- ----------------------------------------------------------------------------
-- 4. Row Level Security Hardening
-- ----------------------------------------------------------------------------
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;

-- 4a. Orders: Users can only read their own orders.
DROP POLICY IF EXISTS "Users can view their own orders" ON public.orders;
CREATE POLICY "Users can view their own orders"
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Students CANNOT update or delete any orders. Only service_role can write.
DROP POLICY IF EXISTS "Users can update their own orders" ON public.orders;
DROP POLICY IF EXISTS "Users can delete their own orders" ON public.orders;

-- 4b. User Subscriptions: Users can only read their own subscription records.
DROP POLICY IF EXISTS "Users can view their own subscriptions" ON public.user_subscriptions;
CREATE POLICY "Users can view their own subscriptions"
  ON public.user_subscriptions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Subscriptions can never be inserted, updated, or deleted by clients directly.
DROP POLICY IF EXISTS "Users can insert their own subscriptions" ON public.user_subscriptions;
DROP POLICY IF EXISTS "Users can update their own subscriptions" ON public.user_subscriptions;
DROP POLICY IF EXISTS "Users can delete their own subscriptions" ON public.user_subscriptions;

-- ----------------------------------------------------------------------------
-- 5. Supabase Realtime Publication Setup
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_subscriptions;
  EXCEPTION WHEN duplicate_object THEN
    -- already added
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  EXCEPTION WHEN duplicate_object THEN
    -- already added
  END;
END $$;

-- ----------------------------------------------------------------------------
-- 6. Updated Idempotent Activation RPC (Enforces Server Pricing)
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
    -- Plan duration & authoritative base pricing
    CASE p_plan_id
        WHEN 'monthly' THEN
            v_days := 30;
            v_expected := 10.00;
        WHEN 'yearly' THEN
            v_days := 365;
            v_expected := 149.00;
        WHEN 'lifetime' THEN
            v_days := 3650;
            v_expected := 249.00;
        WHEN 'trial_weekly', 'weekly' THEN
            v_days := 7;
            v_expected := 1.00;
        ELSE
            RAISE EXCEPTION 'Invalid plan id: %', p_plan_id;
    END CASE;

    -- Lock the order and validate ownership
    SELECT * INTO v_order
    FROM public.orders
    WHERE order_id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF v_order.user_id <> p_user_id THEN
        RAISE EXCEPTION 'Order does not belong to this user';
    END IF;

    -- Idempotent check: if already paid & active, return immediately
    SELECT * INTO v_existing
    FROM public.user_subscriptions
    WHERE order_id = p_order_id
    LIMIT 1;

    IF v_order.status = 'PAID' AND FOUND THEN
        RETURN jsonb_build_object(
            'success', true,
            'already_active', true,
            'user_id', p_user_id,
            'order_id', p_order_id,
            'plan_id', v_existing.plan_id,
            'expires_at', v_existing.expires_at
        );
    END IF;

    IF v_order.status NOT IN ('PENDING', 'PENDING_VERIFICATION') THEN
        RAISE EXCEPTION 'Order is not in an activatable state: %', v_order.status;
    END IF;

    -- Price reconciliation
    IF v_order.amount < v_expected THEN
        RAISE EXCEPTION 'Paid amount (%) is below expected price (%)', v_order.amount, v_expected;
    END IF;

    IF p_paid_amount IS NOT NULL AND abs(p_paid_amount - v_order.amount) > 1 THEN
        RAISE EXCEPTION 'Paid amount does not match stored order amount';
    END IF;

    -- Atomic transition to PAID
    UPDATE public.orders
       SET status = 'PAID',
           cf_payment_id = COALESCE(p_cf_payment_id, cf_payment_id),
           payment_method = COALESCE(p_payment_method, payment_method),
           paid_at = now(),
           updated_at = now()
     WHERE order_id = p_order_id
       AND status IN ('PENDING', 'PENDING_VERIFICATION');

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated = 0 THEN
        RAISE EXCEPTION 'Order was already activated by a concurrent request';
    END IF;

    -- Calculate new expiration preserving any remaining active days:
    -- new_expires_at = GREATEST(now(), current_expires_at) + plan_interval
    SELECT GREATEST(now(), COALESCE(MAX(expires_at), now())) + make_interval(days => v_days)
      INTO v_expires_at
      FROM public.user_subscriptions
     WHERE user_id = p_user_id
       AND status = 'active'
       AND expires_at > now();

    IF v_expires_at IS NULL THEN
        v_expires_at := now() + make_interval(days => v_days);
    END IF;

    INSERT INTO public.user_subscriptions (
        user_id, plan_id, order_id, status, starts_at, expires_at, created_at, updated_at
    )
    VALUES (
        p_user_id, p_plan_id, p_order_id, 'active', now(), v_expires_at, now(), now()
    )
    ON CONFLICT (order_id) DO UPDATE
    SET status = 'active',
        expires_at = EXCLUDED.expires_at,
        updated_at = now();

    -- Ensure columns exist in profiles
    ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS is_premium BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS premium_plan TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS premium_plan_id TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS premium_until TIMESTAMPTZ DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS vip_expiry TIMESTAMPTZ DEFAULT NULL;

    -- Also update profiles table
    UPDATE public.profiles
       SET is_premium = true,
           premium_plan = p_plan_id,
           premium_plan_id = p_plan_id,
           premium_until = v_expires_at,
           vip_expiry = v_expires_at,
           updated_at = now()
     WHERE id = p_user_id;

    RETURN jsonb_build_object(
        'success', true,
        'user_id', p_user_id,
        'order_id', p_order_id,
        'plan_id', p_plan_id,
        'expires_at', v_expires_at
    );
END;
$$;
