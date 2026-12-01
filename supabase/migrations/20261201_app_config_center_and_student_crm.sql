-- ============================================================================
-- DISHA PYQ — App Configuration Center + Student Relationship Manager (CRM)
-- Migration: 20261201_app_config_center_and_student_crm.sql
-- Additive, idempotent migration reusing app_settings, feature_access, profiles,
-- orders, user_subscriptions, question_reports, contact_messages, and notifications.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. EXTEND EXISTING TABLES (NO DUPLICATION)
-- ----------------------------------------------------------------------------

-- 1a. Extend feature_access with exam-wise rules, scheduling, maintenance msg, and config
ALTER TABLE public.feature_access
  ADD COLUMN IF NOT EXISTS allowed_exams TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS scheduled_enable_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS scheduled_disable_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS maintenance_message TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS feature_config JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Seed/ensure all required core App Configuration features exist without overwriting admin customizations
INSERT INTO public.feature_access (
  feature_key, category, title_hi, title_en, access_level,
  daily_limit, monthly_limit, free_daily_limit, upgrade_required,
  custom_lock_message, is_enabled, sort_order
)
VALUES
  ('pyq_practice', 'practice', 'PYQ विगत वर्ष प्रश्न अभ्यास', 'PYQ Practice', 'both', 30, 600, 30, false, 'दैनिक मुफ़्त PYQ प्रश्न सीमा समाप्त। असीमित PYQ के लिए VIP पास लें।', true, 1),
  ('mcq_practice', 'practice', 'अभ्यास मोड (MCQ Practice)', 'Practice Mode', 'both', 40, 800, 40, false, 'दैनिक अभ्यास मोड सीमा समाप्त। VIP पास के साथ असीमित अभ्यास करें।', true, 2),
  ('mock_tests', 'tests', 'मॉक टेस्ट (Mock Test)', 'Mock Test', 'premium', 1, 8, 1, true, 'फुल मॉक टेस्ट VIP पास में अनलॉक होते हैं।', true, 3),
  ('combined_practice_test', 'tests', 'संयुक्त अभ्यास टेस्ट', 'Combined Practice Test', 'both', 2, 20, 2, false, 'संयुक्त अभ्यास टेस्ट की दैनिक सीमा पूर्ण।', true, 6),
  ('mistake_bank', 'practice', 'मिस्टेक बैंक (गलत प्रश्न रिवीज़न)', 'Mistake Bank', 'premium', 3, 30, 3, true, 'मिस्टेक बैंक ऑटो-रिवीज़न VIP पास में शामिल है।', true, 10),
  ('bookmarks', 'practice', 'बुकमार्क्स (Bookmarks)', 'Bookmarks', 'both', 50, 500, 50, false, 'बुकमार्क सीमा पूर्ण। VIP पास से असीमित बुकमार्क सहेजें।', true, 11),
  ('revision_tracker', 'practice', 'रिवीज़न सिस्टम', 'Revision System', 'free', NULL, NULL, NULL, false, NULL, true, 12),
  ('leaderboard', 'social', 'लीडरबोर्ड एवं रैंकिंग', 'Leaderboard', 'free', NULL, NULL, NULL, false, NULL, true, 15),
  ('daily_challenge', 'tests', 'दैनिक चैलेंज', 'Daily Challenge', 'free', 1, 30, 1, false, NULL, true, 16),
  ('performance_analytics', 'analytics', 'छात्र विश्लेषण (Student Analytics)', 'Student Analytics', 'both', NULL, NULL, NULL, false, 'विस्तृत विषय-वार विश्लेषण हेतु VIP पास लें।', true, 17)
ON CONFLICT (feature_key) DO NOTHING;

-- 1b. Extend profiles for CRM, PII contact, account controls & expanded RBAC roles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS account_restricted_until TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS restriction_reason TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS suspicious_flag BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS suspicious_reason TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS session_revoked_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS deletion_requested_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS deletion_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ DEFAULT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_deletion_status'
  ) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_deletion_status
      CHECK (deletion_status IN ('none', 'requested', 'processing', 'completed', 'rejected'));
  END IF;
END $$;

DO $$
BEGIN
  ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS chk_profiles_staff_role;
  ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_staff_role
    CHECK (staff_role IN (
      'super_admin', 'admin', 'student_support', 'support_agent',
      'finance_manager', 'content_manager', 'content_reviewer',
      'sme_teacher', 'readonly_analyst', 'student', 'user'
    ));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.staff_invitations DROP CONSTRAINT IF EXISTS staff_invitations_role_check;
  ALTER TABLE public.staff_invitations ADD CONSTRAINT staff_invitations_role_check
    CHECK (role IN (
      'super_admin', 'admin', 'student_support', 'support_agent',
      'finance_manager', 'content_manager', 'content_reviewer',
      'sme_teacher', 'readonly_analyst'
    ));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_email_lower ON public.profiles (lower(email));
