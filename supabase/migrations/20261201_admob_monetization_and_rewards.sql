-- ============================================================================
-- DISHA PYQ: Google AdMob Complete Monetization & Reward Management System
-- Migration: 20261201_admob_monetization_and_rewards.sql
-- Description:
--   1. Centralized Remote Configuration in app_settings ('admob_config')
--   2. Rewarded ad tracking, duplicate prevention & transaction verification
--   3. Daily AdMob estimated metrics, impression counts and revenue tracking
--   4. Atomic RPCs for secure reward verification and Admin configuration
--   5. Strict multi-tenant Row Level Security (RLS) policies
-- ============================================================================

-- 1. Default Authoritative AdMob Remote Configuration in app_settings
INSERT INTO public.app_settings (key, value, description, updated_by)
VALUES (
  'admob_config',
  '{
    "enabled": true,
    "emergencyKillSwitch": false,
    "testMode": true,
    "appId": "ca-app-pub-3940256099942544~3347511713",
    "iosAppId": "ca-app-pub-3940256099942544~1458002511",
    "targetAudience": "free_only",
    "premiumUsersExempt": true,
    "adLoadingTimeoutSeconds": 8,
    "adFallbackEnabled": true,
    "lastUpdated": "2026-12-01T00:00:00.000Z",
    "updatedBy": "System Migration",
    "adUnits": {
      "android": {
        "banner": "ca-app-pub-3940256099942544/6300978111",
        "interstitial": "ca-app-pub-3940256099942544/1033173712",
        "rewarded": "ca-app-pub-3940256099942544/5224354917",
        "appOpen": "ca-app-pub-3940256099942544/9257395921",
        "native": "ca-app-pub-3940256099942544/2247696110"
      },
      "ios": {
        "banner": "ca-app-pub-3940256099942544/2934735716",
        "interstitial": "ca-app-pub-3940256099942544/4411468910",
        "rewarded": "ca-app-pub-3940256099942544/1712485313",
        "appOpen": "ca-app-pub-3940256099942544/5662855259",
        "native": "ca-app-pub-3940256099942544/3986624511"
      }
    },
    "formats": {
      "banner": { "enabled": true, "position": "BOTTOM_CENTER" },
      "interstitial": { "enabled": true },
      "rewarded": { "enabled": true },
      "appOpen": { "enabled": true, "showOnColdStart": true, "showOnResume": true },
      "native": { "enabled": true, "feedInterval": 6 }
    },
    "screenPlacements": {
      "home": { "enabled": true, "banner": true, "native": false, "interstitial": false },
      "subjects": { "enabled": true, "banner": false, "native": true, "interstitial": false },
      "chapters": { "enabled": true, "banner": false, "native": true, "interstitial": false },
      "topics": { "enabled": true, "banner": false, "native": true, "interstitial": false },
      "pyq_practice": { "enabled": true, "banner": false, "native": false, "interstitial": false },
      "mcq_practice": { "enabled": true, "banner": false, "native": false, "interstitial": false },
      "test_result": { "enabled": true, "banner": true, "native": true, "interstitial": true },
      "mistake_bank": { "enabled": true, "banner": true, "native": false, "interstitial": false },
      "bookmarks": { "enabled": true, "banner": true, "native": false, "interstitial": false },
      "pdf_viewer": { "enabled": true, "banner": true, "native": false, "interstitial": false }
    },
    "frequencyControl": {
      "minInterstitialIntervalSeconds": 180,
      "quizzesPerInterstitial": 2,
      "maxInterstitialsPerDay": 6,
      "maxInterstitialsPerSession": 3,
      "maxTotalAdsPerDay": 25,
      "maxRewardedAdsPerDay": 8,
      "appOpenCooldownHours": 4,
      "cooldownBetweenAdsSeconds": 60,
      "requestTimeoutSeconds": 8
    },
    "rewardedConfig": {
      "defaultRewardType": "ai_doubts",
      "rewards": {
        "ai_doubts": { "labelHi": "5 दिशा AI डाउट्स", "amount": 5, "dailyLimit": 4 },
        "mock_test_pass": { "labelHi": "1 मॉक टेस्ट पास", "amount": 1, "dailyLimit": 2 },
        "pdf_download": { "labelHi": "1 PDF डाउनलोड अनलॉक", "amount": 1, "dailyLimit": 5 },
        "ad_free_hour": { "labelHi": "1 घंटा Ad-Free अनुभव", "amount": 1, "dailyLimit": 1 }
      }
    },
    "privacyCompliance": {
      "umpEnabled": true,
      "tagForChildDirectedTreatment": false,
      "tagForUnderAgeOfConsent": false,
      "maxAdContentRating": "PG",
      "nonPersonalizedAdsOnly": false,
      "privacyPolicyUrl": "https://disha2020.in/privacy"
    }
  }'::jsonb,
  'Authoritative Google AdMob remote configuration with screen-wise placements and frequency limits',
  'system'
)
ON CONFLICT (key) DO UPDATE
SET
  value = EXCLUDED.value,
  description = EXCLUDED.description,
  updated_at = timezone('utc'::text, now());

