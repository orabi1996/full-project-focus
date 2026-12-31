-- ============================================================================
-- Migration: 20261231164500_fix_candidate_conversion_ledger_insert.sql
-- Purpose:
--   Insert authoritative conversion record into public.candidate_employee_conversions
--   inside convert_candidate_to_employee_atomic BEFORE setting candidates.stage = 'hired',
--   satisfying public.guard_candidate_conversion() trigger.
-- ============================================================================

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

  -- Record authoritative conversion BEFORE updating candidates.stage = 'hired' (required by guard_candidate_conversion trigger)
  INSERT INTO public.candidate_employee_conversions (candidate_id, employee_id, company_id, converted_by, converted_at)
  VALUES (p_candidate_id, v_new_emp_id, p_company_id, COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid), now())
  ON CONFLICT DO NOTHING;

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
