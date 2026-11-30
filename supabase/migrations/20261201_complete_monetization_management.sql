-- ============================================================================
-- DISHA PYQ — COMPLETE MONETIZATION MANAGEMENT MIGRATION
-- Date: 2026-12-01
--
-- Adds:
--  1. Order extensions for coupons, discounts, refunds and invoices
--  2. Table: payment_refunds (Cashfree and manual UPI refund tracking)
--  3. Table: coupons & coupon_usages (Promo code engine)
--  4. Table: referrals (Affiliate & student referral reward system)
--  5. Table: abandoned_checkouts (Drop-off funnel & recovery tracker)
--  6. Server-side RPCs for coupon validation, refund initiation,
--     subscription extension/cancellation, and verified analytics
--  7. RLS policies and indexes for multi-tenant isolation and security
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend orders table
-- ----------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS coupon_code TEXT,
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refund_status TEXT DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS refunded_amount NUMERIC(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS invoice_number TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_coupon_code ON public.orders (coupon_code) WHERE coupon_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_refund_status ON public.orders (refund_status);
CREATE INDEX IF NOT EXISTS idx_orders_invoice_number ON public.orders (invoice_number) WHERE invoice_number IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Table: payment_refunds
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_refunds (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_id         TEXT NOT NULL UNIQUE,
  order_id          TEXT NOT NULL REFERENCES public.orders(order_id) ON DELETE CASCADE,
  user_id           UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  amount            NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  currency          TEXT NOT NULL DEFAULT 'INR',
  reason            TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'PENDING'
                      CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'CANCELLED')),
  cf_refund_id      TEXT,
  cf_order_id       TEXT,
  created_by        TEXT NOT NULL DEFAULT 'SYSTEM',
  processed_at      TIMESTAMPTZ,
  gateway_response  JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_refunds_order ON public.payment_refunds (order_id);
