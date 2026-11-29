-- ============================================================================
-- FEATURE ACCESS CONTROL, USAGE LIMITS & ADMIN SUBSCRIPTION AUDIT
-- ============================================================================

-- 1. Ensure profiles table has the needed columns for premium tracking
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS is_premium BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS premium_plan TEXT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS premium_plan_id TEXT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS premium_until TIMESTAMPTZ DEFAULT NULL,
ADD COLUMN IF NOT EXISTS vip_expiry TIMESTAMPTZ DEFAULT NULL;

-- 2. Create feature_access table (Controlled via Admin Panel)
CREATE TABLE IF NOT EXISTS public.feature_access (
    feature_key TEXT PRIMARY KEY,
    title_hi TEXT NOT NULL,
    title_en TEXT NOT NULL,
    access_level TEXT NOT NULL CHECK (access_level IN ('free', 'premium')),
    free_daily_limit INTEGER DEFAULT NULL, -- NULL = unlimited free, 0 = completely locked for free, > 0 = daily cap
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS on feature_access
ALTER TABLE public.feature_access ENABLE ROW LEVEL SECURITY;

-- Everyone can read feature_access (Public read for all app users)
DROP POLICY IF EXISTS "Anyone can read feature access configuration" ON public.feature_access;
CREATE POLICY "Anyone can read feature access configuration"
    ON public.feature_access
    FOR SELECT
    USING (true);

-- Only admins / service role can modify feature access
DROP POLICY IF EXISTS "Admins can modify feature access configuration" ON public.feature_access;
CREATE POLICY "Admins can modify feature access configuration"
    ON public.feature_access
    FOR ALL
    TO authenticated
    USING (
      EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND (role = 'admin' OR staff_role = 'admin' OR role = 'superadmin')
      )
    )
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND (role = 'admin' OR staff_role = 'admin' OR role = 'superadmin')
      )
    );

-- Seed feature_access with all standard app features
INSERT INTO public.feature_access (feature_key, title_hi, title_en, access_level, free_daily_limit, is_enabled, sort_order)
VALUES
  ('ad_free', '100% विज्ञापन-मुक्त अनुभव', 'Ad-Free Experience', 'premium', 0, true, 1),
  ('ai_tutor', 'दिशा AI ट्यूटर (24x7 डाउट सॉल्वर)', 'Disha AI Tutor', 'premium', 3, true, 2),
  ('mock_tests', 'RPSC व RSMSSB लाइव मॉक टेस्ट', 'Full Mock Tests & Series', 'premium', 1, true, 3),
  ('live_battle', '1v1 लाइव क्विज़ मुकाबला', '1v1 Live Quiz Battle', 'premium', 2, true, 4),
  ('pyq_solutions', 'विस्तृत प्रश्न हल व शॉर्ट ट्रिक्स', 'PYQ Detailed Solutions', 'premium', 5, true, 5),
  ('state_merit_rank', 'All-Rajasthan मेरिट रैंकिंग व परसेंटाइल', 'State Merit Rank & Analysis', 'premium', 0, true, 6),
  ('pdf_export', 'PDF टेस्ट पेपर डाउनलोड व एक्सपोर्ट', 'PDF Test Paper Export', 'premium', 0, true, 7),
  ('mistake_bank', 'मिस्टेक बैंक (गलत प्रश्नों का स्मार्ट रिवीज़न)', 'Mistake Bank Auto-Revision', 'premium', 3, true, 8),
  ('omr_scanner', 'स्मार्ट OMR शीट स्कैनर', 'Smart OMR Sheet Scanner', 'free', NULL, true, 9),
  ('custom_test', 'कस्टम टेस्ट क्रिएटर', 'Custom Test Generator', 'free', NULL, true, 10)
ON CONFLICT (feature_key) DO UPDATE
SET title_hi = EXCLUDED.title_hi,
    title_en = EXCLUDED.title_en,
    access_level = EXCLUDED.access_level,
    free_daily_limit = EXCLUDED.free_daily_limit,
    is_enabled = EXCLUDED.is_enabled,
    sort_order = EXCLUDED.sort_order,
    updated_at = now();

-- 3. Create feature_usage table for tracking daily usage per user
CREATE TABLE IF NOT EXISTS public.feature_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    feature_key TEXT NOT NULL REFERENCES public.feature_access(feature_key) ON DELETE CASCADE,
    usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
    usage_count INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_user_feature_date UNIQUE (user_id, feature_key, usage_date)
);

ALTER TABLE public.feature_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own feature usage" ON public.feature_usage;
CREATE POLICY "Users can read own feature usage"
    ON public.feature_usage
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can increment own feature usage" ON public.feature_usage;
CREATE POLICY "Users can increment own feature usage"
    ON public.feature_usage
    FOR ALL
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- Atomic feature usage increment helper
CREATE OR REPLACE FUNCTION public.increment_feature_usage(
    p_feature_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_today DATE := CURRENT_DATE;
    v_count INTEGER;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Authentication required');
    END IF;

    INSERT INTO public.feature_usage (user_id, feature_key, usage_date, usage_count, updated_at)
    VALUES (v_uid, p_feature_key, v_today, 1, now())
    ON CONFLICT (user_id, feature_key, usage_date)
    DO UPDATE SET usage_count = public.feature_usage.usage_count + 1, updated_at = now()
    RETURNING usage_count INTO v_count;

    RETURN jsonb_build_object('success', true, 'feature_key', p_feature_key, 'usage_count', v_count, 'usage_date', v_today);
END;
$$;

-- 4. Subscription Audit Log Table
CREATE TABLE IF NOT EXISTS public.subscription_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('GRANT', 'REVOKE', 'EXTEND', 'MANUAL_OVERRIDE')),
    plan_id TEXT,
    duration_days INTEGER,
    performed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    performed_by_email TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.subscription_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view subscription audit logs" ON public.subscription_audit_logs;
