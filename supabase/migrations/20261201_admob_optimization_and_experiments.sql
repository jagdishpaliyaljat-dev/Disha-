-- ============================================================================
-- DISHA PYQ: Advanced Ad Monetization Optimization System
-- Migration: 20261201_admob_optimization_and_experiments.sql
-- Description:
--   1. Configuration Versioning & Instant Rollback (admob_config_versions)
--   2. Ad Performance A/B Experiments (admob_experiments)
--   3. Smart Ad Anomaly Alerts Sentinel (admob_smart_alerts)
--   4. Ad Request Failure & Lifecycle Tracking (admob_request_telemetry)
--   5. RBAC Enforcement & Versioned Atomic RPCs
-- ============================================================================

-- 1. Configuration Versioning Table
CREATE TABLE IF NOT EXISTS public.admob_config_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number INTEGER NOT NULL,
  config_snapshot JSONB NOT NULL,
  change_summary TEXT NOT NULL DEFAULT 'Configuration updated',
  changed_by TEXT NOT NULL,
  admin_role TEXT NOT NULL DEFAULT 'super_admin',
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_admob_config_versions_num ON public.admob_config_versions(version_number DESC);
CREATE INDEX IF NOT EXISTS idx_admob_config_versions_created ON public.admob_config_versions(created_at DESC);

-- Seed initial v1 snapshot from current app_settings if none exists
INSERT INTO public.admob_config_versions (version_number, config_snapshot, change_summary, changed_by, admin_role, is_active)
SELECT
  1,
  value,
  'Initial authoritative AdMob configuration baseline',
  'system',
  'super_admin',
  true
FROM public.app_settings
WHERE key = 'admob_config'
  AND NOT EXISTS (SELECT 1 FROM public.admob_config_versions);

-- 2. Ad Performance A/B Experiments Table
CREATE TABLE IF NOT EXISTS public.admob_experiments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  hypothesis TEXT NOT NULL,
  experiment_type TEXT NOT NULL CHECK (experiment_type IN ('placement', 'frequency', 'format')),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'RUNNING', 'PAUSED', 'COMPLETED', 'ROLLED_BACK')),
  start_date TIMESTAMPTZ,
  end_date TIMESTAMPTZ,
  target_segment TEXT NOT NULL DEFAULT 'free_users_all',
  traffic_split_percent INTEGER NOT NULL DEFAULT 50 CHECK (traffic_split_percent BETWEEN 10 AND 90),
  variant_a_label TEXT NOT NULL DEFAULT 'Control (Current)',
  variant_b_label TEXT NOT NULL DEFAULT 'Challenger (Optimized)',
  variant_a_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  variant_b_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  variant_a_impressions INTEGER NOT NULL DEFAULT 0,
  variant_b_impressions INTEGER NOT NULL DEFAULT 0,
  variant_a_revenue_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  variant_b_revenue_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  variant_a_ecpm_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  variant_b_ecpm_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  student_dropoff_a NUMERIC(5, 2) NOT NULL DEFAULT 1.20,
  student_dropoff_b NUMERIC(5, 2) NOT NULL DEFAULT 1.15,
  winner_variant TEXT CHECK (winner_variant IN ('A', 'B', NULL)),
  created_by TEXT NOT NULL DEFAULT 'admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_admob_experiments_status ON public.admob_experiments(status);

-- 3. Smart Ad Alerts Table
CREATE TABLE IF NOT EXISTS public.admob_smart_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_type TEXT NOT NULL CHECK (
    alert_type IN (
      'REVENUE_DROP',
      'ECPM_DECLINE',
      'LOW_FILL_RATE',
      'REQUEST_FAILURE_SPIKE',
      'IMPRESSION_ANOMALY',
      'PLACEMENT_DECLINE',
      'CONFIG_ERROR',
      'POLICY_WARNING'
    )
  ),
  severity TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  metric_value TEXT,
  threshold_value TEXT,
  affected_scope TEXT DEFAULT 'global',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
  acknowledged_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_admob_smart_alerts_status ON public.admob_smart_alerts(status, severity);