CREATE INDEX IF NOT EXISTS idx_payment_refunds_user ON public.payment_refunds (user_id);
CREATE INDEX IF NOT EXISTS idx_payment_refunds_status ON public.payment_refunds (status);
CREATE INDEX IF NOT EXISTS idx_payment_refunds_created ON public.payment_refunds (created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. Tables: coupons & coupon_usages
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.coupons (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                TEXT NOT NULL UNIQUE,
  description         TEXT,
  discount_type       TEXT NOT NULL CHECK (discount_type IN ('PERCENTAGE', 'FLAT')),
  discount_value      NUMERIC(10, 2) NOT NULL CHECK (discount_value > 0),
  min_order_amount    NUMERIC(10, 2) NOT NULL DEFAULT 0,
  max_discount_amount NUMERIC(10, 2),
  valid_from          TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until         TIMESTAMPTZ,
  usage_limit         INTEGER,
  times_used          INTEGER NOT NULL DEFAULT 0,
  user_limit          INTEGER NOT NULL DEFAULT 1,
  applicable_plans    JSONB NOT NULL DEFAULT '["*"]'::jsonb,
  is_active           BOOLEAN NOT NULL DEFAULT true,
  created_by          TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coupons_code ON public.coupons (code);
CREATE INDEX IF NOT EXISTS idx_coupons_active ON public.coupons (is_active, valid_from, valid_until);

CREATE TABLE IF NOT EXISTS public.coupon_usages (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id         UUID NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  coupon_code       TEXT NOT NULL,
  user_id           UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id          TEXT REFERENCES public.orders(order_id) ON DELETE SET NULL,
  discount_applied  NUMERIC(10, 2) NOT NULL CHECK (discount_applied >= 0),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coupon_usages_coupon ON public.coupon_usages (coupon_id);
CREATE INDEX IF NOT EXISTS idx_coupon_usages_user ON public.coupon_usages (user_id, coupon_code);
CREATE INDEX IF NOT EXISTS idx_coupon_usages_order ON public.coupon_usages (order_id);

-- ----------------------------------------------------------------------------
-- 4. Table: referrals
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referrals (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referee_id      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  referral_code   TEXT NOT NULL,
  order_id        TEXT REFERENCES public.orders(order_id) ON DELETE SET NULL,
  status          TEXT NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING', 'CONVERTED', 'REWARDED', 'EXPIRED')),
  reward_type     TEXT NOT NULL DEFAULT 'VIP_DAYS'
                    CHECK (reward_type IN ('VIP_DAYS', 'DISCOUNT_PERCENT', 'WALLET_CASH')),
  reward_value    NUMERIC(10, 2) NOT NULL DEFAULT 7,
  reward_status   TEXT NOT NULL DEFAULT 'PENDING'
                    CHECK (reward_status IN ('PENDING', 'GRANTED', 'REJECTED')),
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  converted_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON public.referrals (referrer_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referee ON public.referrals (referee_id);
CREATE INDEX IF NOT EXISTS idx_referrals_code ON public.referrals (referral_code);
CREATE INDEX IF NOT EXISTS idx_referrals_status ON public.referrals (status);

-- ----------------------------------------------------------------------------
-- 5. Table: abandoned_checkouts
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.abandoned_checkouts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email          TEXT,
  user_name           TEXT,
  user_phone          TEXT,
  plan_id             TEXT NOT NULL,
  amount              NUMERIC(10, 2) NOT NULL,
  order_id            TEXT,
  drop_stage          TEXT NOT NULL DEFAULT 'MODAL_OPEN'
                        CHECK (drop_stage IN ('PLAN_SELECTED', 'MODAL_OPEN', 'PAYMENT_INITIATED', 'GATEWAY_REDIRECTED', 'DISMISSED')),
  recovery_status     TEXT NOT NULL DEFAULT 'UNRECOVERED'
                        CHECK (recovery_status IN ('UNRECOVERED', 'NOTIFICATION_SENT', 'CONVERTED', 'EXPIRED')),
  recovered_order_id  TEXT,
  metadata            JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_abandoned_user_created ON public.abandoned_checkouts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_abandoned_recovery ON public.abandoned_checkouts (recovery_status);

-- ----------------------------------------------------------------------------
-- 6. Seed initial promotional coupons (safe defaults)
-- ----------------------------------------------------------------------------
INSERT INTO public.coupons (code, description, discount_type, discount_value, min_order_amount, max_discount_amount, is_active, created_by)
VALUES
  ('DISHA20', 'Flat 20% discount on all passes for aspirants', 'PERCENTAGE', 20, 10, 100, true, 'migration'),
  ('SELECTION', 'Flat ₹50 off on 1 Year Super Pass', 'FLAT', 50, 149, 50, true, 'migration')
ON CONFLICT (code) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 7. Row Level Security Policies
-- ----------------------------------------------------------------------------
ALTER TABLE public.payment_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_usages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abandoned_checkouts ENABLE ROW LEVEL SECURITY;

-- 7a. payment_refunds RLS
DROP POLICY IF EXISTS "Admins can view all refunds" ON public.payment_refunds;
CREATE POLICY "Admins can view all refunds"
  ON public.payment_refunds FOR SELECT TO authenticated
  USING (public.is_admin() OR auth.uid() = user_id);

-- 7b. coupons RLS
DROP POLICY IF EXISTS "Anyone authenticated can view active coupons" ON public.coupons;
CREATE POLICY "Anyone authenticated can view active coupons"
  ON public.coupons FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage coupons" ON public.coupons;
CREATE POLICY "Admins can manage coupons"
  ON public.coupons FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 7c. coupon_usages RLS
DROP POLICY IF EXISTS "Users can view their own coupon usages" ON public.coupon_usages;
CREATE POLICY "Users can view their own coupon usages"
  ON public.coupon_usages FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- 7d. referrals RLS
DROP POLICY IF EXISTS "Users can view their referrals" ON public.referrals;
CREATE POLICY "Users can view their referrals"
  ON public.referrals FOR SELECT TO authenticated
  USING (auth.uid() = referrer_id OR auth.uid() = referee_id OR public.is_admin());

-- 7e. abandoned_checkouts RLS
DROP POLICY IF EXISTS "Users can record their checkout progress" ON public.abandoned_checkouts;
CREATE POLICY "Users can record their checkout progress"
  ON public.abandoned_checkouts FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can view and manage abandoned checkouts" ON public.abandoned_checkouts;
CREATE POLICY "Admins can view and manage abandoned checkouts"
  ON public.abandoned_checkouts FOR ALL TO authenticated
  USING (public.is_admin() OR auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 8. Stored Procedures & RPCs
-- ----------------------------------------------------------------------------

-- 8a. Validate and Apply Coupon RPC
CREATE OR REPLACE FUNCTION public.validate_and_apply_coupon(
    p_code TEXT,
    p_plan_id TEXT,
    p_amount NUMERIC,
    p_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_coupon public.coupons%ROWTYPE;
    v_usage_count INTEGER;
    v_user_usage_count INTEGER;
    v_discount NUMERIC := 0;
    v_final_amount NUMERIC;
BEGIN
    SELECT * INTO v_coupon FROM public.coupons WHERE UPPER(code) = UPPER(TRIM(p_code)) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('valid', false, 'error', 'कूपन कोड अमान्य है।');
    END IF;

    IF NOT v_coupon.is_active THEN
        RETURN jsonb_build_object('valid', false, 'error', 'यह कूपन अब सक्रिय नहीं है।');
    END IF;

    IF v_coupon.valid_from > now() THEN
        RETURN jsonb_build_object('valid', false, 'error', 'यह कूपन अभी शुरू नहीं हुआ है।');
    END IF;

    IF v_coupon.valid_until IS NOT NULL AND v_coupon.valid_until < now() THEN
        RETURN jsonb_build_object('valid', false, 'error', 'यह कूपन समाप्त हो चुका है।');
    END IF;

    IF p_amount < v_coupon.min_order_amount THEN
        RETURN jsonb_build_object('valid', false, 'error', 'इस कूपन के लिए न्यूनतम राशि ₹' || v_coupon.min_order_amount || ' होनी चाहिए।');
    END IF;

    IF v_coupon.applicable_plans IS NOT NULL 
       AND NOT (v_coupon.applicable_plans @> '["*"]'::jsonb) 
       AND NOT (v_coupon.applicable_plans @> to_jsonb(p_plan_id)) THEN
        RETURN jsonb_build_object('valid', false, 'error', 'यह कूपन इस प्लान पर लागू नहीं होता।');
    END IF;

    IF v_coupon.usage_limit IS NOT NULL AND v_coupon.times_used >= v_coupon.usage_limit THEN
        RETURN jsonb_build_object('valid', false, 'error', 'इस कूपन की अधिकतम उपयोग सीमा समाप्त हो चुकी है।');
    END IF;

    IF p_user_id IS NOT NULL THEN
        SELECT COUNT(*) INTO v_user_usage_count FROM public.coupon_usages WHERE coupon_id = v_coupon.id AND user_id = p_user_id;
        IF v_user_usage_count >= v_coupon.user_limit THEN
            RETURN jsonb_build_object('valid', false, 'error', 'आप इस कूपन का पहले ही उपयोग कर चुके हैं।');
        END IF;
    END IF;

    IF v_coupon.discount_type = 'PERCENTAGE' THEN
        v_discount := ROUND((p_amount * v_coupon.discount_value / 100.0), 2);
        IF v_coupon.max_discount_amount IS NOT NULL AND v_discount > v_coupon.max_discount_amount THEN
            v_discount := v_coupon.max_discount_amount;
        END IF;
    ELSE
        v_discount := v_coupon.discount_value;
    END IF;

    IF v_discount >= p_amount THEN
        v_discount := p_amount - 1; -- Keep minimum ₹1 for transaction verification
    END IF;

    v_final_amount := GREATEST(1.00, p_amount - v_discount);

    RETURN jsonb_build_object(
        'valid', true,
        'coupon_id', v_coupon.id,
        'code', v_coupon.code,
        'discount_type', v_coupon.discount_type,
        'discount_value', v_coupon.discount_value,
        'discount_amount', v_discount,
        'original_amount', p_amount,
        'final_amount', v_final_amount
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.validate_and_apply_coupon(text, text, numeric, uuid) TO authenticated, service_role;

-- 8b. Extend User Subscription RPC
CREATE OR REPLACE FUNCTION public.extend_user_subscription(
    p_user_id UUID,
    p_days INTEGER,
    p_reason TEXT,
    p_admin_email TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles%ROWTYPE;
    v_current_expiry TIMESTAMPTZ;
    v_new_expiry TIMESTAMPTZ;
BEGIN
    IF NOT public.is_admin() AND current_user NOT IN ('postgres', 'service_role') THEN
        RAISE EXCEPTION 'Administrator privileges required';
    END IF;

    IF p_days <= 0 OR p_days > 3650 THEN
        RAISE EXCEPTION 'Extension days must be between 1 and 3650';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Student profile not found'; END IF;

    v_current_expiry := COALESCE(v_profile.premium_until, now());
    IF v_current_expiry < now() THEN
        v_new_expiry := now() + make_interval(days => p_days);
    ELSE
        v_new_expiry := v_current_expiry + make_interval(days => p_days);
    END IF;

    UPDATE public.profiles
       SET is_premium = true,
           premium_until = v_new_expiry,
           updated_at = now()
     WHERE id = p_user_id;

    UPDATE public.user_subscriptions
       SET expires_at = v_new_expiry,
           status = 'active',
           updated_at = now()
     WHERE user_id = p_user_id AND status = 'active';

    INSERT INTO public.payment_audit_logs (
      event_type, order_id, user_id, previous_status, new_status, source, details
    ) VALUES (
      'SUBSCRIPTION_EXTENDED', NULL, p_user_id, 'ACTIVE', 'ACTIVE', 'ADMIN',
      jsonb_build_object(
        'days_added', p_days,
        'previous_expiry', v_current_expiry,
        'new_expiry', v_new_expiry,
        'reason', p_reason,
        'admin_email', p_admin_email
      )
    );

    RETURN jsonb_build_object(
        'success', true,
        'user_id', p_user_id,
        'days_added', p_days,
        'previous_expiry', v_current_expiry,
        'new_expiry', v_new_expiry
    );
END;
$$;

REVOKE ALL ON FUNCTION public.extend_user_subscription(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.extend_user_subscription(uuid, integer, text, text) TO service_role;

-- 8c. Cancel User Subscription RPC
CREATE OR REPLACE FUNCTION public.cancel_user_subscription(
    p_user_id UUID,
    p_reason TEXT,
    p_admin_email TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_admin() AND current_user NOT IN ('postgres', 'service_role') THEN
        RAISE EXCEPTION 'Administrator privileges required';
    END IF;

    UPDATE public.user_subscriptions
       SET status = 'cancelled',
           updated_at = now()
     WHERE user_id = p_user_id AND status = 'active';

    UPDATE public.profiles
       SET is_premium = false,
           premium_until = NULL,
           updated_at = now()
     WHERE id = p_user_id;

    INSERT INTO public.payment_audit_logs (
      event_type, order_id, user_id, previous_status, new_status, source, details
    ) VALUES (
      'SUBSCRIPTION_CANCELLED', NULL, p_user_id, 'ACTIVE', 'CANCELLED', 'ADMIN',
      jsonb_build_object('reason', p_reason, 'admin_email', p_admin_email)
    );

    RETURN jsonb_build_object('success', true, 'user_id', p_user_id, 'status', 'cancelled');
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_user_subscription(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_user_subscription(uuid, text, text) TO service_role;

-- 8d. Initiate Order Refund RPC
CREATE OR REPLACE FUNCTION public.initiate_order_refund(
    p_order_id TEXT,
    p_amount NUMERIC,
    p_reason TEXT,
    p_admin_email TEXT,
    p_cf_refund_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order public.orders%ROWTYPE;
    v_refund_id TEXT;
    v_new_refunded_total NUMERIC;
    v_refund_status TEXT;
BEGIN
    IF NOT public.is_admin() AND current_user NOT IN ('postgres', 'service_role') THEN
        RAISE EXCEPTION 'Administrator privileges required';
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE order_id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
    IF v_order.status <> 'PAID' THEN RAISE EXCEPTION 'Only PAID orders can be refunded'; END IF;

    IF p_amount <= 0 OR p_amount > (v_order.amount - COALESCE(v_order.refunded_amount, 0)) THEN
        RAISE EXCEPTION 'Refund amount exceeds eligible paid amount';
    END IF;

    v_refund_id := 'RFD_' || to_char(now(), 'YYYYMMDD') || '_' || substr(md5(random()::text), 1, 8);
    v_new_refunded_total := COALESCE(v_order.refunded_amount, 0) + p_amount;
    v_refund_status := CASE WHEN v_new_refunded_total >= v_order.amount THEN 'REFUNDED' ELSE 'PARTIALLY_REFUNDED' END;

    INSERT INTO public.payment_refunds (
        refund_id, order_id, user_id, amount, currency, reason, status,
        cf_refund_id, cf_order_id, created_by, processed_at
    ) VALUES (
        v_refund_id, p_order_id, v_order.user_id, p_amount, COALESCE(v_order.currency, 'INR'),
        p_reason, 'SUCCESS', p_cf_refund_id, v_order.order_id, p_admin_email, now()
    );

    UPDATE public.orders
       SET refund_status = v_refund_status,
           refunded_amount = v_new_refunded_total,
           updated_at = now()
     WHERE order_id = p_order_id;

    -- If fully refunded, revoke the active subscription
    IF v_refund_status = 'REFUNDED' THEN
        UPDATE public.user_subscriptions
           SET status = 'refunded', updated_at = now()
         WHERE order_id = p_order_id;

        UPDATE public.profiles
           SET is_premium = false, premium_until = NULL, updated_at = now()
         WHERE id = v_order.user_id;
    END IF;

    INSERT INTO public.payment_audit_logs (
      event_type, order_id, user_id, previous_status, new_status, source, details
    ) VALUES (
      'ORDER_REFUNDED', p_order_id, v_order.user_id, v_order.refund_status, v_refund_status, 'ADMIN',
      jsonb_build_object(
        'refund_id', v_refund_id,
        'amount', p_amount,
        'total_refunded', v_new_refunded_total,
        'reason', p_reason,
        'admin_email', p_admin_email
      )
    );

    RETURN jsonb_build_object(
        'success', true,
        'refund_id', v_refund_id,
        'order_id', p_order_id,
        'refund_status', v_refund_status,
        'refunded_amount', v_new_refunded_total
    );
END;
$$;

REVOKE ALL ON FUNCTION public.initiate_order_refund(text, numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.initiate_order_refund(text, numeric, text, text, text) TO service_role;

NOTIFY pgrst, 'reload schema';
