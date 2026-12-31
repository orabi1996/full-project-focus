-- ============================================================================
-- Migration: 20261231165000_fix_movement_comp_version_jsonb_allowances.sql
-- Purpose:
--   Fix apply_employee_movement_atomic casting for employee_compensation_versions.other_allowances
--   which is JSONB (preserving previous jsonb allowances or empty array '[]'::jsonb).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.apply_employee_movement_atomic(p_company_id uuid, p_movement_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_mov public.employee_movements%ROWTYPE; v_ch record;
  v_new_dept_id uuid; v_new_pos_id uuid; v_new_mgr_id uuid; v_new_loc_id uuid; v_new_cc_id uuid; v_new_sub_id uuid;
  v_new_grade text; v_new_job_title text; v_new_emp_type text; v_new_contract_type text;
  v_new_basic numeric; v_new_housing numeric; v_new_transport numeric;
  v_cur_basic numeric; v_cur_housing numeric; v_cur_transport numeric; v_cur_other numeric;
  v_prev_other_jsonb jsonb := '[]'::jsonb;
  v_new_status text; v_assign_id uuid; v_has_mgr_change boolean := false;
BEGIN
  IF auth.role() <> 'service_role' AND NOT private_sec.hr_can_access_company(p_company_id)
     AND NOT EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id AND owner_user_id = auth.uid())
  THEN RETURN jsonb_build_object('success', false, 'error', 'access_denied'); END IF;

  SELECT * INTO v_mov FROM public.employee_movements WHERE id = p_movement_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Movement record not found'); END IF;

  UPDATE public.employee_assignment_history SET is_current = false, effective_to = v_mov.effective_date
  WHERE company_id = p_company_id AND employee_id = v_mov.employee_id AND is_current = true;

  SELECT department_id, job_position_id, COALESCE(manager_employee_id, manager_id), work_location_id, cost_center_id, subsidiary_id,
         job_grade, job_title, status::text, COALESCE(basic_salary, 0), COALESCE(housing_allowance, 0), COALESCE(transport_allowance, 0), COALESCE(other_allowances, 0)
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
    company_id, employee_id, department_id, subsidiary_id, work_location_id, job_position_id, cost_center_id, manager_id,
    grade, employment_type, effective_from, effective_to, is_current, change_reason, changed_by, movement_id
  ) VALUES (
    p_company_id, v_mov.employee_id, v_new_dept_id, v_new_sub_id, v_new_loc_id, v_new_pos_id, v_new_cc_id, v_new_mgr_id,
    v_new_grade, v_new_emp_type, v_mov.effective_date, NULL, true, v_mov.reason, v_mov.requested_by, v_mov.id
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
    SELECT COALESCE(other_allowances, '[]'::jsonb) INTO v_prev_other_jsonb
    FROM public.employee_compensation_versions
    WHERE company_id = p_company_id AND employee_id = v_mov.employee_id
    ORDER BY version DESC LIMIT 1;

    UPDATE public.employee_compensation_versions SET effective_to = v_mov.effective_date
    WHERE company_id = p_company_id AND employee_id = v_mov.employee_id AND effective_to IS NULL;

    INSERT INTO public.employee_compensation_versions (
      company_id, employee_id, version, effective_from, effective_to, basic_salary, housing_allowance, transport_allowance, other_allowances, reason, status
    ) VALUES (
      p_company_id, v_mov.employee_id,
      (SELECT COALESCE(MAX(version), 0) + 1 FROM public.employee_compensation_versions WHERE company_id = p_company_id AND employee_id = v_mov.employee_id),
      v_mov.effective_date, NULL,
      COALESCE(v_new_basic, v_cur_basic), COALESCE(v_new_housing, v_cur_housing), COALESCE(v_new_transport, v_cur_transport),
      COALESCE(v_prev_other_jsonb, '[]'::jsonb), v_mov.reason, 'active'
    );
  END IF;

  UPDATE public.employee_movements SET status = 'effective', completed_at = now(), updated_at = now() WHERE id = v_mov.id;
  INSERT INTO public.audit_events (company_id, action, entity_type, entity_id, entity_name, changes_summary, severity)
  VALUES (p_company_id, 'movement.effective', 'employee_movement', v_mov.id::text, v_mov.movement_number,
    'Applied movement ' || v_mov.movement_type || ' for employee ' || v_mov.employee_id::text, 'info');

  RETURN jsonb_build_object('success', true, 'movement_id', v_mov.id, 'assignment_id', v_assign_id, 'status', 'effective');
END;
$$;