CREATE INDEX IF NOT EXISTS idx_profiles_target_exam ON public.profiles (target_exam);
CREATE INDEX IF NOT EXISTS idx_profiles_premium_status ON public.profiles (is_premium, premium_until);
CREATE INDEX IF NOT EXISTS idx_profiles_last_active ON public.profiles (COALESCE(last_active_at, updated_at, created_at) DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_deletion_status ON public.profiles (deletion_status) WHERE deletion_status <> 'none';

-- 1c. Compatibility seed into existing app_settings for unified Global Configuration Center
INSERT INTO public.app_settings (key, value, description, updated_by)
VALUES (
  'app_global_configuration_live',
  jsonb_build_object(
    'versionNumber', 1,
    'cacheVersion', 'cfg_v1',
    'branding', jsonb_build_object(
      'appName', 'Disha PYQ',
      'appTagline', 'Rajasthan Competitive Exams PYQ & Mock Engine',
      'logoUrl', '',
      'bannerFallbackUrl', '',
      'supportEmail', 'support@dishapyq.in',
      'supportPhone', '',
      'whatsappUrl', '',
      'privacyPolicyUrl', 'https://dishapyq.in/privacy',
      'termsUrl', 'https://dishapyq.in/terms',
      'defaultLanguage', 'hi',
      'defaultTheme', 'system'
    ),
    'announcement', jsonb_build_object(
      'enabled', false,
      'type', 'info',
      'title', 'Platform Notice',
      'message', '',
      'actionText', '',
      'actionTab', 'home'
    ),
    'maintenance', jsonb_build_object(
      'enabled', false,
      'title', 'Scheduled System Maintenance',
      'message', 'We are upgrading exam servers and PYQ banks. Normal access will resume shortly.',
      'allowAdminBypass', true,
      'allowedEmails', jsonb_build_array('jagdishpaliyaljat@gmail.com', 'zdpaliyal@gmail.com'),
      'estimatedEndTime', null,
      'contactSupportUrl', ''
    ),
    'homeScreen', jsonb_build_object(
      'featuredExams', jsonb_build_array('RPSC RAS', 'CET', 'REET', 'Patwar', 'Police SI'),
      'sections', jsonb_build_array(
        jsonb_build_object('id', 'announcement_bar', 'label', 'Global Announcement Bar', 'enabled', true, 'order', 1),
        jsonb_build_object('id', 'hero_banners', 'label', 'Promotional Banners Carousel', 'enabled', true, 'order', 2),
        jsonb_build_object('id', 'vip_strip', 'label', 'VIP Pass Promotional Strip', 'enabled', true, 'order', 3),
        jsonb_build_object('id', 'prep_overview', 'label', 'Preparation Overview & Quick 2x2 Matrix', 'enabled', true, 'order', 4),
        jsonb_build_object('id', 'smart_lab', 'label', 'Smart Practice & Exam Tools', 'enabled', true, 'order', 5),
        jsonb_build_object('id', 'featured_exams', 'label', 'Featured Competitive Exams Strip', 'enabled', true, 'order', 6)
      ),
      'quickActions', jsonb_build_array(
        jsonb_build_object('id', 'live_tests', 'label', 'Live Tests', 'enabled', true, 'order', 1),
        jsonb_build_object('id', 'pyq_vault', 'label', 'PYQ Vault', 'enabled', true, 'order', 2),
        jsonb_build_object('id', 'custom_test', 'label', 'Custom Test', 'enabled', true, 'order', 3),
        jsonb_build_object('id', 'mistake_bank', 'label', 'Mistake Bank', 'enabled', true, 'order', 4)
      )
    ),
    'versions', jsonb_build_object(
      'android', jsonb_build_object(
        'minSupportedVersion', '1.0.50',
        'latestVersion', '1.0.102',
        'forceUpdate', false,
        'updateTitle', 'New Disha PYQ Android Update Available',
        'updateMessage', 'Update for faster PYQ search, improved Hindi audio, and test stability.',
        'releaseNotes', 'Performance & stability optimizations',
        'downloadUrl', 'https://play.google.com/store/apps/details?id=com.rajexam.prep'
      ),
      'web', jsonb_build_object(
        'minSupportedVersion', '1.0.50',
        'latestVersion', '1.0.102',
        'forceUpdate', false,
        'updateTitle', 'New Web Release Available',
        'updateMessage', 'Refresh your browser/PWA to load the newest exam features.',
        'releaseNotes', 'Web PWA optimizations',
        'downloadUrl', 'https://disha-2020.vercel.app'
      )
    ),
    'killSwitches', jsonb_build_object(
      'globalReadOnlyMode', false,
      'disablePayments', false,
      'disableAllAds', false,
      'disableAITutor', false,
      'disableLiveBattles', false
    )
  ),
  'Unified live App Configuration Center snapshot',
  'migration'
)
ON CONFLICT (key) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 2. APP CONFIGURATION VERSIONING & ROLLBACK LEDGER
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.app_configuration_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_number INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'published', 'archived', 'rolled_back')),
  config_payload JSONB NOT NULL,
  release_notes TEXT DEFAULT '',
  scheduled_for TIMESTAMPTZ DEFAULT NULL,
  is_emergency_kill_switch BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_email TEXT,
  published_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  published_by_email TEXT,
  published_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_config_versions_num ON public.app_configuration_versions (version_number DESC);
CREATE INDEX IF NOT EXISTS idx_app_config_versions_status ON public.app_configuration_versions (status, created_at DESC);

ALTER TABLE public.app_configuration_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can read app_configuration_versions" ON public.app_configuration_versions;
CREATE POLICY "Staff can read app_configuration_versions"
  ON public.app_configuration_versions FOR SELECT TO authenticated
  USING (public.is_staff() OR public.is_admin());

DROP POLICY IF EXISTS "Admins manage app_configuration_versions" ON public.app_configuration_versions;
CREATE POLICY "Admins manage app_configuration_versions"
  ON public.app_configuration_versions FOR ALL TO authenticated
  USING (public.is_admin() OR public.is_super_admin())
  WITH CHECK (public.is_admin() OR public.is_super_admin());