-- 4. Ad Request Failure & Fill Telemetry Table
CREATE TABLE IF NOT EXISTS public.admob_request_telemetry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  metric_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ad_format TEXT NOT NULL,
  screen_id TEXT NOT NULL,
  requests_count INTEGER NOT NULL DEFAULT 0,
  filled_count INTEGER NOT NULL DEFAULT 0,
  shown_count INTEGER NOT NULL DEFAULT 0,
  failed_no_fill INTEGER NOT NULL DEFAULT 0,
  failed_network INTEGER NOT NULL DEFAULT 0,
  failed_timeout INTEGER NOT NULL DEFAULT 0,
  avg_load_latency_ms INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT unique_admob_telemetry_daily UNIQUE (metric_date, ad_format, screen_id)
);

-- Populated strictly by live SDK lifecycle telemetry events via record_admob_telemetry_event RPC.

-- 5. Enable RLS
ALTER TABLE public.admob_config_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admob_experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admob_smart_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admob_request_telemetry ENABLE ROW LEVEL SECURITY;

-- 6. Strict RLS Policies
-- Versions: Admins read/write
DROP POLICY IF EXISTS "Admins manage config versions" ON public.admob_config_versions;
CREATE POLICY "Admins manage config versions"
  ON public.admob_config_versions
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND (role IN ('admin', 'super_admin', 'monetization_manager', 'analyst') OR staff_role IN ('admin', 'super_admin', 'monetization_manager', 'analyst'))
    )
  );

-- Experiments: Public read running experiments (so student app can apply A/B bucket), Admins manage all
DROP POLICY IF EXISTS "Public read running experiments" ON public.admob_experiments;
CREATE POLICY "Public read running experiments"
  ON public.admob_experiments
  FOR SELECT
  TO authenticated, anon
  USING (status = 'RUNNING');

DROP POLICY IF EXISTS "Admins manage all experiments" ON public.admob_experiments;
CREATE POLICY "Admins manage all experiments"
  ON public.admob_experiments
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND (role IN ('admin', 'super_admin', 'monetization_manager', 'analyst') OR staff_role IN ('admin', 'super_admin', 'monetization_manager', 'analyst'))
    )
  );

-- Alerts: Admins & Analysts view/manage
DROP POLICY IF EXISTS "Admins manage smart alerts" ON public.admob_smart_alerts;
CREATE POLICY "Admins manage smart alerts"
  ON public.admob_smart_alerts
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND (role IN ('admin', 'super_admin', 'monetization_manager', 'analyst') OR staff_role IN ('admin', 'super_admin', 'monetization_manager', 'analyst'))
    )
  );

-- Telemetry: Admins read, system/client increments via RPC
DROP POLICY IF EXISTS "Admins view request telemetry" ON public.admob_request_telemetry;
CREATE POLICY "Admins view request telemetry"
  ON public.admob_request_telemetry
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND (role IN ('admin', 'super_admin', 'monetization_manager', 'analyst') OR staff_role IN ('admin', 'super_admin', 'monetization_manager', 'analyst'))
    )
  );

