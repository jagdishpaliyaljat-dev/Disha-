-- ============================================================================
-- DISHA PYQ — ADVANCED MONETIZATION ANALYTICS & REVENUE INTELLIGENCE
-- Migration: 20261201_monetization_intelligence_and_campaigns.sql
-- Date: 2026-12-01
--
-- Adds:
--  1. Table: monetization_campaigns (Exam-specific offers CET/RPSC, scheduling, conversions)
--  2. Table: monetization_alerts (Automated business alerts: revenue drop, failures, churn)
--  3. Table: renewal_reminders (Expiring soon renewal queues, templates, and delivery)
--  4. Security: Row Level Security (RLS) on all tables with admin guards
--  5. Stored Procedures: record_campaign_interaction, acknowledge_business_alert,
--     and queue_renewal_reminder
--  6. Seed authoritative campaigns and alert definitions
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Table: monetization_campaigns
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monetization_campaigns (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                TEXT NOT NULL,
  description         TEXT,
  exam_target         TEXT NOT NULL DEFAULT 'ALL', -- 'ALL', 'CET', 'RPSC', 'REET', 'PATWAR', 'POLICE'
  coupon_code         TEXT,
  discount_type       TEXT NOT NULL DEFAULT 'PERCENTAGE' CHECK (discount_type IN ('PERCENTAGE', 'FLAT')),
  discount_value      NUMERIC(10, 2) NOT NULL DEFAULT 10 CHECK (discount_value > 0),
  applicable_plans    JSONB NOT NULL DEFAULT '["*"]'::jsonb,
  banner_title        TEXT,
  banner_subtitle     TEXT,
  badge_text          TEXT DEFAULT 'SPECIAL OFFER',
  starts_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at             TIMESTAMPTZ,
  is_active           BOOLEAN NOT NULL DEFAULT true,
  impressions_count   INTEGER NOT NULL DEFAULT 0,
  clicks_count        INTEGER NOT NULL DEFAULT 0,
  conversions_count   INTEGER NOT NULL DEFAULT 0,
  revenue_generated   NUMERIC(10, 2) NOT NULL DEFAULT 0,
  created_by          TEXT NOT NULL DEFAULT 'ADMIN',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_campaigns_active ON public.monetization_campaigns (is_active, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_campaigns_exam ON public.monetization_campaigns (exam_target);
CREATE INDEX IF NOT EXISTS idx_campaigns_coupon ON public.monetization_campaigns (coupon_code) WHERE coupon_code IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Table: monetization_alerts
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.monetization_alerts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_type          TEXT NOT NULL, -- 'REVENUE_DROP', 'UNUSUAL_FAILURES', 'WEBHOOK_FAILURE', 'HIGH_EXPIRY', 'RENEWAL_DECLINE', 'REFUND_ACTIVITY', 'RECONCILIATION_MISMATCH', 'CONVERSION_DROP'
  severity            TEXT NOT NULL CHECK (severity IN ('CRITICAL', 'WARNING', 'INFO')),
  title               TEXT NOT NULL,
  message             TEXT NOT NULL,
  metric_value        NUMERIC(10, 2),
  threshold_value     NUMERIC(10, 2),
  status              TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ACKNOWLEDGED', 'RESOLVED')),
  metadata            JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at         TIMESTAMPTZ,
  resolved_by         TEXT
);

CREATE INDEX IF NOT EXISTS idx_monetization_alerts_status ON public.monetization_alerts (status, severity);
CREATE INDEX IF NOT EXISTS idx_monetization_alerts_type ON public.monetization_alerts (alert_type);
CREATE INDEX IF NOT EXISTS idx_monetization_alerts_created ON public.monetization_alerts (created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. Table: renewal_reminders
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.renewal_reminders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subscription_id     UUID,
  user_email          TEXT,
  user_name           TEXT,
  plan_id             TEXT NOT NULL,
  days_remaining      INTEGER NOT NULL,
  reminder_type       TEXT NOT NULL, -- 'EXPIRES_IN_7D', 'EXPIRES_IN_3D', 'EXPIRES_TODAY', 'EXPIRED_RENEWAL_OFFER'
  channel             TEXT NOT NULL DEFAULT 'IN_APP' CHECK (channel IN ('IN_APP', 'PUSH', 'EMAIL', 'WHATSAPP')),
  offer_coupon_code   TEXT,
  status              TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'SENT', 'FAILED', 'CONVERTED')),
  sent_at             TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_renewal_reminders_user ON public.renewal_reminders (user_id);
CREATE INDEX IF NOT EXISTS idx_renewal_reminders_status ON public.renewal_reminders (status, reminder_type);
CREATE INDEX IF NOT EXISTS idx_renewal_reminders_created ON public.renewal_reminders (created_at DESC);

-- ----------------------------------------------------------------------------
-- 4. Row Level Security Policies
-- ----------------------------------------------------------------------------
ALTER TABLE public.monetization_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monetization_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.renewal_reminders ENABLE ROW LEVEL SECURITY;

-- 4a. monetization_campaigns RLS
DROP POLICY IF EXISTS "Public users can view active campaigns" ON public.monetization_campaigns;
CREATE POLICY "Public users can view active campaigns"
  ON public.monetization_campaigns FOR SELECT TO authenticated, anon
  USING (is_active = true AND starts_at <= now() AND (ends_at IS NULL OR ends_at >= now()));

DROP POLICY IF EXISTS "Admins can manage campaigns" ON public.monetization_campaigns;
CREATE POLICY "Admins can manage campaigns"
  ON public.monetization_campaigns FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4b. monetization_alerts RLS