CREATE POLICY "Admins can view subscription audit logs"
    ON public.subscription_audit_logs
    FOR SELECT
    TO authenticated
    USING (
      EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND (role = 'admin' OR staff_role = 'admin' OR role = 'superadmin')
      )
    );

-- 5. Admin Grant / Revoke Subscription RPCs
CREATE OR REPLACE FUNCTION public.admin_grant_user_subscription(
    p_target_user_id UUID,
    p_plan_id TEXT,
    p_days INTEGER,
    p_notes TEXT DEFAULT 'Admin manual grant'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_admin_email TEXT;
    v_is_admin BOOLEAN := false;
    v_expires_at TIMESTAMPTZ;
BEGIN
    -- Verify caller is admin or service_role
    IF v_admin_id IS NOT NULL THEN
        SELECT email, (role = 'admin' OR staff_role = 'admin' OR role = 'superadmin')
          INTO v_admin_email, v_is_admin
          FROM public.profiles
         WHERE id = v_admin_id;

        IF NOT COALESCE(v_is_admin, false) THEN
            RAISE EXCEPTION 'Unauthorized: Caller is not an administrator';
        END IF;
    ELSE
        v_admin_email := 'service_role';
    END IF;

    -- Calculate new expires_at (preserving existing active days)
    SELECT GREATEST(now(), COALESCE(MAX(expires_at), now())) + make_interval(days => p_days)
      INTO v_expires_at
      FROM public.user_subscriptions
     WHERE user_id = p_target_user_id
       AND status = 'active'
       AND expires_at > now();

    IF v_expires_at IS NULL THEN
        v_expires_at := now() + make_interval(days => p_days);
    END IF;

    -- Insert active subscription record
    INSERT INTO public.user_subscriptions (
        user_id, plan_id, order_id, status, starts_at, expires_at, created_at, updated_at
    )
    VALUES (
        p_target_user_id,
        p_plan_id,
        'MANUAL_ADMIN_' || gen_random_uuid(),
        'active',
        now(),
        v_expires_at,
        now(),
        now()
    );

    -- Update profile
    UPDATE public.profiles
       SET is_premium = true,
           premium_plan = p_plan_id,
           premium_plan_id = p_plan_id,
           premium_until = v_expires_at,
           vip_expiry = v_expires_at,
           updated_at = now()
     WHERE id = p_target_user_id;

    -- Audit log
    INSERT INTO public.subscription_audit_logs (
        target_user_id, action, plan_id, duration_days, performed_by, performed_by_email, notes
    )
    VALUES (
        p_target_user_id, 'GRANT', p_plan_id, p_days, v_admin_id, v_admin_email, p_notes
    );

    RETURN jsonb_build_object(
        'success', true,
        'user_id', p_target_user_id,
        'plan_id', p_plan_id,
        'expires_at', v_expires_at
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_revoke_user_subscription(
    p_target_user_id UUID,
    p_notes TEXT DEFAULT 'Admin manual revoke'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_admin_email TEXT;
    v_is_admin BOOLEAN := false;
BEGIN
    IF v_admin_id IS NOT NULL THEN
        SELECT email, (role = 'admin' OR staff_role = 'admin' OR role = 'superadmin')
          INTO v_admin_email, v_is_admin
          FROM public.profiles
         WHERE id = v_admin_id;

        IF NOT COALESCE(v_is_admin, false) THEN
            RAISE EXCEPTION 'Unauthorized: Caller is not an administrator';
        END IF;
    ELSE
        v_admin_email := 'service_role';
    END IF;

    -- Deactivate all subscriptions for target user
    UPDATE public.user_subscriptions
       SET status = 'cancelled',
           expires_at = now(),
           updated_at = now()
     WHERE user_id = p_target_user_id
       AND status = 'active';

    -- Downgrade profile
    UPDATE public.profiles
       SET is_premium = false,
           premium_plan = NULL,
           premium_plan_id = NULL,
           premium_until = now(),
           vip_expiry = now(),
           updated_at = now()
     WHERE id = p_target_user_id;

    -- Audit log
    INSERT INTO public.subscription_audit_logs (
        target_user_id, action, performed_by, performed_by_email, notes
    )
    VALUES (
        p_target_user_id, 'REVOKE', v_admin_id, v_admin_email, p_notes
    );

    RETURN jsonb_build_object('success', true, 'user_id', p_target_user_id);
END;
$$;

-- 6. Add feature_access and feature_usage to Supabase Realtime
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.feature_access;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.feature_usage;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;
END $$;
