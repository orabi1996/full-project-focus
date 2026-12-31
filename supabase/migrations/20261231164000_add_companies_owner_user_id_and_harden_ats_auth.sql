-- ============================================================================
-- Migration: 20261231164000_add_companies_owner_user_id_and_harden_ats_auth.sql
-- Purpose:
--   1. Add missing owner_user_id column to public.companies (referenced by 22
--      enterprise RPCs across ATS, Workforce Planning, Movements & Onboarding)
--      and set Al-Andalus Schools owner_user_id to AND-1001 (super_admin).
--   2. Ensure create_recruitment_requisition_atomic, create_job_opening_atomic,
--      and schedule_interview_atomic accept authorized company HR/Admin roles
--      via private_sec.hr_can_access_company / public.can_access_core_company.
-- ============================================================================

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS owner_user_id uuid;

UPDATE public.companies c
SET owner_user_id = (
  SELECT e.user_id
  FROM public.employees e
  WHERE e.company_id = c.id
    AND e.employee_no = 'AND-1001'
    AND e.user_id IS NOT NULL
  LIMIT 1
)
WHERE c.id = '11111111-1111-4111-8111-111111111101'
  AND c.owner_user_id IS NULL;

CREATE OR REPLACE FUNCTION public.create_recruitment_requisition_atomic(
  p_company_id uuid, p_title_ar text, p_title_en text DEFAULT NULL::text,
  p_department_id uuid DEFAULT NULL::uuid, p_job_position_id uuid DEFAULT NULL::uuid,
  p_cost_center_id uuid DEFAULT NULL::uuid, p_work_location_id uuid DEFAULT NULL::uuid,
  p_headcount_request_id uuid DEFAULT NULL::uuid, p_workforce_plan_id uuid DEFAULT NULL::uuid,
  p_openings_count integer DEFAULT 1, p_employment_type text DEFAULT 'full_time'::text,
  p_salary_min numeric DEFAULT NULL::numeric, p_salary_max numeric DEFAULT NULL::numeric,
  p_justification text DEFAULT NULL::text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_seq integer; v_req_no text; v_year integer := EXTRACT(year FROM CURRENT_DATE)::integer; v_req_id uuid; v_hc_approved_count integer;
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.can_access_core_company(p_company_id) AND NOT private_sec.hr_can_access_company(p_company_id) THEN
    RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied');
  END IF;

  IF p_headcount_request_id IS NOT NULL THEN
    SELECT approved_headcount INTO v_hc_approved_count FROM public.headcount_requests
    WHERE id = p_headcount_request_id AND company_id = p_company_id AND status = 'approved';
    IF v_hc_approved_count IS NOT NULL AND p_openings_count > v_hc_approved_count THEN
      RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'headcount_quota_exceeded', 'approved_headcount', v_hc_approved_count);
    END IF;
  END IF;

  SELECT COUNT(*) + 1 INTO v_seq FROM public.recruitment_requisitions WHERE company_id = p_company_id AND EXTRACT(year FROM created_at) = v_year;
  v_req_no := 'REQ-' || v_year || '-' || LPAD(v_seq::text, 4, '0');

  INSERT INTO public.recruitment_requisitions (
    company_id, requisition_no, title_ar, title_en, department_id, job_position_id, cost_center_id, work_location_id,
    headcount_request_id, workforce_plan_id, openings_count, employment_type, salary_min, salary_max, justification, status, requested_by
  ) VALUES (
    p_company_id, v_req_no, p_title_ar, p_title_en, p_department_id, p_job_position_id, p_cost_center_id, p_work_location_id,
    p_headcount_request_id, p_workforce_plan_id, COALESCE(p_openings_count, 1), p_employment_type, p_salary_min, p_salary_max, p_justification, 'pending_approval', auth.uid()
  ) RETURNING id INTO v_req_id;

  INSERT INTO public.recruitment_audit_logs (company_id, entity_type, entity_id, action, actor_user_id, new_state)
  VALUES (p_company_id, 'requisition', v_req_id, 'requisition_created', auth.uid(), jsonb_build_object('requisition_no', v_req_no, 'openings_count', p_openings_count));

  RETURN jsonb_build_object('ok', true, 'success', true, 'requisition_id', v_req_id, 'requisition_no', v_req_no, 'status', 'pending_approval');
END;
$$;

