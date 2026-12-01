-- ============================================================================
-- DISHA PYQ – DYNAMIC PLAN & FEATURE ACCESS CONTROL SYSTEM MIGRATION
-- Migration: 20261201_dynamic_plans_and_feature_matrix.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SUBSCRIPTION PLANS TABLE (Free, Monthly, Quarterly, Half-Yearly, Yearly, Lifetime, Custom)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.views
    WHERE table_schema = 'public' AND table_name = 'subscription_plans'
  ) THEN
    DROP VIEW public.subscription_plans;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.subscription_plans (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('free', 'monthly', 'quarterly', 'half_yearly', 'yearly', 'lifetime', 'custom')),
    name TEXT NOT NULL,
    hindi_name TEXT NOT NULL,
    amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
    original_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (original_amount >= 0),
    duration_days INTEGER NOT NULL DEFAULT 30 CHECK (duration_days >= 0),
    duration_type TEXT NOT NULL DEFAULT 'days' CHECK (duration_type IN ('days', 'lifetime')),
    tag TEXT DEFAULT NULL,
    benefits JSONB NOT NULL DEFAULT '[]'::jsonb,
    feature_permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_popular BOOLEAN NOT NULL DEFAULT false,
    is_autopay BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    is_archived BOOLEAN NOT NULL DEFAULT false,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by TEXT DEFAULT 'admin'
);

-- Indexing for fast public plan queries
CREATE INDEX IF NOT EXISTS idx_subscription_plans_active_order 
    ON public.subscription_plans (is_active, is_archived, display_order);

-- Enable RLS
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;

-- Everyone can read active, non-archived plans (Public)
DROP POLICY IF EXISTS "Anyone can read active subscription plans" ON public.subscription_plans;
CREATE POLICY "Anyone can read active subscription plans"
    ON public.subscription_plans
    FOR SELECT
    USING (
      (is_active = true AND is_archived = false)
      OR EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND (role = 'admin' OR staff_role = 'admin' OR role = 'superadmin')
      )
    );

-- Only Admins can modify subscription plans
DROP POLICY IF EXISTS "Admins can modify subscription plans" ON public.subscription_plans;
CREATE POLICY "Admins can modify subscription plans"
    ON public.subscription_plans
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

