-- ============================================================================
-- DISHA PYQ — CRITICAL FREE PLAN FEATURE ACCESS & QUOTA ENFORCEMENT REPAIR
-- Migration: 20261201_free_plan_enforcement_repair.sql
-- Fixes:
--   1. Syncs Free Plan config (app_settings.free_plan_config) into feature_access
--      with versioning, draft vs published states, and rollback history.
--   2. Repairs check_feature_access() to fail closed, check expiry, and honor
--      free_plan_config.accessibleFeatures & numeric/unlimited limits.
--   3. Adds atomic consume_feature_quota() with FOR UPDATE locking & idempotency.
--   4. Hardens RLS on feature_usage, bookmarks, and premium content.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. FREE PLAN CONFIGURATION VERSIONS & QUOTA IDEMPOTENCY LEDGER
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.free_plan_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived', 'rolled_back')),
  config_payload JSONB NOT NULL,
  release_notes TEXT DEFAULT '',
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_email TEXT,
  published_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  published_by_email TEXT,
  published_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_free_plan_versions_num ON public.free_plan_versions (version_number DESC);
CREATE INDEX IF NOT EXISTS idx_free_plan_versions_status ON public.free_plan_versions (status, created_at DESC);

ALTER TABLE public.free_plan_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage free_plan_versions" ON public.free_plan_versions;
CREATE POLICY "Admins manage free_plan_versions"
  ON public.free_plan_versions FOR ALL TO authenticated
  USING (public.is_admin() OR public.is_super_admin())
  WITH CHECK (public.is_admin() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.quota_consumption_idempotency (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  feature_key TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 1,
  response_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_feature_idempotency UNIQUE (user_id, feature_key, idempotency_key)
);

ALTER TABLE public.quota_consumption_idempotency ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own quota idempotency" ON public.quota_consumption_idempotency;
CREATE POLICY "Users read own quota idempotency"
  ON public.quota_consumption_idempotency FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- Idempotency columns on attempt tables to prevent duplicate submission abuse
ALTER TABLE public.quiz_attempts ADD COLUMN IF NOT EXISTS idempotency_key TEXT DEFAULT NULL;
ALTER TABLE public.attempts ADD COLUMN IF NOT EXISTS idempotency_key TEXT DEFAULT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_quiz_attempts_user_idem
  ON public.quiz_attempts (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_attempts_user_idem
  ON public.attempts (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Ensure default free_plan_config row exists in app_settings
INSERT INTO public.app_settings (key, value, description, updated_by)
VALUES (
  'free_plan_config',
  jsonb_build_object(
    'id', 'free',
    'name', 'Free Student Pass',
    'hindiName', 'मुफ़्त छात्र पास',
    'configVersion', 1,
    'status', 'published',
    'questionLimitDaily', 30,
    'questionLimitMonthly', 600,
    'mockTestLimitDaily', 1,
    'mockTestLimitMonthly', 5,
    'bookmarksMax', 50,
    'testHistoryRetentionDays', 14,
    'accessibleFeatures', jsonb_build_array(
      'pyq_practice', 'mcq_practice', 'topic_tests', 'mock_tests',
      'custom_test', 'omr_scanner', 'revision_tracker', 'leaderboard',
      'live_battle', 'test_history', 'performance_analytics'
    ),
    'featureLimits', jsonb_build_object(
      'pyq_practice', jsonb_build_object('daily', 30, 'monthly', 600),
      'mcq_practice', jsonb_build_object('daily', 40, 'monthly', 800),
      'topic_tests', jsonb_build_object('daily', 2, 'monthly', 20),
      'mock_tests', jsonb_build_object('daily', 1, 'monthly', 5),
      'live_battle', jsonb_build_object('daily', 2, 'monthly', 20),
      'custom_test', jsonb_build_object('daily', 3, 'monthly', 30),
      'omr_scanner', jsonb_build_object('daily', 5, 'monthly', 50),
      'bookmarks', jsonb_build_object('daily', 50, 'monthly', 500),
      'test_history', jsonb_build_object('daily', 10, 'monthly', 100),
      'revision_tracker', jsonb_build_object('unlimited', true),
      'leaderboard', jsonb_build_object('unlimited', true),
      'performance_analytics', jsonb_build_object('unlimited', true)
    ),
    'lastPublishedAt', now()
  ),
  'Authoritative configuration for Free Plan limits and access',
  'migration'
)
ON CONFLICT (key) DO NOTHING;

-- Seed Version 1 of free_plan_versions if empty
INSERT INTO public.free_plan_versions (
  version_number, status, config_payload, release_notes, created_by_email, published_by_email, published_at
)
SELECT
  1, 'published', s.value, 'Initial published Free Plan configuration baseline', 'migration', 'migration', now()
FROM public.app_settings s
WHERE s.key = 'free_plan_config'
  AND NOT EXISTS (SELECT 1 FROM public.free_plan_versions);

-- ----------------------------------------------------------------------------
-- 2. HARDEN RLS ON FEATURE_USAGE, BOOKMARKS & PREMIUM CONTENT
-- ----------------------------------------------------------------------------

-- 2a. Students may NEVER insert/update/delete feature_usage directly via REST.
--     Only SECURITY DEFINER RPCs (consume_feature_quota / increment_feature_usage) write to it.
DROP POLICY IF EXISTS "Users can increment own feature usage" ON public.feature_usage;
DROP POLICY IF EXISTS "Users can manage own feature usage" ON public.feature_usage;
DROP POLICY IF EXISTS "Admins can read all feature usage" ON public.feature_usage;
CREATE POLICY "Admins can read all feature usage"
  ON public.feature_usage FOR SELECT TO authenticated
  USING (public.is_admin() OR auth.uid() = user_id);

-- 2b. Helper: check whether caller has active non-expired Premium entitlement
CREATE OR REPLACE FUNCTION public.is_caller_active_premium()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT (is_premium = true AND (COALESCE(premium_until, vip_expiry) IS NULL OR COALESCE(premium_until, vip_expiry) > now()))
    FROM public.profiles
    WHERE id = auth.uid()
  ), false);
$$;

-- 2c. Hardened Bookmark Cap Trigger (protects direct SQL/REST inserts too, preserves existing bookmarks!)
CREATE OR REPLACE FUNCTION public.enforce_bookmark_entitlement_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_vip BOOLEAN := false;
  v_free_cfg JSONB;
  v_accessible JSONB;
  v_bookmarks_unlimited BOOLEAN := false;
  v_max_bookmarks INTEGER := 50;
  v_current_count INTEGER := 0;
  v_feature_enabled BOOLEAN := true;
BEGIN
  -- Service role / migrations / admins exempt
  IF v_jwt_role = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(is_enabled, true) INTO v_feature_enabled
    FROM public.feature_access WHERE feature_key = 'bookmarks';

  IF NOT v_feature_enabled THEN
    RAISE EXCEPTION 'BOOKMARK_DENIED: Bookmarks feature is globally disabled.';
  END IF;

  SELECT COALESCE((is_premium = true AND (COALESCE(premium_until, vip_expiry) IS NULL OR COALESCE(premium_until, vip_expiry) > now())), false)
    INTO v_is_vip
    FROM public.profiles WHERE id = NEW.user_id;

  IF v_is_vip THEN
    RETURN NEW;
  END IF;

  -- Free user check against authoritative free_plan_config
  SELECT value INTO v_free_cfg FROM public.app_settings WHERE key = 'free_plan_config' LIMIT 1;
  IF v_free_cfg IS NULL THEN
    RAISE EXCEPTION 'BOOKMARK_DENIED: Free plan configuration unavailable.';
  END IF;

  v_accessible := COALESCE(v_free_cfg -> 'accessibleFeatures', '[]'::jsonb);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_accessible) elem WHERE elem = 'bookmarks') THEN
    RAISE EXCEPTION 'BOOKMARK_DENIED: Bookmarks require a Premium VIP Pass on this plan.';
  END IF;

  v_bookmarks_unlimited := COALESCE((v_free_cfg -> 'featureLimits' -> 'bookmarks' ->> 'unlimited')::boolean, false);
  IF v_bookmarks_unlimited OR (v_free_cfg ->> 'bookmarksMax') IS NULL THEN
    RETURN NEW;
  END IF;

  v_max_bookmarks := GREATEST(0, COALESCE((v_free_cfg ->> 'bookmarksMax')::integer, 50));

  -- Allow idempotent update of already-bookmarked question, otherwise check count < cap
  IF EXISTS (SELECT 1 FROM public.bookmarks WHERE user_id = NEW.user_id AND question_id = NEW.question_id) THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_current_count FROM public.bookmarks WHERE user_id = NEW.user_id;
  IF v_current_count >= v_max_bookmarks THEN
    RAISE EXCEPTION 'BOOKMARK_CAP_REACHED: Free tier bookmark limit (% / %) reached. Existing bookmarks are preserved.', v_current_count, v_max_bookmarks;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_bookmark_cap ON public.bookmarks;
