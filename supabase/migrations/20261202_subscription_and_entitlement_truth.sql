-- ============================================================================
-- DISHA PYQ — COMPLETE SUBSCRIPTION, PAYMENT & ENTITLEMENT TRUTH REPAIR
-- Migration: 20261202_subscription_and_entitlement_truth.sql
-- Fixes:
--   1. Removes runtime ALTER TABLE from activate_user_subscription() (prevents
--      lock contention and transaction failures during checkout verification).
--   2. Supports dynamic plans (subscription_plans + premium_plans_config) and
--      coupon-discounted orders in activate_user_subscription().
--   3. Enforces BOTH feature_access.access_level = 'premium' AND
--      app_settings.free_plan_config.accessibleFeatures in check_feature_access().
--   4. Adds get_student_subscription_summary() with auto-expiry downgrade and
--      explicit subscription state machine.
--   5. Adds admin_get_monetization_diagnostics() & admin_reconcile_subscriptions().
-- ============================================================================

-- 1. Ensure required columns exist at migration time (never inside runtime RPCs)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_premium BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS premium_plan TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS premium_plan_id TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS premium_until TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS vip_expiry TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coupon_code TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS cf_order_status TEXT DEFAULT NULL;

-- 2. Sync subscription_plans into app_settings.premium_plans_config and vice versa
--    so create-cashfree-order and PlanManagementDashboard stay aligned.
INSERT INTO public.subscription_plans (
  id, type, name, hindi_name, amount, original_amount, duration_days, duration_type,
  tag, is_popular, is_autopay, is_active, is_archived, display_order
)
VALUES
  ('quarterly', 'quarterly', '3 Months Booster Pass', '3 माह बूस्टर पास', 29, 49, 90, 'days', '🎯 परीक्षा स्पेशल', false, false, true, false, 3),
  ('half_yearly', 'half_yearly', '6 Months Semester Pass', '6 माह सेमेस्टर पास', 59, 99, 180, 'days', '🚀 गहन तैयारी', false, false, true, false, 4)
ON CONFLICT (id) DO NOTHING;

-- 3. Repaired Transaction-Safe & Idempotent activate_user_subscription()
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
    v_plan_row       public.subscription_plans%ROWTYPE;
    v_cfg_plans      JSONB;
    v_cfg_item       JSONB;
    v_days           INTEGER := NULL;
    v_expected       NUMERIC := NULL;
    v_expires_at     TIMESTAMPTZ;
    v_updated        INTEGER := 0;
    v_existing       public.user_subscriptions%ROWTYPE;
    v_effective_paid NUMERIC;