-- Seed Version 1 baseline if empty
INSERT INTO public.app_configuration_versions (
  version_number, status, config_payload, release_notes, created_by_email, published_by_email, published_at
)
SELECT
  1,
  'published',
  s.value,
  'Initial production configuration baseline',
  'system',
  'system',
  now()
FROM public.app_settings s
WHERE s.key = 'app_global_configuration_live'
  AND NOT EXISTS (SELECT 1 FROM public.app_configuration_versions);

-- ----------------------------------------------------------------------------
-- 3. STUDENT ENTITLEMENT OVERRIDES (SHARED MODULE INTEGRATION)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_entitlement_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  feature_key TEXT NOT NULL REFERENCES public.feature_access(feature_key) ON DELETE CASCADE,
  override_type TEXT NOT NULL CHECK (override_type IN ('grant', 'revoke', 'limit_override')),
  custom_daily_limit INTEGER DEFAULT NULL,
  custom_monthly_limit INTEGER DEFAULT NULL,
  expires_at TIMESTAMPTZ DEFAULT NULL,
  reason TEXT NOT NULL,
  granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  granted_by_email TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_entitlement_overrides_user_active
  ON public.student_entitlement_overrides (user_id, feature_key, is_active);

ALTER TABLE public.student_entitlement_overrides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own entitlement overrides" ON public.student_entitlement_overrides;
CREATE POLICY "Users read own entitlement overrides"
  ON public.student_entitlement_overrides FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_staff() OR public.is_admin());

DROP POLICY IF EXISTS "Admins manage entitlement overrides" ON public.student_entitlement_overrides;
CREATE POLICY "Admins manage entitlement overrides"
  ON public.student_entitlement_overrides FOR ALL TO authenticated
  USING (public.is_admin() OR public.is_super_admin())
  WITH CHECK (public.is_admin() OR public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 4. STUDENT ADMIN NOTES, SUPPORT TICKETS & THREAD MESSAGES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.student_admin_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('general', 'billing', 'support', 'risk', 'academic')),
  note TEXT NOT NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  author_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_admin_notes_user ON public.student_admin_notes (user_id, created_at DESC);

ALTER TABLE public.student_admin_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authorized staff read student_admin_notes" ON public.student_admin_notes;
CREATE POLICY "Authorized staff read student_admin_notes"
  ON public.student_admin_notes FOR SELECT TO authenticated
  USING (public.is_staff() OR public.is_admin());

DROP POLICY IF EXISTS "Authorized staff insert student_admin_notes" ON public.student_admin_notes;
CREATE POLICY "Authorized staff insert student_admin_notes"
  ON public.student_admin_notes FOR INSERT TO authenticated
  WITH CHECK (public.is_staff() OR public.is_admin());

DROP POLICY IF EXISTS "Admins delete student_admin_notes" ON public.student_admin_notes;
CREATE POLICY "Admins delete student_admin_notes"
  ON public.student_admin_notes FOR DELETE TO authenticated
  USING (public.is_admin() OR public.is_super_admin() OR auth.uid() = author_id);

CREATE TABLE IF NOT EXISTS public.student_support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number TEXT NOT NULL UNIQUE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_email TEXT,
  user_name TEXT,
  source TEXT NOT NULL DEFAULT 'in_app' CHECK (source IN ('in_app', 'contact_message', 'question_report', 'payment_issue', 'admin_created')),
  linked_contact_id TEXT DEFAULT NULL,
  linked_report_id TEXT DEFAULT NULL,
  category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('general', 'technical', 'payment', 'content_error', 'account', 'deletion')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'waiting_student', 'resolved', 'closed')),
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_to_email TEXT,
  first_response_at TIMESTAMPTZ DEFAULT NULL,
  resolved_at TIMESTAMPTZ DEFAULT NULL,
  resolution_notes TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_status_prio ON public.student_support_tickets (status, priority, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON public.student_support_tickets (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_assigned ON public.student_support_tickets (assigned_to, status);

ALTER TABLE public.student_support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students read own support tickets" ON public.student_support_tickets;
CREATE POLICY "Students read own support tickets"
  ON public.student_support_tickets FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_staff() OR public.is_admin());

DROP POLICY IF EXISTS "Students create own support tickets" ON public.student_support_tickets;
CREATE POLICY "Students create own support tickets"
  ON public.student_support_tickets FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id OR public.is_staff() OR public.is_admin());

DROP POLICY IF EXISTS "Staff manage support tickets" ON public.student_support_tickets;
CREATE POLICY "Staff manage support tickets"
  ON public.student_support_tickets FOR UPDATE TO authenticated
  USING (public.is_staff() OR public.is_admin())
  WITH CHECK (public.is_staff() OR public.is_admin());

CREATE TABLE IF NOT EXISTS public.student_support_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.student_support_tickets(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_email TEXT,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('student', 'staff', 'system')),
  is_internal_note BOOLEAN NOT NULL DEFAULT false,
  message TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_ticket ON public.student_support_messages (ticket_id, created_at ASC);