-- Seed Default Plans (Preserving authoritative pricing: Trial ₹1, Monthly ₹10, Yearly ₹149, Lifetime ₹249)
INSERT INTO public.subscription_plans (
    id, type, name, hindi_name, amount, original_amount, duration_days, duration_type, tag, benefits, is_popular, is_autopay, is_active, is_archived, display_order
)
VALUES
  (
    'free', 'free', 'Free Student Pass', 'मुफ़्त छात्र पास', 0, 0, 0, 'lifetime', 'बेसिक प्लान',
    '["दैनिक PYQ व MCQ अभ्यास (सीमित)", "बेसिक OMR स्कैनर सुविधा", "कस्टम टेस्ट जनरेटर", "दैनिक रिवीज़न ट्रैकर"]'::jsonb,
    false, false, true, false, 0
  ),
  (
    'trial_weekly', 'custom', '1 Week Trial Auto-Pay', '7 दिन स्पेशल ट्रायल (₹1 ऑटो-पे)', 1.00, 10.00, 7, 'days', '⚡ ₹1 स्पेशल ट्रायल',
    '["सिर्फ ₹1 में 7 दिन संपूर्ण VIP एक्सेस", "सभी RPSC व RSMSSB टेस्ट पेपर्स अनलॉक", "Disha AI Tutor 24x7 असीमित उपयोग", "UPI ऑटो-पे (किसी भी समय 1-क्लिक में रद्द करें)"]'::jsonb,
    false, true, true, false, 1
  ),
  (
    'monthly', 'monthly', '1 Month Pass', '1 माह पास', 10.00, 10.00, 30, 'days', 'स्टार्टर',
    '["सभी RPSC & RSMSSB Mock Tests अनलॉक", "Disha AI Tutor अनलिमिटेड 24/7 उपयोग", "असीमित PYQ Vault और टॉपिक वाइज़ प्रैक्टिस", "1v1 लाइव बैटल मोड असीमित खेलें"]'::jsonb,
    false, false, true, false, 2
  ),
  (
    'quarterly', 'quarterly', '3 Months Booster Pass', '3 माह बूस्टर पास', 29.00, 49.00, 90, 'days', '🎯 परीक्षा स्पेशल',
    '["90 दिनों के लिए पूर्ण टेस्ट सीरीज़", "मिस्टेक बैंक ऑटो-रिवीज़न असीमित", "ऑफ़लाइन PDF टेस्ट पेपर एक्सपोर्ट", "राज्य-स्तरीय मेरिट रैंकिंग व परसेंटाइल"]'::jsonb,
    false, false, true, false, 3
  ),
  (
    'half_yearly', 'half_yearly', '6 Months Semester Pass', '6 माह सेमेस्टर पास', 59.00, 99.00, 180, 'days', '🚀 गहन तैयारी',
    '["6 महीने के लिए सभी आगामी भर्ती परीक्षाओं के टेस्ट", "सब्जेक्ट व चैप्टर वाइज फुल-लेंथ टेस्ट्स", "Disha AI Tutor द्वारा कठिन प्रश्नों का त्वरित समाधान", "100% विज्ञापन-मुक्त अनुभव"]'::jsonb,
    false, false, true, false, 4
  ),
  (
    'yearly', 'yearly', '1 Year Super Pass', '1 वर्ष सुपर पास', 149.00, 499.00, 365, 'days', '🔥 सबसे लोकप्रिय',
    '["पूरे 1 साल के लिए सभी Mock Tests & पेपर्स", "राज्य-स्तरीय मेरिट रैंकिंग और विस्तृत विश्लेषण", "Disha AI Tutor द्वारा कठिन प्रश्नों का तुरंत हल", "सभी नए टेस्ट पेपर्स तुरंत मुफ्त अपडेट", "ऑफ़लाइन टेस्ट डाउनलोड और पूर्ण विज्ञापन-मुक्त"]'::jsonb,
    true, false, true, false, 5
  ),
  (
    'lifetime', 'lifetime', 'Lifetime VIP Pass', 'लाइफटाइम VIP पास', 249.00, 999.00, 3650, 'lifetime', '💎 बेस्ट वैल्यू',
    '["आजीवन सभी आगामी परीक्षाओं के पेपर्स अनलॉक", "भविष्य में आने वाले सभी नए फ़ीचर्स हमेशा मुफ़्त", "गोल्डन VIP प्रोफाइल बैज और प्राथमिकता सहायता", "असीमित लाइव टेस्ट सीरीज़ व लीडरबोर्ड एक्सेस", "एक बार भुगतान — कभी दोबारा रिन्यूअल नहीं"]'::jsonb,
    false, false, true, false, 6
  )
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    hindi_name = EXCLUDED.hindi_name,
    amount = EXCLUDED.amount,
    original_amount = EXCLUDED.original_amount,
    duration_days = EXCLUDED.duration_days,
    duration_type = EXCLUDED.duration_type,
    tag = EXCLUDED.tag,
    benefits = EXCLUDED.benefits,
    is_popular = EXCLUDED.is_popular,
    is_autopay = EXCLUDED.is_autopay,
    updated_at = now();

-- ----------------------------------------------------------------------------
-- 2. EXPAND FEATURE ACCESS TABLE & SEED ALL 21 DISHA FEATURES
-- ----------------------------------------------------------------------------
-- Add new columns if not already present
ALTER TABLE public.feature_access
    ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'general',
    ADD COLUMN IF NOT EXISTS daily_limit INTEGER DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS monthly_limit INTEGER DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS upgrade_required BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS custom_lock_message TEXT DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS tier_overrides JSONB DEFAULT '{}'::jsonb;