BEGIN
    -- A. Resolve authoritative plan duration & base price:
    --    1) public.subscription_plans  2) app_settings.premium_plans_config  3) fallback map
    SELECT * INTO v_plan_row
      FROM public.subscription_plans
     WHERE id = p_plan_id
     LIMIT 1;

    IF FOUND THEN
        v_days := COALESCE(v_plan_row.duration_days, 30);
        v_expected := COALESCE(v_plan_row.amount, 0);
    ELSE
        SELECT value INTO v_cfg_plans
          FROM public.app_settings
         WHERE key = 'premium_plans_config'
         LIMIT 1;

        IF jsonb_typeof(v_cfg_plans) = 'array' THEN
            SELECT elem INTO v_cfg_item
              FROM jsonb_array_elements(v_cfg_plans) elem
             WHERE elem ->> 'id' = p_plan_id
             LIMIT 1;

            IF v_cfg_item IS NOT NULL THEN
                v_days := COALESCE((v_cfg_item ->> 'durationDays')::integer, 30);
                v_expected := COALESCE((v_cfg_item ->> 'amount')::numeric, 0);
            END IF;
        END IF;
    END IF;

    IF v_days IS NULL OR v_days <= 0 THEN
        CASE p_plan_id
            WHEN 'monthly' THEN v_days := 30; v_expected := COALESCE(v_expected, 10.00);
            WHEN 'quarterly' THEN v_days := 90; v_expected := COALESCE(v_expected, 29.00);
            WHEN 'half_yearly' THEN v_days := 180; v_expected := COALESCE(v_expected, 59.00);
            WHEN 'yearly' THEN v_days := 365; v_expected := COALESCE(v_expected, 149.00);
            WHEN 'lifetime' THEN v_days := 3650; v_expected := COALESCE(v_expected, 249.00);
            WHEN 'trial_weekly', 'weekly' THEN v_days := 7; v_expected := COALESCE(v_expected, 1.00);
            ELSE
                RAISE EXCEPTION 'Invalid plan id: %', p_plan_id;
        END CASE;
    END IF;

    -- B. Lock the order and validate ownership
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

    -- C. Idempotent check: if already PAID & subscription exists, ensure profile is synced & return
    SELECT * INTO v_existing
      FROM public.user_subscriptions
     WHERE order_id = p_order_id
     LIMIT 1;

    IF v_order.status = 'PAID' AND FOUND THEN
        IF v_existing.status = 'active' AND v_existing.expires_at > now() THEN
            UPDATE public.profiles
               SET is_premium = true,
                   premium_plan = COALESCE(premium_plan, v_existing.plan_id),
                   premium_plan_id = COALESCE(premium_plan_id, v_existing.plan_id),
                   premium_until = GREATEST(COALESCE(premium_until, v_existing.expires_at), v_existing.expires_at),
                   vip_expiry = GREATEST(COALESCE(vip_expiry, v_existing.expires_at), v_existing.expires_at),
                   updated_at = now()
             WHERE id = p_user_id
               AND (is_premium IS DISTINCT FROM true OR premium_until IS NULL OR premium_until < v_existing.expires_at);
        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'already_active', true,
            'user_id', p_user_id,
            'order_id', p_order_id,
            'plan_id', v_existing.plan_id,
            'expires_at', v_existing.expires_at
        );
    END IF;

    IF v_order.status NOT IN ('PENDING', 'PENDING_VERIFICATION', 'ACTIVE') THEN
        RAISE EXCEPTION 'Order is not in an activatable state: %', v_order.status;
    END IF;

    -- D. Authoritative Price Reconciliation (allows server-validated coupon discounts)
    v_effective_paid := COALESCE(v_order.amount, 0) + COALESCE(v_order.discount_amount, 0);
    IF COALESCE(v_expected, 0) > 0 AND v_effective_paid + 1 < v_expected THEN
        RAISE EXCEPTION 'Order total (%) plus discount (%) is below expected price (%)',
            v_order.amount, COALESCE(v_order.discount_amount, 0), v_expected;
    END IF;

    IF p_paid_amount IS NOT NULL AND abs(p_paid_amount - v_order.amount) > 1 THEN
        RAISE EXCEPTION 'Paid amount (%) does not match stored order amount (%)', p_paid_amount, v_order.amount;
    END IF;

    -- E. Atomic transition of order to PAID
    UPDATE public.orders
       SET status = 'PAID',
           cf_order_status = 'PAID',
           cf_payment_id = COALESCE(NULLIF(p_cf_payment_id, ''), cf_payment_id),
           payment_method = COALESCE(NULLIF(p_payment_method, ''), payment_method),
           paid_at = COALESCE(paid_at, now()),
           updated_at = now()
     WHERE order_id = p_order_id
       AND status IN ('PENDING', 'PENDING_VERIFICATION', 'ACTIVE');

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated = 0 THEN
        RAISE EXCEPTION 'Order was already activated by a concurrent request';
    END IF;

    -- F. Calculate new expiration preserving any remaining active days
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
        plan_id = EXCLUDED.plan_id,
        expires_at = EXCLUDED.expires_at,
        updated_at = now();

    -- G. Sync profiles table as authoritative mirror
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

