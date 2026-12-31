-- ============================================================================
-- Migration: 20261231161000_fix_ats_and_workforce_rpcs_role_checks.sql
-- Purpose:
--   1. Fix all 13 ATS & Workforce Planning RPCs that referenced nonexistent
--      public.employees.role column by routing authorization cleanly through
--      public.user_roles / private_sec.hr_can_access_company / company ownership.
--   2. Use safe UPDATE-or-INSERT upserts (zero destructive DELETE statements).
--   3. Fix convert_candidate_to_employee_atomic (full_name + collision-safe employee_no).
--   4. Fix get_workforce_kpis_atomic to count Arabic Saudi nationalities
--      ('سعودي','سعودية','السعودية') and fall back to salary_profiles.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.approve_recruitment_requisition_atomic(
  p_requisition_id uuid, p_company_id uuid, p_action text, p_reason text DEFAULT NULL::text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_current_status text; v_new_status text; v_is_authorized boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR (public.can_access_core_company(p_company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','finance_officer','payroll_officer']))
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;

  SELECT status INTO v_current_status FROM public.recruitment_requisitions WHERE id = p_requisition_id AND company_id = p_company_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'requisition_not_found'); END IF;

  v_new_status := CASE WHEN p_action = 'approve' THEN 'approved' ELSE 'rejected' END;
  UPDATE public.recruitment_requisitions
  SET status = v_new_status,
      approved_by = CASE WHEN p_action = 'approve' THEN auth.uid() ELSE NULL END,
      approved_at = CASE WHEN p_action = 'approve' THEN now() ELSE NULL END,
      rejection_reason = CASE WHEN p_action = 'reject' THEN p_reason ELSE NULL END,
      updated_at = now()
  WHERE id = p_requisition_id AND company_id = p_company_id;

  INSERT INTO public.recruitment_audit_logs (company_id, entity_type, entity_id, action, actor_user_id, old_state, new_state)
  VALUES (p_company_id, 'requisition', p_requisition_id, 'requisition_' || p_action || 'd', auth.uid(),
    jsonb_build_object('status', v_current_status), jsonb_build_object('status', v_new_status, 'reason', p_reason));

  RETURN jsonb_build_object('ok', true, 'success', true, 'status', v_new_status, 'new_status', v_new_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_job_opening_atomic(
  p_job_id uuid, p_company_id uuid, p_action text DEFAULT 'publish'::text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_new_status text; v_is_authorized boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR (public.can_access_core_company(p_company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','line_manager']))
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;

  v_new_status := CASE p_action WHEN 'publish' THEN 'published' WHEN 'pause' THEN 'paused' WHEN 'close' THEN 'closed' ELSE 'draft' END;
  UPDATE public.job_openings
  SET status = v_new_status, published_status = v_new_status,
      published_at = CASE WHEN p_action = 'publish' THEN COALESCE(published_at, now()) ELSE published_at END,
      closed_at = CASE WHEN p_action = 'close' THEN now() ELSE closed_at END, updated_at = now()
  WHERE id = p_job_id AND company_id = p_company_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'job_not_found'); END IF;

  INSERT INTO public.recruitment_audit_logs (company_id, entity_type, entity_id, action, actor_user_id, new_state)
  VALUES (p_company_id, 'job_opening', p_job_id, 'job_' || p_action || 'ed', auth.uid(), jsonb_build_object('status', v_new_status));

  RETURN jsonb_build_object('ok', true, 'success', true, 'status', v_new_status, 'new_status', v_new_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.move_candidate_stage_atomic(
  p_candidate_id uuid, p_company_id uuid, p_new_stage text, p_reason text DEFAULT NULL::text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_old_stage text; v_is_authorized boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR (public.can_access_core_company(p_company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','line_manager']))
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;

  SELECT stage INTO v_old_stage FROM public.candidates WHERE id = p_candidate_id AND company_id = p_company_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'candidate_not_found'); END IF;
  IF v_old_stage = 'hired' AND p_new_stage != 'hired' THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'hired_candidate_immutable'); END IF;
  IF p_new_stage = 'hired' THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'use_convert_candidate_to_employee'); END IF;

  UPDATE public.candidates
  SET stage = p_new_stage,
      rejection_reason = CASE WHEN p_new_stage = 'rejected' THEN p_reason ELSE rejection_reason END,
      rejection_stage = CASE WHEN p_new_stage = 'rejected' THEN v_old_stage ELSE rejection_stage END,
      rejected_at = CASE WHEN p_new_stage = 'rejected' THEN now() ELSE rejected_at END,
      rejected_by = CASE WHEN p_new_stage = 'rejected' THEN auth.uid() ELSE rejected_by END,
      updated_at = now()
  WHERE id = p_candidate_id AND company_id = p_company_id;

  INSERT INTO public.candidate_stage_history (company_id, candidate_id, old_stage, new_stage, actor_id, reason)
  VALUES (p_company_id, p_candidate_id, v_old_stage, p_new_stage, auth.uid(), p_reason);

  INSERT INTO public.recruitment_audit_logs (company_id, entity_type, entity_id, action, actor_user_id, old_state, new_state)
  VALUES (p_company_id, 'candidate', p_candidate_id, 'stage_changed', auth.uid(),
    jsonb_build_object('stage', v_old_stage), jsonb_build_object('stage', p_new_stage, 'reason', p_reason));

  RETURN jsonb_build_object('ok', true, 'success', true, 'old_stage', v_old_stage, 'new_stage', p_new_stage, 'stage', p_new_stage);
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_scorecard_atomic(
  p_company_id uuid, p_interview_id uuid, p_candidate_id uuid, p_recommendation text,
  p_strengths text DEFAULT NULL::text, p_weaknesses text DEFAULT NULL::text,
  p_general_feedback text DEFAULT NULL::text, p_criteria jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_interviewer_emp_id uuid; v_scorecard_id uuid; v_item jsonb;
  v_total_weighted numeric := 0; v_total_weights numeric := 0;
  v_overall_score numeric(4,2) := 0; v_avg_cand_score numeric(4,2) := 0;
  v_existing_item_id uuid;
BEGIN
  SELECT id INTO v_interviewer_emp_id FROM public.employees WHERE user_id = auth.uid() AND company_id = p_company_id LIMIT 1;
  IF v_interviewer_emp_id IS NULL THEN
    IF auth.role() <> 'service_role' AND NOT private_sec.hr_can_access_company(p_company_id)
       AND NOT EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
    THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;
    SELECT id INTO v_interviewer_emp_id FROM public.employees WHERE company_id = p_company_id LIMIT 1;
  END IF;

  IF auth.role() <> 'service_role' AND NOT private_sec.hr_can_access_company(p_company_id)
     AND NOT public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager'])
     AND NOT EXISTS (SELECT 1 FROM public.interview_panels WHERE interview_id = p_interview_id AND interviewer_employee_id = v_interviewer_emp_id)
  THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'not_assigned_interviewer'); END IF;

  IF p_criteria IS NOT NULL AND jsonb_array_length(p_criteria) > 0 THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_criteria) LOOP
      v_total_weighted := v_total_weighted + ((v_item->>'score')::numeric * COALESCE((v_item->>'weight_pct')::numeric, 100));
      v_total_weights := v_total_weights + COALESCE((v_item->>'weight_pct')::numeric, 100);
    END LOOP;
    IF v_total_weights > 0 THEN v_overall_score := ROUND(v_total_weighted / v_total_weights, 2); END IF;
  ELSE v_overall_score := 3.0; END IF;

  INSERT INTO public.interview_scorecards (company_id, interview_id, interviewer_employee_id, candidate_id, overall_score, recommendation, strengths, weaknesses, general_feedback)
  VALUES (p_company_id, p_interview_id, v_interviewer_emp_id, p_candidate_id, v_overall_score, p_recommendation, p_strengths, p_weaknesses, p_general_feedback)
  ON CONFLICT (interview_id, interviewer_employee_id) DO UPDATE
  SET overall_score = EXCLUDED.overall_score, recommendation = EXCLUDED.recommendation,
      strengths = EXCLUDED.strengths, weaknesses = EXCLUDED.weaknesses, general_feedback = EXCLUDED.general_feedback, submitted_at = now()
  RETURNING id INTO v_scorecard_id;

  IF p_criteria IS NOT NULL THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_criteria) LOOP
      SELECT id INTO v_existing_item_id
      FROM public.interview_scorecard_items
      WHERE scorecard_id = v_scorecard_id AND criterion_name = (v_item->>'criterion_name')
      LIMIT 1;

      IF v_existing_item_id IS NOT NULL THEN
        UPDATE public.interview_scorecard_items
        SET score = (v_item->>'score')::numeric,
            weight_pct = COALESCE((v_item->>'weight_pct')::numeric, 100),
            comments = v_item->>'comments'
        WHERE id = v_existing_item_id;
      ELSE
        INSERT INTO public.interview_scorecard_items (scorecard_id, criterion_name, score, weight_pct, comments)
        VALUES (v_scorecard_id, v_item->>'criterion_name', (v_item->>'score')::numeric, COALESCE((v_item->>'weight_pct')::numeric, 100), v_item->>'comments');
      END IF;
    END LOOP;
  END IF;

  UPDATE public.candidate_interviews SET status = 'completed', updated_at = now() WHERE id = p_interview_id;
  SELECT ROUND(AVG(overall_score), 2) INTO v_avg_cand_score FROM public.interview_scorecards WHERE candidate_id = p_candidate_id;
  UPDATE public.candidates SET rating_score = v_avg_cand_score, updated_at = now() WHERE id = p_candidate_id;

  RETURN jsonb_build_object('ok', true, 'success', true, 'scorecard_id', v_scorecard_id, 'overall_score', v_overall_score, 'candidate_new_rating', v_avg_cand_score);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_job_offer_atomic(
  p_company_id uuid, p_candidate_id uuid, p_basic_salary numeric,
  p_housing_allowance numeric DEFAULT 0, p_transport_allowance numeric DEFAULT 0, p_other_allowances numeric DEFAULT 0,
  p_proposed_start_date date DEFAULT ((CURRENT_DATE + '30 days'::interval))::date,
  p_expiry_date date DEFAULT ((CURRENT_DATE + '14 days'::interval))::date,
  p_job_id uuid DEFAULT NULL::uuid, p_requisition_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_seq integer; v_offer_num text; v_year integer := EXTRACT(year FROM CURRENT_DATE)::integer; v_offer_id uuid; v_total_sal numeric; v_job_salary_max numeric; v_is_authorized boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR (public.can_access_core_company(p_company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','finance_officer','payroll_officer']))
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;

  v_total_sal := p_basic_salary + COALESCE(p_housing_allowance, 0) + COALESCE(p_transport_allowance, 0) + COALESCE(p_other_allowances, 0);
  IF p_job_id IS NOT NULL THEN
    SELECT salary_max INTO v_job_salary_max FROM public.job_openings WHERE id = p_job_id;
    IF v_job_salary_max IS NOT NULL AND p_basic_salary > v_job_salary_max * 1.25 THEN
      RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'salary_exceeds_budget_band', 'max_allowed', v_job_salary_max);
    END IF;
  END IF;

  SELECT COUNT(*) + 1 INTO v_seq FROM public.job_offers WHERE company_id = p_company_id AND EXTRACT(year FROM created_at) = v_year;
  v_offer_num := 'OFF-' || v_year || '-' || LPAD(v_seq::text, 4, '0');

  INSERT INTO public.job_offers (
    company_id, offer_number, offer_code, candidate_id, job_id, requisition_id,
    basic_salary, housing_allowance, transport_allowance, other_allowances, total_salary,
    proposed_start_date, expiry_date, status, prepared_by, notes
  ) VALUES (
    p_company_id, v_offer_num, v_offer_num, p_candidate_id, p_job_id, p_requisition_id,
    p_basic_salary, COALESCE(p_housing_allowance, 0), COALESCE(p_transport_allowance, 0), COALESCE(p_other_allowances, 0), v_total_sal,
    p_proposed_start_date, p_expiry_date, 'draft', auth.uid(), p_notes
  ) RETURNING id INTO v_offer_id;

  UPDATE public.candidates SET stage = 'offer_pending', updated_at = now() WHERE id = p_candidate_id AND company_id = p_company_id;
  INSERT INTO public.recruitment_audit_logs (company_id, entity_type, entity_id, action, actor_user_id, new_state)
  VALUES (p_company_id, 'job_offer', v_offer_id, 'offer_created', auth.uid(), jsonb_build_object('offer_number', v_offer_num, 'total_salary', v_total_sal));

  RETURN jsonb_build_object('ok', true, 'success', true, 'offer_id', v_offer_id, 'offer_number', v_offer_num, 'offer_code', v_offer_num, 'status', 'draft', 'total_salary', v_total_sal);
END;
$$;

CREATE OR REPLACE FUNCTION public.convert_candidate_to_employee_atomic(
  p_candidate_id uuid, p_company_id uuid, p_first_name_ar text, p_last_name_ar text,
  p_department_id uuid, p_work_location_id uuid, p_hire_date date,
  p_contract_type text DEFAULT 'full_time'::text, p_work_type text DEFAULT 'full_time'::text,
  p_basic_salary numeric DEFAULT NULL::numeric, p_housing_allowance numeric DEFAULT NULL::numeric,
  p_transport_allowance numeric DEFAULT NULL::numeric, p_job_position_id uuid DEFAULT NULL::uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_cand record; v_offer record; v_new_emp_id uuid; v_emp_no text; v_seq integer;
  v_year integer := EXTRACT(year FROM CURRENT_DATE)::integer;
  v_basic numeric; v_housing numeric; v_transport numeric; v_total numeric;
  v_full_name text; v_job_title text; v_is_authorized boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;

  SELECT * INTO v_cand FROM public.candidates WHERE id = p_candidate_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'candidate_not_found'); END IF;

  IF v_cand.stage = 'hired' AND v_cand.converted_employee_id IS NOT NULL THEN
    SELECT employee_no INTO v_emp_no FROM public.employees WHERE id = v_cand.converted_employee_id;
    RETURN jsonb_build_object('ok', true, 'success', true, 'already_converted', true, 'already_hired', true, 'employee_id', v_cand.converted_employee_id, 'employee_no', v_emp_no);
  END IF;

  IF v_cand.stage NOT IN ('offer_accepted', 'offer_pending', 'offer_sent', 'job_offer', 'interview', 'assessment', 'applied', 'screening') THEN
    RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'invalid_candidate_stage_for_hire', 'current_stage', v_cand.stage);
  END IF;

  SELECT * INTO v_offer FROM public.job_offers WHERE candidate_id = p_candidate_id AND company_id = p_company_id ORDER BY created_at DESC LIMIT 1;
  v_basic := COALESCE(p_basic_salary, v_offer.basic_salary, 0);
  v_housing := COALESCE(p_housing_allowance, v_offer.housing_allowance, 0);
  v_transport := COALESCE(p_transport_allowance, v_offer.transport_allowance, 0);
  v_total := v_basic + v_housing + v_transport;
  v_full_name := btrim(COALESCE(p_first_name_ar, '') || ' ' || COALESCE(p_last_name_ar, ''));

  IF p_job_position_id IS NOT NULL THEN
    SELECT title_ar INTO v_job_title FROM public.job_positions WHERE id = p_job_position_id;
  ELSIF v_cand.job_id IS NOT NULL THEN
    SELECT title_ar INTO v_job_title FROM public.job_openings WHERE id = v_cand.job_id;
  END IF;

  SELECT COUNT(*) + 1 INTO v_seq FROM public.employees WHERE company_id = p_company_id;
  v_emp_no := 'EMP-' || v_year || '-' || LPAD(v_seq::text, 4, '0');
  WHILE EXISTS (SELECT 1 FROM public.employees WHERE company_id = p_company_id AND employee_no = v_emp_no) LOOP
    v_seq := v_seq + 1;
    v_emp_no := 'EMP-' || v_year || '-' || LPAD(v_seq::text, 4, '0');
  END LOOP;

  INSERT INTO public.employees (
    company_id, employee_no, full_name, first_name_ar, last_name_ar,
    email, phone, department_id, work_location_id, job_position_id, job_title,
    hire_date, contract_type, work_type, status,
    basic_salary, housing_allowance, transport_allowance, total_salary
  ) VALUES (
    p_company_id, v_emp_no, v_full_name, TRIM(p_first_name_ar), TRIM(p_last_name_ar),
    v_cand.email, v_cand.phone, p_department_id, p_work_location_id, p_job_position_id,
    COALESCE(v_job_title, 'موظف جديد'), p_hire_date, p_contract_type, p_work_type, 'draft'::public.employee_status,
    v_basic, v_housing, v_transport, v_total
  ) RETURNING id INTO v_new_emp_id;

  UPDATE public.candidates SET stage = 'hired', converted_employee_id = v_new_emp_id, hired_at = now(), updated_at = now() WHERE id = p_candidate_id;
  IF v_cand.job_id IS NOT NULL THEN
    UPDATE public.job_openings
    SET filled_count = filled_count + 1, status = CASE WHEN filled_count + 1 >= openings_count THEN 'closed' ELSE status END, updated_at = now()
    WHERE id = v_cand.job_id AND company_id = p_company_id;
  END IF;

  INSERT INTO public.candidate_stage_history (company_id, candidate_id, old_stage, new_stage, actor_id, reason)
  VALUES (p_company_id, p_candidate_id, v_cand.stage, 'hired', auth.uid(), 'تحويل المرشح إلى موظف في الخدمة');

  INSERT INTO public.recruitment_audit_logs (company_id, entity_type, entity_id, action, actor_user_id, new_state)
  VALUES (p_company_id, 'candidate', p_candidate_id, 'candidate_hired', auth.uid(), jsonb_build_object('employee_id', v_new_emp_id, 'employee_no', v_emp_no));

  RETURN jsonb_build_object('ok', true, 'success', true, 'already_converted', false, 'already_hired', false, 'employee_id', v_new_emp_id, 'employee_no', v_emp_no, 'stage', 'hired');
END;
$$;

CREATE OR REPLACE FUNCTION public.get_workforce_kpis_atomic(
  p_company_id uuid, p_fiscal_year integer DEFAULT NULL::integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_fy integer; v_is_authorized boolean := false;
  v_total_employed integer := 0; v_total_active integer := 0; v_saudi_count integer := 0; v_expat_count integer := 0;
  v_fte_total numeric := 0; v_saudization_pct numeric := 0;
  v_plans_count integer := 0; v_approved_plans integer := 0; v_pending_plans integer := 0;
  v_total_planned_hires integer := 0; v_total_headcount_requests integer := 0; v_approved_hc_requests integer := 0;
  v_open_vacancies integer := 0; v_total_compensation_budget numeric := 0; v_avg_monthly_payroll numeric := 0;
BEGIN
  IF auth.role() = 'service_role' OR public.can_access_core_company(p_company_id)
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;

  v_fy := COALESCE(p_fiscal_year, EXTRACT(year FROM CURRENT_DATE)::integer);

  SELECT
    COUNT(*) FILTER (WHERE e.status::text IN ('active','probation','on_leave')),
    COUNT(*) FILTER (WHERE e.status::text = 'active'),
    COUNT(*) FILTER (
      WHERE e.status::text IN ('active','probation','on_leave')
        AND (
          upper(btrim(COALESCE(e.nationality, ''))) IN ('SA', 'SAUDI', 'SAUDI ARABIA')
          OR btrim(COALESCE(e.nationality, '')) IN ('سعودي', 'سعودية', 'السعودية', 'المملكة العربية السعودية')
          OR e.nationality ILIKE '%saudi%'
          OR e.nationality LIKE '%سعود%'
        )
    ),
    COALESCE(SUM(CASE COALESCE(e.work_type, 'full_time') WHEN 'full_time' THEN 1.0 WHEN 'part_time' THEN 0.5 ELSE 1.0 END)
      FILTER (WHERE e.status::text IN ('active','probation','on_leave')), 0)
  INTO v_total_employed, v_total_active, v_saudi_count, v_fte_total
  FROM public.employees e WHERE e.company_id = p_company_id;

  v_expat_count := GREATEST(0, v_total_employed - v_saudi_count);
  v_saudization_pct := CASE WHEN v_total_employed > 0 THEN ROUND((v_saudi_count::numeric / v_total_employed) * 100, 2) ELSE 0 END;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'approved'), COUNT(*) FILTER (WHERE status = 'pending_approval')
  INTO v_plans_count, v_approved_plans, v_pending_plans
  FROM public.workforce_plans WHERE company_id = p_company_id AND fiscal_year = v_fy;

  SELECT COALESCE(SUM(wp.planned_hires), 0) INTO v_total_planned_hires
  FROM public.workforce_plans wp WHERE wp.company_id = p_company_id AND wp.fiscal_year = v_fy AND wp.status = 'approved';

  SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'approved') INTO v_total_headcount_requests, v_approved_hc_requests
  FROM public.headcount_requests WHERE company_id = p_company_id AND EXTRACT(year FROM created_at) = v_fy;

  SELECT COALESCE(SUM(target_headcount), 0) - v_total_employed INTO v_open_vacancies
  FROM public.workforce_plans WHERE company_id = p_company_id AND fiscal_year = v_fy AND status = 'approved';

  SELECT COALESCE(SUM(total_compensation_budget), 0) INTO v_total_compensation_budget
  FROM public.workforce_plans WHERE company_id = p_company_id AND fiscal_year = v_fy AND status = 'approved';

  SELECT COALESCE(ROUND(AVG(sp.basic_salary + COALESCE(sp.housing_allowance, 0) + COALESCE(sp.transport_allowance, 0) + COALESCE(sp.other_allowances, 0)), 2), 0)
  INTO v_avg_monthly_payroll
  FROM public.salary_profiles sp JOIN public.employees e ON e.id = sp.employee_id
  WHERE e.company_id = p_company_id AND e.status::text IN ('active', 'probation', 'on_leave') AND sp.effective_to IS NULL;

  RETURN jsonb_build_object(
    'ok', true, 'success', true, 'fiscal_year', v_fy,
    'total_employed', v_total_employed, 'totalEmployed', v_total_employed, 'total_active', v_total_active,
    'saudi_count', v_saudi_count, 'expat_count', v_expat_count, 'fte_total', v_fte_total, 'saudization_pct', v_saudization_pct,
    'plans_count', v_plans_count, 'approved_plans', v_approved_plans, 'pending_plans', v_pending_plans,
    'total_planned_hires', v_total_planned_hires, 'total_headcount_requests', v_total_headcount_requests,
    'approved_hc_requests', v_approved_hc_requests, 'open_vacancies', GREATEST(0, v_open_vacancies),
    'total_compensation_budget', v_total_compensation_budget, 'avg_monthly_payroll', v_avg_monthly_payroll
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_workforce_plan_atomic(
  p_company_id uuid, p_title_ar text, p_title_en text DEFAULT NULL::text,
  p_fiscal_year integer DEFAULT NULL::integer, p_plan_type text DEFAULT 'annual'::text,
  p_department_id uuid DEFAULT NULL::uuid, p_notes text DEFAULT NULL::text,
  p_parent_plan_id uuid DEFAULT NULL::uuid, p_scenario_label text DEFAULT NULL::text,
  p_fte_budget numeric DEFAULT 0, p_total_compensation_budget numeric DEFAULT 0, p_saudization_target_pct numeric DEFAULT 0
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_plan_year integer; v_plan_code text; v_version_number integer := 1; v_is_baseline boolean := true; v_new_plan_id uuid; v_seq integer; v_is_authorized boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR (public.can_access_core_company(p_company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','finance_officer','payroll_officer']))
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;

  v_plan_year := COALESCE(p_fiscal_year, EXTRACT(year FROM CURRENT_DATE)::integer);
  IF p_parent_plan_id IS NOT NULL THEN
    SELECT COALESCE(MAX(version_number), 0) + 1, false INTO v_version_number, v_is_baseline
    FROM public.workforce_plans WHERE (id = p_parent_plan_id OR parent_plan_id = p_parent_plan_id) AND company_id = p_company_id;
    v_is_baseline := false;
  END IF;
  SELECT COUNT(*) + 1 INTO v_seq FROM public.workforce_plans WHERE company_id = p_company_id AND fiscal_year = v_plan_year;
  v_plan_code := 'WFP-' || v_plan_year || '-' || LPAD(v_seq::text, 4, '0');

  INSERT INTO public.workforce_plans (
    company_id, title_ar, title_en, plan_year, fiscal_year, plan_code, plan_type,
    version_number, parent_plan_id, is_baseline, scenario_label,
    department_id, notes, fte_budget, total_compensation_budget, saudization_target_pct, status, created_at, updated_at
  ) VALUES (
    p_company_id, p_title_ar, COALESCE(p_title_en, p_title_ar), v_plan_year, v_plan_year, v_plan_code, p_plan_type,
    v_version_number, p_parent_plan_id, v_is_baseline, p_scenario_label,
    p_department_id, p_notes, p_fte_budget, p_total_compensation_budget, p_saudization_target_pct, 'draft', now(), now()
  ) RETURNING id INTO v_new_plan_id;

  INSERT INTO public.workforce_plan_audit_logs (company_id, plan_id, action, actor_user_id, new_status, metadata)
  VALUES (p_company_id, v_new_plan_id, 'plan_created', auth.uid(), 'draft', jsonb_build_object('plan_code', v_plan_code, 'version', v_version_number, 'parent_plan_id', p_parent_plan_id));

  RETURN jsonb_build_object('ok', true, 'success', true, 'plan_id', v_new_plan_id, 'plan_code', v_plan_code, 'version_number', v_version_number);
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_plan_line_atomic(
  p_company_id uuid, p_plan_id uuid, p_position_title_ar text,
  p_planned_headcount integer DEFAULT 1, p_target_headcount integer DEFAULT 1,
  p_hires_planned integer DEFAULT 0, p_exits_planned integer DEFAULT 0,
  p_employment_type text DEFAULT 'full_time'::text, p_avg_monthly_compensation numeric DEFAULT 0,
  p_fte_per_head numeric DEFAULT 1.0, p_department_id uuid DEFAULT NULL::uuid,
  p_cost_center_id uuid DEFAULT NULL::uuid, p_job_position_id uuid DEFAULT NULL::uuid,
  p_position_title_en text DEFAULT NULL::text, p_position_grade text DEFAULT NULL::text,
  p_line_notes text DEFAULT NULL::text, p_line_id uuid DEFAULT NULL::uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_plan_status text; v_line_id uuid; v_is_authorized boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR (public.can_access_core_company(p_company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','finance_officer','payroll_officer']))
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;

  SELECT status INTO v_plan_status FROM public.workforce_plans WHERE id = p_plan_id AND company_id = p_company_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'plan_not_found'); END IF;
  IF v_plan_status = 'approved' THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'plan_approved_immutable'); END IF;

  IF p_line_id IS NOT NULL THEN
    UPDATE public.workforce_plan_lines
    SET position_title_ar = p_position_title_ar, position_title_en = p_position_title_en, position_grade = p_position_grade,
        employment_type = p_employment_type, planned_headcount = p_planned_headcount, target_headcount = p_target_headcount,
        hires_planned = p_hires_planned, exits_planned = p_exits_planned, avg_monthly_compensation = p_avg_monthly_compensation,
        fte_per_head = p_fte_per_head, department_id = p_department_id, cost_center_id = p_cost_center_id,
        job_position_id = p_job_position_id, line_notes = p_line_notes, updated_at = now()
    WHERE id = p_line_id AND plan_id = p_plan_id AND company_id = p_company_id RETURNING id INTO v_line_id;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'line_not_found'); END IF;
  ELSE
    INSERT INTO public.workforce_plan_lines (
      company_id, plan_id, job_position_id, department_id, cost_center_id,
      position_title_ar, position_title_en, position_grade, employment_type,
      planned_headcount, target_headcount, hires_planned, exits_planned,
      avg_monthly_compensation, fte_per_head, line_notes
    ) VALUES (
      p_company_id, p_plan_id, p_job_position_id, p_department_id, p_cost_center_id,
      p_position_title_ar, p_position_title_en, p_position_grade, p_employment_type,
      p_planned_headcount, p_target_headcount, p_hires_planned, p_exits_planned,
      p_avg_monthly_compensation, p_fte_per_head, p_line_notes
    ) RETURNING id INTO v_line_id;
  END IF;

  UPDATE public.workforce_plans
  SET target_headcount = COALESCE((SELECT SUM(target_headcount) FROM public.workforce_plan_lines WHERE plan_id = p_plan_id AND line_status != 'cancelled'), 0),
      planned_hires = COALESCE((SELECT SUM(hires_planned) FROM public.workforce_plan_lines WHERE plan_id = p_plan_id AND line_status != 'cancelled'), 0),
      planned_exits = COALESCE((SELECT SUM(exits_planned) FROM public.workforce_plan_lines WHERE plan_id = p_plan_id AND line_status != 'cancelled'), 0),
      fte_budget = COALESCE((SELECT SUM(target_headcount * fte_per_head) FROM public.workforce_plan_lines WHERE plan_id = p_plan_id AND line_status != 'cancelled'), 0),
      updated_at = now()
  WHERE id = p_plan_id;

  RETURN jsonb_build_object('ok', true, 'success', true, 'line_id', v_line_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_workforce_plan_atomic(p_plan_id uuid, p_company_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_current_status text; v_is_authorized boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;

  SELECT status INTO v_current_status FROM public.workforce_plans WHERE id = p_plan_id AND company_id = p_company_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'plan_not_found'); END IF;
  IF v_current_status != 'draft' THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'plan_not_in_draft', 'current_status', v_current_status); END IF;

  UPDATE public.workforce_plans SET status = 'pending_approval', submitted_at = now(), updated_at = now() WHERE id = p_plan_id AND company_id = p_company_id;
  INSERT INTO public.workforce_plan_audit_logs (company_id, plan_id, action, actor_user_id, old_status, new_status)
  VALUES (p_company_id, p_plan_id, 'plan_submitted', auth.uid(), 'draft', 'pending_approval');

  RETURN jsonb_build_object('ok', true, 'success', true, 'status', 'pending_approval', 'new_status', 'pending_approval');
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_workforce_plan_atomic(p_plan_id uuid, p_company_id uuid, p_action text, p_notes text DEFAULT NULL::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_current_status text; v_new_status text; v_is_authorized boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR (public.can_access_core_company(p_company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','finance_officer']))
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;
  IF p_action NOT IN ('approve', 'reject') THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'invalid_action'); END IF;

  SELECT status INTO v_current_status FROM public.workforce_plans WHERE id = p_plan_id AND company_id = p_company_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'plan_not_found'); END IF;
  IF v_current_status != 'pending_approval' THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'plan_not_pending', 'current_status', v_current_status); END IF;

  v_new_status := CASE WHEN p_action = 'approve' THEN 'approved' ELSE 'draft' END;
  UPDATE public.workforce_plans
  SET status = v_new_status,
      approved_by = CASE WHEN p_action = 'approve' THEN auth.uid() ELSE NULL END,
      approved_at = CASE WHEN p_action = 'approve' THEN now() ELSE NULL END,
      notes = COALESCE(p_notes, notes), updated_at = now()
  WHERE id = p_plan_id AND company_id = p_company_id;

  INSERT INTO public.workforce_plan_audit_logs (company_id, plan_id, action, actor_user_id, old_status, new_status, metadata)
  VALUES (p_company_id, p_plan_id, 'plan_' || p_action || 'd', auth.uid(), v_current_status, v_new_status, jsonb_build_object('notes', p_notes));

  RETURN jsonb_build_object('ok', true, 'success', true, 'status', v_new_status, 'new_status', v_new_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_monthly_forecast_atomic(p_company_id uuid, p_plan_id uuid, p_forecast_year integer DEFAULT NULL::integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_plan record; v_fy integer; v_month integer; v_rows_upserted integer := 0;
  v_is_authorized boolean := false; v_existing_id uuid;
  v_hc integer; v_hires integer; v_exits integer; v_fte numeric; v_cost numeric;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR (public.can_access_core_company(p_company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','finance_officer','payroll_officer']))
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;

  SELECT * INTO v_plan FROM public.workforce_plans WHERE id = p_plan_id AND company_id = p_company_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'plan_not_found'); END IF;
  v_fy := COALESCE(p_forecast_year, v_plan.fiscal_year);

  SELECT
    COALESCE(SUM(l.target_headcount), 0),
    COALESCE(SUM(l.hires_planned), 0),
    COALESCE(SUM(l.exits_planned), 0),
    COALESCE(SUM(l.target_headcount * l.fte_per_head), 0),
    COALESCE(SUM(l.target_headcount * l.avg_monthly_compensation), 0)
  INTO v_hc, v_hires, v_exits, v_fte, v_cost
  FROM public.workforce_plan_lines l
  WHERE l.plan_id = p_plan_id AND l.company_id = p_company_id AND l.line_status != 'cancelled';

  FOR v_month IN 1..12 LOOP
    SELECT id INTO v_existing_id
    FROM public.workforce_plan_monthly_forecasts
    WHERE plan_id = p_plan_id AND forecast_year = v_fy AND forecast_month = v_month
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      UPDATE public.workforce_plan_monthly_forecasts
      SET forecast_headcount = v_hc,
          forecast_hires = CASE WHEN v_month = 1 THEN v_hires ELSE 0 END,
          forecast_exits = CASE WHEN v_month = 12 THEN v_exits ELSE 0 END,
          forecast_fte = v_fte,
          forecast_total_cost = v_cost,
          forecast_base_salary = v_cost * 0.65,
          forecast_allowances = v_cost * 0.25,
          forecast_benefits = v_cost * 0.10
      WHERE id = v_existing_id;
    ELSE
      INSERT INTO public.workforce_plan_monthly_forecasts (
        company_id, plan_id, forecast_year, forecast_month,
        forecast_headcount, forecast_hires, forecast_exits,
        forecast_fte, forecast_total_cost, forecast_base_salary, forecast_allowances, forecast_benefits
      ) VALUES (
        p_company_id, p_plan_id, v_fy, v_month,
        v_hc,
        CASE WHEN v_month = 1 THEN v_hires ELSE 0 END,
        CASE WHEN v_month = 12 THEN v_exits ELSE 0 END,
        v_fte, v_cost, v_cost * 0.65, v_cost * 0.25, v_cost * 0.10
      );
    END IF;
    v_rows_upserted := v_rows_upserted + 1;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'success', true, 'rows_generated', v_rows_upserted, 'months_generated', v_rows_upserted, 'fiscal_year', v_fy);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_headcount_request_atomic(
  p_company_id uuid, p_position_title_ar text, p_requested_headcount integer DEFAULT 1,
  p_employment_type text DEFAULT 'full_time'::text, p_priority text DEFAULT 'normal'::text,
  p_plan_id uuid DEFAULT NULL::uuid, p_plan_line_id uuid DEFAULT NULL::uuid,
  p_department_id uuid DEFAULT NULL::uuid, p_cost_center_id uuid DEFAULT NULL::uuid,
  p_job_position_id uuid DEFAULT NULL::uuid, p_position_title_en text DEFAULT NULL::text,
  p_justification_ar text DEFAULT NULL::text, p_target_start_date date DEFAULT NULL::date,
  p_min_monthly_salary numeric DEFAULT NULL::numeric, p_max_monthly_salary numeric DEFAULT NULL::numeric,
  p_notes text DEFAULT NULL::text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_request_no text; v_request_id uuid; v_seq integer; v_is_authorized boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR (public.can_access_core_company(p_company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','line_manager']))
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;

  SELECT COUNT(*) + 1 INTO v_seq FROM public.headcount_requests WHERE company_id = p_company_id;
  v_request_no := 'HCR-' || TO_CHAR(CURRENT_DATE, 'YYYY') || '-' || LPAD(v_seq::text, 4, '0');

  INSERT INTO public.headcount_requests (
    company_id, request_no, plan_id, plan_line_id, department_id, cost_center_id, job_position_id,
    position_title_ar, position_title_en, employment_type, requested_headcount,
    priority, justification_ar, target_start_date, min_monthly_salary, max_monthly_salary,
    status, requested_by, notes
  ) VALUES (
    p_company_id, v_request_no, p_plan_id, p_plan_line_id, p_department_id, p_cost_center_id, p_job_position_id,
    p_position_title_ar, p_position_title_en, p_employment_type, p_requested_headcount,
    p_priority, p_justification_ar, p_target_start_date, p_min_monthly_salary, p_max_monthly_salary,
    'draft', auth.uid(), p_notes
  ) RETURNING id INTO v_request_id;

  RETURN jsonb_build_object('ok', true, 'success', true, 'request_id', v_request_id, 'request_no', v_request_no);
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_headcount_request_atomic(
  p_request_id uuid, p_company_id uuid, p_action text,
  p_approved_headcount integer DEFAULT NULL::integer, p_notes text DEFAULT NULL::text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_current_status text; v_requested integer; v_is_authorized boolean := false;
BEGIN
  IF auth.role() = 'service_role' OR private_sec.hr_can_access_company(p_company_id)
     OR (public.can_access_core_company(p_company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','finance_officer']))
     OR EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN v_is_authorized := true; END IF;
  IF NOT v_is_authorized THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied'); END IF;
  IF p_action NOT IN ('approve', 'reject') THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'invalid_action'); END IF;

  SELECT status, requested_headcount INTO v_current_status, v_requested FROM public.headcount_requests WHERE id = p_request_id AND company_id = p_company_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'request_not_found'); END IF;
  IF v_current_status NOT IN ('draft', 'submitted') THEN RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'request_already_processed', 'current_status', v_current_status); END IF;

  UPDATE public.headcount_requests
  SET status = CASE WHEN p_action = 'approve' THEN 'approved' ELSE 'rejected' END,
      approved_headcount = CASE WHEN p_action = 'approve' THEN COALESCE(p_approved_headcount, v_requested) ELSE NULL END,
      approved_by = CASE WHEN p_action = 'approve' THEN auth.uid() ELSE NULL END,
      approved_at = CASE WHEN p_action = 'approve' THEN now() ELSE NULL END,
      notes = COALESCE(p_notes, notes), updated_at = now()
  WHERE id = p_request_id AND company_id = p_company_id;

  RETURN jsonb_build_object(
    'ok', true, 'success', true,
    'status', CASE WHEN p_action = 'approve' THEN 'approved' ELSE 'rejected' END,
    'new_status', CASE WHEN p_action = 'approve' THEN 'approved' ELSE 'rejected' END,
    'approved_headcount', CASE WHEN p_action = 'approve' THEN COALESCE(p_approved_headcount, v_requested) ELSE NULL END
  );
END;
$$;
