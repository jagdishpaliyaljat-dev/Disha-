-- Generated from exact live function definitions on 2026-11-29.
-- Fixes: pinned search_path + admin authorization + least-privilege grants.

-- get_admin_telemetry_summary() [admin-guarded]
CREATE OR REPLACE FUNCTION public.get_admin_telemetry_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
  SET search_path = public
AS $function$
DECLARE
  v_total_students bigint;
  v_active_24h bigint;
  v_total_attempts bigint;
  v_today_attempts bigint;
  v_total_questions bigint;
  v_total_subjects bigint;
  v_total_chapters bigint;
  v_total_tests bigint;
  v_total_submissions bigint;
  v_total_reports bigint;
  v_active_broadcasts bigint;
  v_exam_breakdown jsonb;
  v_subject_breakdown jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'अनधिकृत: केवल प्रशासक ही यह डेटा देख सकते हैं।';
  END IF;
  SELECT count(*) INTO v_total_students FROM public.profiles;

  SELECT count(*) INTO v_active_24h 
  FROM public.profiles 
  WHERE updated_at >= (now() - interval '24 hours');

  SELECT count(*) INTO v_total_attempts FROM public.attempts;
  SELECT count(*) INTO v_today_attempts 
  FROM public.attempts 
  WHERE created_at >= date_trunc('day', now());

  SELECT count(*) INTO v_total_questions FROM public.questions;
  SELECT count(*) INTO v_total_subjects FROM public.subjects;
  SELECT count(*) INTO v_total_chapters FROM public.chapters;

  SELECT count(*) INTO v_total_tests FROM public.live_tests;
  SELECT count(*) INTO v_total_submissions FROM public.live_test_submissions;

  SELECT count(*) INTO v_total_reports FROM public.question_reports WHERE status = 'pending' OR status IS NULL;
  SELECT count(*) INTO v_active_broadcasts FROM public.broadcast_notifications WHERE is_active = true;

  SELECT coalesce(jsonb_object_agg(coalesce(target_exam, 'General'), cnt), '{}'::jsonb)
  INTO v_exam_breakdown
  FROM (
    SELECT coalesce(nullif(target_exam, ''), 'General') as target_exam, count(*) as cnt 
    FROM public.profiles 
    GROUP BY 1
    ORDER BY cnt DESC
    LIMIT 8
  ) t;

  SELECT coalesce(jsonb_object_agg(subject_id, cnt), '{}'::jsonb)
  INTO v_subject_breakdown
  FROM (
    SELECT coalesce(nullif(subject_id, ''), 'General PYQ') as subject_id, count(*) as cnt
    FROM public.attempts
    GROUP BY 1
    ORDER BY cnt DESC
    LIMIT 6
  ) s;

  RETURN jsonb_build_object(
    'total_students', v_total_students,
    'active_24h', v_active_24h,
    'total_attempts', v_total_attempts,
    'today_attempts', v_today_attempts,
    'total_questions', v_total_questions,
    'total_subjects', v_total_subjects,
    'total_chapters', v_total_chapters,
    'total_tests', v_total_tests,
    'total_submissions', v_total_submissions,
    'total_reports', v_total_reports,
    'active_broadcasts', v_active_broadcasts,
    'exam_breakdown', v_exam_breakdown,
    'subject_breakdown', v_subject_breakdown,
    'timestamp', now()
  );
END;
$function$;