CREATE OR REPLACE FUNCTION public.create_job_opening_atomic(
  p_company_id uuid, p_title_ar text, p_title_en text DEFAULT NULL::text,
  p_department_id uuid DEFAULT NULL::uuid, p_job_position_id uuid DEFAULT NULL::uuid,
  p_location_id uuid DEFAULT NULL::uuid, p_cost_center_id uuid DEFAULT NULL::uuid,
  p_requisition_id uuid DEFAULT NULL::uuid, p_workforce_plan_id uuid DEFAULT NULL::uuid,
  p_headcount_request_id uuid DEFAULT NULL::uuid, p_openings_count integer DEFAULT 1,
  p_employment_type text DEFAULT 'full_time'::text, p_salary_min numeric DEFAULT NULL::numeric,
  p_salary_max numeric DEFAULT NULL::numeric, p_salary_visibility text DEFAULT 'range'::text,
  p_description_ar text DEFAULT NULL::text, p_requirements_ar text DEFAULT NULL::text,
  p_application_start_date date DEFAULT CURRENT_DATE, p_application_end_date date DEFAULT NULL::date,
  p_recruiter_id uuid DEFAULT NULL::uuid, p_hiring_manager_id uuid DEFAULT NULL::uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_seq integer; v_job_ref text; v_year integer := EXTRACT(year FROM CURRENT_DATE)::integer; v_job_id uuid;
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.can_access_core_company(p_company_id) AND NOT private_sec.hr_can_access_company(p_company_id) THEN
    RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied');
  END IF;

  SELECT COUNT(*) + 1 INTO v_seq FROM public.job_openings WHERE company_id = p_company_id AND EXTRACT(year FROM created_at) = v_year;
  v_job_ref := 'JOB-' || v_year || '-' || LPAD(v_seq::text, 4, '0');

  INSERT INTO public.job_openings (
    company_id, job_reference, title_ar, title_en, department_id, job_position_id, location_id, cost_center_id,
    requisition_id, workforce_plan_id, headcount_request_id, openings_count, filled_count, employment_type,
    salary_min, salary_max, salary_visibility, description_ar, requirements_ar,
    application_start_date, application_end_date, recruiter_id, hiring_manager_id, status, published_status
  ) VALUES (
    p_company_id, v_job_ref, p_title_ar, COALESCE(p_title_en, p_title_ar), p_department_id, p_job_position_id, p_location_id, p_cost_center_id,
    p_requisition_id, p_workforce_plan_id, p_headcount_request_id, COALESCE(p_openings_count, 1), 0, p_employment_type,
    p_salary_min, p_salary_max, COALESCE(p_salary_visibility, 'range'), p_description_ar, p_requirements_ar,
    p_application_start_date, p_application_end_date, p_recruiter_id, p_hiring_manager_id, 'draft', 'draft'
  ) RETURNING id INTO v_job_id;

  INSERT INTO public.recruitment_audit_logs (company_id, entity_type, entity_id, action, actor_user_id, new_state)
  VALUES (p_company_id, 'job_opening', v_job_id, 'job_created', auth.uid(), jsonb_build_object('job_reference', v_job_ref, 'status', 'draft'));

  RETURN jsonb_build_object('ok', true, 'success', true, 'job_id', v_job_id, 'job_reference', v_job_ref, 'status', 'draft');
END;
$$;

CREATE OR REPLACE FUNCTION public.schedule_interview_atomic(
  p_company_id uuid, p_candidate_id uuid, p_job_id uuid, p_interview_type text,
  p_scheduled_at timestamp with time zone, p_duration_minutes integer DEFAULT 45,
  p_location_type text DEFAULT 'video'::text, p_meeting_link text DEFAULT NULL::text,
  p_notes text DEFAULT NULL::text, p_interviewer_ids uuid[] DEFAULT '{}'::uuid[]
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_interview_id uuid; v_interviewer_id uuid;
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.can_access_core_company(p_company_id) AND NOT private_sec.hr_can_access_company(p_company_id) THEN
    RETURN jsonb_build_object('ok', false, 'success', false, 'error', 'access_denied');
  END IF;

  INSERT INTO public.candidate_interviews (
    company_id, candidate_id, job_id, interview_type, scheduled_at, duration_minutes, location_type, meeting_link, notes, status
  ) VALUES (
    p_company_id, p_candidate_id, p_job_id, COALESCE(p_interview_type, 'technical'), p_scheduled_at, COALESCE(p_duration_minutes, 45),
    COALESCE(p_location_type, 'video'), p_meeting_link, p_notes, 'scheduled'
  ) RETURNING id INTO v_interview_id;

  IF p_interviewer_ids IS NOT NULL THEN
    FOREACH v_interviewer_id IN ARRAY p_interviewer_ids LOOP
      IF EXISTS (SELECT 1 FROM public.employees WHERE id = v_interviewer_id AND company_id = p_company_id) THEN
        INSERT INTO public.interview_panels (interview_id, interviewer_employee_id, role)
        VALUES (v_interview_id, v_interviewer_id, 'interviewer') ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.candidates SET stage = 'interview', updated_at = now()
  WHERE id = p_candidate_id AND company_id = p_company_id AND stage IN ('applied', 'screening', 'shortlisted');

  RETURN jsonb_build_object('ok', true, 'success', true, 'interview_id', v_interview_id, 'status', 'scheduled');
END;
$$;
