-- ============================================================
-- Migration: 20261129_fix_user_activity_and_detail_rpc.sql
-- Description:
-- 1. Updates get_user_detail_activity to combine both public.quiz_attempts
--    and legacy public.attempts so past and current quiz records are fully visible.
-- 2. Synthesizes activity timeline events from attempts when user_activity_log is empty.
-- 3. Updates get_top_active_users to aggregate both tables with correct column names.
-- ============================================================

-- 1. Drop existing get_top_active_users and recreate with unified attempts
DROP FUNCTION IF EXISTS public.get_top_active_users(integer, integer);

CREATE OR REPLACE FUNCTION public.get_top_active_users(p_limit int DEFAULT 50, p_days int DEFAULT 30)
RETURNS TABLE(
  user_id       uuid,
  user_email    text,
  user_name     text,
  district      text,
  platform      text,
  total_attempts bigint,
  avg_score     numeric,
  last_active   timestamptz,
  total_sessions bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  WITH combined_user_attempts AS (
    SELECT q.user_id, q.score_pct, q.created_at FROM public.quiz_attempts q
    UNION ALL
    SELECT 
      a.user_id,
      ROUND(CASE WHEN COALESCE(a.total_questions, 0) > 0 THEN (COALESCE(a.score, 0)::numeric / a.total_questions) * 100 ELSE 0 END, 1) AS score_pct,
      a.created_at
    FROM public.attempts a
  )
  SELECT
    u.id                                             AS user_id,
    u.email::text                                    AS user_email,
    COALESCE(p.display_name, u.raw_user_meta_data->>'full_name', 'Student')::text AS user_name,
    COALESCE(u.raw_user_meta_data->>'district', p.target_exam, '—')::text AS district,
    COALESCE(
      (SELECT us.platform FROM public.user_sessions us
       WHERE us.user_id = u.id ORDER BY us.started_at DESC LIMIT 1),
      'web'
    )::text                                          AS platform,
    COUNT(qa.user_id)::bigint                        AS total_attempts,
    ROUND(AVG(qa.score_pct), 1)::numeric             AS avg_score,
    MAX(GREATEST(
      u.last_sign_in_at,
      (SELECT MAX(ual.created_at) FROM public.user_activity_log ual WHERE ual.user_id = u.id)
    ))                                               AS last_active,
    COUNT(DISTINCT us.id)::bigint                    AS total_sessions
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  LEFT JOIN combined_user_attempts qa
         ON qa.user_id = u.id
        AND qa.created_at >= now() - (p_days || ' days')::interval
  LEFT JOIN public.user_sessions us
         ON us.user_id = u.id
        AND us.started_at >= now() - (p_days || ' days')::interval
  WHERE u.created_at IS NOT NULL
  GROUP BY u.id, u.email, p.display_name, p.target_exam, u.raw_user_meta_data
  ORDER BY total_attempts DESC NULLS LAST
  LIMIT p_limit;
END;
$$;

-- 2. Unified get_user_detail_activity RPC
CREATE OR REPLACE FUNCTION public.get_user_detail_activity(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_attempts jsonb;
  v_events   jsonb;
  v_subjects jsonb;
BEGIN
  -- Combine quiz_attempts and legacy attempts
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_attempts
  FROM (
    SELECT 
      id::text,
      COALESCE(topic_name, topic_id, 'Practice Session') AS topic_name,
      COALESCE(subject, 'General') AS subject,
      COALESCE(total_q, 1) AS total_q,
      COALESCE(correct_q, 0) AS correct_q,
      COALESCE(wrong_q, 0) AS wrong_q,
      COALESCE(score_pct, 0) AS score_pct,
      COALESCE(duration_sec, 0) AS duration_sec,
      COALESCE(platform, 'web') AS platform,
      created_at
    FROM public.quiz_attempts
    WHERE user_id = p_user_id

    UNION ALL

    SELECT
      id::text,
      COALESCE(topic_id, 'Practice Quiz') AS topic_name,
      COALESCE(subject_id, 'General') AS subject,
      COALESCE(total_questions, 1) AS total_q,
      COALESCE(score, 0) AS correct_q,
      GREATEST(0, COALESCE(total_questions, 1) - COALESCE(score, 0)) AS wrong_q,
      ROUND(CASE WHEN COALESCE(total_questions, 0) > 0 THEN (COALESCE(score, 0)::numeric / total_questions) * 100 ELSE 0 END, 1) AS score_pct,
      COALESCE(time_spent_seconds, 0) AS duration_sec,
      'web' AS platform,
      created_at
    FROM public.attempts
    WHERE user_id = p_user_id

    ORDER BY created_at DESC
    LIMIT 50
  ) t;

  -- Activity Events (user_activity_log + attempts fallback)
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_events
  FROM (
    SELECT id::text, event_name, properties, platform, app_version, created_at
    FROM public.user_activity_log
    WHERE user_id = p_user_id

    UNION ALL

    SELECT 
      id::text, 
      'quiz_complete' AS event_name, 
      jsonb_build_object('topic_id', topic_id, 'score', score, 'total_questions', total_questions) AS properties,
      'web' AS platform,
      '1.0.73' AS app_version,
      created_at
    FROM public.attempts
    WHERE user_id = p_user_id
      AND NOT EXISTS (SELECT 1 FROM public.user_activity_log WHERE user_id = p_user_id)

    ORDER BY created_at DESC
    LIMIT 30
  ) t;

  -- Subject breakdown
  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  INTO v_subjects
  FROM (
    SELECT
      subject,
      COUNT(*) AS attempts,
      ROUND(AVG(score_pct), 1) AS avg_score
    FROM (
      SELECT COALESCE(subject, 'General') AS subject, COALESCE(score_pct, 0) AS score_pct
      FROM public.quiz_attempts
      WHERE user_id = p_user_id
      UNION ALL
      SELECT 
        COALESCE(subject_id, 'General') AS subject,
        ROUND(CASE WHEN COALESCE(total_questions, 0) > 0 THEN (COALESCE(score, 0)::numeric / total_questions) * 100 ELSE 0 END, 1) AS score_pct
      FROM public.attempts
      WHERE user_id = p_user_id
    ) combined_sub
    GROUP BY subject
    ORDER BY attempts DESC
  ) t;

  RETURN jsonb_build_object(
    'attempts', v_attempts,
    'events',   v_events,
    'subjects', v_subjects
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_top_active_users(int, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_detail_activity(uuid) TO anon, authenticated;