-- Adjust check constraint on access_level to support ('free', 'premium', 'both', 'disabled')
DO $$
BEGIN
  ALTER TABLE public.feature_access DROP CONSTRAINT IF EXISTS feature_access_access_level_check;
  ALTER TABLE public.feature_access ADD CONSTRAINT feature_access_access_level_check 
    CHECK (access_level IN ('free', 'premium', 'both', 'disabled'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Seed All 21 DISHA PYQ Features into feature_access
INSERT INTO public.feature_access (
    feature_key, category, title_hi, title_en, access_level, daily_limit, monthly_limit, free_daily_limit, upgrade_required, custom_lock_message, is_enabled, sort_order
)
VALUES
  -- 1. Practice Modules
  ('pyq_practice', 'practice', 'PYQ विगत वर्ष प्रश्न अभ्यास', 'PYQ Practice Vault', 'both', 30, 600, 30, false, 'दैनिक मुफ़्त PYQ प्रश्न सीमा समाप्त। असीमित PYQ के लिए VIP पास लें।', true, 1),
  ('mcq_practice', 'practice', 'MCQ सामान्य प्रश्न अभ्यास', 'MCQ Practice Session', 'both', 40, 800, 40, false, 'दैनिक MCQ सीमा पूरी हो चुकी है। असीमित अभ्यास हेतु VIP पास प्राप्त करें।', true, 2),
  ('pyq_solutions', 'practice', 'विस्तृत प्रश्न हल व शॉर्ट ट्रिक्स', 'PYQ Detailed Solutions', 'premium', 5, 50, 5, true, 'विस्तृत व्याख्या व शॉर्ट ट्रिक्स VIP पास का हिस्सा हैं।', true, 3),

  -- 2. Tests Modules
  ('topic_tests', 'tests', 'टॉपिक-वाइज़ टेस्ट पेपर्स', 'Topic Tests', 'both', 2, 20, 2, false, 'दैनिक टॉपिक टेस्ट सीमा पूर्ण। संपूर्ण टॉपिक टेस्ट्स अनलॉक करें।', true, 4),
  ('chapter_tests', 'tests', 'अध्याय-वाइज़ टेस्ट पेपर्स', 'Chapter Tests', 'premium', 1, 10, 1, true, 'अध्याय टेस्ट्स VIP पास के लिए आरक्षित हैं।', true, 5),
  ('subject_tests', 'tests', 'सब्जेक्ट-वाइज़ टेस्ट पेपर्स', 'Subject Tests', 'premium', 0, 5, 0, true, 'सब्जेक्ट टेस्ट्स केवल VIP सदस्यों के लिए उपलब्ध हैं।', true, 6),
  ('mock_tests', 'tests', 'RPSC व RSMSSB लाइव मॉक टेस्ट', 'Full Mock Tests & Series', 'premium', 1, 10, 1, true, 'फुल मॉक टेस्ट सीरीज़ अनलॉक करने हेतु VIP पास में अपग्रेड करें।', true, 7),
  ('full_length_tests', 'tests', 'फुल-लेंथ परीक्षा सिमुलेटर', 'Full-Length Exam Simulation', 'premium', 0, 3, 0, true, 'फुल परीक्षा सिमुलेटर पेपर्स VIP पास में शामिल हैं।', true, 8),
  ('custom_test', 'tests', 'कस्टम स्मार्ट टेस्ट क्रिएटर', 'Custom Test Generator', 'both', 3, 30, 3, false, 'कस्टम टेस्ट सीमा पूर्ण। VIP पास के साथ असीमित टेस्ट बनाएं।', true, 9),

  -- 3. Revision & Mistakes
  ('mistake_bank', 'practice', 'मिस्टेक बैंक (गलत प्रश्नों का स्मार्ट रिवीज़न)', 'Mistake Bank Auto-Revision', 'premium', 3, 30, 3, true, 'मिस्टेक बैंक से अपनी कमजोरियों पर विजय पाएं। VIP पास लें।', true, 10),
  ('bookmarks', 'practice', 'बुकमार्क्स (सहेजे गए प्रश्न)', 'Bookmarks & Saved Questions', 'both', 50, 500, 50, false, 'बुकमार्क सीमा पूर्ण। VIP पास में असीमित बुकमार्क सुविधा पाएं।', true, 11),
  ('revision_tracker', 'practice', 'स्मार्ट रिवीज़न ट्रैकर', 'Spaced Revision Tracker', 'both', NULL, NULL, NULL, false, NULL, true, 12),

  -- 4. Analytics & Ranks
  ('test_history', 'analytics', 'टेस्ट इतिहास व पिछले परिणाम', 'Test Attempt History', 'both', 10, 100, 10, false, 'मुफ़्त प्लान में पिछले 10 टेस्ट ही सुरक्षित रहते हैं। असीमित के लिए अपग्रेड करें।', true, 13),
  ('performance_analytics', 'analytics', 'सब्जेक्ट एक्यूरेसी व वीकनेस हीटमैप', 'Performance Analytics & Heatmap', 'both', NULL, NULL, NULL, false, NULL, true, 14),
  ('state_merit_rank', 'analytics', 'All-Rajasthan मेरिट रैंकिंग व परसेंटाइल', 'State Merit Rank & Analysis', 'premium', 0, 0, 0, true, 'राज्य-स्तरीय रैंक व टॉपर तुलना देखने हेतु VIP पास लें।', true, 15),
  ('leaderboard', 'analytics', 'साप्ताहिक व सत्र लीडरबोर्ड', 'Weekly & Session Leaderboard', 'both', NULL, NULL, NULL, false, NULL, true, 16),

  -- 5. AI & Tools
  ('ai_tutor', 'tools', 'दिशा AI ट्यूटर (24x7 डाउट सॉल्वर)', 'Disha AI Tutor', 'premium', 3, 30, 3, true, 'AI ट्यूटर से कठिन प्रश्नों का तुरंत हल पाने हेतु VIP पास लें।', true, 17),
  ('live_battle', 'tools', '1v1 लाइव क्विज़ मुकाबला', '1v1 Live Quiz Battle', 'both', 2, 20, 2, false, 'दैनिक 1v1 बैटल सीमा समाप्त। VIP पास के साथ असीमित बैटल खेलें।', true, 18),
  ('pdf_export', 'tools', 'PDF टेस्ट पेपर डाउनलोड व एक्सपोर्ट', 'PDF Test Paper Export', 'premium', 0, 0, 0, true, 'ऑफ़लाइन PDF प्रिंट और एक्सपोर्ट VIP पास में उपलब्ध है।', true, 19),
  ('omr_scanner', 'tools', 'स्मार्ट OMR शीट स्कैनर', 'Smart OMR Sheet Scanner', 'both', 5, 50, 5, false, 'दैनिक OMR स्कैन सीमा पूरी हो गई है।', true, 20),
  ('ad_free', 'general', '100% विज्ञापन-मुक्त अनुभव', 'Ad-Free Experience', 'premium', 0, 0, 0, true, '100% विज्ञापन-मुक्त पढ़ाई के लिए VIP पास सक्रिय करें।', true, 21)
ON CONFLICT (feature_key) DO UPDATE
SET category = EXCLUDED.category,
    title_hi = EXCLUDED.title_hi,
    title_en = EXCLUDED.title_en,
    access_level = EXCLUDED.access_level,
    daily_limit = EXCLUDED.daily_limit,
    monthly_limit = EXCLUDED.monthly_limit,
    free_daily_limit = EXCLUDED.daily_limit,
    upgrade_required = EXCLUDED.upgrade_required,
    custom_lock_message = EXCLUDED.custom_lock_message,
    is_enabled = EXCLUDED.is_enabled,
    sort_order = EXCLUDED.sort_order,
    updated_at = now();

-- ----------------------------------------------------------------------------
-- 3. PLAN AUDIT LOGS TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plan_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    action TEXT NOT NULL CHECK (action IN (
      'PLAN_CREATE', 'PLAN_UPDATE', 'PLAN_ARCHIVE', 'PLAN_ACTIVATE', 
      'PLAN_DEACTIVATE', 'FEATURE_MATRIX_UPDATE', 'FREE_PLAN_UPDATE', 
      'PRICING_CHANGE', 'PLAN_REORDER'
    )),
    target_type TEXT NOT NULL CHECK (target_type IN ('plan', 'feature', 'free_tier', 'pricing')),
    target_id TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    performed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    performed_by_email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_plan_audit_logs_created ON public.plan_audit_logs (created_at DESC);

ALTER TABLE public.plan_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view plan audit logs" ON public.plan_audit_logs;
CREATE POLICY "Admins can view plan audit logs"
    ON public.plan_audit_logs
    FOR SELECT
    TO authenticated
    USING (
      EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND (role = 'admin' OR staff_role = 'admin' OR role = 'superadmin')
      )
    );

DROP POLICY IF EXISTS "Admins can insert plan audit logs" ON public.plan_audit_logs;
CREATE POLICY "Admins can insert plan audit logs"
    ON public.plan_audit_logs
    FOR INSERT
    TO authenticated
    WITH CHECK (
      EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND (role = 'admin' OR staff_role = 'admin' OR role = 'superadmin')
      )
    );