-- 2. Rewarded Ads Log & Duplicate Prevention Table
CREATE TABLE IF NOT EXISTS public.admob_reward_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  reward_type TEXT NOT NULL,
  reward_amount INTEGER NOT NULL DEFAULT 1,
  ad_unit_id TEXT,
  transaction_token TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'CLAIMED',
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_admob_user_token UNIQUE (user_id, transaction_token)
);

CREATE INDEX IF NOT EXISTS idx_admob_reward_logs_user_id ON public.admob_reward_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_admob_reward_logs_created_at ON public.admob_reward_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admob_reward_logs_type ON public.admob_reward_logs(reward_type);

-- 3. Daily AdMob Metrics & Performance Snapshots Table (Populated exclusively from official AdMob Reporting API / Console exports)
CREATE TABLE IF NOT EXISTS public.admob_daily_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  metric_date DATE NOT NULL,
  ad_format TEXT NOT NULL,
  ad_unit_id TEXT NOT NULL DEFAULT 'default',
  screen_id TEXT NOT NULL DEFAULT 'all',
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  estimated_revenue_usd NUMERIC(10, 4) NOT NULL DEFAULT 0,
  estimated_revenue_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  match_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  show_rate NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  data_source TEXT NOT NULL DEFAULT 'admob_api',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_admob_daily_format UNIQUE (metric_date, ad_format, screen_id, ad_unit_id)
);

CREATE INDEX IF NOT EXISTS idx_admob_daily_metrics_date ON public.admob_daily_metrics(metric_date DESC);
CREATE INDEX IF NOT EXISTS idx_admob_daily_metrics_format ON public.admob_daily_metrics(ad_format);
CREATE INDEX IF NOT EXISTS idx_admob_daily_metrics_unit ON public.admob_daily_metrics(ad_unit_id);

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.admob_reward_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admob_daily_metrics ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies
-- admob_reward_logs policies
DROP POLICY IF EXISTS "Users can read own reward logs" ON public.admob_reward_logs;
CREATE POLICY "Users can read own reward logs"
  ON public.admob_reward_logs
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own reward logs" ON public.admob_reward_logs;
CREATE POLICY "Users can insert own reward logs"
  ON public.admob_reward_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can view all reward logs" ON public.admob_reward_logs;
CREATE POLICY "Admins can view all reward logs"
  ON public.admob_reward_logs
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND (role = 'admin' OR is_super_admin = true)
    )
  );

-- admob_daily_metrics policies
DROP POLICY IF EXISTS "Admins and public read daily metrics" ON public.admob_daily_metrics;
CREATE POLICY "Admins and public read daily metrics"
  ON public.admob_daily_metrics
  FOR SELECT
  TO authenticated, anon
  USING (true);