-- get_admin_user_funnel(p_days integer) [admin-guarded]
CREATE OR REPLACE FUNCTION public.get_admin_user_funnel(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
  SET search_path = public
AS $function$
DECLARE
  v_since       timestamptz := now() - (p_days || ' days')::interval;
  v_total       int;
  v_logged_in   int;
  v_attempted   int;
  v_returned    int;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'अनधिकृत: केवल प्रशासक ही यह डेटा देख सकते हैं।';
  END IF;
  SELECT COUNT(*) INTO v_total
  FROM auth.users
  WHERE created_at >= v_since;

  SELECT COUNT(*) INTO v_logged_in
  FROM auth.users
  WHERE created_at >= v_since
    AND last_sign_in_at IS NOT NULL;

  SELECT COUNT(DISTINCT user_id) INTO v_attempted
  FROM public.quiz_attempts
  WHERE created_at >= v_since;

  SELECT COUNT(*) INTO v_returned
  FROM (
    SELECT user_id
    FROM public.user_sessions
    WHERE started_at >= v_since
    GROUP BY user_id
    HAVING COUNT(*) >= 2
  ) sub;

  RETURN jsonb_build_object(
    'period_days',    p_days,
    'registered',     v_total,
    'logged_in',      v_logged_in,
    'login_pct',      ROUND(CASE WHEN v_total > 0 THEN v_logged_in * 100.0 / v_total ELSE 0 END, 1),
    'attempted_quiz', v_attempted,
    'quiz_pct',       ROUND(CASE WHEN v_logged_in > 0 THEN v_attempted * 100.0 / v_logged_in ELSE 0 END, 1),
    'returned',       v_returned,
    'return_pct',     ROUND(CASE WHEN v_attempted > 0 THEN v_returned * 100.0 / v_attempted ELSE 0 END, 1)
  );
END;
$function$;

-- get_feature_adoption(p_days integer) [admin-guarded]
CREATE OR REPLACE FUNCTION public.get_feature_adoption(p_days integer DEFAULT 30)
 RETURNS TABLE(feature_name text, feature_label text, unique_users bigint, adoption_pct numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
  SET search_path = public
AS $function$
DECLARE
  v_total_users bigint;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'अनधिकृत: केवल प्रशासक ही यह डेटा देख सकते हैं।';
  END IF;
  SELECT COUNT(DISTINCT id) INTO v_total_users
  FROM auth.users
  WHERE last_sign_in_at >= now() - (p_days || ' days')::interval;

  IF v_total_users = 0 THEN v_total_users := 1; END IF;

  RETURN QUERY
  SELECT
    al.event_name,
    CASE al.event_name
      WHEN 'pyq_paper_view'   THEN 'PYQ Vault'
      WHEN 'quiz_start'       THEN 'Quiz/Practice'
      WHEN 'bookmark_add'     THEN 'Bookmarks'
      WHEN 'search_query'     THEN 'Search'
      WHEN 'tab_view_tests'   THEN 'Live Tests'
      WHEN 'tab_view_ai'      THEN 'AI Tutor'
      WHEN 'tab_view_profile' THEN 'Profile'
      ELSE al.event_name
    END::text AS feature_label,
    COUNT(DISTINCT al.user_id) AS unique_users,
    ROUND(COUNT(DISTINCT al.user_id) * 100.0 / v_total_users, 1) AS adoption_pct
  FROM public.user_activity_log al
  WHERE al.created_at >= now() - (p_days || ' days')::interval
    AND al.event_name IN (
      'pyq_paper_view','quiz_start','bookmark_add',
      'search_query','tab_view_tests','tab_view_ai','tab_view_profile'
    )
  GROUP BY al.event_name
  ORDER BY unique_users DESC;
END;
$function$;

-- get_site_traffic_summary(p_days integer) [admin-guarded]
CREATE OR REPLACE FUNCTION public.get_site_traffic_summary(p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
  SET search_path = public
AS $function$
DECLARE
  v_history jsonb;
  v_total_visits bigint;
  v_unique_visitors bigint;
  v_mobile_visits bigint;
  v_desktop_visits bigint;
  v_app_downloads bigint;
  v_aggregated_hours jsonb := '{}'::jsonb;
  v_aggregated_districts jsonb := '{}'::jsonb;
  r RECORD;
  k TEXT;
  v_val BIGINT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'अनधिकृत: केवल प्रशासक ही यह डेटा देख सकते हैं।';
  END IF;
  -- Aggregate history rows
  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.date ASC), '[]'::jsonb)
  INTO v_history
  FROM (
    SELECT 
      date,
      total_visits,
      unique_visitors,
      mobile_visits,
      desktop_visits,
      logged_in_visits,
      guest_visits,
      sources,
      pages,
      hourly_distribution,
      district_distribution,
      app_download_clicks
    FROM public.site_daily_traffic
    WHERE date >= (current_date - p_days)
    ORDER BY date ASC
  ) t;

  -- Aggregate total counters
  SELECT 
    coalesce(sum(total_visits), 0),
    coalesce(sum(unique_visitors), 0),
    coalesce(sum(mobile_visits), 0),
    coalesce(sum(desktop_visits), 0),
    coalesce(sum(app_download_clicks), 0)
  INTO 
    v_total_visits,
    v_unique_visitors,
    v_mobile_visits,
    v_desktop_visits,
    v_app_downloads
  FROM public.site_daily_traffic
  WHERE date >= (current_date - p_days);

  -- Aggregate 24-hour and district distribution across all dates in range
  FOR r IN 
    SELECT hourly_distribution, district_distribution 
    FROM public.site_daily_traffic 
    WHERE date >= (current_date - p_days)
  LOOP
    IF r.hourly_distribution IS NOT NULL THEN
      FOR k IN SELECT jsonb_object_keys(r.hourly_distribution)
      LOOP
        v_val := (r.hourly_distribution->>k)::bigint;
        v_aggregated_hours := jsonb_set(
          v_aggregated_hours,
          ARRAY[k],
          to_jsonb(coalesce((v_aggregated_hours->>k)::bigint, 0) + v_val)
        );
      END LOOP;
    END IF;

    IF r.district_distribution IS NOT NULL THEN
      FOR k IN SELECT jsonb_object_keys(r.district_distribution)
      LOOP
        v_val := (r.district_distribution->>k)::bigint;
        v_aggregated_districts := jsonb_set(
          v_aggregated_districts,
          ARRAY[k],
          to_jsonb(coalesce((v_aggregated_districts->>k)::bigint, 0) + v_val)
        );
      END LOOP;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'history', v_history,
    'total_visits', v_total_visits,
    'unique_visitors', v_unique_visitors,
    'mobile_visits', v_mobile_visits,
    'desktop_visits', v_desktop_visits,
    'app_downloads', v_app_downloads,
    'hourly_distribution', v_aggregated_hours,
    'district_distribution', v_aggregated_districts
  );