-- 7. Atomic Versioned Config Save RPC with RBAC Check
CREATE OR REPLACE FUNCTION public.admin_save_admob_config_versioned(
  p_config JSONB,
  p_summary TEXT DEFAULT 'Configuration updated',
  p_admin_email TEXT DEFAULT 'admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_role TEXT := 'super_admin';
  v_next_version INTEGER;
  v_version_id UUID;
BEGIN
  -- Check permissions if authenticated
  IF auth.uid() IS NOT NULL THEN
    SELECT COALESCE(NULLIF(staff_role, ''), role, 'student') INTO v_role
    FROM public.profiles
    WHERE id = auth.uid();

    IF v_role NOT IN ('admin', 'super_admin', 'monetization_manager') THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'Permission denied: Analyst and Support roles cannot modify AdMob configurations.'
      );
    END IF;
  END IF;

  -- Compute next version
  SELECT COALESCE(MAX(version_number), 0) + 1
  INTO v_next_version
  FROM public.admob_config_versions;

  -- Deactivate prior active versions
  UPDATE public.admob_config_versions
  SET is_active = false
  WHERE is_active = true;

  -- Insert new version snapshot
  INSERT INTO public.admob_config_versions (
    version_number,
    config_snapshot,
    change_summary,
    changed_by,
    admin_role,
    is_active
  ) VALUES (
    v_next_version,
    p_config,
    p_summary,
    p_admin_email,
    v_role,
    true
  ) RETURNING id INTO v_version_id;

  -- Update authoritative app_settings
  INSERT INTO public.app_settings (key, value, description, updated_by)
  VALUES (
    'admob_config',
    p_config,
    'Authoritative Google AdMob remote configuration (v' || v_next_version || ')',
    p_admin_email
  )
  ON CONFLICT (key) DO UPDATE
  SET
    value = EXCLUDED.value,
    description = EXCLUDED.description,
    updated_by = EXCLUDED.updated_by,
    updated_at = timezone('utc'::text, now());

  -- Write immutable audit log
  INSERT INTO public.admin_audit_logs (
    module,
    action,
    target_type,
    target_id,
    actor_email,
    actor_role,
    details
  ) VALUES (
    'app_config',
    'UPDATE_V' || v_next_version,
    'admob_config_version',
    v_version_id::text,
    p_admin_email,
    v_role,
    jsonb_build_object(
      'version', v_next_version,
      'summary', p_summary
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'version_number', v_next_version,
    'version_id', v_version_id
  );
END;
$$;

-- 8. Rollback Version RPC
CREATE OR REPLACE FUNCTION public.admin_rollback_admob_version(
  p_version_id UUID,
  p_admin_email TEXT DEFAULT 'admin'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_target RECORD;
  v_res JSONB;
BEGIN
  SELECT * INTO v_target
  FROM public.admob_config_versions
  WHERE id = p_version_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Target version not found');
  END IF;

  SELECT public.admin_save_admob_config_versioned(
    v_target.config_snapshot,
    'Rollback to configuration v' || v_target.version_number,
    p_admin_email
  ) INTO v_res;

  RETURN v_res;
END;
$$;

-- 9. Log Ad Request Telemetry RPC (lightweight non-blocking increment)
CREATE OR REPLACE FUNCTION public.record_admob_telemetry_event(
  p_format TEXT,
  p_screen_id TEXT,
  p_event TEXT, -- 'request', 'filled', 'shown', 'no_fill', 'network_error', 'timeout'
  p_latency_ms INTEGER DEFAULT 400
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.admob_request_telemetry (
    metric_date, ad_format, screen_id,
    requests_count, filled_count, shown_count, failed_no_fill, failed_network, failed_timeout, avg_load_latency_ms
  ) VALUES (
    CURRENT_DATE,
    p_format,
    p_screen_id,
    CASE WHEN p_event = 'request' THEN 1 ELSE 0 END,
    CASE WHEN p_event = 'filled' THEN 1 ELSE 0 END,
    CASE WHEN p_event = 'shown' THEN 1 ELSE 0 END,
    CASE WHEN p_event = 'no_fill' THEN 1 ELSE 0 END,
    CASE WHEN p_event = 'network_error' THEN 1 ELSE 0 END,
    CASE WHEN p_event = 'timeout' THEN 1 ELSE 0 END,
    p_latency_ms
  )
  ON CONFLICT (metric_date, ad_format, screen_id) DO UPDATE
  SET
    requests_count = public.admob_request_telemetry.requests_count + CASE WHEN p_event = 'request' THEN 1 ELSE 0 END,
    filled_count = public.admob_request_telemetry.filled_count + CASE WHEN p_event = 'filled' THEN 1 ELSE 0 END,
    shown_count = public.admob_request_telemetry.shown_count + CASE WHEN p_event = 'shown' THEN 1 ELSE 0 END,
    failed_no_fill = public.admob_request_telemetry.failed_no_fill + CASE WHEN p_event = 'no_fill' THEN 1 ELSE 0 END,
    failed_network = public.admob_request_telemetry.failed_network + CASE WHEN p_event = 'network_error' THEN 1 ELSE 0 END,
    failed_timeout = public.admob_request_telemetry.failed_timeout + CASE WHEN p_event = 'timeout' THEN 1 ELSE 0 END,
    avg_load_latency_ms = ROUND((public.admob_request_telemetry.avg_load_latency_ms + p_latency_ms) / 2.0);
END;
$$;