DROP POLICY IF EXISTS "Admins can manage daily metrics" ON public.admob_daily_metrics;
CREATE POLICY "Admins can manage daily metrics"
  ON public.admob_daily_metrics
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND (role = 'admin' OR is_super_admin = true)
    )
  );

-- 6. Atomic RPC: record_admob_reward_claim
CREATE OR REPLACE FUNCTION public.record_admob_reward_claim(
  p_user_id UUID,
  p_reward_type TEXT,
  p_amount INTEGER DEFAULT 1,
  p_token TEXT DEFAULT NULL,
  p_ad_unit TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_today_start TIMESTAMPTZ := date_trunc('day', timezone('utc'::text, now()));
  v_daily_count INTEGER;
  v_token TEXT := COALESCE(p_token, encode(gen_random_bytes(16), 'hex'));
  v_claimed_id UUID;
BEGIN
  -- Authenticate caller if authenticated
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user_id THEN
    -- Check if admin
    IF NOT EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND (role = 'admin' OR is_super_admin = true)
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Unauthorized reward claim');
    END IF;
  END IF;

  -- 1. Check daily claim count (max 10 rewarded ads per day)
  SELECT COUNT(*)
  INTO v_daily_count
  FROM public.admob_reward_logs
  WHERE user_id = p_user_id AND created_at >= v_today_start;

  IF v_daily_count >= 10 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'दैनिक रिवॉर्ड सीमा (10) समाप्त हो चुकी है। कल पुनः प्रयास करें।'
    );
  END IF;

  -- 2. Duplicate token check
  IF EXISTS (
    SELECT 1 FROM public.admob_reward_logs
    WHERE user_id = p_user_id AND transaction_token = v_token
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'यह रिवॉर्ड पहले ही प्राप्त किया जा चुका है (Duplicate claim prevented).'
    );
  END IF;

  -- 3. Insert claim log
  INSERT INTO public.admob_reward_logs (
    user_id,
    reward_type,
    reward_amount,
    ad_unit_id,
    transaction_token,
    status
  ) VALUES (
    p_user_id,
    p_reward_type,
    p_amount,
    p_ad_unit,
    v_token,
    'CLAIMED'
  ) RETURNING id INTO v_claimed_id;

  -- 4. Record audit entry
  INSERT INTO public.plan_audit_logs (
    entity_type,
    entity_id,
    action,
    changed_by,
    details
  ) VALUES (
    'admob_reward',
    v_claimed_id::text,
    'CLAIM',
    p_user_id::text,
    jsonb_build_object(
      'reward_type', p_reward_type,
      'reward_amount', p_amount,
      'token', v_token
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'claim_id', v_claimed_id,
    'reward_type', p_reward_type,
    'reward_amount', p_amount,
    'token', v_token,
    'daily_count', v_daily_count + 1
  );
END;
$$;

-- 7. Atomic RPC: admin_save_admob_config
CREATE OR REPLACE FUNCTION public.admin_save_admob_config(
  p_config JSONB,
  p_admin_email TEXT DEFAULT 'admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Verify caller has admin role
  IF auth.uid() IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND (role = 'admin' OR is_super_admin = true)
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Admin role required');
    END IF;
  END IF;

  INSERT INTO public.app_settings (key, value, description, updated_by)
  VALUES (
    'admob_config',
    p_config,
    'Authoritative Google AdMob remote configuration',
    p_admin_email
  )
  ON CONFLICT (key) DO UPDATE
  SET
    value = EXCLUDED.value,
    description = EXCLUDED.description,
    updated_by = EXCLUDED.updated_by,
    updated_at = timezone('utc'::text, now());

  -- Audit log
  INSERT INTO public.plan_audit_logs (
    entity_type,
    entity_id,
    action,
    changed_by,
    details
  ) VALUES (
    'admob_config',
    'global',
    'UPDATE',
    p_admin_email,
    p_config
  );

  RETURN jsonb_build_object('success', true);
END;
$$;