CREATE TRIGGER trg_enforce_bookmark_cap
  BEFORE INSERT ON public.bookmarks
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_bookmark_entitlement_on_insert();

-- 2d. Paid Curriculum Gating: enforce is_premium = true content requires active VIP or Admin
DROP POLICY IF EXISTS "Public Read Questions" ON public.questions;
CREATE POLICY "Public Read Questions" ON public.questions
  FOR SELECT USING (
    (
      deleted_at IS NULL
      AND COALESCE(approval_status, 'published') = 'published'
      AND COALESCE(verified, true) = true
      AND (
        COALESCE(is_premium, false) = false
        OR public.is_caller_active_premium()
      )
    )
    OR public.is_staff()
  );

-- ----------------------------------------------------------------------------
-- 3. CENTRALIZED FREE PLAN PUBLISH, SYNC & ROLLBACK RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_save_and_publish_free_plan(
  p_config JSONB,
  p_publish BOOLEAN DEFAULT true,
  p_release_notes TEXT DEFAULT 'Admin Free Plan configuration update'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_admin_email TEXT;
  v_next_ver INTEGER;
  v_stamped JSONB;
  v_accessible JSONB := COALESCE(p_config -> 'accessibleFeatures', '[]'::jsonb);
  v_limits JSONB := COALESCE(p_config -> 'featureLimits', '{}'::jsonb);
  v_key TEXT;
  v_is_checked BOOLEAN;
  v_is_unlimited BOOLEAN;
  v_daily INTEGER;
  v_monthly INTEGER;
  v_known_keys TEXT[] := ARRAY[
    'pyq_practice', 'mcq_practice', 'topic_tests', 'chapter_tests', 'subject_tests',
    'mock_tests', 'full_length_tests', 'mistake_bank', 'bookmarks', 'revision_tracker',
    'test_history', 'performance_analytics', 'leaderboard', 'live_battle',
    'custom_test', 'omr_scanner', 'pyq_solutions', 'state_merit_rank',
    'pdf_export', 'ad_free', 'ai_tutor', 'daily_challenge', 'combined_practice_test'
  ];
BEGIN
  IF NOT public.is_caller_admin() AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only Admins may modify Free Plan configuration';
  END IF;

  SELECT COALESCE(email, 'admin') INTO v_admin_email FROM public.profiles WHERE id = v_admin_id;

  SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_next_ver FROM public.free_plan_versions;

  v_stamped := p_config || jsonb_build_object(
    'id', 'free',
    'configVersion', v_next_ver,
    'status', CASE WHEN p_publish THEN 'published' ELSE 'draft' END,
    'updatedAt', now(),
    'updatedBy', v_admin_email,
    'lastPublishedAt', CASE WHEN p_publish THEN to_jsonb(now()) ELSE (p_config -> 'lastPublishedAt') END
  );

  IF p_publish THEN
    UPDATE public.free_plan_versions SET status = 'archived' WHERE status = 'published';

    INSERT INTO public.app_settings (key, value, description, updated_at, updated_by)
    VALUES (
      'free_plan_config',
      v_stamped,
      COALESCE(p_release_notes, 'Published Free Plan v' || v_next_ver),
      now(),
      v_admin_email
    )
    ON CONFLICT (key) DO UPDATE SET
      value = EXCLUDED.value,
      description = EXCLUDED.description,
      updated_at = now(),
      updated_by = v_admin_email;

    -- Synchronize every checklist feature row in public.feature_access atomically
    FOREACH v_key IN ARRAY v_known_keys
    LOOP
      v_is_checked := EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(v_accessible) e WHERE e = v_key
      );
      v_is_unlimited := COALESCE((v_limits -> v_key ->> 'unlimited')::boolean, false);

      IF NOT v_is_checked THEN
        UPDATE public.feature_access
           SET access_level = 'premium',
               daily_limit = 0,
               free_daily_limit = 0,
               monthly_limit = 0,
               upgrade_required = true,
               updated_at = now()
         WHERE feature_key = v_key;
      ELSE
        IF v_is_unlimited THEN
          v_daily := NULL;
          v_monthly := NULL;
        ELSE
          v_daily := COALESCE((v_limits -> v_key ->> 'daily')::integer,
            CASE
              WHEN v_key IN ('pyq_practice', 'mcq_practice') THEN (p_config ->> 'questionLimitDaily')::integer
              WHEN v_key IN ('mock_tests', 'full_length_tests') THEN (p_config ->> 'mockTestLimitDaily')::integer
              WHEN v_key = 'bookmarks' THEN (p_config ->> 'bookmarksMax')::integer
              WHEN v_key = 'test_history' THEN (p_config ->> 'testHistoryRetentionDays')::integer
              ELSE NULL
            END
          );
          v_monthly := COALESCE((v_limits -> v_key ->> 'monthly')::integer,
            CASE
              WHEN v_key IN ('pyq_practice', 'mcq_practice') THEN (p_config ->> 'questionLimitMonthly')::integer
              WHEN v_key IN ('mock_tests', 'full_length_tests') THEN (p_config ->> 'mockTestLimitMonthly')::integer
              ELSE NULL
            END
          );
        END IF;

        UPDATE public.feature_access
           SET access_level = CASE WHEN v_daily IS NULL AND v_monthly IS NULL THEN 'free' ELSE 'both' END,
               daily_limit = v_daily,
               free_daily_limit = v_daily,
               monthly_limit = v_monthly,
               upgrade_required = false,
               updated_at = now()
         WHERE feature_key = v_key;
      END IF;
    END LOOP;
  ELSE
    INSERT INTO public.app_settings (key, value, description, updated_at, updated_by)
    VALUES ('free_plan_config_draft', v_stamped, 'Draft Free Plan v' || v_next_ver, now(), v_admin_email)
    ON CONFLICT (key) DO UPDATE SET
      value = EXCLUDED.value,
      updated_at = now(),
      updated_by = v_admin_email;
  END IF;

  INSERT INTO public.free_plan_versions (
    version_number, status, config_payload, release_notes,
    created_by, created_by_email, published_by, published_by_email, published_at
  )
  VALUES (
    v_next_ver,
    CASE WHEN p_publish THEN 'published' ELSE 'draft' END,
    v_stamped,
    COALESCE(p_release_notes, 'Free Plan v' || v_next_ver),
    v_admin_id,
    v_admin_email,
    CASE WHEN p_publish THEN v_admin_id ELSE NULL END,
    CASE WHEN p_publish THEN v_admin_email ELSE NULL END,
    CASE WHEN p_publish THEN now() ELSE NULL END
  );

  INSERT INTO public.plan_audit_logs (
    action, target_type, target_id, details, performed_by, performed_by_email
  )
  VALUES (
    'FREE_PLAN_UPDATE',
    'free_tier',
    'free',
    jsonb_build_object('version', v_next_ver, 'published', p_publish, 'notes', p_release_notes, 'enabled_count', jsonb_array_length(v_accessible)),
    v_admin_id,
    v_admin_email
  );

  RETURN jsonb_build_object('success', true, 'version', v_next_ver, 'published', p_publish, 'config', v_stamped);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_rollback_free_plan(
  p_version_id UUID,
  p_reason TEXT DEFAULT 'Admin rollback'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target public.free_plan_versions%ROWTYPE;
BEGIN
  IF NOT public.is_caller_admin() AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only Admins may rollback Free Plan';
  END IF;

  SELECT * INTO v_target FROM public.free_plan_versions WHERE id = p_version_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Free Plan version not found';
  END IF;

  UPDATE public.free_plan_versions SET status = 'rolled_back' WHERE status = 'published';

  RETURN public.admin_save_and_publish_free_plan(
    v_target.config_payload,
    true,
    'Rollback to v' || v_target.version_number || ': ' || COALESCE(p_reason, 'Admin rollback')
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. AUTHORITATIVE FAIL-CLOSED ENTITLEMENT CHECK + ATOMIC QUOTA CONSUMPTION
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
  -- 1. FAIL-CLOSED for unknown/invalid feature keys!
  SELECT * INTO v_feature FROM public.feature_access WHERE feature_key = p_feature_key;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'unknown_feature_denied',
      'upgrade_required', true,
      'message', 'अज्ञात या अप्रमाणित फ़ीचर एक्सेस अवरुद्ध है।'
    );
  END IF;

  -- 2. Global disable applies even to Premium members!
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

    SELECT is_premium, COALESCE(premium_until, vip_expiry)
      INTO v_is_vip, v_vip_expiry
      FROM public.profiles
     WHERE id = v_uid;

    -- Expired Premium automatically falls back to Free Plan
    IF COALESCE(v_is_vip, false) AND (v_vip_expiry IS NULL OR v_vip_expiry > now()) THEN
      RETURN jsonb_build_object(
        'allowed', true,
        'is_premium', true,
        'reason', 'premium_entitlement'
      );
    END IF;
  END IF;

  -- 4. Evaluate Authoritative Free Plan Configuration (app_settings.free_plan_config)
  SELECT value INTO v_free_cfg FROM public.app_settings WHERE key = 'free_plan_config' LIMIT 1;
  IF v_free_cfg IS NULL THEN
    -- Fail closed if authoritative free configuration missing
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

  -- 5. Resolve Effective Free Limits (respecting Unlimited flag cleanly!)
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
  END IF;

  -- Special handling for bookmark count cap
  IF p_feature_key = 'bookmarks' AND v_uid IS NOT NULL AND NOT v_is_unlimited AND v_daily_limit IS NOT NULL THEN
    SELECT COUNT(*)::integer INTO v_used_today FROM public.bookmarks WHERE user_id = v_uid;
    IF v_used_today >= v_daily_limit THEN
      RETURN jsonb_build_object(
        'allowed', false,
        'is_premium', false,
        'reason', 'bookmark_limit_exceeded',
        'limit', v_daily_limit,
        'used', v_used_today,
        'remaining', 0,
        'upgrade_required', true,
        'message', 'मुफ़्त बुकमार्क सीमा (' || v_used_today || '/' || v_daily_limit || ') पूर्ण। पुराने बुकमार्क सुरक्षित हैं।'
      );
    END IF;
    RETURN jsonb_build_object(
      'allowed', true,
      'is_premium', false,
      'reason', 'free_tier_available',
      'daily_limit', v_daily_limit,
      'used_today', v_used_today,
      'remaining_today', GREATEST(0, v_daily_limit - v_used_today)
    );
  END IF;

  -- 6. Daily & Monthly usage cap check (for authenticated student)
  IF v_uid IS NOT NULL THEN
    SELECT COALESCE(SUM(usage_count), 0)::integer INTO v_used_today
      FROM public.feature_usage
     WHERE user_id = v_uid AND feature_key = p_feature_key AND usage_date = v_today;

    IF NOT v_is_unlimited AND v_daily_limit IS NOT NULL AND v_used_today >= v_daily_limit THEN
      RETURN jsonb_build_object(
        'allowed', false,
        'is_premium', false,
        'reason', 'daily_limit_exceeded',
        'limit', v_daily_limit,
        'used', v_used_today,
        'remaining', 0,
        'reset_at', v_next_daily_reset,
        'upgrade_required', true,
        'message', COALESCE(v_feature.custom_lock_message, 'दैनिक सीमा पूर्ण हो चुकी है।')
      );
    END IF;

    SELECT COALESCE(SUM(usage_count), 0)::integer INTO v_used_month
      FROM public.feature_usage
     WHERE user_id = v_uid AND feature_key = p_feature_key AND usage_date >= v_first_of_month;

    IF NOT v_is_unlimited AND v_monthly_limit IS NOT NULL AND v_used_month >= v_monthly_limit THEN
      RETURN jsonb_build_object(
        'allowed', false,
        'is_premium', false,
        'reason', 'monthly_limit_exceeded',
        'limit', v_monthly_limit,
        'used', v_used_month,
        'remaining', 0,
        'reset_at', v_next_monthly_reset,
        'upgrade_required', true,
        'message', COALESCE(v_feature.custom_lock_message, 'मासिक सीमा पूर्ण हो चुकी है।')
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'is_premium', false,
    'is_unlimited', v_is_unlimited,
    'reason', CASE WHEN v_is_unlimited THEN 'free_unlimited' ELSE 'free_tier_available' END,
    'daily_limit', v_daily_limit,
    'monthly_limit', v_monthly_limit,
    'used_today', v_used_today,
    'used_month', v_used_month,
    'remaining_today', CASE WHEN v_is_unlimited OR v_daily_limit IS NULL THEN NULL ELSE GREATEST(0, v_daily_limit - v_used_today) END,
    'remaining_month', CASE WHEN v_is_unlimited OR v_monthly_limit IS NULL THEN NULL ELSE GREATEST(0, v_monthly_limit - v_used_month) END,
    'reset_daily_at', v_next_daily_reset,
    'reset_monthly_at', v_next_monthly_reset
  );
END;
$$;

-- Atomic quota consumption with row locking & idempotency (prevents concurrent bypass)
CREATE OR REPLACE FUNCTION public.consume_feature_quota(
  p_feature_key TEXT,
  p_amount INTEGER DEFAULT 1,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_today DATE := (now() AT TIME ZONE 'Asia/Kolkata')::DATE;
  v_check JSONB;
  v_existing JSONB;
  v_new_count INTEGER;
  v_amount INTEGER := LEAST(GREATEST(COALESCE(p_amount, 1), 1), 500);
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'authentication_required', 'message', 'कृपया पहले लॉगिन करें।');
  END IF;

  -- Lock caller's profile row to serialize concurrent quota checks for the same student
  PERFORM 1 FROM public.profiles WHERE id = v_uid FOR UPDATE;

  IF p_idempotency_key IS NOT NULL AND trim(p_idempotency_key) <> '' THEN
    SELECT response_payload INTO v_existing
      FROM public.quota_consumption_idempotency
     WHERE user_id = v_uid AND feature_key = p_feature_key AND idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_existing || jsonb_build_object('idempotent_replay', true);
    END IF;
  END IF;

  v_check := public.check_feature_access(p_feature_key);
  IF NOT COALESCE((v_check ->> 'allowed')::boolean, false) THEN
    RETURN v_check;
  END IF;

  -- Verify requested amount won't exceed remaining limit unless unlimited or premium
  IF NOT COALESCE((v_check ->> 'is_premium')::boolean, false)
     AND NOT COALESCE((v_check ->> 'is_unlimited')::boolean, false) THEN
    IF (v_check ->> 'daily_limit') IS NOT NULL
       AND (COALESCE((v_check ->> 'used_today')::integer, 0) + v_amount) > (v_check ->> 'daily_limit')::integer THEN
      RETURN jsonb_build_object(
        'allowed', false,
        'reason', 'daily_limit_exceeded',
        'limit', (v_check ->> 'daily_limit')::integer,
        'used', COALESCE((v_check ->> 'used_today')::integer, 0),
        'remaining', GREATEST(0, (v_check ->> 'daily_limit')::integer - COALESCE((v_check ->> 'used_today')::integer, 0)),
        'reset_at', v_check -> 'reset_daily_at',
        'upgrade_required', true,
        'message', 'दैनिक सीमा पूर्ण हो चुकी है।'
      );
    END IF;
    IF (v_check ->> 'monthly_limit') IS NOT NULL
       AND (COALESCE((v_check ->> 'used_month')::integer, 0) + v_amount) > (v_check ->> 'monthly_limit')::integer THEN
      RETURN jsonb_build_object(
        'allowed', false,
        'reason', 'monthly_limit_exceeded',
        'limit', (v_check ->> 'monthly_limit')::integer,
        'used', COALESCE((v_check ->> 'used_month')::integer, 0),
        'remaining', GREATEST(0, (v_check ->> 'monthly_limit')::integer - COALESCE((v_check ->> 'used_month')::integer, 0)),
        'reset_at', v_check -> 'reset_monthly_at',
        'upgrade_required', true,
        'message', 'मासिक सीमा पूर्ण हो चुकी है।'
      );
    END IF;
  END IF;

  INSERT INTO public.feature_usage (user_id, feature_key, usage_date, usage_count, updated_at)
  VALUES (v_uid, p_feature_key, v_today, v_amount, now())
  ON CONFLICT (user_id, feature_key, usage_date)
  DO UPDATE SET usage_count = public.feature_usage.usage_count + v_amount, updated_at = now()
  RETURNING usage_count INTO v_new_count;

  v_check := v_check || jsonb_build_object('consumed', v_amount, 'used_today', v_new_count);

  IF p_idempotency_key IS NOT NULL AND trim(p_idempotency_key) <> '' THEN
    INSERT INTO public.quota_consumption_idempotency (user_id, feature_key, idempotency_key, amount, response_payload)
    VALUES (v_uid, p_feature_key, p_idempotency_key, v_amount, v_check)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN v_check;
END;
$$;

-- Server-side test history retention query (never deletes underlying history rows!)
CREATE OR REPLACE FUNCTION public.get_student_test_history_filtered()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_access JSONB;
  v_free_cfg JSONB;
  v_ret_days INTEGER;
  v_is_vip BOOLEAN := false;
  v_cutoff TIMESTAMPTZ := NULL;
  v_rows JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'authentication_required', 'items', '[]'::jsonb);
  END IF;

  v_access := public.check_feature_access('test_history');
  IF NOT COALESCE((v_access ->> 'allowed')::boolean, false) THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', v_access ->> 'reason',
      'message', v_access ->> 'message',
      'items', '[]'::jsonb
    );
  END IF;

  v_is_vip := COALESCE((v_access ->> 'is_premium')::boolean, false);
  IF NOT v_is_vip THEN
    SELECT value INTO v_free_cfg FROM public.app_settings WHERE key = 'free_plan_config' LIMIT 1;
    IF (v_free_cfg ->> 'testHistoryRetentionDays') IS NOT NULL
       AND NOT COALESCE((v_free_cfg -> 'featureLimits' -> 'test_history' ->> 'unlimited')::boolean, false) THEN
      v_ret_days := GREATEST(1, (v_free_cfg ->> 'testHistoryRetentionDays')::integer);
      v_cutoff := now() - make_interval(days => v_ret_days);
    END IF;
  END IF;

  SELECT COALESCE(jsonb_agg(row_to_json(h)), '[]'::jsonb) INTO v_rows
    FROM (
      SELECT id::text, COALESCE(topic_name, topic_id, 'Practice') AS title,
             COALESCE(subject, 'General') AS subject, total_q, correct_q, score_pct, created_at
      FROM public.quiz_attempts
      WHERE user_id = v_uid
        AND (v_cutoff IS NULL OR created_at >= v_cutoff)
      ORDER BY created_at DESC
      LIMIT 100
    ) h;

  RETURN jsonb_build_object(
    'allowed', true,
    'is_premium', v_is_vip,
    'retention_days', v_ret_days,
    'items', v_rows
  );