END;
$function$;

-- get_subject_analytics(p_days integer) [admin-guarded]
CREATE OR REPLACE FUNCTION public.get_subject_analytics(p_days integer DEFAULT 30)
 RETURNS TABLE(subject text, total_attempts bigint, avg_score numeric, weak_pct numeric, unique_students bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
  SET search_path = public
AS $function$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'अनधिकृत: केवल प्रशासक ही यह डेटा देख सकते हैं।';
  END IF;
  RETURN QUERY
  SELECT
    qa.subject,
    COUNT(*)                            AS total_attempts,
    ROUND(AVG(qa.score_pct), 1)         AS avg_score,
    ROUND(
      COUNT(*) FILTER (WHERE qa.score_pct < 50) * 100.0 / NULLIF(COUNT(*), 0), 1
    )                                   AS weak_pct,
    COUNT(DISTINCT qa.user_id)          AS unique_students
  FROM public.quiz_attempts qa
  WHERE qa.created_at >= now() - (p_days || ' days')::interval
    AND qa.subject IS NOT NULL
  GROUP BY qa.subject
  ORDER BY total_attempts DESC;
END;
$function$;

-- get_top_active_users(p_limit integer, p_days integer) [admin-guarded]
CREATE OR REPLACE FUNCTION public.get_top_active_users(p_limit integer DEFAULT 50, p_days integer DEFAULT 30)
 RETURNS TABLE(user_id uuid, user_email text, user_name text, district text, platform text, total_attempts bigint, avg_score numeric, last_active timestamp with time zone, total_sessions bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
  SET search_path = public
AS $function$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'अनधिकृत: केवल प्रशासक ही यह डेटा देख सकते हैं।';
  END IF;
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
$function$;

-- get_user_detail_activity(p_user_id uuid) [admin-guarded]
CREATE OR REPLACE FUNCTION public.get_user_detail_activity(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
  SET search_path = public
AS $function$
DECLARE
  v_attempts jsonb;
  v_events   jsonb;
  v_subjects jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'अनधिकृत: केवल प्रशासक ही यह डेटा देख सकते हैं।';
  END IF;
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
$function$;

-- record_site_visit(p_page text, p_source text, p_device text, p_is_logged_in boolean, p_is_unique boolean, p_is_download_click boolean) [public write]
CREATE OR REPLACE FUNCTION public.record_site_visit(p_page text DEFAULT '/'::text, p_source text DEFAULT 'direct'::text, p_device text DEFAULT 'mobile'::text, p_is_logged_in boolean DEFAULT false, p_is_unique boolean DEFAULT false, p_is_download_click boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
  SET search_path = public
AS $function$
DECLARE
  v_now_ist TIMESTAMP WITH TIME ZONE := timezone('Asia/Kolkata', now());
  v_today DATE := (v_now_ist)::date;
  v_hour_str TEXT := lpad(extract(hour from v_now_ist)::int::text, 2, '0');
  v_safe_source TEXT := lower(coalesce(nullif(trim(p_source), ''), 'direct'));
  v_safe_page TEXT := lower(coalesce(nullif(trim(p_page), ''), '/'));
BEGIN
  INSERT INTO public.site_daily_traffic (
    date,
    total_visits,
    unique_visitors,
    mobile_visits,
    desktop_visits,
    logged_in_visits,
    guest_visits,
    sources,
    pages,
    hourly_distribution,
    app_download_clicks,
    updated_at
  )
  VALUES (
    v_today,
    1,
    CASE WHEN p_is_unique THEN 1 ELSE 0 END,
    CASE WHEN p_device = 'desktop' THEN 0 ELSE 1 END,
    CASE WHEN p_device = 'desktop' THEN 1 ELSE 0 END,
    CASE WHEN p_is_logged_in THEN 1 ELSE 0 END,
    CASE WHEN p_is_logged_in THEN 0 ELSE 1 END,
    jsonb_build_object(v_safe_source, 1),
    jsonb_build_object(v_safe_page, 1),
    jsonb_build_object(v_hour_str, 1),
    CASE WHEN p_is_download_click THEN 1 ELSE 0 END,
    now()
  )
  ON CONFLICT (date) DO UPDATE SET
    total_visits = site_daily_traffic.total_visits + 1,
    unique_visitors = site_daily_traffic.unique_visitors + (CASE WHEN p_is_unique THEN 1 ELSE 0 END),
    mobile_visits = site_daily_traffic.mobile_visits + (CASE WHEN p_device = 'desktop' THEN 0 ELSE 1 END),
    desktop_visits = site_daily_traffic.desktop_visits + (CASE WHEN p_device = 'desktop' THEN 1 ELSE 0 END),
    logged_in_visits = site_daily_traffic.logged_in_visits + (CASE WHEN p_is_logged_in THEN 1 ELSE 0 END),
    guest_visits = site_daily_traffic.guest_visits + (CASE WHEN p_is_logged_in THEN 0 ELSE 1 END),
    sources = jsonb_set(
      coalesce(site_daily_traffic.sources, '{}'::jsonb),
      ARRAY[v_safe_source],
      to_jsonb(coalesce((site_daily_traffic.sources->>v_safe_source)::bigint, 0) + 1)
    ),
    pages = jsonb_set(
      coalesce(site_daily_traffic.pages, '{}'::jsonb),
      ARRAY[v_safe_page],
      to_jsonb(coalesce((site_daily_traffic.pages->>v_safe_page)::bigint, 0) + 1)
    ),
    hourly_distribution = jsonb_set(
      coalesce(site_daily_traffic.hourly_distribution, '{}'::jsonb),
      ARRAY[v_hour_str],
      to_jsonb(coalesce((site_daily_traffic.hourly_distribution->>v_hour_str)::bigint, 0) + 1)
    ),
    app_download_clicks = site_daily_traffic.app_download_clicks + (CASE WHEN p_is_download_click THEN 1 ELSE 0 END),
    updated_at = now();
END;
$function$;

-- record_site_visit(p_page text, p_source text, p_device text, p_is_logged_in boolean, p_is_unique boolean, p_is_download_click boolean, p_district text) [public write]
CREATE OR REPLACE FUNCTION public.record_site_visit(p_page text DEFAULT '/'::text, p_source text DEFAULT 'direct'::text, p_device text DEFAULT 'mobile'::text, p_is_logged_in boolean DEFAULT false, p_is_unique boolean DEFAULT false, p_is_download_click boolean DEFAULT false, p_district text DEFAULT 'जयपुर'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
  SET search_path = public
AS $function$
DECLARE
  v_now_ist TIMESTAMP WITH TIME ZONE := timezone('Asia/Kolkata', now());
  v_today DATE := (v_now_ist)::date;
  v_hour_str TEXT := lpad(extract(hour from v_now_ist)::int::text, 2, '0');
  v_safe_source TEXT := lower(coalesce(nullif(trim(p_source), ''), 'direct'));
  v_safe_page TEXT := lower(coalesce(nullif(trim(p_page), ''), '/'));
  v_safe_district TEXT := coalesce(nullif(trim(p_district), ''), 'जयपुर');
BEGIN
  INSERT INTO public.site_daily_traffic (
    date,
    total_visits,
    unique_visitors,
    mobile_visits,
    desktop_visits,
    logged_in_visits,
    guest_visits,
    sources,
    pages,
    hourly_distribution,
    district_distribution,
    app_download_clicks,
    updated_at
  )
  VALUES (
    v_today,
    1,
    CASE WHEN p_is_unique THEN 1 ELSE 0 END,
    CASE WHEN p_device = 'desktop' THEN 0 ELSE 1 END,
    CASE WHEN p_device = 'desktop' THEN 1 ELSE 0 END,
    CASE WHEN p_is_logged_in THEN 1 ELSE 0 END,
    CASE WHEN p_is_logged_in THEN 0 ELSE 1 END,
    jsonb_build_object(v_safe_source, 1),
    jsonb_build_object(v_safe_page, 1),
    jsonb_build_object(v_hour_str, 1),
    jsonb_build_object(v_safe_district, 1),
    CASE WHEN p_is_download_click THEN 1 ELSE 0 END,
    now()
  )
  ON CONFLICT (date) DO UPDATE SET
    total_visits = site_daily_traffic.total_visits + 1,
    unique_visitors = site_daily_traffic.unique_visitors + (CASE WHEN p_is_unique THEN 1 ELSE 0 END),
    mobile_visits = site_daily_traffic.mobile_visits + (CASE WHEN p_device = 'desktop' THEN 0 ELSE 1 END),
    desktop_visits = site_daily_traffic.desktop_visits + (CASE WHEN p_device = 'desktop' THEN 1 ELSE 0 END),
    logged_in_visits = site_daily_traffic.logged_in_visits + (CASE WHEN p_is_logged_in THEN 1 ELSE 0 END),
    guest_visits = site_daily_traffic.guest_visits + (CASE WHEN p_is_logged_in THEN 0 ELSE 1 END),
    sources = jsonb_set(
      coalesce(site_daily_traffic.sources, '{}'::jsonb),
      ARRAY[v_safe_source],
      to_jsonb(coalesce((site_daily_traffic.sources->>v_safe_source)::bigint, 0) + 1)
    ),
    pages = jsonb_set(
      coalesce(site_daily_traffic.pages, '{}'::jsonb),
      ARRAY[v_safe_page],
      to_jsonb(coalesce((site_daily_traffic.pages->>v_safe_page)::bigint, 0) + 1)
    ),
    hourly_distribution = jsonb_set(
      coalesce(site_daily_traffic.hourly_distribution, '{}'::jsonb),
      ARRAY[v_hour_str],
      to_jsonb(coalesce((site_daily_traffic.hourly_distribution->>v_hour_str)::bigint, 0) + 1)
    ),
    district_distribution = jsonb_set(
      coalesce(site_daily_traffic.district_distribution, '{}'::jsonb),
      ARRAY[v_safe_district],
      to_jsonb(coalesce((site_daily_traffic.district_distribution->>v_safe_district)::bigint, 0) + 1)
    ),
    app_download_clicks = site_daily_traffic.app_download_clicks + (CASE WHEN p_is_download_click THEN 1 ELSE 0 END),
    updated_at = now();
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_admin_telemetry_summary() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_admin_user_funnel(p_days integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_feature_adoption(p_days integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_site_traffic_summary(p_days integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_subject_analytics(p_days integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_top_active_users(p_limit integer, p_days integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_user_detail_activity(p_user_id uuid) FROM PUBLIC, anon;