DROP POLICY IF EXISTS "Admins can view and manage monetization alerts" ON public.monetization_alerts;
CREATE POLICY "Admins can view and manage monetization alerts"
  ON public.monetization_alerts FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4c. renewal_reminders RLS
DROP POLICY IF EXISTS "Users can view their own renewal reminders" ON public.renewal_reminders;
CREATE POLICY "Users can view their own renewal reminders"
  ON public.renewal_reminders FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

DROP POLICY IF EXISTS "Admins can manage all renewal reminders" ON public.renewal_reminders;
CREATE POLICY "Admins can manage all renewal reminders"
  ON public.renewal_reminders FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. Stored Procedures & Atomic RPCs
-- ----------------------------------------------------------------------------

-- 5a. Record Campaign Impression / Click / Conversion
CREATE OR REPLACE FUNCTION public.record_campaign_interaction(
    p_campaign_id UUID,
    p_type TEXT,
    p_revenue NUMERIC DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_type = 'IMPRESSION' THEN
        UPDATE public.monetization_campaigns
           SET impressions_count = impressions_count + 1, updated_at = now()
         WHERE id = p_campaign_id;
    ELSIF p_type = 'CLICK' THEN
        UPDATE public.monetization_campaigns
           SET clicks_count = clicks_count + 1, updated_at = now()
         WHERE id = p_campaign_id;
    ELSIF p_type = 'CONVERSION' THEN
        UPDATE public.monetization_campaigns
           SET conversions_count = conversions_count + 1,
               revenue_generated = revenue_generated + COALESCE(p_revenue, 0),
               updated_at = now()
         WHERE id = p_campaign_id;
    END IF;

    RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_campaign_interaction(uuid, text, numeric) TO authenticated, anon, service_role;

-- 5b. Acknowledge or Resolve Business Alert
CREATE OR REPLACE FUNCTION public.acknowledge_business_alert(
    p_alert_id UUID,
    p_admin_email TEXT,
    p_action TEXT DEFAULT 'ACKNOWLEDGE'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_new_status TEXT;
BEGIN
    IF NOT public.is_admin() AND current_user NOT IN ('postgres', 'service_role') THEN
        RAISE EXCEPTION 'Administrator privileges required';
    END IF;

    v_new_status := CASE WHEN p_action = 'RESOLVE' THEN 'RESOLVED' ELSE 'ACKNOWLEDGED' END;

    UPDATE public.monetization_alerts
       SET status = v_new_status,
           resolved_at = CASE WHEN p_action = 'RESOLVE' THEN now() ELSE resolved_at END,
           resolved_by = p_admin_email
     WHERE id = p_alert_id;

    RETURN jsonb_build_object('success', true, 'alert_id', p_alert_id, 'status', v_new_status);
END;
$$;

REVOKE ALL ON FUNCTION public.acknowledge_business_alert(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_business_alert(uuid, text, text) TO service_role, authenticated;

-- 5c. Queue Renewal Reminder RPC
CREATE OR REPLACE FUNCTION public.queue_renewal_reminder(
    p_user_id UUID,
    p_plan_id TEXT,
    p_days_remaining INTEGER,
    p_reminder_type TEXT,
    p_coupon_code TEXT DEFAULT 'RENEW20'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile public.profiles%ROWTYPE;
    v_reminder_id UUID;
BEGIN
    IF NOT public.is_admin() AND current_user NOT IN ('postgres', 'service_role') THEN
        RAISE EXCEPTION 'Administrator privileges required';
    END IF;

    SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;

    INSERT INTO public.renewal_reminders (
        user_id, plan_id, days_remaining, reminder_type,
        channel, offer_coupon_code, status,
        user_email, user_name
    ) VALUES (
        p_user_id, p_plan_id, p_days_remaining, p_reminder_type,
        'IN_APP', p_coupon_code, 'QUEUED',
        v_profile.email, v_profile.full_name
    )
    RETURNING id INTO v_reminder_id;

    RETURN jsonb_build_object('success', true, 'reminder_id', v_reminder_id);
END;
$$;

REVOKE ALL ON FUNCTION public.queue_renewal_reminder(uuid, text, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.queue_renewal_reminder(uuid, text, integer, text, text) TO service_role, authenticated;

-- ----------------------------------------------------------------------------
-- 6. Seed Authoritative Initial Campaigns
-- ----------------------------------------------------------------------------
INSERT INTO public.monetization_campaigns (
  name, description, exam_target, coupon_code, discount_type, discount_value,
  banner_title, banner_subtitle, badge_text, starts_at, is_active
) VALUES
  (
    'Rajasthan CET 2026 Maha Sankalp Offer',
    'Special 20% discount on 1 Year Super Pass for CET Aspirants',
    'CET',
    'DISHA20',
    'PERCENTAGE',
    20.00,
    '🎯 राजस्थान CET 2026 स्पेशल ऑफर',
    'सभी PYQs, मॉडल टेस्ट और व्याख्याओं पर 20% की विशेष छूट',
    'LIMITED TIME',
    now(),
    true
  ),
  (
    'RPSC 1st & 2nd Grade Selection Boost',
    'Flat ₹50 Instant discount on 1 Year & Lifetime Passes',
    'RPSC',
    'SELECTION',
    'FLAT',
    50.00,
    '🏆 RPSC व्याख्याता व वरिष्ठ अध्यापक महा बचत',
    'आधिकारिक उत्तर कुंजी व विश्लेषण के साथ 10,000+ PYQs अनलॉक करें',
    'RPSC SPECIAL',
    now(),
    true
  )
ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';
