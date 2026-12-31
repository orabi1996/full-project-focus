-- ============================================================================
-- Migration: 20261231162000_fix_performance_360_and_movements_rpcs.sql
-- Purpose:
--   1. Align all Performance 360° RPCs (and both overload signatures) with live
--      Postgres table schemas & CHECK constraints ('open', 'eligible',
--      'not_started', 'finalized', real column names on performance_goals,
--      performance_cycle_participants, performance_review_assignments,
--      goal_progress_history).
--   2. Fix apply_employee_movement_atomic (replace nonexistent employees.grade
--      with job_grade, sync manager_employee_id alongside manager_id, sync
--      employees salary columns -> triggers salary_profiles sync).
-- ============================================================================

-- 1. Canonical 2-arg get_performance_kpis_atomic + delegate 1-arg wrapper
CREATE OR REPLACE FUNCTION public.get_performance_kpis_atomic(
  p_cycle_id uuid DEFAULT NULL::uuid,
  p_company_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_company_id uuid;
  v_cycle_id uuid;
  v_active_cycles integer := 0;
  v_total_participants integer := 0;
  v_completed_reviews integer := 0;
  v_pending_reviews integer := 0;
  v_self_total integer := 0;
  v_self_done integer := 0;
  v_mgr_total integer := 0;
  v_mgr_done integer := 0;
  v_peer_total integer := 0;
  v_peer_done integer := 0;
  v_completion_rate numeric(5,2) := 0;
  v_avg_score numeric(4,2) := 0;
  v_top_performers integer := 0;
  v_pip_count integer := 0;
  v_idp_count integer := 0;
  v_nine_box_counts jsonb;
  v_rating_distribution jsonb;
BEGIN
  v_company_id := COALESCE(p_company_id, public.current_company_id());
  v_cycle_id := p_cycle_id;

  IF v_cycle_id IS NULL THEN
    SELECT id INTO v_cycle_id
    FROM public.performance_cycles
    WHERE (v_company_id IS NULL OR company_id = v_company_id)
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  SELECT COUNT(*) INTO v_active_cycles
  FROM public.performance_cycles
  WHERE (v_company_id IS NULL OR company_id = v_company_id)
    AND status IN ('open', 'review_in_progress', 'calibration');

  SELECT COUNT(*) INTO v_total_participants
  FROM public.performance_cycle_participants p
  WHERE (v_cycle_id IS NOT NULL AND p.cycle_id = v_cycle_id)
     OR (v_cycle_id IS NULL AND (v_company_id IS NULL OR p.company_id = v_company_id));

  SELECT
    COUNT(*) FILTER (WHERE status IN ('submitted', 'finalized')),
    COUNT(*) FILTER (WHERE status NOT IN ('submitted', 'finalized')),
    COUNT(*) FILTER (WHERE review_type = 'self'),
    COUNT(*) FILTER (WHERE review_type = 'self' AND status IN ('submitted', 'finalized')),
    COUNT(*) FILTER (WHERE review_type = 'manager'),
    COUNT(*) FILTER (WHERE review_type = 'manager' AND status IN ('submitted', 'finalized')),
    COUNT(*) FILTER (WHERE review_type = 'peer'),
    COUNT(*) FILTER (WHERE review_type = 'peer' AND status IN ('submitted', 'finalized'))
  INTO
    v_completed_reviews, v_pending_reviews,
    v_self_total, v_self_done,
    v_mgr_total, v_mgr_done,
    v_peer_total, v_peer_done
  FROM public.performance_review_assignments a
  WHERE (v_cycle_id IS NOT NULL AND a.cycle_id = v_cycle_id)
     OR (v_cycle_id IS NULL AND (v_company_id IS NULL OR a.company_id = v_company_id));

  IF (v_completed_reviews + v_pending_reviews) > 0 THEN
    v_completion_rate := ROUND((v_completed_reviews::numeric / (v_completed_reviews + v_pending_reviews)::numeric) * 100.0, 1);
  END IF;

  SELECT
    COALESCE(ROUND(AVG(COALESCE(calibrated_score, final_overall_score, final_score)), 2), 0),
    COUNT(*) FILTER (WHERE COALESCE(calibrated_score, final_overall_score, final_score) >= 4.5)
  INTO v_avg_score, v_top_performers
  FROM public.performance_cycle_participants p
  WHERE ((v_cycle_id IS NOT NULL AND p.cycle_id = v_cycle_id)
     OR (v_cycle_id IS NULL AND (v_company_id IS NULL OR p.company_id = v_company_id)))
    AND COALESCE(calibrated_score, final_overall_score, final_score) IS NOT NULL;

  SELECT jsonb_build_object(
    '1A', COUNT(*) FILTER (WHERE nine_box_cell IN ('1A', 'future_leader')),
    '1B', COUNT(*) FILTER (WHERE nine_box_cell IN ('1B', 'high_performer')),
    '1C', COUNT(*) FILTER (WHERE nine_box_cell IN ('1C', 'solid_professional')),
    '2A', COUNT(*) FILTER (WHERE nine_box_cell IN ('2A', 'emerging_talent')),
    '2B', COUNT(*) FILTER (WHERE nine_box_cell IN ('2B', 'core_player')),
    '2C', COUNT(*) FILTER (WHERE nine_box_cell IN ('2C', 'effective_contributor')),
    '3A', COUNT(*) FILTER (WHERE nine_box_cell IN ('3A', 'enigma')),
    '3B', COUNT(*) FILTER (WHERE nine_box_cell IN ('3B', 'dilemma')),
    '3C', COUNT(*) FILTER (WHERE nine_box_cell IN ('3C', 'action_plan')),
    'future_leader', COUNT(*) FILTER (WHERE nine_box_cell IN ('1A', 'future_leader')),
    'high_performer', COUNT(*) FILTER (WHERE nine_box_cell IN ('1B', 'high_performer')),
    'solid_professional', COUNT(*) FILTER (WHERE nine_box_cell IN ('1C', 'solid_professional')),
    'emerging_talent', COUNT(*) FILTER (WHERE nine_box_cell IN ('2A', 'emerging_talent')),
    'core_player', COUNT(*) FILTER (WHERE nine_box_cell IN ('2B', 'core_player')),
    'effective_contributor', COUNT(*) FILTER (WHERE nine_box_cell IN ('2C', 'effective_contributor')),
    'enigma', COUNT(*) FILTER (WHERE nine_box_cell IN ('3A', 'enigma')),
    'dilemma', COUNT(*) FILTER (WHERE nine_box_cell IN ('3B', 'dilemma')),
    'action_plan', COUNT(*) FILTER (WHERE nine_box_cell IN ('3C', 'action_plan'))
  ) INTO v_nine_box_counts
  FROM public.performance_cycle_participants p
  WHERE (v_cycle_id IS NOT NULL AND p.cycle_id = v_cycle_id)
     OR (v_cycle_id IS NULL AND (v_company_id IS NULL OR p.company_id = v_company_id));

  SELECT jsonb_build_object(
    'exceptional', COUNT(*) FILTER (WHERE COALESCE(calibrated_score, final_overall_score, final_score) >= 4.5),
    'exceeds', COUNT(*) FILTER (WHERE COALESCE(calibrated_score, final_overall_score, final_score) >= 3.8 AND COALESCE(calibrated_score, final_overall_score, final_score) < 4.5),
    'meets', COUNT(*) FILTER (WHERE COALESCE(calibrated_score, final_overall_score, final_score) >= 3.0 AND COALESCE(calibrated_score, final_overall_score, final_score) < 3.8),
    'needs_improvement', COUNT(*) FILTER (WHERE COALESCE(calibrated_score, final_overall_score, final_score) >= 2.0 AND COALESCE(calibrated_score, final_overall_score, final_score) < 3.0),
    'unsatisfactory', COUNT(*) FILTER (WHERE COALESCE(calibrated_score, final_overall_score, final_score) < 2.0 AND COALESCE(calibrated_score, final_overall_score, final_score) IS NOT NULL)
  ) INTO v_rating_distribution
  FROM public.performance_cycle_participants p
  WHERE (v_cycle_id IS NOT NULL AND p.cycle_id = v_cycle_id)
     OR (v_cycle_id IS NULL AND (v_company_id IS NULL OR p.company_id = v_company_id));

  SELECT COUNT(*) INTO v_pip_count
  FROM public.performance_improvement_plans x
  WHERE x.status = 'active'
    AND (v_company_id IS NULL OR x.company_id = v_company_id);

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'development_plans') THEN
    SELECT COUNT(*) INTO v_idp_count
    FROM public.development_plans x
    WHERE x.status = 'active'
      AND (v_company_id IS NULL OR x.company_id = v_company_id);
  END IF;

  RETURN jsonb_build_object(
    'cycle_id', v_cycle_id,
    'cycleId', v_cycle_id,
    'active_cycles_count', v_active_cycles,
    'total_participants', v_total_participants,
    'totalParticipants', v_total_participants,
    'completed_reviews', v_completed_reviews,
    'completedReviews', v_completed_reviews,
    'pending_reviews', v_pending_reviews,
    'pendingReviews', v_pending_reviews,
    'self_review_completion_rate', CASE WHEN v_self_total > 0 THEN ROUND(v_self_done::numeric * 100 / v_self_total, 1) ELSE 0 END,
    'manager_review_completion_rate', CASE WHEN v_mgr_total > 0 THEN ROUND(v_mgr_done::numeric * 100 / v_mgr_total, 1) ELSE 0 END,
    'peer_review_completion_rate', CASE WHEN v_peer_total > 0 THEN ROUND(v_peer_done::numeric * 100 / v_peer_total, 1) ELSE 0 END,
    'completion_rate', v_completion_rate,
    'completionRate', v_completion_rate,
    'overall_completion_rate', v_completion_rate,
    'average_score', v_avg_score,
    'averageScore', v_avg_score,
    'top_performers_count', v_top_performers,
    'pip_count', v_pip_count,
    'idp_count', v_idp_count,
    'nine_box_distribution', v_nine_box_counts,
    'nineBoxDistribution', v_nine_box_counts,
    'nineBoxCounts', v_nine_box_counts,
    'rating_distribution', v_rating_distribution,
    'ratingDistribution', v_rating_distribution
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_performance_kpis_atomic(p_cycle_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT public.get_performance_kpis_atomic(p_cycle_id, NULL::uuid);
$$;

-- 2. Fix launch_performance_cycle_atomic (real columns + valid CHECK statuses)
CREATE OR REPLACE FUNCTION public.launch_performance_cycle_atomic(
  p_cycle_id uuid,
  p_target_department_ids uuid[] DEFAULT NULL::uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_cycle public.performance_cycles%ROWTYPE;
  v_participants int := 0;
  v_assignments int := 0;
  v_default_template_id uuid;
BEGIN
  IF auth.role() <> 'service_role' AND NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: إطلاق دورات التقييم متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cycle FROM public.performance_cycles WHERE id = p_cycle_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'دورة التقييم غير موجودة' USING ERRCODE = 'P0002';
  END IF;

  IF auth.role() <> 'service_role' AND v_cycle.company_id IS NOT NULL AND NOT private_sec.hr_can_access_company(v_cycle.company_id) THEN
    RAISE EXCEPTION 'غير مصرح: الدورة خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;

  IF v_cycle.status NOT IN ('draft', 'planned') THEN
    RAISE EXCEPTION 'لا يمكن إطلاق دورة تم إطلاقها أو إقفالها مسبقاً (الحالة الحالية: %)', v_cycle.status USING ERRCODE = '22023';
  END IF;

  SELECT id INTO v_default_template_id
  FROM public.review_templates
  WHERE company_id = v_cycle.company_id AND is_active = true
  ORDER BY created_at ASC
  LIMIT 1;

  INSERT INTO public.performance_cycle_participants (
    cycle_id, employee_id, company_id, department_id,
    employee_name_ar, employee_name_en, job_title, job_grade,
    manager_id, status
  )
  SELECT
    p_cycle_id, e.id, e.company_id, e.department_id,
    COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
    NULLIF(btrim(COALESCE(e.first_name_en, '') || ' ' || COALESCE(e.last_name_en, '')), ''),
    e.job_title, e.job_grade,
    COALESCE(e.manager_employee_id, e.manager_id),
    'eligible'
  FROM public.employees e
  WHERE e.status::text IN ('active', 'on_leave', 'probation')
    AND (v_cycle.company_id IS NULL OR e.company_id = v_cycle.company_id)
    AND (p_target_department_ids IS NULL OR e.department_id = ANY (p_target_department_ids))
  ON CONFLICT (cycle_id, employee_id) DO NOTHING;
  GET DIAGNOSTICS v_participants = ROW_COUNT;

  INSERT INTO public.performance_review_assignments (
    company_id, cycle_id, employee_id, reviewer_id, reviewer_employee_id,
    review_type, template_id, is_anonymous, status, due_date
  )
  SELECT
    p.company_id, p.cycle_id, p.employee_id, p.employee_id, p.employee_id,
    'self', v_default_template_id, false, 'not_started',
    COALESCE(v_cycle.self_review_end, v_cycle.self_review_deadline, v_cycle.end_date)
  FROM public.performance_cycle_participants p
  WHERE p.cycle_id = p_cycle_id
  ON CONFLICT (cycle_id, employee_id, reviewer_id, review_type) DO NOTHING;

  INSERT INTO public.performance_review_assignments (
    company_id, cycle_id, employee_id, reviewer_id, reviewer_employee_id,
    review_type, template_id, is_anonymous, status, due_date
  )
  SELECT
    p.company_id, p.cycle_id, p.employee_id, p.manager_id, p.manager_id,
    'manager', v_default_template_id, false, 'not_started',
    COALESCE(v_cycle.manager_review_end, v_cycle.manager_review_deadline, v_cycle.end_date)
  FROM public.performance_cycle_participants p
  WHERE p.cycle_id = p_cycle_id
    AND p.manager_id IS NOT NULL
    AND p.manager_id <> p.employee_id
  ON CONFLICT (cycle_id, employee_id, reviewer_id, review_type) DO NOTHING;

  SELECT COUNT(*) INTO v_assignments FROM public.performance_review_assignments WHERE cycle_id = p_cycle_id;

  UPDATE public.performance_cycles
  SET status = 'open',
      participants_count = (SELECT COUNT(*) FROM public.performance_cycle_participants WHERE cycle_id = p_cycle_id),
      updated_at = now()
  WHERE id = p_cycle_id;

  RETURN jsonb_build_object(
    'ok', true, 'success', true, 'status', 'open',
    'participants_enrolled', v_participants, 'assignments_generated', v_assignments
  );
END;
$$;

-- 3. Fix submit_performance_goal_atomic
CREATE OR REPLACE FUNCTION public.submit_performance_goal_atomic(
  p_cycle_id uuid, p_employee_id uuid, p_parent_goal_id uuid,
  p_category text, p_level text, p_title_ar text, p_title_en text,
  p_description text, p_metric_type text, p_start_value numeric,
  p_target_value numeric, p_weight numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_goal_id uuid;
  v_is_owner boolean := false;
  v_emp public.employees%ROWTYPE;
  v_cycle public.performance_cycles%ROWTYPE;
  v_norm_cat text;
  v_norm_level text;
  v_norm_measure text;
BEGIN
  SELECT * INTO v_emp FROM public.employees WHERE id = p_employee_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'الموظف غير موجود' USING ERRCODE = 'P0002'; END IF;

  SELECT * INTO v_cycle FROM public.performance_cycles WHERE id = p_cycle_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'دورة التقييم غير موجودة' USING ERRCODE = 'P0002'; END IF;
  IF v_cycle.is_locked THEN RAISE EXCEPTION 'دورة التقييم مقفلة ولا يمكن إضافة أهداف جديدة' USING ERRCODE = '22023'; END IF;
  IF v_cycle.company_id IS NOT NULL AND v_cycle.company_id <> v_emp.company_id THEN
    RAISE EXCEPTION 'دورة التقييم لا تتبع منشأة الموظف' USING ERRCODE = '42501';
  END IF;

  v_is_owner := (v_emp.user_id = auth.uid());
  IF auth.role() <> 'service_role' AND NOT (
    v_is_owner OR private_sec.hr_can_access_company(v_emp.company_id)
    OR EXISTS (SELECT 1 FROM public.employees mgr WHERE mgr.user_id = auth.uid() AND mgr.id = COALESCE(v_emp.manager_employee_id, v_emp.manager_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح بإضافة أهداف لهذا الموظف' USING ERRCODE = '42501';
  END IF;

  IF p_title_ar IS NULL OR btrim(p_title_ar) = '' THEN RAISE EXCEPTION 'عنوان الهدف مطلوب' USING ERRCODE = '22023'; END IF;

  v_norm_cat := CASE lower(COALESCE(p_category, 'individual'))
    WHEN 'departmental' THEN 'department' WHEN 'financial' THEN 'financial' WHEN 'customer' THEN 'customer'
    WHEN 'internal_process' THEN 'internal_process' WHEN 'learning_growth' THEN 'learning_growth'
    WHEN 'operational' THEN 'operational' WHEN 'strategic' THEN 'strategic' WHEN 'department' THEN 'department'
    WHEN 'company' THEN 'company' WHEN 'technical' THEN 'technical' WHEN 'behavioral' THEN 'behavioral'
    ELSE 'individual'
  END;

  v_norm_level := CASE lower(COALESCE(p_level, 'individual'))
    WHEN 'company' THEN 'company' WHEN 'department' THEN 'department' WHEN 'team' THEN 'team' ELSE 'individual'
  END;

  v_norm_measure := CASE lower(COALESCE(p_metric_type, 'percentage'))
    WHEN 'numeric' THEN 'numeric' WHEN 'currency' THEN 'currency'
    WHEN 'boolean' THEN 'boolean' WHEN 'milestone' THEN 'boolean' ELSE 'percentage'
  END;

  INSERT INTO public.performance_goals (
    company_id, cycle_id, employee_id, department_id, parent_goal_id,
    category, goal_level, title, title_ar, title_en, description,
    measurement_type, target_value, current_value, weight,
    start_date, end_date, status, progress_percentage, created_by
  ) VALUES (
    v_emp.company_id, p_cycle_id, p_employee_id, v_emp.department_id, p_parent_goal_id,
    v_norm_cat, v_norm_level, btrim(p_title_ar), btrim(p_title_ar), COALESCE(NULLIF(btrim(p_title_en), ''), btrim(p_title_ar)), p_description,
    v_norm_measure, COALESCE(p_target_value, 100), COALESCE(p_start_value, 0), LEAST(100, GREATEST(0, COALESCE(p_weight, 0))),
    v_cycle.start_date, v_cycle.end_date, 'active', 0, auth.uid()
  )
  RETURNING id INTO v_goal_id;

  RETURN jsonb_build_object('ok', true, 'success', true, 'goal_id', v_goal_id);
END;
$$;

-- 4. Unified update_goal_progress_atomic (5-arg canonical + 4-arg delegate)
CREATE OR REPLACE FUNCTION public.update_goal_progress_atomic(
  p_goal_id uuid, p_new_value numeric,
  p_percentage numeric DEFAULT NULL::numeric, p_note text DEFAULT NULL::text, p_evidence_url text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_goal public.performance_goals%ROWTYPE;
  v_cycle_locked boolean := false;
  v_is_owner boolean := false;
  v_final_progress numeric(5,2);
BEGIN
  IF auth.role() <> 'service_role' AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_goal FROM public.performance_goals WHERE id = p_goal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الهدف المحدد غير موجود' USING ERRCODE = 'P0002'; END IF;

  SELECT COALESCE(is_locked, false) INTO v_cycle_locked FROM public.performance_cycles WHERE id = v_goal.cycle_id;
  IF v_cycle_locked THEN RAISE EXCEPTION 'دورة التقييم مقفلة ولا يمكن تعديل الهدف' USING ERRCODE = '22023'; END IF;

  IF auth.role() <> 'service_role' THEN
    SELECT EXISTS (SELECT 1 FROM public.employees e WHERE e.id = v_goal.employee_id AND e.user_id = v_uid) INTO v_is_owner;
    IF NOT (
      public.has_role(v_uid, 'super_admin'::public.app_role)
      OR (v_is_owner AND public.can_access_core_company(v_goal.company_id))
      OR private_sec.hr_can_access_company(v_goal.company_id)
      OR EXISTS (
        SELECT 1 FROM public.employees emp
        JOIN public.employees mgr ON mgr.id = COALESCE(emp.manager_employee_id, emp.manager_id)
        WHERE emp.id = v_goal.employee_id AND mgr.user_id = v_uid
      )
    ) THEN
      RAISE EXCEPTION 'غير مصرح بتحديث هذا الهدف' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_percentage IS NOT NULL THEN
    v_final_progress := LEAST(100.00, GREATEST(0.00, p_percentage));
  ELSIF COALESCE(v_goal.target_value, 0) > 0 THEN
    v_final_progress := LEAST(100.00, GREATEST(0.00, ROUND((p_new_value / v_goal.target_value) * 100.00, 2)));
  ELSE
    v_final_progress := 100.00;
  END IF;

  INSERT INTO public.goal_progress_history (
    goal_id, previous_value, new_value, previous_progress, new_progress,
    percentage, notes, note, evidence_url, updated_by
  ) VALUES (
    p_goal_id, v_goal.current_value, p_new_value, v_goal.progress_percentage, v_final_progress,
    v_final_progress, p_note, p_note, p_evidence_url, v_uid
  );

  UPDATE public.performance_goals
  SET current_value = p_new_value,
      progress_percentage = v_final_progress,
      status = CASE WHEN v_final_progress >= 100.00 THEN 'completed' ELSE 'in_progress' END,
      updated_at = now()
  WHERE id = p_goal_id;

  RETURN jsonb_build_object('ok', true, 'success', true, 'goal_id', p_goal_id, 'new_value', p_new_value, 'new_percentage', v_final_progress, 'progress_percentage', v_final_progress);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_goal_progress_atomic(
  p_goal_id uuid, p_new_value numeric, p_percentage numeric, p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT public.update_goal_progress_atomic(p_goal_id, p_new_value, p_percentage, p_note, NULL::text);
$$;

-- 5. Fix assign_peer_reviewers_atomic
CREATE OR REPLACE FUNCTION public.assign_peer_reviewers_atomic(
  p_cycle_id uuid, p_target_employee_id uuid, p_peer_employee_ids uuid[], p_is_anonymous boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE v_cycle public.performance_cycles%ROWTYPE; v_count int := 0;
BEGIN
  IF auth.role() <> 'service_role' AND NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: تعيين مقيّمي الزملاء متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cycle FROM public.performance_cycles WHERE id = p_cycle_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'دورة التقييم غير موجودة' USING ERRCODE = 'P0002'; END IF;
  IF auth.role() <> 'service_role' AND v_cycle.company_id IS NOT NULL AND NOT private_sec.hr_can_access_company(v_cycle.company_id) THEN
    RAISE EXCEPTION 'غير مصرح: الدورة خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.performance_cycle_participants WHERE cycle_id = p_cycle_id AND employee_id = p_target_employee_id) THEN
    RAISE EXCEPTION 'الموظف غير مسجل في هذه الدورة' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.performance_review_assignments (
    company_id, cycle_id, employee_id, reviewer_id, reviewer_employee_id,
    review_type, is_anonymous, status, due_date
  )
  SELECT v_cycle.company_id, p_cycle_id, p_target_employee_id, peer.id, peer.id,
         'peer', COALESCE(p_is_anonymous, true), 'not_started', COALESCE(v_cycle.peer_review_end, v_cycle.end_date)
  FROM unnest(p_peer_employee_ids) AS peer_id
  JOIN public.employees peer ON peer.id = peer_id AND peer.company_id = v_cycle.company_id
  WHERE peer.id <> p_target_employee_id
  ON CONFLICT (cycle_id, employee_id, reviewer_id, review_type) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN jsonb_build_object('ok', true, 'success', true, 'assignments_count', v_count);
END;
$$;

-- 6. Unified submit_performance_review_atomic (6-arg canonical + 5-arg delegate)
CREATE OR REPLACE FUNCTION public.submit_performance_review_atomic(
  p_assignment_id uuid, p_scores jsonb,
  p_strengths_summary text DEFAULT NULL::text, p_growth_areas_summary text DEFAULT NULL::text,
  p_general_feedback text DEFAULT NULL::text, p_private_manager_notes text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_assign public.performance_review_assignments%ROWTYPE;
  v_cycle public.performance_cycles%ROWTYPE;
  v_company_id uuid;
  v_caller_emp_id uuid;
  v_review_id uuid;
  v_goal_weighted numeric := 0;
  v_goal_weights numeric := 0;
  v_goal_score numeric(4,2) := 0;
  v_comp_weighted numeric := 0;
  v_comp_weights numeric := 0;
  v_comp_score numeric(4,2) := 0;
  v_overall_score numeric(4,2) := 0;
  v_elem jsonb;
  v_item_score numeric;
  v_item_weight numeric;
  v_item_type text;
  v_eff_reviewer_id uuid;
  v_rating_label text;
BEGIN
  IF auth.role() <> 'service_role' AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_assign FROM public.performance_review_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'تكليف التقييم المحدد غير موجود' USING ERRCODE = 'P0002'; END IF;
  IF v_assign.status IN ('submitted', 'finalized') THEN
    RAISE EXCEPTION 'تم تقديم هذا التقييم مسبقاً ولا يمكن تعديله' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_cycle FROM public.performance_cycles WHERE id = v_assign.cycle_id;
  v_company_id := COALESCE(v_assign.company_id, v_cycle.company_id, (SELECT e.company_id FROM public.employees e WHERE e.id = v_assign.employee_id));
  v_eff_reviewer_id := COALESCE(v_assign.reviewer_employee_id, v_assign.reviewer_id);

  IF auth.role() <> 'service_role' THEN
    SELECT id INTO v_caller_emp_id FROM public.employees WHERE user_id = v_uid AND company_id = v_company_id LIMIT 1;
    IF NOT (
      public.has_role(v_uid, 'super_admin'::public.app_role)
      OR private_sec.hr_can_access_company(v_company_id)
      OR (v_caller_emp_id IS NOT NULL AND v_caller_emp_id = v_eff_reviewer_id)
    ) THEN
      RAISE EXCEPTION 'غير مصرح: هذا التقييم مخصص لمقيّم آخر' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_scores IS NOT NULL AND jsonb_array_length(p_scores) > 0 THEN
    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_scores) LOOP
      v_item_score := COALESCE((v_elem->>'score')::numeric, 0);
      v_item_weight := COALESCE(NULLIF((v_elem->>'weight_pct')::numeric, 0), 1);
      v_item_type := COALESCE(v_elem->>'item_type', 'goal');
      IF v_item_type = 'competency' THEN
        v_comp_weighted := v_comp_weighted + (v_item_score * v_item_weight);
        v_comp_weights := v_comp_weights + v_item_weight;
      ELSE
        v_goal_weighted := v_goal_weighted + (v_item_score * v_item_weight);
        v_goal_weights := v_goal_weights + v_item_weight;
      END IF;
    END LOOP;

    IF v_goal_weights > 0 THEN v_goal_score := ROUND(v_goal_weighted / v_goal_weights, 2); END IF;
    IF v_comp_weights > 0 THEN v_comp_score := ROUND(v_comp_weighted / v_comp_weights, 2); END IF;

    IF v_goal_weights > 0 AND v_comp_weights > 0 THEN
      v_overall_score := ROUND(
        (v_goal_score * COALESCE(v_cycle.goals_weight_pct, 60.0) + v_comp_score * COALESCE(v_cycle.competencies_weight_pct, 40.0))
        / NULLIF(COALESCE(v_cycle.goals_weight_pct, 60.0) + COALESCE(v_cycle.competencies_weight_pct, 40.0), 0),
        2
      );
    ELSIF v_goal_weights > 0 THEN
      v_overall_score := v_goal_score;
    ELSE
      v_overall_score := v_comp_score;
    END IF;
  END IF;

  v_review_id := gen_random_uuid();
  INSERT INTO public.performance_reviews (
    id, company_id, assignment_id, cycle_id, employee_id,
    reviewer_id, reviewer_employee_id, review_type, is_anonymous,
    goal_score, competency_score, overall_score,
    private_manager_notes, shared_feedback, general_feedback,
    strengths, strengths_summary, areas_for_improvement, growth_areas_summary,
    is_locked, answers, submitted_at
  ) VALUES (
    v_review_id, v_company_id, p_assignment_id, v_assign.cycle_id, v_assign.employee_id,
    v_eff_reviewer_id, v_eff_reviewer_id, v_assign.review_type, COALESCE(v_assign.is_anonymous, false),
    v_goal_score, v_comp_score, v_overall_score,
    p_private_manager_notes, p_general_feedback, p_general_feedback,
    p_strengths_summary, p_strengths_summary, p_growth_areas_summary, p_growth_areas_summary,
    true, jsonb_build_object('scores', COALESCE(p_scores, '[]'::jsonb)), now()
  );

  UPDATE public.performance_review_assignments SET status = 'submitted', submitted_at = now() WHERE id = p_assignment_id;

  v_rating_label := CASE
    WHEN v_overall_score >= 4.5 THEN 'exceptional'
    WHEN v_overall_score >= 3.8 THEN 'exceeds'
    WHEN v_overall_score >= 3.0 THEN 'meets'
    WHEN v_overall_score >= 2.0 THEN 'needs_improvement'
    ELSE 'unsatisfactory'
  END;

  IF v_assign.review_type = 'manager' THEN
    UPDATE public.performance_cycle_participants
    SET final_goal_score = v_goal_score,
        final_competency_score = v_comp_score,
        final_overall_score = v_overall_score,
        final_score = v_overall_score,
        rating_label = v_rating_label,
        final_rating_label = v_rating_label,
        status = 'completed'
    WHERE cycle_id = v_assign.cycle_id AND employee_id = v_assign.employee_id;
  ELSE
    UPDATE public.performance_cycle_participants
    SET status = CASE WHEN status = 'eligible' THEN 'in_progress' ELSE status END
    WHERE cycle_id = v_assign.cycle_id AND employee_id = v_assign.employee_id;
  END IF;

  INSERT INTO public.performance_audit_logs (
    company_id, cycle_id, employee_id, action, actor_id, new_state, notes
  ) VALUES (
    v_company_id, v_assign.cycle_id, v_assign.employee_id,
    'review_submitted', COALESCE(v_uid, '00000000-0000-0000-0000-000000000000'::uuid),
    jsonb_build_object('reviewType', v_assign.review_type, 'overallScore', v_overall_score),
    'تم اعتماد وحفظ تقييم الأداء بنجاح واحتساب الدرجات آلياً'
  );

  RETURN jsonb_build_object(
    'ok', true, 'success', true, 'review_id', v_review_id, 'assignment_id', p_assignment_id,
    'goal_score', v_goal_score, 'competency_score', v_comp_score, 'overall_score', v_overall_score
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_performance_review_atomic(
  p_assignment_id uuid, p_scores jsonb,
  p_strengths_summary text DEFAULT NULL::text, p_growth_areas_summary text DEFAULT NULL::text,
  p_general_feedback text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT public.submit_performance_review_atomic(p_assignment_id, p_scores, p_strengths_summary, p_growth_areas_summary, p_general_feedback, NULL::text);
$$;

-- 7. Fix finalize_performance_cycle_atomic
CREATE OR REPLACE FUNCTION public.finalize_performance_cycle_atomic(p_cycle_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE v_count int := 0; v_cycle public.performance_cycles%ROWTYPE;
BEGIN
  IF auth.role() <> 'service_role' AND NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: إقفال دورات التقييم متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cycle FROM public.performance_cycles WHERE id = p_cycle_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'دورة التقييم غير موجودة' USING ERRCODE = 'P0002'; END IF;
  IF auth.role() <> 'service_role' AND v_cycle.company_id IS NOT NULL AND NOT private_sec.hr_can_access_company(v_cycle.company_id) THEN
    RAISE EXCEPTION 'غير مصرح: الدورة خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;
  IF v_cycle.status = 'finalized' OR v_cycle.is_locked THEN
    RAISE EXCEPTION 'دورة التقييم مقفلة مسبقاً' USING ERRCODE = '22023';
  END IF;

  UPDATE public.performance_cycle_participants SET is_locked = true, locked_at = now() WHERE cycle_id = p_cycle_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.performance_reviews SET is_locked = true WHERE cycle_id = p_cycle_id;
  UPDATE public.performance_review_assignments SET status = 'finalized' WHERE cycle_id = p_cycle_id AND status = 'submitted';
  UPDATE public.performance_cycles SET status = 'finalized', is_locked = true, locked_at = now(), updated_at = now() WHERE id = p_cycle_id;

  RETURN jsonb_build_object('ok', true, 'success', true, 'status', 'finalized', 'finalized_count', v_count, 'message', 'تم اعتماد وإقفال دورة التقييم بنجاح');
END;
$$;

-- 8. Fix apply_employee_movement_atomic & approve_employee_movement_atomic
CREATE OR REPLACE FUNCTION public.apply_employee_movement_atomic(p_company_id uuid, p_movement_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_mov public.employee_movements%ROWTYPE;
  v_ch record;
  v_new_dept_id uuid; v_new_pos_id uuid; v_new_mgr_id uuid; v_new_loc_id uuid; v_new_cc_id uuid; v_new_sub_id uuid;
  v_new_grade text; v_new_job_title text; v_new_emp_type text; v_new_contract_type text;
  v_new_basic numeric; v_new_housing numeric; v_new_transport numeric;
  v_cur_basic numeric; v_cur_housing numeric; v_cur_transport numeric; v_cur_other numeric;
  v_new_status text; v_assign_id uuid; v_has_mgr_change boolean := false;
BEGIN
  IF auth.role() <> 'service_role'
     AND NOT private_sec.hr_can_access_company(p_company_id)
     AND NOT EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN
    RETURN jsonb_build_object('success', false, 'error', 'access_denied');
  END IF;

  SELECT * INTO v_mov FROM public.employee_movements WHERE id = p_movement_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Movement record not found'); END IF;

  UPDATE public.employee_assignment_history
  SET is_current = false, effective_to = v_mov.effective_date
  WHERE company_id = p_company_id AND employee_id = v_mov.employee_id AND is_current = true;

  SELECT department_id, job_position_id, COALESCE(manager_employee_id, manager_id),
         work_location_id, cost_center_id, subsidiary_id,
         job_grade, job_title, status::text,
         COALESCE(basic_salary, 0), COALESCE(housing_allowance, 0), COALESCE(transport_allowance, 0), COALESCE(other_allowances, 0)
  INTO v_new_dept_id, v_new_pos_id, v_new_mgr_id, v_new_loc_id, v_new_cc_id, v_new_sub_id,
       v_new_grade, v_new_job_title, v_new_status, v_cur_basic, v_cur_housing, v_cur_transport, v_cur_other
  FROM public.employees WHERE id = v_mov.employee_id AND company_id = p_company_id;

  FOR v_ch IN SELECT field_code, new_reference_id, new_value FROM public.employee_movement_changes WHERE movement_id = v_mov.id LOOP
    IF v_ch.field_code = 'department_id' THEN v_new_dept_id := v_ch.new_reference_id;
    ELSIF v_ch.field_code = 'job_position_id' THEN
      v_new_pos_id := v_ch.new_reference_id;
      SELECT title_ar INTO v_new_job_title FROM public.job_positions WHERE id = v_ch.new_reference_id;
    ELSIF v_ch.field_code IN ('manager_id', 'manager_employee_id') THEN v_new_mgr_id := v_ch.new_reference_id; v_has_mgr_change := true;
    ELSIF v_ch.field_code = 'work_location_id' THEN v_new_loc_id := v_ch.new_reference_id;
    ELSIF v_ch.field_code = 'cost_center_id' THEN v_new_cc_id := v_ch.new_reference_id;
    ELSIF v_ch.field_code = 'subsidiary_id' THEN v_new_sub_id := v_ch.new_reference_id;
    ELSIF v_ch.field_code IN ('grade', 'job_grade') THEN v_new_grade := v_ch.new_value;
    ELSIF v_ch.field_code = 'job_title' THEN v_new_job_title := v_ch.new_value;
    ELSIF v_ch.field_code = 'employment_type' THEN v_new_emp_type := v_ch.new_value;
    ELSIF v_ch.field_code = 'contract_type' THEN v_new_contract_type := v_ch.new_value;
    ELSIF v_ch.field_code = 'basic_salary' THEN v_new_basic := NULLIF(v_ch.new_value, '')::numeric;
    ELSIF v_ch.field_code = 'housing_allowance' THEN v_new_housing := NULLIF(v_ch.new_value, '')::numeric;
    ELSIF v_ch.field_code = 'transport_allowance' THEN v_new_transport := NULLIF(v_ch.new_value, '')::numeric;
    ELSIF v_ch.field_code = 'status' THEN v_new_status := v_ch.new_value;
    END IF;
  END LOOP;

  INSERT INTO public.employee_assignment_history (
    company_id, employee_id, department_id, subsidiary_id, work_location_id,
    job_position_id, cost_center_id, manager_id, grade, employment_type,
    effective_from, effective_to, is_current, change_reason, changed_by, movement_id
  ) VALUES (
    p_company_id, v_mov.employee_id, v_new_dept_id, v_new_sub_id, v_new_loc_id,
    v_new_pos_id, v_new_cc_id, v_new_mgr_id, v_new_grade, v_new_emp_type,
    v_mov.effective_date, NULL, true, v_mov.reason, v_mov.requested_by, v_mov.id
  ) RETURNING id INTO v_assign_id;

  UPDATE public.employees
  SET department_id = COALESCE(v_new_dept_id, department_id),
      job_position_id = COALESCE(v_new_pos_id, job_position_id),
      manager_id = CASE WHEN v_has_mgr_change THEN v_new_mgr_id ELSE COALESCE(v_new_mgr_id, manager_id) END,
      manager_employee_id = CASE WHEN v_has_mgr_change THEN v_new_mgr_id ELSE COALESCE(v_new_mgr_id, manager_employee_id) END,
      work_location_id = COALESCE(v_new_loc_id, work_location_id),
      cost_center_id = COALESCE(v_new_cc_id, cost_center_id),
      subsidiary_id = COALESCE(v_new_sub_id, subsidiary_id),
      job_grade = COALESCE(v_new_grade, job_grade),
      job_title = COALESCE(v_new_job_title, job_title),
      status = COALESCE(v_new_status::public.employee_status, status),
      basic_salary = COALESCE(v_new_basic, basic_salary),
      housing_allowance = COALESCE(v_new_housing, housing_allowance),
      transport_allowance = COALESCE(v_new_transport, transport_allowance),
      total_salary = COALESCE(v_new_basic, v_cur_basic) + COALESCE(v_new_housing, v_cur_housing) + COALESCE(v_new_transport, v_cur_transport) + v_cur_other,
      updated_at = now()
  WHERE id = v_mov.employee_id AND company_id = p_company_id;

  IF v_new_contract_type IS NOT NULL THEN
    UPDATE public.employee_contract_versions SET is_current = false, status = 'superseded', effective_to = v_mov.effective_date
    WHERE company_id = p_company_id AND employee_id = v_mov.employee_id AND is_current = true;
    INSERT INTO public.employee_contract_versions (company_id, employee_id, contract_type, start_date, effective_from, is_current, status, reason, movement_id)
    VALUES (p_company_id, v_mov.employee_id, v_new_contract_type, v_mov.effective_date, v_mov.effective_date, true, 'active', v_mov.reason, v_mov.id);
  END IF;

  IF v_new_basic IS NOT NULL OR v_new_housing IS NOT NULL OR v_new_transport IS NOT NULL THEN
    UPDATE public.employee_compensation_versions SET effective_to = v_mov.effective_date
    WHERE company_id = p_company_id AND employee_id = v_mov.employee_id AND effective_to IS NULL;
    INSERT INTO public.employee_compensation_versions (
      company_id, employee_id, version, effective_from, effective_to,
      basic_salary, housing_allowance, transport_allowance, other_allowances, reason, status
    ) VALUES (
      p_company_id, v_mov.employee_id,
      (SELECT COALESCE(MAX(version), 0) + 1 FROM public.employee_compensation_versions WHERE company_id = p_company_id AND employee_id = v_mov.employee_id),
      v_mov.effective_date, NULL,
      COALESCE(v_new_basic, v_cur_basic), COALESCE(v_new_housing, v_cur_housing), COALESCE(v_new_transport, v_cur_transport), v_cur_other,
      v_mov.reason, 'active'
    );
  END IF;

  UPDATE public.employee_movements SET status = 'effective', completed_at = now(), updated_at = now() WHERE id = v_mov.id;

  INSERT INTO public.audit_events (company_id, action, entity_type, entity_id, entity_name, changes_summary, severity)
  VALUES (p_company_id, 'movement.effective', 'employee_movement', v_mov.id::text, v_mov.movement_number,
    'Applied movement ' || v_mov.movement_type || ' for employee ' || v_mov.employee_id::text, 'info');

  RETURN jsonb_build_object('success', true, 'movement_id', v_mov.id, 'assignment_id', v_assign_id, 'status', 'effective');
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_employee_movement_atomic(
  p_company_id uuid, p_movement_id uuid, p_approved_by uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE v_mov public.employee_movements%ROWTYPE; v_target_status text; v_apply_res jsonb;
BEGIN
  IF auth.role() <> 'service_role'
     AND NOT private_sec.hr_can_access_company(p_company_id)
     AND NOT EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN
    RETURN jsonb_build_object('success', false, 'error', 'access_denied');
  END IF;

  SELECT * INTO v_mov FROM public.employee_movements WHERE id = p_movement_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Movement not found'); END IF;
  IF v_mov.status NOT IN ('submitted', 'under_review') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Movement cannot be approved in current status: ' || v_mov.status);
  END IF;

  IF v_mov.effective_date > current_date THEN
    v_target_status := 'scheduled';
    UPDATE public.employee_movements SET status = 'scheduled', approved_at = now(), notes = COALESCE(p_notes, notes), updated_at = now() WHERE id = v_mov.id;
  ELSE
    v_target_status := 'effective';
    UPDATE public.employee_movements SET status = 'approved', approved_at = now(), notes = COALESCE(p_notes, notes), updated_at = now() WHERE id = v_mov.id;
    v_apply_res := public.apply_employee_movement_atomic(p_company_id, v_mov.id);
    IF NOT COALESCE((v_apply_res->>'success')::boolean, false) THEN RETURN v_apply_res; END IF;
  END IF;

  INSERT INTO public.audit_events (company_id, action, entity_type, entity_id, entity_name, changes_summary, severity)
  VALUES (p_company_id, 'movement.approved', 'employee_movement', v_mov.id::text, v_mov.movement_number,
    'Approved movement ' || v_mov.movement_number || ' status transitioned to ' || v_target_status, 'info');

  RETURN jsonb_build_object('success', true, 'movement_id', v_mov.id, 'status', v_target_status);
END;
$$;