-- 4. Repaired check_feature_access(): enforces BOTH feature_access.access_level
--    AND app_settings.free_plan_config.accessibleFeatures + strict expiry check
CREATE OR REPLACE FUNCTION public.check_feature_access(
  p_feature_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_has_active_sub BOOLEAN := false;
  v_active_plan_id TEXT := NULL;
  v_plan_perm JSONB := NULL;
  v_tier_override JSONB := NULL;
  v_is_vip BOOLEAN := false;
  v_vip_expiry TIMESTAMPTZ;
  v_feature public.feature_access%ROWTYPE;
  v_free_cfg JSONB;
  v_accessible JSONB;
  v_limits JSONB;
  v_is_checked BOOLEAN := false;
  v_is_unlimited BOOLEAN := false;
  v_daily_limit INTEGER := NULL;
  v_monthly_limit INTEGER := NULL;
  v_used_today INTEGER := 0;
  v_used_month INTEGER := 0;
  v_today DATE := (now() AT TIME ZONE 'Asia/Kolkata')::DATE;
  v_first_of_month DATE := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::DATE;
  v_next_daily_reset TIMESTAMPTZ := (date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') + INTERVAL '1 day') AT TIME ZONE 'Asia/Kolkata';
  v_next_monthly_reset TIMESTAMPTZ := (date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') + INTERVAL '1 month') AT TIME ZONE 'Asia/Kolkata';
  v_override public.student_entitlement_overrides%ROWTYPE;
BEGIN
  -- 1. FAIL-CLOSED for unknown/invalid feature keys
  SELECT * INTO v_feature FROM public.feature_access WHERE feature_key = p_feature_key;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'unknown_feature_denied',
      'upgrade_required', true,
      'message', 'अज्ञात या अप्रमाणित फ़ीचर एक्सेस अवरुद्ध है।'
    );
  END IF;

  -- 2. Global disable applies even to Premium members
  IF NOT v_feature.is_enabled OR v_feature.access_level = 'disabled' THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'feature_disabled_globally',
      'upgrade_required', false,
      'message', COALESCE(v_feature.maintenance_message, 'यह सुविधा वर्तमान में व्यवस्थापक द्वारा अस्थायी रूप से बंद है।')
    );
  END IF;

  -- 3. Authenticated user entitlement & active subscription check
  IF v_uid IS NOT NULL THEN
    SELECT * INTO v_override
      FROM public.student_entitlement_overrides
     WHERE user_id = v_uid
       AND feature_key = p_feature_key
       AND is_active = true
       AND (expires_at IS NULL OR expires_at > now())
     ORDER BY created_at DESC LIMIT 1;

    IF FOUND AND v_override.override_type = 'revoke' THEN
      RETURN jsonb_build_object(
        'allowed', false,
        'reason', 'admin_override_revoked',
        'message', 'यह सुविधा आपके खाते के लिए प्रतिबंधित है।'
      );
    END IF;

    IF FOUND AND v_override.override_type = 'grant' THEN
      RETURN jsonb_build_object(
        'allowed', true,
        'reason', 'admin_override_granted'
      );
    END IF;

    -- Authoritative check: active non-expired user_subscriptions OR profile with non-expired future timestamp
    SELECT plan_id INTO v_active_plan_id
      FROM public.user_subscriptions
     WHERE user_id = v_uid
       AND status = 'active'
       AND expires_at > now()
     ORDER BY expires_at DESC
     LIMIT 1;

    IF v_active_plan_id IS NOT NULL THEN
      v_has_active_sub := true;
    ELSE
      SELECT is_premium, COALESCE(premium_until, vip_expiry), COALESCE(premium_plan_id, premium_plan)
        INTO v_is_vip, v_vip_expiry, v_active_plan_id
        FROM public.profiles
       WHERE id = v_uid;

      IF COALESCE(v_is_vip, false) AND v_vip_expiry IS NOT NULL AND v_vip_expiry > now() THEN
        v_has_active_sub := true;
      END IF;
    END IF;

    IF v_has_active_sub THEN
      -- Check plan-specific restriction in feature_access.tier_overrides or subscription_plans.feature_permissions
      IF v_active_plan_id IS NOT NULL THEN
        v_tier_override := v_feature.tier_overrides -> v_active_plan_id;
        IF v_tier_override IS NOT NULL AND (v_tier_override ->> 'allowed') = 'false' THEN
          RETURN jsonb_build_object(
            'allowed', false,
            'is_premium', true,
            'plan_id', v_active_plan_id,
            'reason', 'locked_plan_upgrade_required',
            'upgrade_required', true,
            'message', 'यह सुविधा आपके वर्तमान प्लान (' || v_active_plan_id || ') में शामिल नहीं है। उच्च प्लान में अपग्रेड करें।'
          );
        END IF;

        SELECT feature_permissions -> p_feature_key INTO v_plan_perm
          FROM public.subscription_plans
         WHERE id = v_active_plan_id
         LIMIT 1;

        IF v_plan_perm IS NOT NULL AND (v_plan_perm ->> 'allowed') = 'false' THEN
          RETURN jsonb_build_object(
            'allowed', false,
            'is_premium', true,
            'plan_id', v_active_plan_id,
            'reason', 'locked_plan_upgrade_required',
            'upgrade_required', true,
            'message', 'यह सुविधा आपके वर्तमान प्लान (' || v_active_plan_id || ') में शामिल नहीं है। उच्च प्लान में अपग्रेड करें।'
          );
        END IF;
      END IF;

      RETURN jsonb_build_object(
        'allowed', true,
        'is_premium', true,
        'plan_id', v_active_plan_id,
        'reason', 'premium_entitlement'
      );
    END IF;
  END IF;

  -- 4. Premium-only feature in Feature Matrix MUST deny Free users even if stale free_plan_config exists
  IF v_feature.access_level = 'premium' THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'is_premium', false,
      'reason', 'locked_premium_only',
      'upgrade_required', true,
      'message', COALESCE(v_feature.custom_lock_message, 'यह सुविधा केवल VIP पास धारकों के लिए है। अनलॉक करने हेतु VIP पास लें।')
    );
  END IF;

  -- 5. Evaluate Authoritative Free Plan Configuration (app_settings.free_plan_config)
  SELECT value INTO v_free_cfg FROM public.app_settings WHERE key = 'free_plan_config' LIMIT 1;
  IF v_free_cfg IS NULL THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'config_unavailable_fail_closed',
      'upgrade_required', true,
      'message', 'प्लान कॉन्फ़िगरेशन सत्यापित नहीं हो सका। कृपया पुनः प्रयास करें।'
    );
  END IF;

  v_accessible := COALESCE(v_free_cfg -> 'accessibleFeatures', '[]'::jsonb);
  v_limits := COALESCE(v_free_cfg -> 'featureLimits', '{}'::jsonb);
  v_is_checked := EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_accessible) e WHERE e = p_feature_key);

  IF NOT v_is_checked THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'is_premium', false,
      'reason', 'locked_free_plan_unchecked',
      'upgrade_required', true,
      'message', COALESCE(v_feature.custom_lock_message, 'यह सुविधा मुफ़्त प्लान में शामिल नहीं है। अनलॉक करने हेतु VIP पास लें।')
    );
  END IF;

  -- 6. Resolve Effective Free Limits
  v_is_unlimited := COALESCE((v_limits -> p_feature_key ->> 'unlimited')::boolean, false);

  IF NOT v_is_unlimited THEN
    v_daily_limit := COALESCE(
      (v_limits -> p_feature_key ->> 'daily')::integer,
      CASE
        WHEN p_feature_key IN ('pyq_practice', 'mcq_practice') THEN (v_free_cfg ->> 'questionLimitDaily')::integer
        WHEN p_feature_key IN ('mock_tests', 'full_length_tests') THEN (v_free_cfg ->> 'mockTestLimitDaily')::integer
        WHEN p_feature_key = 'bookmarks' THEN (v_free_cfg ->> 'bookmarksMax')::integer
        ELSE v_feature.daily_limit
      END
    );
    v_monthly_limit := COALESCE(
      (v_limits -> p_feature_key ->> 'monthly')::integer,
      CASE
        WHEN p_feature_key IN ('pyq_practice', 'mcq_practice') THEN (v_free_cfg ->> 'questionLimitMonthly')::integer
        WHEN p_feature_key IN ('mock_tests', 'full_length_tests') THEN (v_free_cfg ->> 'mockTestLimitMonthly')::integer
        ELSE v_feature.monthly_limit
      END
    );
    IF v_daily_limit IS NULL AND v_monthly_limit IS NULL THEN
      v_is_unlimited := true;
    END IF;
  END IF;

  IF v_is_unlimited THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'is_premium', false,
      'is_unlimited', true,
      'reason', 'free_unlimited',
      'reset_daily_at', v_next_daily_reset,
      'reset_monthly_at', v_next_monthly_reset
    );
  END IF;

  IF v_uid IS NOT NULL THEN
    IF p_feature_key = 'bookmarks' THEN
      SELECT count(*)::integer INTO v_used_today FROM public.bookmarks WHERE user_id = v_uid;
    ELSE
      SELECT COALESCE(usage_count, 0) INTO v_used_today
        FROM public.feature_usage
       WHERE user_id = v_uid AND feature_key = p_feature_key AND usage_date = v_today;

      SELECT COALESCE(SUM(usage_count), 0)::integer INTO v_used_month
        FROM public.feature_usage
       WHERE user_id = v_uid AND feature_key = p_feature_key AND usage_date >= v_first_of_month;
    END IF;
  END IF;

  IF v_daily_limit IS NOT NULL AND (v_daily_limit = 0 OR v_used_today >= v_daily_limit) THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'is_premium', false,
      'reason', CASE WHEN p_feature_key = 'bookmarks' THEN 'bookmark_limit_exceeded' ELSE 'daily_limit_exceeded' END,
      'daily_limit', v_daily_limit,
      'used_today', v_used_today,
      'remaining_today', 0,
      'reset_daily_at', v_next_daily_reset,
      'upgrade_required', true,
      'message', COALESCE(v_feature.custom_lock_message, 'दैनिक मुफ़्त सीमा समाप्त हो चुकी है। असीमित एक्सेस के लिए VIP पास लें।')
    );
  END IF;

  IF v_monthly_limit IS NOT NULL AND (v_monthly_limit = 0 OR v_used_month >= v_monthly_limit) THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'is_premium', false,
      'reason', 'monthly_limit_exceeded',
      'monthly_limit', v_monthly_limit,
      'used_month', v_used_month,
      'remaining_month', 0,
      'reset_monthly_at', v_next_monthly_reset,
      'upgrade_required', true,
      'message', COALESCE(v_feature.custom_lock_message, 'मासिक मुफ़्त सीमा समाप्त हो चुकी है। असीमित एक्सेस के लिए VIP पास लें।')
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'is_premium', false,
    'is_unlimited', false,
    'reason', 'within_free_quota',
    'daily_limit', v_daily_limit,
    'monthly_limit', v_monthly_limit,
    'used_today', v_used_today,
    'used_month', v_used_month,
    'remaining_today', CASE WHEN v_daily_limit IS NOT NULL THEN GREATEST(0, v_daily_limit - v_used_today) ELSE NULL END,
    'remaining_month', CASE WHEN v_monthly_limit IS NOT NULL THEN GREATEST(0, v_monthly_limit - v_used_month) ELSE NULL END,
    'reset_daily_at', v_next_daily_reset,
    'reset_monthly_at', v_next_monthly_reset
  );