END;
$$;

-- Authoritative student entitlement snapshot for client hydration
CREATE OR REPLACE FUNCTION public.get_my_entitlement_snapshot()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_today DATE := (now() AT TIME ZONE 'Asia/Kolkata')::DATE;
  v_first_of_month DATE := date_trunc('month', (now() AT TIME ZONE 'Asia/Kolkata'))::DATE;
  v_is_vip BOOLEAN := false;
  v_vip_expiry TIMESTAMPTZ;
  v_free_cfg JSONB;
  v_usage_today JSONB := '{}'::jsonb;
  v_usage_month JSONB := '{}'::jsonb;
  v_bookmark_count INTEGER := 0;
BEGIN
  SELECT value INTO v_free_cfg FROM public.app_settings WHERE key = 'free_plan_config' LIMIT 1;

  IF v_uid IS NOT NULL THEN
    SELECT COALESCE((is_premium = true AND (COALESCE(premium_until, vip_expiry) IS NULL OR COALESCE(premium_until, vip_expiry) > now())), false),
           COALESCE(premium_until, vip_expiry)
      INTO v_is_vip, v_vip_expiry
      FROM public.profiles WHERE id = v_uid;

    SELECT COALESCE(jsonb_object_agg(feature_key, usage_count), '{}'::jsonb) INTO v_usage_today
      FROM public.feature_usage WHERE user_id = v_uid AND usage_date = v_today;

    SELECT COALESCE(jsonb_object_agg(feature_key, total_cnt), '{}'::jsonb) INTO v_usage_month
      FROM (
        SELECT feature_key, SUM(usage_count)::integer AS total_cnt
          FROM public.feature_usage
         WHERE user_id = v_uid AND usage_date >= v_first_of_month
         GROUP BY feature_key
      ) t;

    SELECT COUNT(*)::integer INTO v_bookmark_count FROM public.bookmarks WHERE user_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'authenticated', v_uid IS NOT NULL,
    'is_premium', v_is_vip,
    'premium_until', v_vip_expiry,
    'config_version', COALESCE((v_free_cfg ->> 'configVersion')::integer, 1),
    'free_plan_config', v_free_cfg,
    'usage_today', v_usage_today,
    'usage_month', v_usage_month,
    'bookmark_count', v_bookmark_count,
    'server_time', now()
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_caller_active_premium() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_and_publish_free_plan(JSONB, BOOLEAN, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_rollback_free_plan(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_feature_access(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.consume_feature_quota(TEXT, INTEGER, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_student_test_history_filtered() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_entitlement_snapshot() TO anon, authenticated, service_role;

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.free_plan_versions;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;

NOTIFY pgrst, 'reload schema';