-- ----------------------------------------------------------------------------
-- 4. ATOMIC USAGE TRACKING & ACCESS CHECK RPCs
-- ----------------------------------------------------------------------------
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
    v_is_vip BOOLEAN := false;
    v_vip_expiry TIMESTAMPTZ;
    v_feature public.feature_access%ROWTYPE;
    v_used_today INTEGER := 0;
    v_used_month INTEGER := 0;
    v_today DATE := CURRENT_DATE;
    v_first_of_month DATE := date_trunc('month', CURRENT_DATE)::DATE;
BEGIN
    -- 1. Fetch feature definition
    SELECT * INTO v_feature FROM public.feature_access WHERE feature_key = p_feature_key;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('allowed', true, 'reason', 'unknown_feature_default_allow');
    END IF;

    IF NOT v_feature.is_enabled THEN
        RETURN jsonb_build_object(
            'allowed', false, 
            'reason', 'feature_disabled_globally', 
            'message', 'यह सुविधा वर्तमान में व्यवस्थापक द्वारा अस्थायी रूप से बंद है।'
        );
    END IF;

    -- 2. Check user's VIP status
    IF v_uid IS NOT NULL THEN
        SELECT is_premium, COALESCE(premium_until, vip_expiry)
          INTO v_is_vip, v_vip_expiry
          FROM public.profiles
         WHERE id = v_uid;

        IF COALESCE(v_is_vip, false) AND (v_vip_expiry IS NULL OR v_vip_expiry > now()) THEN
            -- Active VIP user: full access unless feature is globally disabled
            RETURN jsonb_build_object(
                'allowed', true,
                'is_premium', true,
                'reason', 'premium_entitlement'
            );
        END IF;
    END IF;

    -- 3. If feature is marked premium only
    IF v_feature.access_level = 'premium' AND COALESCE(v_feature.daily_limit, 0) = 0 THEN
        RETURN jsonb_build_object(
            'allowed', false,
            'is_premium', false,
            'reason', 'premium_only',
            'upgrade_required', true,
            'message', COALESCE(v_feature.custom_lock_message, 'यह सुविधा VIP सदस्यों के लिए आरक्षित है।')
        );
    END IF;

    -- 4. Check usage limits if user is signed in
    IF v_uid IS NOT NULL THEN
        SELECT COALESCE(SUM(usage_count), 0) INTO v_used_today
          FROM public.feature_usage
         WHERE user_id = v_uid 
           AND feature_key = p_feature_key 
           AND usage_date = v_today;

        IF v_feature.daily_limit IS NOT NULL AND v_feature.daily_limit > 0 THEN
            IF v_used_today >= v_feature.daily_limit THEN
                RETURN jsonb_build_object(
                    'allowed', false,
                    'reason', 'daily_limit_exceeded',
                    'limit', v_feature.daily_limit,
                    'used', v_used_today,
                    'remaining', 0,
                    'upgrade_required', true,
                    'message', COALESCE(v_feature.custom_lock_message, 'आज की मुफ़्त दैनिक सीमा समाप्त हो गई है।')
                );
            END IF;
        END IF;

        IF v_feature.monthly_limit IS NOT NULL AND v_feature.monthly_limit > 0 THEN
            SELECT COALESCE(SUM(usage_count), 0) INTO v_used_month
              FROM public.feature_usage
             WHERE user_id = v_uid 
               AND feature_key = p_feature_key 
               AND usage_date >= v_first_of_month;

            IF v_used_month >= v_feature.monthly_limit THEN
                RETURN jsonb_build_object(
                    'allowed', false,
                    'reason', 'monthly_limit_exceeded',
                    'limit', v_feature.monthly_limit,
                    'used', v_used_month,
                    'remaining', 0,
                    'upgrade_required', true,
                    'message', COALESCE(v_feature.custom_lock_message, 'इस महीने की मुफ़्त सीमा समाप्त हो गई है।')
                );
            END IF;
        END IF;
    END IF;

    -- Feature is allowed under free tier
    RETURN jsonb_build_object(
        'allowed', true,
        'is_premium', false,
        'reason', 'free_tier_available',
        'daily_limit', v_feature.daily_limit,
        'used_today', v_used_today,
        'remaining_today', CASE WHEN v_feature.daily_limit IS NOT NULL THEN GREATEST(0, v_feature.daily_limit - v_used_today) ELSE NULL END
    );
