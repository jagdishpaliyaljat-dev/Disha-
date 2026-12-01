-- Current Affairs Hierarchy: Chapter -> Topic -> Sub-Topic -> MCQs + In-App Drive PDF

CREATE TABLE IF NOT EXISTS public.current_affairs_chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  month_tag TEXT DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.current_affairs_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id UUID NOT NULL REFERENCES public.current_affairs_chapters(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.current_affairs_subtopics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES public.current_affairs_topics(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT DEFAULT '',
  pdf_drive_url TEXT DEFAULT '',
  pdf_title TEXT DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.current_affairs_mcqs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subtopic_id UUID NOT NULL REFERENCES public.current_affairs_subtopics(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  option_a TEXT NOT NULL,
  option_b TEXT NOT NULL,
  option_c TEXT NOT NULL,
  option_d TEXT NOT NULL,
  correct_option TEXT NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
  explanation TEXT DEFAULT '',
  exam_tag TEXT DEFAULT 'Current Affairs',
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_ca_topics_chapter ON public.current_affairs_topics(chapter_id, display_order);
CREATE INDEX IF NOT EXISTS idx_ca_subtopics_topic ON public.current_affairs_subtopics(topic_id, display_order);
CREATE INDEX IF NOT EXISTS idx_ca_mcqs_subtopic ON public.current_affairs_mcqs(subtopic_id, display_order);

ALTER TABLE public.current_affairs_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.current_affairs_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.current_affairs_subtopics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.current_affairs_mcqs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read ca chapters" ON public.current_affairs_chapters;
CREATE POLICY "Public read ca chapters" ON public.current_affairs_chapters
  FOR SELECT TO authenticated, anon USING (is_published = true);

DROP POLICY IF EXISTS "Public read ca topics" ON public.current_affairs_topics;
CREATE POLICY "Public read ca topics" ON public.current_affairs_topics
  FOR SELECT TO authenticated, anon USING (is_published = true);

DROP POLICY IF EXISTS "Public read ca subtopics" ON public.current_affairs_subtopics;
CREATE POLICY "Public read ca subtopics" ON public.current_affairs_subtopics
  FOR SELECT TO authenticated, anon USING (is_published = true);

DROP POLICY IF EXISTS "Public read ca mcqs" ON public.current_affairs_mcqs;
CREATE POLICY "Public read ca mcqs" ON public.current_affairs_mcqs
  FOR SELECT TO authenticated, anon USING (true);

DROP POLICY IF EXISTS "Admins manage ca chapters" ON public.current_affairs_chapters;
CREATE POLICY "Admins manage ca chapters" ON public.current_affairs_chapters
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (role = 'admin' OR staff_role = 'super_admin')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (role = 'admin' OR staff_role = 'super_admin')));

DROP POLICY IF EXISTS "Admins manage ca topics" ON public.current_affairs_topics;
CREATE POLICY "Admins manage ca topics" ON public.current_affairs_topics
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (role = 'admin' OR staff_role = 'super_admin')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (role = 'admin' OR staff_role = 'super_admin')));

DROP POLICY IF EXISTS "Admins manage ca subtopics" ON public.current_affairs_subtopics;
CREATE POLICY "Admins manage ca subtopics" ON public.current_affairs_subtopics
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (role = 'admin' OR staff_role = 'super_admin')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (role = 'admin' OR staff_role = 'super_admin')));

DROP POLICY IF EXISTS "Admins manage ca mcqs" ON public.current_affairs_mcqs;
CREATE POLICY "Admins manage ca mcqs" ON public.current_affairs_mcqs
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (role = 'admin' OR staff_role = 'super_admin')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND (role = 'admin' OR staff_role = 'super_admin')));
