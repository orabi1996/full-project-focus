CREATE OR REPLACE FUNCTION private_sec.hr_can_access_company(p_company_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT auth.uid() IS NOT NULL AND private_sec.current_user_is_hr() AND (
    public.has_role(auth.uid(),'super_admin'::public.app_role)
    OR (p_company_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.employees e WHERE e.user_id = auth.uid() AND e.company_id = p_company_id))
  );
$$;
REVOKE ALL ON FUNCTION private_sec.hr_can_access_company(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.hr_can_access_company(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.adjust_calibration_atomic(p_session_id uuid, p_participant_id uuid, p_calibrated_score numeric, p_calibrated_rating_label text, p_calibration_reason text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_participant performance_cycle_participants%ROWTYPE;
  v_adjustment_id uuid;
  v_adjuster_name text;
BEGIN
  IF NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: المعايرة والموازنة متاحة لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_participant FROM performance_cycle_participants WHERE id = p_participant_id;
  IF v_participant.id IS NULL THEN
    RAISE EXCEPTION 'المشارك غير موجود في الدورة' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private_sec.hr_can_access_company((SELECT c.company_id FROM performance_cycles c WHERE c.id = v_participant.cycle_id)) THEN
    RAISE EXCEPTION 'غير مصرح: الدورة أو الموظف خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM employees e WHERE e.id = v_participant.employee_id AND e.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'غير مصرح: لا يمكنك معايرة تقييمك الشخصي' USING ERRCODE = '42501';
  END IF;
  SELECT full_name INTO v_adjuster_name FROM profiles WHERE id = auth.uid();

  INSERT INTO calibration_adjustments (session_id, participant_id, employee_id, employee_name, original_score, original_rating_label, calibrated_score, calibrated_rating_label, calibration_reason, adjusted_by, adjusted_by_name)
  VALUES (p_session_id, p_participant_id, v_participant.employee_id, v_participant.employee_name_ar, v_participant.final_overall_score, v_participant.final_rating_label, p_calibrated_score, p_calibrated_rating_label, p_calibration_reason, auth.uid(), v_adjuster_name)
  RETURNING id INTO v_adjustment_id;

  UPDATE performance_cycle_participants
  SET calibrated_score = p_calibrated_score,
      final_rating_label = COALESCE(p_calibrated_rating_label, final_rating_label),
      updated_at = now()
  WHERE id = p_participant_id;

  RETURN jsonb_build_object('success', true, 'adjustment_id', v_adjustment_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.assess_potential_atomic(p_cycle_id uuid, p_participant_id uuid, p_potential_level text, p_learning_agility_score numeric DEFAULT 3, p_leadership_potential_score numeric DEFAULT 3, p_critical_role_readiness text DEFAULT 'ready_1_year'::text, p_flight_risk text DEFAULT 'low'::text, p_retention_priority text DEFAULT 'normal'::text, p_rationale text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_participant performance_cycle_participants%ROWTYPE;
  v_assessor_id uuid;
  v_assessor_name text;
  v_perf_level text;
  v_score numeric;
  v_cell text;
  v_assessment_id uuid;
BEGIN
  IF NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: تقييم الإمكانات متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_participant FROM performance_cycle_participants WHERE id = p_participant_id AND cycle_id = p_cycle_id;
  IF v_participant.id IS NULL THEN
    RAISE EXCEPTION 'المشارك غير موجود في هذه الدورة' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private_sec.hr_can_access_company((SELECT c.company_id FROM performance_cycles c WHERE c.id = p_cycle_id)) THEN
    RAISE EXCEPTION 'غير مصرح: الدورة أو الموظف خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM employees e WHERE e.id = v_participant.employee_id AND e.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'غير مصرح: لا يمكنك تقييم إمكاناتك الشخصية' USING ERRCODE = '42501';
  END IF;
  SELECT id, full_name INTO v_assessor_id, v_assessor_name FROM employees WHERE user_id = auth.uid() LIMIT 1;

  v_score := COALESCE(v_participant.calibrated_score, v_participant.final_overall_score);
  v_perf_level := CASE
    WHEN v_score IS NULL THEN 'medium'
    WHEN v_score >= 4 THEN 'high'
    WHEN v_score >= 2.5 THEN 'medium'
    ELSE 'low' END;

  v_cell := (CASE p_potential_level WHEN 'high' THEN '1' WHEN 'low' THEN '3' ELSE '2' END)
         || (CASE v_perf_level WHEN 'high' THEN 'A' WHEN 'low' THEN 'C' ELSE 'B' END);

  INSERT INTO potential_assessments (cycle_id, participant_id, employee_id, employee_name, assessor_employee_id, assessor_name, assessor_role, potential_level, performance_level, nine_box_cell, learning_agility_score, leadership_potential_score, critical_role_readiness, flight_risk, retention_priority, rationale)
  VALUES (p_cycle_id, p_participant_id, v_participant.employee_id, v_participant.employee_name_ar, v_assessor_id, COALESCE(v_assessor_name, 'مسؤول الموارد البشرية'), 'hr', p_potential_level, v_perf_level, v_cell, p_learning_agility_score, p_leadership_potential_score, p_critical_role_readiness, p_flight_risk, p_retention_priority, p_rationale)
  RETURNING id INTO v_assessment_id;

  UPDATE performance_cycle_participants
  SET nine_box_potential = p_potential_level,
      nine_box_performance = v_perf_level,
      nine_box_cell = v_cell,
      updated_at = now()
  WHERE id = p_participant_id;

  RETURN jsonb_build_object('success', true, 'assessment_id', v_assessment_id, 'nine_box_cell', v_cell);
END;
$function$;

CREATE OR REPLACE FUNCTION public.assign_peer_reviewers_atomic(p_cycle_id uuid, p_target_employee_id uuid, p_peer_employee_ids uuid[], p_is_anonymous boolean DEFAULT true)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_participant_id uuid;
  v_count int := 0;
BEGIN
  IF NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: تعيين مقيّمي الزملاء متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;
  IF NOT private_sec.hr_can_access_company((SELECT c.company_id FROM performance_cycles c WHERE c.id = p_cycle_id)) THEN
    RAISE EXCEPTION 'غير مصرح: الدورة أو الموظف خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM performance_cycles c JOIN unnest(p_peer_employee_ids) AS pid ON true JOIN employees pe ON pe.id = pid
             WHERE c.id = p_cycle_id AND c.company_id IS NOT NULL AND pe.company_id IS DISTINCT FROM c.company_id) THEN
    RAISE EXCEPTION 'غير مصرح: الدورة أو الموظف خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;
  SELECT id INTO v_participant_id FROM performance_cycle_participants WHERE cycle_id = p_cycle_id AND employee_id = p_target_employee_id;
  IF v_participant_id IS NULL THEN
    RAISE EXCEPTION 'الموظف غير مسجل في هذه الدورة' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO performance_review_assignments (cycle_id, participant_id, employee_id, employee_name, reviewer_employee_id, reviewer_name, review_type, is_anonymous, status)
  SELECT p_cycle_id, v_participant_id, p_target_employee_id, t.full_name, peer.id, peer.full_name, 'peer', COALESCE(p_is_anonymous, true), 'pending'
  FROM unnest(p_peer_employee_ids) AS peer_id
  JOIN employees peer ON peer.id = peer_id
  CROSS JOIN (SELECT full_name FROM employees WHERE id = p_target_employee_id) t
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN jsonb_build_object('success', true, 'assignments_count', v_count);
END;
$function$;

CREATE OR REPLACE FUNCTION public.finalize_performance_cycle_atomic(p_cycle_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_count int := 0;
  v_status text;
BEGIN
  IF NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: إقفال دورات التقييم متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;
  SELECT status INTO v_status FROM performance_cycles WHERE id = p_cycle_id;
  IF v_status IS NOT NULL AND NOT private_sec.hr_can_access_company((SELECT c.company_id FROM performance_cycles c WHERE c.id = p_cycle_id)) THEN
    RAISE EXCEPTION 'غير مصرح: الدورة أو الموظف خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;
  IF v_status IS NULL THEN
    RAISE EXCEPTION 'دورة التقييم غير موجودة' USING ERRCODE = 'P0002';
  END IF;
  IF v_status = 'completed' THEN
    RAISE EXCEPTION 'دورة التقييم مقفلة مسبقاً' USING ERRCODE = 'P0002';
  END IF;

  UPDATE performance_cycle_participants SET is_locked = true, locked_at = now(), updated_at = now() WHERE cycle_id = p_cycle_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE performance_goals SET is_locked = true, updated_at = now() WHERE cycle_id = p_cycle_id;
  UPDATE performance_reviews SET is_locked = true WHERE cycle_id = p_cycle_id;

  UPDATE performance_cycles SET status = 'completed', is_locked = true, locked_at = now(), updated_at = now() WHERE id = p_cycle_id;

  RETURN jsonb_build_object('success', true, 'finalized_count', v_count, 'message', 'تم اعتماد وإقفال دورة التقييم بنجاح');
END;
$function$;

CREATE OR REPLACE FUNCTION public.launch_performance_cycle_atomic(p_cycle_id uuid, p_target_department_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
  v_participants int := 0;
  v_assignments int := 0;
BEGIN
  IF NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: إطلاق دورات التقييم متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;
  SELECT status INTO v_status FROM performance_cycles WHERE id = p_cycle_id;
  IF v_status IS NOT NULL AND NOT private_sec.hr_can_access_company((SELECT c.company_id FROM performance_cycles c WHERE c.id = p_cycle_id)) THEN
    RAISE EXCEPTION 'غير مصرح: الدورة أو الموظف خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;
  IF v_status IS NULL THEN
    RAISE EXCEPTION 'دورة التقييم غير موجودة' USING ERRCODE = 'P0002';
  END IF;
  IF v_status <> 'draft' THEN
    RAISE EXCEPTION 'لا يمكن إطلاق دورة تم إطلاقها أو إقفالها مسبقاً' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO performance_cycle_participants (cycle_id, employee_id, employee_no, employee_name_ar, department_id, department_name, job_title, manager_employee_id, manager_name, status)
  SELECT p_cycle_id, e.id, e.employee_no, e.full_name, e.department_id, d.name, e.job_title, e.manager_id, m.full_name, 'enrolled'
  FROM employees e
  LEFT JOIN departments d ON d.id = e.department_id
  LEFT JOIN employees m ON m.id = e.manager_id
  WHERE e.status IN ('active', 'on_leave')
    AND ((SELECT c.company_id FROM performance_cycles c WHERE c.id = p_cycle_id) IS NULL OR e.company_id = (SELECT c.company_id FROM performance_cycles c WHERE c.id = p_cycle_id))
    AND (p_target_department_ids IS NULL OR e.department_id = ANY (p_target_department_ids))
  ON CONFLICT (cycle_id, employee_id) DO NOTHING;
  GET DIAGNOSTICS v_participants = ROW_COUNT;

  INSERT INTO performance_review_assignments (cycle_id, participant_id, employee_id, employee_name, reviewer_employee_id, reviewer_name, review_type, is_anonymous, status)
  SELECT p.cycle_id, p.id, p.employee_id, p.employee_name_ar, p.employee_id, p.employee_name_ar, 'self', false, 'pending'
  FROM performance_cycle_participants p
  WHERE p.cycle_id = p_cycle_id
  ON CONFLICT DO NOTHING;

  INSERT INTO performance_review_assignments (cycle_id, participant_id, employee_id, employee_name, reviewer_employee_id, reviewer_name, review_type, is_anonymous, status)
  SELECT p.cycle_id, p.id, p.employee_id, p.employee_name_ar, p.manager_employee_id, p.manager_name, 'manager', false, 'pending'
  FROM performance_cycle_participants p
  WHERE p.cycle_id = p_cycle_id AND p.manager_employee_id IS NOT NULL
  ON CONFLICT DO NOTHING;

  SELECT count(*) INTO v_assignments FROM performance_review_assignments WHERE cycle_id = p_cycle_id;

  UPDATE performance_cycles
  SET status = 'active',
      participants_count = (SELECT count(*) FROM performance_cycle_participants WHERE cycle_id = p_cycle_id),
      updated_at = now()
  WHERE id = p_cycle_id;

  RETURN jsonb_build_object('success', true, 'participants_enrolled', v_participants, 'assignments_generated', v_assignments);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_performance_kpis_atomic(p_cycle_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_total int := 0;
  v_active_cycles int := 0;
  v_self_total int := 0; v_self_done int := 0;
  v_mgr_total int := 0; v_mgr_done int := 0;
  v_peer_total int := 0; v_peer_done int := 0;
  v_nine_box jsonb := '{}'::jsonb;
  v_rating jsonb := '{}'::jsonb;
  v_top int := 0;
  v_pip int := 0;
  v_idp int := 0;
BEGIN
  IF NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF p_cycle_id IS NOT NULL AND NOT private_sec.hr_can_access_company((SELECT c.company_id FROM performance_cycles c WHERE c.id = p_cycle_id)) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  SELECT count(*) INTO v_active_cycles FROM performance_cycles WHERE status = 'active' AND private_sec.hr_can_access_company(company_id);

  SELECT count(*) INTO v_total FROM performance_cycle_participants p
  WHERE (p_cycle_id IS NULL OR p.cycle_id = p_cycle_id) AND p.cycle_id IN (SELECT id FROM performance_cycles WHERE private_sec.hr_can_access_company(company_id));

  SELECT
    count(*) FILTER (WHERE review_type = 'self'),
    count(*) FILTER (WHERE review_type = 'self' AND status = 'submitted'),
    count(*) FILTER (WHERE review_type = 'manager'),
    count(*) FILTER (WHERE review_type = 'manager' AND status = 'submitted'),
    count(*) FILTER (WHERE review_type = 'peer'),
    count(*) FILTER (WHERE review_type = 'peer' AND status = 'submitted')
  INTO v_self_total, v_self_done, v_mgr_total, v_mgr_done, v_peer_total, v_peer_done
  FROM performance_review_assignments a
  WHERE (p_cycle_id IS NULL OR a.cycle_id = p_cycle_id) AND a.cycle_id IN (SELECT id FROM performance_cycles WHERE private_sec.hr_can_access_company(company_id));

  SELECT COALESCE(jsonb_object_agg(nine_box_cell, cnt), '{}'::jsonb) INTO v_nine_box
  FROM (SELECT nine_box_cell, count(*) AS cnt FROM performance_cycle_participants
        WHERE nine_box_cell IS NOT NULL AND (p_cycle_id IS NULL OR cycle_id = p_cycle_id) AND cycle_id IN (SELECT id FROM performance_cycles WHERE private_sec.hr_can_access_company(company_id))
        GROUP BY nine_box_cell) s;

  SELECT COALESCE(jsonb_object_agg(final_rating_label, cnt), '{}'::jsonb) INTO v_rating
  FROM (SELECT final_rating_label, count(*) AS cnt FROM performance_cycle_participants
        WHERE final_rating_label IS NOT NULL AND (p_cycle_id IS NULL OR cycle_id = p_cycle_id) AND cycle_id IN (SELECT id FROM performance_cycles WHERE private_sec.hr_can_access_company(company_id))
        GROUP BY final_rating_label) s;

  SELECT count(*) INTO v_top FROM performance_cycle_participants
  WHERE COALESCE(calibrated_score, final_overall_score) >= 4.5
    AND (p_cycle_id IS NULL OR cycle_id = p_cycle_id) AND cycle_id IN (SELECT id FROM performance_cycles WHERE private_sec.hr_can_access_company(company_id));

  SELECT count(*) INTO v_pip FROM performance_improvement_plans x WHERE x.status = 'active' AND x.employee_id IN (SELECT e.id FROM employees e WHERE private_sec.hr_can_access_company(e.company_id));
  SELECT count(*) INTO v_idp FROM development_plans x WHERE x.status = 'active' AND x.employee_id IN (SELECT e.id FROM employees e WHERE private_sec.hr_can_access_company(e.company_id));

  RETURN jsonb_build_object(
    'total_participants', v_total,
    'active_cycles_count', v_active_cycles,
    'self_review_completion_rate', CASE WHEN v_self_total > 0 THEN round(v_self_done::numeric * 100 / v_self_total, 1) ELSE 0 END,
    'manager_review_completion_rate', CASE WHEN v_mgr_total > 0 THEN round(v_mgr_done::numeric * 100 / v_mgr_total, 1) ELSE 0 END,
    'peer_review_completion_rate', CASE WHEN v_peer_total > 0 THEN round(v_peer_done::numeric * 100 / v_peer_total, 1) ELSE 0 END,
    'overall_completion_rate', CASE WHEN (v_self_total + v_mgr_total + v_peer_total) > 0 THEN round((v_self_done + v_mgr_done + v_peer_done)::numeric * 100 / (v_self_total + v_mgr_total + v_peer_total), 1) ELSE 0 END,
    'nine_box_distribution', v_nine_box,
    'rating_distribution', v_rating,
    'top_performers_count', v_top,
    'pip_count', v_pip,
    'idp_count', v_idp
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.finalize_file_replacement(p_previous_file_id uuid, p_new_file_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT private_sec.current_user_is_hr() AND EXISTS (
    SELECT 1 FROM public.file_objects
    WHERE id IN (p_previous_file_id, p_new_file_id)
      AND COALESCE(uploaded_by, created_by) IS DISTINCT FROM auth.uid()
  ) THEN
    RAISE EXCEPTION 'غير مصرح باستبدال هذا الملف' USING ERRCODE = '42501';
  END IF;
  IF private_sec.current_user_is_hr() AND EXISTS (
    SELECT 1 FROM public.file_objects
    WHERE id IN (p_previous_file_id, p_new_file_id)
      AND COALESCE(uploaded_by, created_by) IS DISTINCT FROM auth.uid()
      AND NOT private_sec.hr_can_access_company(company_id)
  ) THEN
    RAISE EXCEPTION 'غير مصرح باستبدال ملف خارج منشأتك' USING ERRCODE = '42501';
  END IF;
  UPDATE public.file_objects SET status = 'archived', archived_at = now() WHERE id = p_previous_file_id;
  UPDATE public.file_objects SET status = 'active' WHERE id = p_new_file_id;
  RETURN jsonb_build_object('ok', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_performance_goal_atomic(p_cycle_id uuid, p_employee_id uuid, p_parent_goal_id uuid, p_category text, p_level text, p_title_ar text, p_title_en text, p_description text, p_metric_type text, p_start_value numeric, p_target_value numeric, p_weight numeric)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_goal_id uuid;
  v_is_owner boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM employees WHERE id = p_employee_id AND user_id = auth.uid()) INTO v_is_owner;
  IF NOT (private_sec.current_user_is_hr() OR v_is_owner) THEN
    RAISE EXCEPTION 'غير مصرح بإضافة أهداف لهذا الموظف' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM performance_cycles c JOIN employees e ON e.id = p_employee_id
    WHERE c.id = p_cycle_id AND (c.company_id IS NULL OR c.company_id = e.company_id)
  ) THEN
    RAISE EXCEPTION 'دورة التقييم لا تتبع منشأة الموظف' USING ERRCODE = '42501';
  END IF;
  IF NOT v_is_owner AND NOT private_sec.hr_can_access_company((SELECT company_id FROM employees WHERE id = p_employee_id)) THEN
    RAISE EXCEPTION 'غير مصرح: الدورة أو الموظف خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;
  IF p_parent_goal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM performance_goals pg JOIN employees pe ON pe.id = pg.employee_id JOIN employees me ON me.id = p_employee_id
    WHERE pg.id = p_parent_goal_id AND pg.cycle_id = p_cycle_id AND pe.company_id IS NOT DISTINCT FROM me.company_id
      AND (pg.employee_id = p_employee_id OR pe.id = me.manager_id OR private_sec.hr_can_access_company(me.company_id))
  ) THEN
    RAISE EXCEPTION 'الهدف الأب غير متاح لهذا الموظف' USING ERRCODE = '42501';
  END IF;
  IF p_title_ar IS NULL OR btrim(p_title_ar) = '' THEN
    RAISE EXCEPTION 'عنوان الهدف مطلوب' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO performance_goals (cycle_id, employee_id, parent_goal_id, category, level, title_ar, title_en, description, metric_type, start_value, target_value, current_value, weight, status)
  VALUES (p_cycle_id, p_employee_id, p_parent_goal_id, COALESCE(p_category, 'individual'), COALESCE(p_level, 'individual'), p_title_ar, p_title_en, p_description, COALESCE(p_metric_type, 'percentage'), COALESCE(p_start_value, 0), COALESCE(p_target_value, 100), COALESCE(p_start_value, 0), COALESCE(p_weight, 0), 'active')
  RETURNING id INTO v_goal_id;
  RETURN jsonb_build_object('success', true, 'goal_id', v_goal_id);
END;
$function$;