ALTER TABLE public.student_support_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read visible support messages" ON public.student_support_messages;
CREATE POLICY "Read visible support messages"
  ON public.student_support_messages FOR SELECT TO authenticated
  USING (
    public.is_staff()
    OR public.is_admin()
    OR (
      is_internal_note = false
      AND EXISTS (
        SELECT 1 FROM public.student_support_tickets t
        WHERE t.id = ticket_id AND t.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Insert support messages" ON public.student_support_messages;
CREATE POLICY "Insert support messages"
  ON public.student_support_messages FOR INSERT TO authenticated
  WITH CHECK (
    public.is_staff()
    OR public.is_admin()
    OR (
      sender_type = 'student'
      AND is_internal_note = false
      AND EXISTS (
        SELECT 1 FROM public.student_support_tickets t
        WHERE t.id = ticket_id AND t.user_id = auth.uid()
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 5. UNIFIED ADMIN AUDIT LOGS TABLE (IMMUTABLE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module TEXT NOT NULL CHECK (module IN ('app_config', 'feature_control', 'student_crm', 'support', 'membership', 'security', 'export')),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  target_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  reason TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_module ON public.admin_audit_logs (module, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_target_user ON public.admin_audit_logs (target_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_actor ON public.admin_audit_logs (actor_id, created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can read admin_audit_logs" ON public.admin_audit_logs;
CREATE POLICY "Staff can read admin_audit_logs"
  ON public.admin_audit_logs FOR SELECT TO authenticated
  USING (public.is_staff() OR public.is_admin());

DROP POLICY IF EXISTS "Staff can insert admin_audit_logs" ON public.admin_audit_logs;
CREATE POLICY "Staff can insert admin_audit_logs"
  ON public.admin_audit_logs FOR INSERT TO authenticated
  WITH CHECK (public.is_staff() OR public.is_admin());

-- ----------------------------------------------------------------------------
-- 6. SERVER-SIDE RBAC HELPERS & SECURE RPCs
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_caller_crm_role()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_jwt_role TEXT := COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_staff_role TEXT;
  v_role TEXT;
  v_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN 'anon';
  END IF;

  IF v_jwt_role IN ('super_admin', 'admin') THEN
    RETURN v_jwt_role;
  END IF;

  SELECT staff_role, role, COALESCE(staff_status, 'active')
    INTO v_staff_role, v_role, v_status
    FROM public.profiles
   WHERE id = v_uid;

  IF v_status <> 'active' THEN
    RETURN 'student';
  END IF;

  IF v_staff_role IN (
    'super_admin', 'admin', 'student_support', 'support_agent',
    'finance_manager', 'content_manager', 'content_reviewer',
    'sme_teacher', 'readonly_analyst'
  ) THEN
    RETURN v_staff_role;
  END IF;

  IF v_role IN ('super_admin', 'admin') THEN
    RETURN v_role;
  END IF;

  RETURN 'student';
END;
$$;

CREATE OR REPLACE FUNCTION public.mask_pii_email(p_email TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_parts TEXT[];
  v_local TEXT;
  v_domain TEXT;
BEGIN
  IF p_email IS NULL OR length(trim(p_email)) = 0 THEN
    RETURN '';
  END IF;
  v_parts := string_to_array(trim(p_email), '@');
  IF array_length(v_parts, 1) <> 2 THEN
    RETURN '***';
  END IF;
  v_local := v_parts[1];
  v_domain := v_parts[2];
  IF length(v_local) <= 2 THEN
    RETURN left(v_local, 1) || '***@' || v_domain;
  END IF;
  RETURN left(v_local, 2) || '***@' || v_domain;
END;
$$;

CREATE OR REPLACE FUNCTION public.mask_pii_phone(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
  IF p_phone IS NULL OR length(trim(p_phone)) = 0 THEN
    RETURN NULL;
  END IF;
  IF length(trim(p_phone)) <= 4 THEN
    RETURN '****';
  END IF;
  RETURN repeat('*', GREATEST(4, length(trim(p_phone)) - 4)) || right(trim(p_phone), 4);
END;
$$;

-- 6a. Paginated, role-masked Student Directory RPC
CREATE OR REPLACE FUNCTION public.crm_search_students(
  p_search TEXT DEFAULT '',
  p_status TEXT DEFAULT 'all',
  p_membership TEXT DEFAULT 'all',
  p_exam TEXT DEFAULT 'all',
  p_sort_by TEXT DEFAULT 'created_at',
  p_sort_dir TEXT DEFAULT 'desc',
  p_page INTEGER DEFAULT 1,
  p_page_size INTEGER DEFAULT 25
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := public.get_caller_crm_role();
  v_can_view_pii BOOLEAN := v_role IN ('super_admin', 'admin', 'student_support', 'support_agent', 'finance_manager');
  v_limit INTEGER := LEAST(GREATEST(COALESCE(p_page_size, 25), 1), 100);
  v_offset INTEGER := (GREATEST(COALESCE(p_page, 1), 1) - 1) * v_limit;
  v_search TEXT := lower(trim(COALESCE(p_search, '')));
  v_total BIGINT := 0;
  v_rows JSONB := '[]'::jsonb;
BEGIN
  IF v_role NOT IN (
    'super_admin', 'admin', 'student_support', 'support_agent',
    'finance_manager', 'content_manager', 'content_reviewer', 'readonly_analyst'
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Student directory requires authorized staff role';
  END IF;

  SELECT COUNT(*)
    INTO v_total
    FROM public.profiles p
   WHERE (
       v_search = ''
       OR lower(COALESCE(p.display_name, '')) LIKE '%' || v_search || '%'
       OR lower(COALESCE(p.email, '')) LIKE '%' || v_search || '%'
       OR lower(COALESCE(p.phone, '')) LIKE '%' || v_search || '%'
       OR p.id::text LIKE '%' || v_search || '%'
       OR lower(COALESCE(p.target_exam, '')) LIKE '%' || v_search || '%'
     )
     AND (
       p_status = 'all'
       OR (p_status = 'active' AND COALESCE(p.status, 'active') = 'active' AND COALESCE(p.blocked, false) = false)
       OR (p_status = 'blocked' AND (p.status = 'blocked' OR COALESCE(p.blocked, false) = true))
       OR (p_status = 'restricted' AND p.account_restricted_until IS NOT NULL AND p.account_restricted_until > now())
       OR (p_status = 'suspicious' AND p.suspicious_flag = true)
       OR (p_status = 'deletion_requested' AND p.deletion_status IN ('requested', 'processing'))
     )
     AND (
       p_membership = 'all'
       OR (p_membership = 'premium' AND COALESCE(p.is_premium, false) = true AND (p.premium_until IS NULL OR p.premium_until > now()))
       OR (p_membership = 'expiring_7d' AND COALESCE(p.is_premium, false) = true AND p.premium_until BETWEEN now() AND (now() + INTERVAL '7 days'))
       OR (p_membership = 'expired' AND COALESCE(p.is_premium, false) = false AND p.premium_until IS NOT NULL AND p.premium_until <= now())
       OR (p_membership = 'free' AND COALESCE(p.is_premium, false) = false)
     )
     AND (
       p_exam = 'all'
       OR lower(COALESCE(p.target_exam, '')) = lower(p_exam)
     );

  SELECT COALESCE(jsonb_agg(row_to_json(sub)), '[]'::jsonb)
    INTO v_rows
    FROM (
      SELECT
        p.id,
        COALESCE(p.display_name, 'Aspirant') AS display_name,
        CASE WHEN v_can_view_pii THEN COALESCE(p.email, '') ELSE public.mask_pii_email(p.email) END AS email,
        CASE WHEN v_can_view_pii THEN p.phone ELSE public.mask_pii_phone(p.phone) END AS phone,
        NOT v_can_view_pii AS pii_masked,
        p.created_at AS registration_date,
        COALESCE(p.last_active_at, p.updated_at, p.created_at) AS last_active_at,
        CASE
          WHEN COALESCE(p.blocked, false) OR p.status = 'blocked' THEN 'blocked'
          WHEN p.account_restricted_until IS NOT NULL AND p.account_restricted_until > now() THEN 'restricted'
          ELSE COALESCE(p.status, 'active')
        END AS account_status,
        COALESCE(p.target_exam, 'Competitive Exams') AS target_exam,
        COALESCE(p.is_premium, false) AS is_premium,
        COALESCE(p.premium_plan_id, p.premium_plan, 'free') AS premium_plan,
        COALESCE(p.premium_until, p.vip_expiry) AS subscription_expiry,
        p.suspicious_flag,
        p.deletion_status,
        p.role,
        p.staff_role,
        p.streak_days
      FROM public.profiles p
      WHERE (
          v_search = ''
          OR lower(COALESCE(p.display_name, '')) LIKE '%' || v_search || '%'
          OR lower(COALESCE(p.email, '')) LIKE '%' || v_search || '%'
          OR lower(COALESCE(p.phone, '')) LIKE '%' || v_search || '%'
          OR p.id::text LIKE '%' || v_search || '%'
          OR lower(COALESCE(p.target_exam, '')) LIKE '%' || v_search || '%'
        )
        AND (
          p_status = 'all'
          OR (p_status = 'active' AND COALESCE(p.status, 'active') = 'active' AND COALESCE(p.blocked, false) = false)
          OR (p_status = 'blocked' AND (p.status = 'blocked' OR COALESCE(p.blocked, false) = true))
          OR (p_status = 'restricted' AND p.account_restricted_until IS NOT NULL AND p.account_restricted_until > now())
          OR (p_status = 'suspicious' AND p.suspicious_flag = true)
          OR (p_status = 'deletion_requested' AND p.deletion_status IN ('requested', 'processing'))
        )
        AND (
          p_membership = 'all'
          OR (p_membership = 'premium' AND COALESCE(p.is_premium, false) = true AND (p.premium_until IS NULL OR p.premium_until > now()))
          OR (p_membership = 'expiring_7d' AND COALESCE(p.is_premium, false) = true AND p.premium_until BETWEEN now() AND (now() + INTERVAL '7 days'))
          OR (p_membership = 'expired' AND COALESCE(p.is_premium, false) = false AND p.premium_until IS NOT NULL AND p.premium_until <= now())
          OR (p_membership = 'free' AND COALESCE(p.is_premium, false) = false)
        )
        AND (
          p_exam = 'all'
          OR lower(COALESCE(p.target_exam, '')) = lower(p_exam)
        )
      ORDER BY
        CASE WHEN p_sort_by = 'last_active' AND p_sort_dir = 'asc' THEN COALESCE(p.last_active_at, p.updated_at, p.created_at) END ASC,
        CASE WHEN p_sort_by = 'last_active' AND p_sort_dir <> 'asc' THEN COALESCE(p.last_active_at, p.updated_at, p.created_at) END DESC,
        CASE WHEN p_sort_by = 'name' AND p_sort_dir = 'asc' THEN COALESCE(p.display_name, '') END ASC,
        CASE WHEN p_sort_by = 'name' AND p_sort_dir <> 'asc' THEN COALESCE(p.display_name, '') END DESC,
        CASE WHEN p_sort_by = 'created_at' AND p_sort_dir = 'asc' THEN p.created_at END ASC,
        p.created_at DESC
      LIMIT v_limit
      OFFSET v_offset
    ) sub;

  RETURN jsonb_build_object(
    'students', v_rows,
    'total', v_total,
    'page', GREATEST(COALESCE(p_page, 1), 1),
    'page_size', v_limit,
    'pii_masked', NOT v_can_view_pii,
    'caller_role', v_role
  );
END;
$$;

-- 6b. Comprehensive 14-section Student 360 Profile RPC (Zero fabricated metrics)
CREATE OR REPLACE FUNCTION public.crm_get_student_360(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := public.get_caller_crm_role();
  v_can_view_pii BOOLEAN := v_role IN ('super_admin', 'admin', 'student_support', 'support_agent', 'finance_manager');
  v_can_view_payments BOOLEAN := v_role IN ('super_admin', 'admin', 'finance_manager', 'student_support', 'support_agent');
  v_profile RECORD;
  v_profile_json JSONB;
  v_login_history JSONB := '[]'::jsonb;
  v_practice JSONB := '[]'::jsonb;
  v_mock_tests JSONB := '[]'::jsonb;
  v_bookmarks JSONB := '[]'::jsonb;
  v_subscriptions JSONB := '[]'::jsonb;
  v_payments JSONB := '[]'::jsonb;
  v_tickets JSONB := '[]'::jsonb;
  v_reports JSONB := '[]'::jsonb;
  v_notifications JSONB := '[]'::jsonb;
  v_notes JSONB := '[]'::jsonb;
  v_overrides JSONB := '[]'::jsonb;
  v_admin_actions JSONB := '[]'::jsonb;
  v_attempts_count BIGINT := 0;
  v_correct_sum BIGINT := 0;
  v_total_q_sum BIGINT := 0;
BEGIN
  IF v_role NOT IN (
    'super_admin', 'admin', 'student_support', 'support_agent',
    'finance_manager', 'content_manager', 'content_reviewer', 'readonly_analyst'
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Student profile inspection requires staff role';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found';
  END IF;

  v_profile_json := jsonb_build_object(
    'id', v_profile.id,
    'display_name', COALESCE(v_profile.display_name, 'Aspirant'),
    'email', CASE WHEN v_can_view_pii THEN COALESCE(v_profile.email, '') ELSE public.mask_pii_email(v_profile.email) END,
    'phone', CASE WHEN v_can_view_pii THEN v_profile.phone ELSE public.mask_pii_phone(v_profile.phone) END,
    'pii_masked', NOT v_can_view_pii,
    'photo_url', v_profile.photo_url,
    'target_exam', COALESCE(v_profile.target_exam, 'Competitive Exams'),
    'daily_goal_questions', COALESCE(v_profile.daily_goal_questions, 30),
    'streak_days', COALESCE(v_profile.streak_days, 0),
    'status', COALESCE(v_profile.status, 'active'),
    'blocked', COALESCE(v_profile.blocked, false),
    'account_restricted_until', v_profile.account_restricted_until,
    'restriction_reason', v_profile.restriction_reason,
    'suspicious_flag', COALESCE(v_profile.suspicious_flag, false),
    'suspicious_reason', v_profile.suspicious_reason,
    'session_revoked_at', v_profile.session_revoked_at,
    'deletion_requested_at', v_profile.deletion_requested_at,
    'deletion_status', COALESCE(v_profile.deletion_status, 'none'),
    'is_premium', COALESCE(v_profile.is_premium, false),
    'premium_plan', COALESCE(v_profile.premium_plan_id, v_profile.premium_plan, 'free'),
    'premium_until', COALESCE(v_profile.premium_until, v_profile.vip_expiry),
    'created_at', v_profile.created_at,
    'last_active_at', COALESCE(v_profile.last_active_at, v_profile.updated_at, v_profile.created_at),
    'last_login_at', COALESCE(v_profile.last_login_at, v_profile.updated_at, v_profile.created_at)
  );

  -- Sessions / Login history
  SELECT COALESCE(jsonb_agg(row_to_json(s)), '[]'::jsonb) INTO v_login_history
    FROM (
      SELECT id, session_id, platform, app_version, started_at, ended_at, duration_sec, pages_visited, events_count
      FROM public.user_sessions
      WHERE user_id = p_user_id
      ORDER BY started_at DESC
      LIMIT 30
    ) s;

  -- Combined Practice Attempts + Stats
  SELECT COALESCE(jsonb_agg(row_to_json(q)), '[]'::jsonb) INTO v_practice
    FROM (
      SELECT id::text, COALESCE(topic_name, topic_id, 'Practice') AS title, COALESCE(subject, 'General') AS subject,
             exam_type, COALESCE(total_q, 0) AS total_q, COALESCE(correct_q, 0) AS correct_q,
             COALESCE(wrong_q, 0) AS wrong_q, COALESCE(score_pct, 0) AS score_pct,
             COALESCE(duration_sec, 0) AS duration_sec, COALESCE(platform, 'web') AS platform, created_at
      FROM public.quiz_attempts
      WHERE user_id = p_user_id
      UNION ALL
      SELECT id::text, COALESCE(topic_id, 'Practice Quiz') AS title, COALESCE(subject_id, 'General') AS subject,
             NULL AS exam_type, COALESCE(total_questions, 0) AS total_q, COALESCE(score, 0) AS correct_q,
             GREATEST(0, COALESCE(total_questions, 0) - COALESCE(score, 0)) AS wrong_q,
             ROUND(CASE WHEN COALESCE(total_questions, 0) > 0 THEN (COALESCE(score, 0)::numeric / total_questions) * 100 ELSE 0 END, 1) AS score_pct,
             COALESCE(time_spent_seconds, 0) AS duration_sec, 'web' AS platform, created_at
      FROM public.attempts
      WHERE user_id = p_user_id
      ORDER BY created_at DESC
      LIMIT 50
    ) q;

  SELECT COUNT(*), COALESCE(SUM(correct_q), 0), COALESCE(SUM(total_q), 0)
    INTO v_attempts_count, v_correct_sum, v_total_q_sum
    FROM (
      SELECT correct_q, total_q FROM public.quiz_attempts WHERE user_id = p_user_id
      UNION ALL
      SELECT score AS correct_q, total_questions AS total_q FROM public.attempts WHERE user_id = p_user_id
    ) agg;

  -- Live Mock Test Submissions
  BEGIN
    SELECT COALESCE(jsonb_agg(row_to_json(m)), '[]'::jsonb) INTO v_mock_tests
      FROM (
        SELECT submission_id, test_id, test_title, score, total_marks, accuracy, time_spent_seconds, submitted_at
        FROM public.live_test_submissions
        WHERE user_id = p_user_id
        ORDER BY submitted_at DESC
        LIMIT 30
      ) m;
  EXCEPTION WHEN undefined_table THEN
    v_mock_tests := '[]'::jsonb;
  END;

  -- Bookmarks
  BEGIN
    SELECT COALESCE(jsonb_agg(row_to_json(b)), '[]'::jsonb) INTO v_bookmarks
      FROM (
        SELECT id::text, question_id, created_at
        FROM public.bookmarks
        WHERE user_id = p_user_id
        ORDER BY created_at DESC
        LIMIT 50
      ) b;
  EXCEPTION WHEN undefined_table THEN
    v_bookmarks := '[]'::jsonb;
  END;

  -- Membership & Subscription History
  SELECT COALESCE(jsonb_agg(row_to_json(sub)), '[]'::jsonb) INTO v_subscriptions
    FROM (
      SELECT id, plan_id, order_id, status, starts_at, expires_at, created_at
      FROM public.user_subscriptions
      WHERE user_id = p_user_id
      ORDER BY created_at DESC
      LIMIT 30
    ) sub;

  -- Verified Payment History (only for permitted roles)
  IF v_can_view_payments THEN
    SELECT COALESCE(jsonb_agg(row_to_json(pay)), '[]'::jsonb) INTO v_payments
      FROM (
        SELECT o.order_id, o.plan_id, o.amount, o.currency, o.status, o.cf_payment_id,
               o.payment_method, o.platform, o.paid_at, o.created_at
        FROM public.orders o
        WHERE o.user_id = p_user_id
        ORDER BY o.created_at DESC
        LIMIT 30
      ) pay;
  END IF;

  -- Support Tickets & Objections
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_tickets
    FROM (
      SELECT id, ticket_number, subject, category, priority, status, assigned_to_email,
             first_response_at, resolved_at, created_at, updated_at
      FROM public.student_support_tickets
      WHERE user_id = p_user_id
      ORDER BY created_at DESC
      LIMIT 30
    ) t;

  SELECT COALESCE(jsonb_agg(row_to_json(r)), '[]'::jsonb) INTO v_reports
    FROM (
      SELECT id::text, question_id, question_text, reason, status, source_exam, resolved_at, created_at
      FROM public.question_reports
      WHERE reporter_id = p_user_id
      ORDER BY created_at DESC
      LIMIT 30
    ) r;

  -- Notification History
  SELECT COALESCE(jsonb_agg(row_to_json(n)), '[]'::jsonb) INTO v_notifications
    FROM (
      SELECT id::text, title, message, type, is_read, read_at, created_at
      FROM public.user_direct_notifications
      WHERE user_id = p_user_id
      ORDER BY created_at DESC
      LIMIT 30
    ) n;

  -- Admin Notes & Entitlement Overrides & Audit History
  SELECT COALESCE(jsonb_agg(row_to_json(nt)), '[]'::jsonb) INTO v_notes
    FROM (
      SELECT id, category, note, is_pinned, author_email, created_at
      FROM public.student_admin_notes
      WHERE user_id = p_user_id
      ORDER BY is_pinned DESC, created_at DESC
      LIMIT 50
    ) nt;

  SELECT COALESCE(jsonb_agg(row_to_json(ov)), '[]'::jsonb) INTO v_overrides
    FROM (
      SELECT id, feature_key, override_type, custom_daily_limit, custom_monthly_limit,
             expires_at, reason, granted_by_email, is_active, created_at
      FROM public.student_entitlement_overrides
      WHERE user_id = p_user_id
      ORDER BY created_at DESC
      LIMIT 30
    ) ov;

  SELECT COALESCE(jsonb_agg(row_to_json(al)), '[]'::jsonb) INTO v_admin_actions
    FROM (
      SELECT id::text, module, action, actor_email, actor_role, reason, details, created_at
      FROM public.admin_audit_logs
      WHERE target_user_id = p_user_id
      UNION ALL
      SELECT id::text, 'membership' AS module, action, COALESCE(performed_by_email, 'admin') AS actor_email,
             'admin' AS actor_role, notes AS reason,
             jsonb_build_object('plan_id', plan_id, 'duration_days', duration_days) AS details, created_at
      FROM public.subscription_audit_logs
      WHERE target_user_id = p_user_id
      ORDER BY created_at DESC
      LIMIT 50
    ) al;

  RETURN jsonb_build_object(
    'profile', v_profile_json,
    'sessions', v_login_history,
    'practice_attempts', v_practice,
    'attempt_summary', jsonb_build_object(
      'total_attempts', v_attempts_count,
      'total_correct', v_correct_sum,
      'total_questions', v_total_q_sum,
      'accuracy_pct', CASE WHEN v_total_q_sum > 0 THEN ROUND((v_correct_sum::numeric / v_total_q_sum) * 100, 1) ELSE 0 END
    ),
    'mock_tests', v_mock_tests,
    'bookmarks', v_bookmarks,
    'subscriptions', v_subscriptions,
    'payments', v_payments,
    'can_view_payments', v_can_view_payments,
    'support_tickets', v_tickets,
    'question_reports', v_reports,
    'notifications', v_notifications,
    'admin_notes', v_notes,
    'entitlement_overrides', v_overrides,
    'admin_actions', v_admin_actions
  );
END;
$$;

-- 6c. Shared Integration RPC: Global Config + Student Override Effective Access Resolver
CREATE OR REPLACE FUNCTION public.check_effective_feature_access(
  p_feature_key TEXT,
  p_exam_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_global JSONB;
  v_maint_enabled BOOLEAN := false;
  v_feature public.feature_access%ROWTYPE;
  v_override public.student_entitlement_overrides%ROWTYPE;
  v_is_vip BOOLEAN := false;
  v_vip_expiry TIMESTAMPTZ;
BEGIN
  SELECT value INTO v_global FROM public.app_settings WHERE key = 'app_global_configuration_live' LIMIT 1;
  v_maint_enabled := COALESCE((v_global -> 'maintenance' ->> 'enabled')::boolean, false);

  IF v_maint_enabled THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'maintenance_mode',
      'message', COALESCE(v_global -> 'maintenance' ->> 'message', 'Platform under maintenance.')
    );
  END IF;

  SELECT * INTO v_feature FROM public.feature_access WHERE feature_key = p_feature_key;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', true, 'reason', 'default_allow');
  END IF;

  -- CRITICAL SHARED RULE: A global disabled feature MUST NOT become accessible via manual entitlement override
  IF NOT v_feature.is_enabled OR v_feature.access_level = 'disabled' THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'globally_disabled',
      'message', COALESCE(v_feature.maintenance_message, 'यह सुविधा व्यवस्थापक द्वारा बंद की गई है।')
    );
  END IF;

  IF v_feature.scheduled_enable_at IS NOT NULL AND now() < v_feature.scheduled_enable_at THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'not_yet_scheduled',
      'message', COALESCE(v_feature.maintenance_message, 'यह सुविधा शीघ्र ही प्रारंभ होगी।')
    );
  END IF;

  IF v_feature.scheduled_disable_at IS NOT NULL AND now() >= v_feature.scheduled_disable_at THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'schedule_expired',
      'message', COALESCE(v_feature.maintenance_message, 'यह सुविधा निर्धारित समयानुसार बंद है।')
    );
  END IF;

  IF p_exam_name IS NOT NULL AND array_length(v_feature.allowed_exams, 1) > 0 THEN
    IF NOT (p_exam_name = ANY(v_feature.allowed_exams)) THEN
      RETURN jsonb_build_object(
        'allowed', false,
        'reason', 'exam_not_enabled',
        'message', 'यह सुविधा चयनित परीक्षा के लिए उपलब्ध नहीं है।'
      );
    END IF;
  END IF;

  -- Explicit active override for signed-in student
  IF v_uid IS NOT NULL THEN
    SELECT * INTO v_override
      FROM public.student_entitlement_overrides
     WHERE user_id = v_uid
       AND feature_key = p_feature_key
       AND is_active = true
       AND (expires_at IS NULL OR expires_at > now())
     ORDER BY created_at DESC
     LIMIT 1;

    IF FOUND THEN
      IF v_override.override_type = 'revoke' THEN
        RETURN jsonb_build_object(
          'allowed', false,
          'reason', 'admin_override_revoked',
          'message', 'यह सुविधा आपके खाते के लिए प्रतिबंधित है।'
        );
      ELSIF v_override.override_type = 'grant' THEN
        RETURN jsonb_build_object(
          'allowed', true,
          'reason', 'admin_override_granted',
          'override_expires_at', v_override.expires_at
        );
      END IF;
    END IF;

    SELECT is_premium, COALESCE(premium_until, vip_expiry)
      INTO v_is_vip, v_vip_expiry
      FROM public.profiles
     WHERE id = v_uid;

    IF COALESCE(v_is_vip, false) AND (v_vip_expiry IS NULL OR v_vip_expiry > now()) THEN
      RETURN jsonb_build_object('allowed', true, 'reason', 'premium');
    END IF;
  END IF;

  IF v_feature.access_level = 'premium' AND COALESCE(v_feature.daily_limit, 0) = 0 THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'locked_premium_only',
      'message', COALESCE(v_feature.custom_lock_message, 'यह सुविधा VIP सदस्यों के लिए आरक्षित है।')
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'reason', CASE WHEN v_feature.access_level = 'free' THEN 'free_unlimited' ELSE 'both_eligible' END,
    'daily_limit', v_feature.daily_limit,
    'monthly_limit', v_feature.monthly_limit
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_caller_crm_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_search_students(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_get_student_360(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_effective_feature_access(TEXT, TEXT) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