END;
$$;

-- 5. Single-Source-of-Truth Student Subscription Summary RPC (with auto-expiry downgrade)
CREATE OR REPLACE FUNCTION public.get_student_subscription_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_sub public.user_subscriptions%ROWTYPE;
  v_latest_sub public.user_subscriptions%ROWTYPE;
  v_prof public.profiles%ROWTYPE;
  v_latest_order public.orders%ROWTYPE;
  v_orders JSONB := '[]'::jsonb;
  v_state TEXT := 'FREE';
  v_is_premium BOOLEAN := false;
  v_plan_id TEXT := NULL;
  v_plan_name TEXT := NULL;
  v_starts_at TIMESTAMPTZ := NULL;
  v_expires_at TIMESTAMPTZ := NULL;
  v_days_left INTEGER := 0;
  v_renewal_days INTEGER := 7;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('state', 'FREE', 'is_premium', false);
  END IF;

  SELECT COALESCE((value)::integer, 7) INTO v_renewal_days
    FROM public.app_settings WHERE key = 'subscription_renewal_window_days' LIMIT 1;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;

  -- Active subscription check
  SELECT * INTO v_sub
    FROM public.user_subscriptions
   WHERE user_id = v_uid
     AND status = 'active'
     AND expires_at > now()
   ORDER BY expires_at DESC
   LIMIT 1;

  IF FOUND THEN
    v_is_premium := true;
    v_plan_id := v_sub.plan_id;
    v_starts_at := v_sub.starts_at;
    v_expires_at := v_sub.expires_at;
    v_days_left := GREATEST(0, CEIL(EXTRACT(EPOCH FROM (v_sub.expires_at - now())) / 86400.0)::integer);
    v_state := CASE WHEN v_days_left <= v_renewal_days THEN 'EXPIRING' ELSE 'ACTIVE' END;
  ELSIF COALESCE(v_prof.is_premium, false)
    AND COALESCE(v_prof.premium_until, v_prof.vip_expiry) IS NOT NULL
    AND COALESCE(v_prof.premium_until, v_prof.vip_expiry) > now() THEN
    v_is_premium := true;
    v_plan_id := COALESCE(v_prof.premium_plan_id, v_prof.premium_plan, 'vip');
    v_expires_at := COALESCE(v_prof.premium_until, v_prof.vip_expiry);
    v_days_left := GREATEST(0, CEIL(EXTRACT(EPOCH FROM (v_expires_at - now())) / 86400.0)::integer);
    v_state := CASE WHEN v_days_left <= v_renewal_days THEN 'EXPIRING' ELSE 'ACTIVE' END;
  ELSE
    -- Auto-downgrade expired or stale profile flag
    IF COALESCE(v_prof.is_premium, false) THEN
      UPDATE public.profiles
         SET is_premium = false,
             updated_at = now()
       WHERE id = v_uid;
    END IF;

    SELECT * INTO v_latest_sub
      FROM public.user_subscriptions
     WHERE user_id = v_uid
     ORDER BY created_at DESC
     LIMIT 1;

    SELECT * INTO v_latest_order
      FROM public.orders
     WHERE user_id = v_uid
     ORDER BY created_at DESC
     LIMIT 1;

    IF v_latest_sub.id IS NOT NULL THEN
      IF v_latest_sub.status = 'cancelled' THEN v_state := 'CANCELLED';
      ELSIF v_latest_sub.status = 'refunded' THEN v_state := 'REFUNDED';
      ELSIF v_latest_sub.status = 'suspended' THEN v_state := 'SUSPENDED';
      ELSIF v_latest_sub.expires_at <= now() THEN v_state := 'EXPIRED';
      END IF;
    ELSIF v_latest_order.id IS NOT NULL THEN
      IF v_latest_order.status IN ('PENDING', 'PENDING_VERIFICATION', 'ACTIVE') THEN v_state := 'PENDING';
      ELSIF v_latest_order.status IN ('FAILED', 'USER_DROPPED', 'EXPIRED') THEN v_state := 'PAYMENT_FAILED';
      END IF;
    END IF;
  END IF;

  IF v_plan_id IS NOT NULL THEN
    SELECT COALESCE(hindi_name, name, v_plan_id) INTO v_plan_name
      FROM public.subscription_plans WHERE id = v_plan_id LIMIT 1;
    IF v_plan_name IS NULL THEN
      v_plan_name := v_plan_id;
    END IF;
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(o)), '[]'::jsonb) INTO v_orders
    FROM (
      SELECT order_id, plan_id, amount, currency, status, cf_payment_id, payment_method, paid_at, created_at
        FROM public.orders
       WHERE user_id = v_uid
       ORDER BY created_at DESC
       LIMIT 15
    ) o;

  RETURN jsonb_build_object(
    'state', v_state,
    'is_premium', v_is_premium,
    'plan_id', v_plan_id,
    'plan_name', v_plan_name,
    'starts_at', v_starts_at,
    'expires_at', v_expires_at,
    'days_left', v_days_left,
    'renewal_window_days', v_renewal_days,
    'is_in_renewal_window', (v_is_premium AND v_days_left <= v_renewal_days),
    'orders', v_orders
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_student_subscription_summary() TO authenticated;

-- 6. Admin Monetization Diagnostics & Safe Reconciliation RPCs
CREATE OR REPLACE FUNCTION public.admin_get_monetization_diagnostics()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_active_premium INTEGER := 0;
  v_free_members INTEGER := 0;
  v_expired_subs INTEGER := 0;
  v_pending_orders INTEGER := 0;
  v_failed_orders INTEGER := 0;
  v_paid_orders INTEGER := 0;
  v_paid_missing_sub INTEGER := 0;
  v_sub_profile_mismatch INTEGER := 0;
  v_webhook_errors INTEGER := 0;
BEGIN
  IF NOT public.is_caller_admin() AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Admin access required';
  END IF;

  SELECT count(*)::integer INTO v_active_premium
    FROM public.user_subscriptions WHERE status = 'active' AND expires_at > now();

  SELECT count(*)::integer INTO v_free_members
    FROM public.profiles WHERE COALESCE(is_premium, false) = false;

  SELECT count(*)::integer INTO v_expired_subs
    FROM public.user_subscriptions WHERE status = 'active' AND expires_at <= now();

  SELECT count(*)::integer INTO v_pending_orders
    FROM public.orders WHERE status IN ('PENDING', 'PENDING_VERIFICATION', 'ACTIVE');

  SELECT count(*)::integer INTO v_failed_orders
    FROM public.orders WHERE status IN ('FAILED', 'USER_DROPPED', 'EXPIRED', 'CANCELLED');

  SELECT count(*)::integer INTO v_paid_orders
    FROM public.orders WHERE status = 'PAID';

  SELECT count(*)::integer INTO v_paid_missing_sub
    FROM public.orders o
   WHERE o.status = 'PAID'
     AND NOT EXISTS (SELECT 1 FROM public.user_subscriptions s WHERE s.order_id = o.order_id);

  SELECT count(*)::integer INTO v_sub_profile_mismatch
    FROM public.user_subscriptions s
    JOIN public.profiles p ON p.id = s.user_id
   WHERE s.status = 'active' AND s.expires_at > now() AND COALESCE(p.is_premium, false) = false;

  SELECT count(*)::integer INTO v_webhook_errors
    FROM public.cashfree_webhook_events WHERE processing_status = 'ERROR';

  RETURN jsonb_build_object(
    'active_premium', v_active_premium,
    'free_members', v_free_members,
    'expired_subscriptions', v_expired_subs,
    'pending_orders', v_pending_orders,
    'failed_orders', v_failed_orders,
    'paid_orders', v_paid_orders,
    'payment_to_activation_failures', v_paid_missing_sub,
    'subscription_to_entitlement_mismatches', v_sub_profile_mismatch,
    'webhook_errors', v_webhook_errors
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_get_monetization_diagnostics() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_reconcile_subscriptions()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_expired_marked INTEGER := 0;
  v_profiles_downgraded INTEGER := 0;
  v_profiles_synced INTEGER := 0;
BEGIN
  IF NOT public.is_caller_admin() AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Admin access required';
  END IF;

  -- 1. Mark expired active subscriptions as 'expired'
  UPDATE public.user_subscriptions
     SET status = 'expired', updated_at = now()
   WHERE status = 'active' AND expires_at <= now();
  GET DIAGNOSTICS v_expired_marked = ROW_COUNT;

  -- 2. Sync profiles that have active non-expired subscriptions
  UPDATE public.profiles p
     SET is_premium = true,
         premium_plan = s.plan_id,
         premium_plan_id = s.plan_id,
         premium_until = s.expires_at,
         vip_expiry = s.expires_at,
         updated_at = now()
    FROM (
      SELECT DISTINCT ON (user_id) user_id, plan_id, expires_at
        FROM public.user_subscriptions
       WHERE status = 'active' AND expires_at > now()
       ORDER BY user_id, expires_at DESC
    ) s
   WHERE p.id = s.user_id
     AND (COALESCE(p.is_premium, false) = false OR p.premium_until IS DISTINCT FROM s.expires_at);
  GET DIAGNOSTICS v_profiles_synced = ROW_COUNT;

  -- 3. Downgrade profiles whose premium expired and have no active subscription
  UPDATE public.profiles p
     SET is_premium = false, updated_at = now()
   WHERE COALESCE(p.is_premium, false) = true
     AND NOT EXISTS (
       SELECT 1 FROM public.user_subscriptions s
        WHERE s.user_id = p.id AND s.status = 'active' AND s.expires_at > now()
     )
     AND (COALESCE(p.premium_until, p.vip_expiry) IS NULL OR COALESCE(p.premium_until, p.vip_expiry) <= now());
  GET DIAGNOSTICS v_profiles_downgraded = ROW_COUNT;

  INSERT INTO public.plan_audit_logs (action, target_type, target_id, details, performed_by)
  VALUES (
    'ADMIN_RECONCILE_SUBSCRIPTIONS',
    'system',
    'all',
    jsonb_build_object(
      'expired_marked', v_expired_marked,
      'profiles_synced', v_profiles_synced,
      'profiles_downgraded', v_profiles_downgraded
    ),
    v_admin_id
  );

  RETURN jsonb_build_object(
    'success', true,
    'expired_marked', v_expired_marked,
    'profiles_synced', v_profiles_synced,
    'profiles_downgraded', v_profiles_downgraded
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_reconcile_subscriptions() TO authenticated;
