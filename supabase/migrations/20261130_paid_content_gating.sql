-- ============================================================================
-- DISHA PYQ — Paid/Premium Content Gating (2026-11-30)
-- Additive only: adds is_premium flag to subjects/chapters/topics.
-- Admin-only writes are already enforced by existing curriculum RLS policies.
-- No existing rows are modified (default false).
-- ============================================================================
ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS is_premium BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.chapters
  ADD COLUMN IF NOT EXISTS is_premium BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.topics
  ADD COLUMN IF NOT EXISTS is_premium BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_subjects_premium
  ON public.subjects (is_premium) WHERE is_premium;
CREATE INDEX IF NOT EXISTS idx_chapters_premium
  ON public.chapters (is_premium) WHERE is_premium;
CREATE INDEX IF NOT EXISTS idx_topics_premium
  ON public.topics (is_premium) WHERE is_premium;

NOTIFY pgrst, 'reload schema';