END;
$$;

-- Atomic usage tracker
CREATE OR REPLACE FUNCTION public.increment_feature_usage(
    p_feature_key TEXT,
    p_period TEXT DEFAULT 'daily'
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

-- ----------------------------------------------------------------------------
-- 5. ADMIN MANAGEMENT RPCs (Plan CRUD, Matrix Save, Free Plan Config, Audit)
-- ----------------------------------------------------------------------------

-- Helper: Verify caller is Admin
CREATE OR REPLACE FUNCTION public.is_caller_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND (role = 'admin' OR staff_role = 'admin' OR role = 'superadmin')
    );
END;
$$;

-- 5a. Admin Save Subscription Plan (Insert / Update with Audit Trail & App Settings Sync)
CREATE OR REPLACE FUNCTION public.admin_save_subscription_plan(
    p_plan JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_admin_email TEXT;
    v_plan_id TEXT;
    v_existing public.subscription_plans%ROWTYPE;
    v_action TEXT := 'PLAN_UPDATE';
    v_plans_array JSONB;
BEGIN
    IF NOT public.is_caller_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Caller is not an administrator';
    END IF;

    SELECT email INTO v_admin_email FROM public.profiles WHERE id = v_admin_id;
    v_plan_id := p_plan ->> 'id';

    IF v_plan_id IS NULL OR trim(v_plan_id) = '' THEN
        RAISE EXCEPTION 'Plan ID cannot be empty';
    END IF;

    SELECT * INTO v_existing FROM public.subscription_plans WHERE id = v_plan_id;
    IF NOT FOUND THEN
        v_action := 'PLAN_CREATE';
    END IF;

    -- Upsert Plan
    INSERT INTO public.subscription_plans (
        id, type, name, hindi_name, amount, original_amount,
        duration_days, duration_type, tag, benefits, feature_permissions,
        is_popular, is_autopay, is_active, is_archived, display_order,
        updated_at, updated_by
    )
    VALUES (
        v_plan_id,
        COALESCE(p_plan ->> 'type', 'monthly'),
        COALESCE(p_plan ->> 'name', 'Plan'),
        COALESCE(p_plan ->> 'hindi_name', 'योजना'),
        COALESCE((p_plan ->> 'amount')::numeric, 0),
        COALESCE((p_plan ->> 'original_amount')::numeric, 0),
        COALESCE((p_plan ->> 'duration_days')::integer, 30),
        COALESCE(p_plan ->> 'duration_type', 'days'),
        p_plan ->> 'tag',
        COALESCE(p_plan -> 'benefits', '[]'::jsonb),
        COALESCE(p_plan -> 'feature_permissions', '{}'::jsonb),
        COALESCE((p_plan ->> 'is_popular')::boolean, false),
        COALESCE((p_plan ->> 'is_autopay')::boolean, false),
        COALESCE((p_plan ->> 'is_active')::boolean, true),
        COALESCE((p_plan ->> 'is_archived')::boolean, false),
        COALESCE((p_plan ->> 'display_order')::integer, 0),
        now(),
        v_admin_email
    )
    ON CONFLICT (id) DO UPDATE SET
        type = EXCLUDED.type,
        name = EXCLUDED.name,
        hindi_name = EXCLUDED.hindi_name,
        amount = EXCLUDED.amount,
        original_amount = EXCLUDED.original_amount,
        duration_days = EXCLUDED.duration_days,
        duration_type = EXCLUDED.duration_type,
        tag = EXCLUDED.tag,
        benefits = EXCLUDED.benefits,
        feature_permissions = EXCLUDED.feature_permissions,
        is_popular = EXCLUDED.is_popular,
        is_autopay = EXCLUDED.is_autopay,
        is_active = EXCLUDED.is_active,
        is_archived = EXCLUDED.is_archived,
        display_order = EXCLUDED.display_order,
        updated_at = now(),
        updated_by = v_admin_email;

    -- Audit Log
    INSERT INTO public.plan_audit_logs (
        action, target_type, target_id, details, performed_by, performed_by_email
    )
    VALUES (
        v_action, 'plan', v_plan_id, p_plan, v_admin_id, v_admin_email
    );

    -- Keep app_settings.premium_plans_config synchronized for backwards compatibility with Edge Functions
    SELECT jsonb_agg(
        jsonb_build_object(
            'id', id,
            'name', name,
            'hindiName', hindi_name,
            'amount', amount,
            'originalAmount', original_amount,
            'duration', CASE WHEN duration_type = 'lifetime' THEN 'आजीवन' ELSE duration_days || ' दिन' END,
            'durationDays', duration_days,
            'tag', tag,
            'isPopular', is_popular,
            'isAutoPay', is_autopay,
            'enabled', (is_active AND NOT is_archived),
            'features', benefits
        ) ORDER BY display_order ASC
    ) INTO v_plans_array
    FROM public.subscription_plans
    WHERE is_archived = false AND type != 'free';

    IF v_plans_array IS NOT NULL THEN
        INSERT INTO public.app_settings (key, value, description, updated_by)
        VALUES ('premium_plans_config', v_plans_array, 'Synchronized premium plans config', v_admin_email)
        ON CONFLICT (key) DO UPDATE
        SET value = v_plans_array, updated_at = now(), updated_by = v_admin_email;
    END IF;

    RETURN jsonb_build_object('success', true, 'plan_id', v_plan_id, 'action', v_action);
END;
$$;

-- 5b. Admin Archive Plan
CREATE OR REPLACE FUNCTION public.admin_archive_subscription_plan(
    p_plan_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_admin_email TEXT;
BEGIN
    IF NOT public.is_caller_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Caller is not an administrator';
    END IF;

    SELECT email INTO v_admin_email FROM public.profiles WHERE id = v_admin_id;

    UPDATE public.subscription_plans
       SET is_archived = true,
           is_active = false,
           updated_at = now(),
           updated_by = v_admin_email
     WHERE id = p_plan_id;

    INSERT INTO public.plan_audit_logs (
        action, target_type, target_id, details, performed_by, performed_by_email
    )
    VALUES (
        'PLAN_ARCHIVE', 'plan', p_plan_id, jsonb_build_object('archived', true), v_admin_id, v_admin_email
    );

    RETURN jsonb_build_object('success', true, 'plan_id', p_plan_id);
END;
$$;

-- 5c. Admin Save Feature Matrix (Bulk or Single)
CREATE OR REPLACE FUNCTION public.admin_save_feature_matrix(
    p_features JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_admin_email TEXT;
    v_elem JSONB;
BEGIN
    IF NOT public.is_caller_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Caller is not an administrator';
    END IF;

    SELECT email INTO v_admin_email FROM public.profiles WHERE id = v_admin_id;

    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_features)
    LOOP
        INSERT INTO public.feature_access (
            feature_key, category, title_hi, title_en, access_level,
            daily_limit, monthly_limit, free_daily_limit, upgrade_required,
            custom_lock_message, tier_overrides, is_enabled, sort_order, updated_at
        )
        VALUES (
            v_elem ->> 'feature_key',
            COALESCE(v_elem ->> 'category', 'general'),
            COALESCE(v_elem ->> 'title_hi', 'फ़ीचर'),
            COALESCE(v_elem ->> 'title_en', 'Feature'),
            COALESCE(v_elem ->> 'access_level', 'both'),
            (v_elem ->> 'daily_limit')::integer,
            (v_elem ->> 'monthly_limit')::integer,
            (v_elem ->> 'daily_limit')::integer,
            COALESCE((v_elem ->> 'upgrade_required')::boolean, true),
            v_elem ->> 'custom_lock_message',
            COALESCE(v_elem -> 'tier_overrides', '{}'::jsonb),
            COALESCE((v_elem ->> 'is_enabled')::boolean, true),
            COALESCE((v_elem ->> 'sort_order')::integer, 0),
            now()
        )
        ON CONFLICT (feature_key) DO UPDATE SET
            category = EXCLUDED.category,
            title_hi = EXCLUDED.title_hi,
            title_en = EXCLUDED.title_en,
            access_level = EXCLUDED.access_level,
            daily_limit = EXCLUDED.daily_limit,
            monthly_limit = EXCLUDED.monthly_limit,
            free_daily_limit = EXCLUDED.daily_limit,
            upgrade_required = EXCLUDED.upgrade_required,
            custom_lock_message = EXCLUDED.custom_lock_message,
            tier_overrides = EXCLUDED.tier_overrides,
            is_enabled = EXCLUDED.is_enabled,
            sort_order = EXCLUDED.sort_order,
            updated_at = now();
    END LOOP;

    INSERT INTO public.plan_audit_logs (
        action, target_type, target_id, details, performed_by, performed_by_email
    )
    VALUES (
        'FEATURE_MATRIX_UPDATE', 'feature', 'matrix', p_features, v_admin_id, v_admin_email
    );

    RETURN jsonb_build_object('success', true, 'updated_count', jsonb_array_length(p_features));
END;
$$;

-- 5d. Admin Extend User Subscription
CREATE OR REPLACE FUNCTION public.admin_extend_user_subscription(
    p_target_user_id UUID,
    p_additional_days INTEGER,
    p_notes TEXT DEFAULT 'Admin manual extension'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_admin_email TEXT;
    v_current_expiry TIMESTAMPTZ;
    v_new_expiry TIMESTAMPTZ;
BEGIN
    IF NOT public.is_caller_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Caller is not an administrator';
    END IF;

    SELECT email INTO v_admin_email FROM public.profiles WHERE id = v_admin_id;

    SELECT COALESCE(premium_until, vip_expiry, now())
      INTO v_current_expiry
      FROM public.profiles
     WHERE id = p_target_user_id;

    IF v_current_expiry < now() THEN
        v_new_expiry := now() + make_interval(days => p_additional_days);
    ELSE
        v_new_expiry := v_current_expiry + make_interval(days => p_additional_days);
    END IF;

    UPDATE public.profiles
       SET is_premium = true,
           premium_until = v_new_expiry,
           vip_expiry = v_new_expiry,
           updated_at = now()
     WHERE id = p_target_user_id;

    UPDATE public.user_subscriptions
       SET expires_at = v_new_expiry,
           updated_at = now()
     WHERE user_id = p_target_user_id
       AND status = 'active';

    INSERT INTO public.subscription_audit_logs (
        target_user_id, action, duration_days, performed_by, performed_by_email, notes
    )
    VALUES (
        p_target_user_id, 'EXTEND', p_additional_days, v_admin_id, v_admin_email, p_notes
    );

    RETURN jsonb_build_object('success', true, 'user_id', p_target_user_id, 'new_expiry', v_new_expiry);
END;
$$;

-- 5e. Admin Refund User Subscription
CREATE OR REPLACE FUNCTION public.admin_refund_user_subscription(
    p_target_user_id UUID,
    p_order_id TEXT,
    p_notes TEXT DEFAULT 'Admin refund'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_admin_email TEXT;
BEGIN
    IF NOT public.is_caller_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Caller is not an administrator';
    END IF;

    SELECT email INTO v_admin_email FROM public.profiles WHERE id = v_admin_id;

    -- Update order status
    UPDATE public.orders
       SET status = 'REFUNDED',
           admin_notes = COALESCE(admin_notes || E'\n', '') || '[Refund] ' || p_notes,
           updated_at = now()
     WHERE order_id = p_order_id;

    -- Cancel subscription
    UPDATE public.user_subscriptions
       SET status = 'refunded',
           expires_at = now(),
           updated_at = now()
     WHERE user_id = p_target_user_id
       AND order_id = p_order_id;

    -- Downgrade user profile back to Free Plan
    UPDATE public.profiles
       SET is_premium = false,
           premium_plan = 'free',
           premium_plan_id = 'free',
           premium_until = now(),
           vip_expiry = now(),
           updated_at = now()
     WHERE id = p_target_user_id;

    INSERT INTO public.subscription_audit_logs (
        target_user_id, action, performed_by, performed_by_email, notes
    )
    VALUES (
        p_target_user_id, 'REVOKE', v_admin_id, v_admin_email, '[Refund Processed] ' || p_notes
    );

    RETURN jsonb_build_object('success', true, 'user_id', p_target_user_id, 'order_id', p_order_id);
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. REALTIME PUBLICATION
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.subscription_plans;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.plan_audit_logs;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END;
END $$;

NOTIFY pgrst, 'reload schema';
