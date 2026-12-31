-- ============================================================================
-- Migration: 20261231165500_fix_salary_profile_jsonb_reports_and_movements_rls.sql
-- Purpose:
--   1. Add immutable helper public.jsonb_allowances_total(jsonb) so KPI and
--      report queries safely sum salary_profiles.other_allowances (JSONB).
--   2. Fix get_workforce_kpis_atomic, get_executive_kpis, and
--      query_report_data_atomic (use jsonb_allowances_total + wl.name_ar/name_en).
--   3. Fix legacy JWT-claim RLS policies on movement_policies, employee_movements,
--      employee_movement_changes, and employee_contract_versions using
--      can_access_core_company / hr_can_access_company / user_roles.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.jsonb_allowances_total(p_val jsonb)
RETURNS numeric
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_total numeric := 0;
  v_type text;
BEGIN
  IF p_val IS NULL THEN
    RETURN 0;
  END IF;
  v_type := jsonb_typeof(p_val);
  IF v_type = 'number' THEN
    RETURN (p_val #>> '{}')::numeric;
  ELSIF v_type = 'array' THEN
    SELECT COALESCE(SUM(
      CASE
        WHEN jsonb_typeof(elem) = 'number' THEN (elem #>> '{}')::numeric
        WHEN jsonb_typeof(elem) = 'object' THEN COALESCE(
          NULLIF(elem->>'amount', '')::numeric,
          NULLIF(elem->>'value', '')::numeric,
          0
        )
        ELSE 0
      END
    ), 0) INTO v_total
    FROM jsonb_array_elements(p_val) AS elem;
    RETURN v_total;
  ELSIF v_type = 'object' THEN
    SELECT COALESCE(SUM(
      CASE
        WHEN jsonb_typeof(val) = 'number' THEN (val #>> '{}')::numeric
        WHEN jsonb_typeof(val) = 'string' AND (val #>> '{}') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (val #>> '{}')::numeric
        ELSE 0
      END
    ), 0) INTO v_total
    FROM jsonb_each(p_val) AS kv(k, val);
    RETURN v_total;
  END IF;
  RETURN 0;
EXCEPTION WHEN OTHERS THEN
  RETURN 0;
END;
$$;

-- 1. Fix get_workforce_kpis_atomic (salary_profiles.other_allowances JSONB)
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

  SELECT COALESCE(ROUND(AVG(
    sp.basic_salary + COALESCE(sp.housing_allowance, 0) + COALESCE(sp.transport_allowance, 0)
    + public.jsonb_allowances_total(sp.other_allowances)
  ), 2), 0)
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

-- 2. Fix get_executive_kpis (salary_profiles.other_allowances JSONB)
CREATE OR REPLACE FUNCTION public.get_executive_kpis(
  p_company_id uuid,
  p_start_date date DEFAULT (CURRENT_DATE - '30 days'::interval),
  p_end_date date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_headcount integer := 0;
  v_active_count integer := 0;
  v_saudi_count integer := 0;
  v_expat_count integer := 0;
  v_saudization_rate numeric(6,2) := 0.00;
  v_nitaqat_band text := 'red';
  v_new_hires integer := 0;
  v_turnover_count integer := 0;
  v_turnover_rate numeric(6,2) := 0.00;
  v_attendance_rate numeric(6,2) := 100.00;
  v_absence_count integer := 0;
  v_absence_rate numeric(6,2) := 0.00;
  v_lateness_count integer := 0;
  v_overtime_hours numeric(10,2) := 0.00;
  v_leave_utilization_days integer := 0;
  v_payroll_cost numeric(14,2) := 0.00;
  v_average_employee_cost numeric(14,2) := 0.00;
  v_open_positions integer := 0;
  v_open_vacancies integer := 0;
  v_candidates_count integer := 0;
  v_offers_count integer := 0;
  v_hires_count integer := 0;
  v_time_to_fill_days numeric(6,1) := 0.0;
  v_review_completion numeric(6,2) := 0.00;
  v_average_rating numeric(3,2) := 0.00;
  v_workforce_plan_variance numeric(6,2) := 0.00;
  v_expense_cost numeric(14,2) := 0.00;
  v_outstanding_assets integer := 0;
  v_expiring_docs integer := 0;
  v_pending_approvals integer := 0;
  v_total_att_records integer := 0;
  v_present_att_records integer := 0;
  v_rev_total integer := 0;
  v_rev_done integer := 0;
BEGIN
  IF p_company_id IS NULL THEN
    RAISE EXCEPTION 'company_id is required' USING ERRCODE = '22023';
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE status::text <> 'terminated'),
    COUNT(*) FILTER (WHERE status::text = 'active'),
    COUNT(*) FILTER (
      WHERE status::text IN ('active', 'probation', 'on_leave')
        AND (
          upper(btrim(COALESCE(nationality, ''))) IN ('SA', 'SAUDI', 'SAUDI ARABIA')
          OR btrim(COALESCE(nationality, '')) IN ('سعودي', 'سعودية', 'السعودية', 'المملكة العربية السعودية')
          OR nationality ILIKE '%saudi%'
          OR nationality LIKE '%سعود%'
        )
    ),
    COUNT(*) FILTER (WHERE hire_date BETWEEN p_start_date AND p_end_date),
    COUNT(*) FILTER (WHERE status::text = 'terminated' AND COALESCE(termination_date, updated_at::date) BETWEEN p_start_date AND p_end_date)
  INTO v_headcount, v_active_count, v_saudi_count, v_new_hires, v_turnover_count
  FROM public.employees
  WHERE company_id = p_company_id;

  v_expat_count := GREATEST(0, v_active_count - v_saudi_count);
  IF v_active_count > 0 THEN
    v_saudization_rate := ROUND((v_saudi_count::numeric / v_active_count::numeric) * 100, 2);
  END IF;

  v_nitaqat_band := CASE
    WHEN v_saudization_rate >= 40.00 THEN 'platinum'
    WHEN v_saudization_rate >= 30.00 THEN 'high_green'
    WHEN v_saudization_rate >= 20.00 THEN 'mid_green'
    WHEN v_saudization_rate >= 10.00 THEN 'low_green'
    ELSE 'red'
  END;

  IF v_headcount > 0 THEN
    v_turnover_rate := ROUND((v_turnover_count::numeric / v_headcount::numeric) * 100, 2);
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE status::text IN ('present', 'late', 'early_leave') OR check_in IS NOT NULL),
    COUNT(*) FILTER (WHERE status::text = 'absent'),
    COUNT(*) FILTER (WHERE status::text = 'late' OR COALESCE(late_minutes, 0) > 0),
    COALESCE(SUM(COALESCE(overtime_hours, GREATEST(0, COALESCE(worked_hours, 0) - 8))), 0)
  INTO v_total_att_records, v_present_att_records, v_absence_count, v_lateness_count, v_overtime_hours
  FROM public.attendance_records
  WHERE employee_id IN (SELECT id FROM public.employees WHERE company_id = p_company_id)
    AND work_date BETWEEN p_start_date AND p_end_date;

  IF v_total_att_records > 0 THEN
    v_attendance_rate := ROUND((v_present_att_records::numeric / v_total_att_records::numeric) * 100, 2);
    v_absence_rate := ROUND((v_absence_count::numeric / v_total_att_records::numeric) * 100, 2);
  END IF;

  SELECT COALESCE(SUM(days), 0) INTO v_leave_utilization_days
  FROM public.requests
  WHERE company_id = p_company_id
    AND type = 'leave'::public.request_type
    AND status = 'approved'::public.request_status
    AND start_date <= p_end_date
    AND end_date >= p_start_date;

  SELECT COALESCE(SUM(COALESCE(total_net_salary, 0) + COALESCE(total_employer_gosi, 0)), 0)
  INTO v_payroll_cost
  FROM public.payroll_runs
  WHERE company_id = p_company_id
    AND status::text IN ('locked', 'approved', 'paid', 'finalized');

  IF v_payroll_cost = 0 THEN
    SELECT COALESCE(SUM(
      sp.basic_salary + COALESCE(sp.housing_allowance, 0) + COALESCE(sp.transport_allowance, 0)
      + public.jsonb_allowances_total(sp.other_allowances)
    ), 0)
    INTO v_payroll_cost
    FROM public.salary_profiles sp
    JOIN public.employees e ON e.id = sp.employee_id
    WHERE e.company_id = p_company_id
      AND e.status::text IN ('active', 'probation', 'on_leave')
      AND sp.effective_to IS NULL;
  END IF;

  IF v_active_count > 0 AND v_payroll_cost > 0 THEN
    v_average_employee_cost := ROUND(v_payroll_cost / v_active_count, 2);
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_expense_cost
  FROM public.expense_claims
  WHERE company_id = p_company_id
    AND status = 'approved'
    AND spent_at BETWEEN p_start_date AND p_end_date;

  SELECT COUNT(*), COALESCE(SUM(GREATEST(0, openings_count - filled_count)), 0)
  INTO v_open_positions, v_open_vacancies
  FROM public.job_openings
  WHERE company_id = p_company_id AND status IN ('open', 'published');

  SELECT
    COUNT(*) FILTER (WHERE stage NOT IN ('rejected', 'hired', 'withdrawn')),
    COUNT(*) FILTER (WHERE stage IN ('offer', 'offer_pending', 'offer_sent', 'offer_accepted', 'job_offer')),
    COUNT(*) FILTER (WHERE stage = 'hired'),
    COALESCE(ROUND(AVG(EXTRACT(epoch FROM (hired_at - created_at)) / 86400)::numeric, 1), 0.0)
  INTO v_candidates_count, v_offers_count, v_hires_count, v_time_to_fill_days
  FROM public.candidates
  WHERE company_id = p_company_id;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE status IN ('submitted', 'finalized'))
  INTO v_rev_total, v_rev_done
  FROM public.performance_review_assignments
  WHERE company_id = p_company_id;

  IF v_rev_total > 0 THEN
    v_review_completion := ROUND((v_rev_done::numeric / v_rev_total::numeric) * 100, 2);
  END IF;

  SELECT COALESCE(ROUND(AVG(COALESCE(calibrated_score, final_overall_score, final_score)), 2), 0.00)
  INTO v_average_rating
  FROM public.performance_cycle_participants
  WHERE company_id = p_company_id
    AND COALESCE(calibrated_score, final_overall_score, final_score) IS NOT NULL;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'assets') THEN
    SELECT COUNT(*) INTO v_outstanding_assets FROM public.assets WHERE company_id = p_company_id AND status = 'assigned';
  END IF;

  SELECT COUNT(*) INTO v_expiring_docs
  FROM public.employee_documents
  WHERE company_id = p_company_id
    AND COALESCE(expiry_date, expires_at::date) BETWEEN CURRENT_DATE AND (CURRENT_DATE + INTERVAL '60 days');

  SELECT COUNT(*) INTO v_pending_approvals
  FROM public.requests
  WHERE company_id = p_company_id
    AND status::text IN ('pending', 'pending_approval', 'submitted');

  RETURN jsonb_build_object(
    'company_id', p_company_id, 'start_date', p_start_date, 'end_date', p_end_date,
    'total_headcount', v_headcount, 'active_employees', v_active_count,
    'saudi_count', v_saudi_count, 'expat_count', v_expat_count,
    'saudization_rate', v_saudization_rate, 'nitaqat_band', v_nitaqat_band,
    'new_hires', v_new_hires, 'turnover_count', v_turnover_count, 'turnover_rate', v_turnover_rate,
    'attendance_rate', v_attendance_rate, 'absence_count', v_absence_count, 'absence_rate', v_absence_rate,
    'lateness_count', v_lateness_count, 'overtime_hours', v_overtime_hours,
    'leave_utilization_days', v_leave_utilization_days,
    'payroll_cost', v_payroll_cost, 'average_employee_cost', v_average_employee_cost,
    'open_positions', v_open_positions, 'open_vacancies', v_open_vacancies,
    'recruitment_candidates', v_candidates_count, 'offers_count', v_offers_count,
    'hires_count', v_hires_count, 'time_to_fill_days', v_time_to_fill_days,
    'performance_review_completion', v_review_completion, 'average_rating', v_average_rating,
    'workforce_plan_variance', v_workforce_plan_variance, 'expense_cost', v_expense_cost,
    'outstanding_assets', v_outstanding_assets, 'expiring_documents', v_expiring_docs,
    'pending_approvals', v_pending_approvals, 'generated_at', now()
  );
END;
$$;

-- 3. Fix query_report_data_atomic (wl.name_ar/name_en + jsonb_allowances_total)
CREATE OR REPLACE FUNCTION public.query_report_data_atomic(
  p_report_code text,
  p_company_id uuid,
  p_filters jsonb DEFAULT '{}'::jsonb,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25,
  p_sort_col text DEFAULT 'created_at'::text,
  p_sort_dir text DEFAULT 'desc'::text,
  p_can_view_sensitive boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_offset integer;
  v_total integer := 0;
  v_dept_id uuid;
  v_status text;
  v_start_date date;
  v_end_date date;
  v_search text;
  v_result jsonb := '[]'::jsonb;
  v_code text := upper(btrim(COALESCE(p_report_code, '')));
  v_has_payroll_details boolean := false;
BEGIN
  IF p_company_id IS NULL THEN
    RAISE EXCEPTION 'company_id is required' USING ERRCODE = '22023';
  END IF;

  p_page := GREATEST(1, COALESCE(p_page, 1));
  p_page_size := LEAST(1000, GREATEST(1, COALESCE(p_page_size, 25)));
  v_offset := (p_page - 1) * p_page_size;

  IF p_filters ? 'departmentId' AND NULLIF(btrim(COALESCE(p_filters->>'departmentId', '')), '') IS NOT NULL AND (p_filters->>'departmentId') <> 'all' THEN
    v_dept_id := (p_filters->>'departmentId')::uuid;
  END IF;
  IF p_filters ? 'status' AND NULLIF(btrim(COALESCE(p_filters->>'status', '')), '') IS NOT NULL AND (p_filters->>'status') <> 'all' THEN
    v_status := p_filters->>'status';
  END IF;
  IF p_filters ? 'startDate' AND NULLIF(btrim(COALESCE(p_filters->>'startDate', '')), '') IS NOT NULL THEN
    v_start_date := (p_filters->>'startDate')::date;
  END IF;
  IF p_filters ? 'endDate' AND NULLIF(btrim(COALESCE(p_filters->>'endDate', '')), '') IS NOT NULL THEN
    v_end_date := (p_filters->>'endDate')::date;
  END IF;
  IF p_filters ? 'search' AND btrim(COALESCE(p_filters->>'search', '')) <> '' THEN
    v_search := '%' || lower(btrim(p_filters->>'search')) || '%';
  END IF;

  IF v_code LIKE 'EMP_%' THEN
    SELECT COUNT(*) INTO v_total
    FROM public.employees e
    LEFT JOIN public.departments d ON e.department_id = d.id
    WHERE e.company_id = p_company_id
      AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
      AND ((v_code = 'EMP_LEAVERS' AND e.status::text = 'terminated') OR (v_code <> 'EMP_LEAVERS' AND (v_status IS NULL OR e.status::text = v_status)))
      AND (v_code <> 'EMP_JOINERS' OR v_start_date IS NULL OR e.hire_date >= v_start_date)
      AND (v_code <> 'EMP_JOINERS' OR v_end_date IS NULL OR e.hire_date <= v_end_date)
      AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search OR lower(COALESCE(e.first_name_ar, '')) LIKE v_search OR lower(COALESCE(e.last_name_ar, '')) LIKE v_search OR lower(COALESCE(e.email, '')) LIKE v_search);

    SELECT jsonb_agg(row_data) INTO v_result
    FROM (
      SELECT jsonb_build_object(
        'id', e.id,
        'employee_no', e.employee_no,
        'full_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
        'full_name_en', NULLIF(btrim(COALESCE(e.first_name_en, '') || ' ' || COALESCE(e.last_name_en, '')), ''),
        'email', e.email,
        'job_title_ar', COALESCE(e.job_title, 'غير محدد'),
        'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
        'branch_name_ar', COALESCE(wl.name_ar, wl.name_en, 'المركز الرئيسي'),
        'status', e.status::text,
        'hire_date', e.hire_date,
        'nationality', e.nationality,
        'contract_type', e.contract_type,
        'work_type', e.work_type,
        'national_id_or_iqama', CASE WHEN p_can_view_sensitive THEN e.national_id_or_iqama ELSE '********' END,
        'basic_salary', CASE WHEN p_can_view_sensitive THEN COALESCE(sp.basic_salary, e.basic_salary, 0) ELSE NULL END,
        'housing_allowance', CASE WHEN p_can_view_sensitive THEN COALESCE(sp.housing_allowance, e.housing_allowance, 0) ELSE NULL END,
        'transport_allowance', CASE WHEN p_can_view_sensitive THEN COALESCE(sp.transport_allowance, e.transport_allowance, 0) ELSE NULL END,
        'total_salary', CASE WHEN p_can_view_sensitive THEN (
          COALESCE(sp.basic_salary, e.basic_salary, 0)
          + COALESCE(sp.housing_allowance, e.housing_allowance, 0)
          + COALESCE(sp.transport_allowance, e.transport_allowance, 0)
          + CASE WHEN sp.other_allowances IS NOT NULL AND sp.other_allowances <> '[]'::jsonb
                 THEN public.jsonb_allowances_total(sp.other_allowances)
                 ELSE COALESCE(e.other_allowances, 0) END
        ) ELSE NULL END
      ) AS row_data
      FROM public.employees e
      LEFT JOIN public.departments d ON e.department_id = d.id
      LEFT JOIN public.work_locations wl ON e.work_location_id = wl.id
      LEFT JOIN LATERAL (
        SELECT basic_salary, housing_allowance, transport_allowance, other_allowances
        FROM public.salary_profiles
        WHERE employee_id = e.id AND effective_to IS NULL
        ORDER BY effective_from DESC
        LIMIT 1
      ) sp ON true
      WHERE e.company_id = p_company_id
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND ((v_code = 'EMP_LEAVERS' AND e.status::text = 'terminated') OR (v_code <> 'EMP_LEAVERS' AND (v_status IS NULL OR e.status::text = v_status)))
        AND (v_code <> 'EMP_JOINERS' OR v_start_date IS NULL OR e.hire_date >= v_start_date)
        AND (v_code <> 'EMP_JOINERS' OR v_end_date IS NULL OR e.hire_date <= v_end_date)
        AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search OR lower(COALESCE(e.first_name_ar, '')) LIKE v_search OR lower(COALESCE(e.last_name_ar, '')) LIKE v_search OR lower(COALESCE(e.email, '')) LIKE v_search)
      ORDER BY CASE WHEN v_code = 'EMP_JOINERS' THEN e.hire_date END DESC NULLS LAST, e.employee_no ASC
      LIMIT p_page_size OFFSET v_offset
    ) sub;

  ELSIF v_code LIKE 'ATT_%' THEN
    SELECT COUNT(*) INTO v_total
    FROM public.attendance_records a
    JOIN public.employees e ON a.employee_id = e.id
    WHERE e.company_id = p_company_id
      AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
      AND ((v_code = 'ATT_LATENESS' AND (a.status::text = 'late' OR COALESCE(a.late_minutes, 0) > 0))
        OR (v_code = 'ATT_ABSENCE' AND a.status::text = 'absent')
        OR (v_code = 'ATT_OVERTIME' AND COALESCE(a.overtime_hours, GREATEST(0, COALESCE(a.worked_hours, 0) - 8.0)) > 0)
        OR (v_code NOT IN ('ATT_LATENESS', 'ATT_ABSENCE', 'ATT_OVERTIME') AND (v_status IS NULL OR a.status::text = v_status)))
      AND (v_start_date IS NULL OR a.work_date >= v_start_date)
      AND (v_end_date IS NULL OR a.work_date <= v_end_date)
      AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search);

    SELECT jsonb_agg(row_data) INTO v_result
    FROM (
      SELECT jsonb_build_object(
        'id', a.id, 'work_date', a.work_date, 'employee_no', e.employee_no,
        'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
        'department_name_ar', COALESCE(d.name_ar, d.name, 'العمليات'),
        'check_in', a.check_in, 'check_out', a.check_out,
        'worked_hours', COALESCE(a.worked_hours, 0), 'late_minutes', COALESCE(a.late_minutes, 0),
        'overtime_hours', COALESCE(a.overtime_hours, GREATEST(0, COALESCE(a.worked_hours, 0) - 8.0)),
        'status', a.status::text, 'geofence_valid', a.geofence_valid, 'note', a.note
      ) AS row_data
      FROM public.attendance_records a
      JOIN public.employees e ON a.employee_id = e.id
      LEFT JOIN public.departments d ON e.department_id = d.id
      WHERE e.company_id = p_company_id
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND ((v_code = 'ATT_LATENESS' AND (a.status::text = 'late' OR COALESCE(a.late_minutes, 0) > 0))
          OR (v_code = 'ATT_ABSENCE' AND a.status::text = 'absent')
          OR (v_code = 'ATT_OVERTIME' AND COALESCE(a.overtime_hours, GREATEST(0, COALESCE(a.worked_hours, 0) - 8.0)) > 0)
          OR (v_code NOT IN ('ATT_LATENESS', 'ATT_ABSENCE', 'ATT_OVERTIME') AND (v_status IS NULL OR a.status::text = v_status)))
        AND (v_start_date IS NULL OR a.work_date >= v_start_date)
        AND (v_end_date IS NULL OR a.work_date <= v_end_date)
        AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search)
      ORDER BY a.work_date DESC, a.created_at DESC
      LIMIT p_page_size OFFSET v_offset
    ) sub;

  ELSIF v_code LIKE 'LEV_%' THEN
    IF v_code = 'LEV_BALANCES' THEN
      SELECT COUNT(*) INTO v_total
      FROM public.leave_balances b
      JOIN public.employees e ON b.employee_id = e.id
      WHERE e.company_id = p_company_id
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search);

      SELECT jsonb_agg(row_data) INTO v_result
      FROM (
        SELECT jsonb_build_object(
          'id', b.id, 'employee_no', e.employee_no,
          'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
          'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
          'leave_type_name_ar', COALESCE(lt.name_ar, 'إجازة سنوية'),
          'year', COALESCE(b.year, 2026),
          'entitlement_days', COALESCE(b.accrued_days, b.annual_entitlement, 0),
          'used_days', COALESCE(b.used_days, 0), 'pending_days', COALESCE(b.reserved_days, 0),
          'carried_over_days', COALESCE(b.carried_over_days, 0),
          'remaining_days', COALESCE(b.balance, GREATEST(0, COALESCE(b.accrued_days, 0) + COALESCE(b.carried_over_days, 0) - COALESCE(b.used_days, 0) - COALESCE(b.reserved_days, 0)))
        ) AS row_data
        FROM public.leave_balances b
        JOIN public.employees e ON b.employee_id = e.id
        LEFT JOIN public.departments d ON e.department_id = d.id
        LEFT JOIN public.leave_types lt ON lt.id = b.leave_type_id
        WHERE e.company_id = p_company_id
          AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
          AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search)
        ORDER BY b.year DESC, e.employee_no ASC, lt.code ASC
        LIMIT p_page_size OFFSET v_offset
      ) sub;
    ELSE
      SELECT COUNT(*) INTO v_total
      FROM public.requests r JOIN public.employees e ON r.employee_id = e.id
      WHERE e.company_id = p_company_id AND r.type = 'leave'::public.request_type
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id) AND (v_status IS NULL OR r.status::text = v_status)
        AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search OR lower(COALESCE(r.reference, '')) LIKE v_search);

      SELECT jsonb_agg(row_data) INTO v_result
      FROM (
        SELECT jsonb_build_object(
          'id', r.id, 'reference', r.reference, 'employee_no', e.employee_no,
          'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
          'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
          'start_date', r.start_date, 'end_date', r.end_date, 'days', r.days,
          'reason', r.reason, 'status', r.status::text, 'created_at', r.created_at
        ) AS row_data
        FROM public.requests r JOIN public.employees e ON r.employee_id = e.id LEFT JOIN public.departments d ON e.department_id = d.id
        WHERE e.company_id = p_company_id AND r.type = 'leave'::public.request_type
          AND (v_dept_id IS NULL OR e.department_id = v_dept_id) AND (v_status IS NULL OR r.status::text = v_status)
          AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search OR lower(COALESCE(r.reference, '')) LIKE v_search)
        ORDER BY r.created_at DESC LIMIT p_page_size OFFSET v_offset
      ) sub;
    END IF;

  ELSIF v_code LIKE 'PAY_%' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.payroll_details pd JOIN public.payroll_runs pr ON pd.payroll_run_id = pr.id WHERE pr.company_id = p_company_id
    ) INTO v_has_payroll_details;

    IF v_has_payroll_details THEN
      SELECT COUNT(*) INTO v_total
      FROM public.payroll_details pd JOIN public.payroll_runs pr ON pd.payroll_run_id = pr.id JOIN public.employees e ON pd.employee_id = e.id
      WHERE pr.company_id = p_company_id AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search);

      SELECT jsonb_agg(row_data) INTO v_result
      FROM (
        SELECT jsonb_build_object(
          'id', pd.id, 'period_year', pr.period_year, 'period_month', pr.period_month,
          'employee_no', e.employee_no,
          'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
          'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
          'is_saudi', (e.nationality LIKE '%سعود%' OR upper(COALESCE(e.nationality, '')) IN ('SA', 'SAUDI')),
          'iban', CASE WHEN p_can_view_sensitive THEN COALESCE(e.iban, e.bank_iban, '—') ELSE 'SA******************' END,
          'basic_salary', CASE WHEN p_can_view_sensitive THEN pd.basic_salary ELSE NULL END,
          'housing_allowance', CASE WHEN p_can_view_sensitive THEN pd.housing_allowance ELSE NULL END,
          'transport_allowance', CASE WHEN p_can_view_sensitive THEN pd.transport_allowance ELSE NULL END,
          'other_allowances', CASE WHEN p_can_view_sensitive THEN pd.other_allowances ELSE NULL END,
          'overtime_amount', CASE WHEN p_can_view_sensitive THEN pd.overtime_amount ELSE NULL END,
          'gross_salary', CASE WHEN p_can_view_sensitive THEN pd.gross_salary ELSE NULL END,
          'statutory_employee', CASE WHEN p_can_view_sensitive THEN COALESCE(pd.gosi_employee, pd.gosi_employee_deduction, 0) ELSE NULL END,
          'statutory_employer', CASE WHEN p_can_view_sensitive THEN COALESCE(pd.gosi_employer, 0) ELSE NULL END,
          'total_deductions', CASE WHEN p_can_view_sensitive THEN pd.total_deductions ELSE NULL END,
          'net_salary', CASE WHEN p_can_view_sensitive THEN pd.net_salary ELSE NULL END,
          'status', pr.status::text
        ) AS row_data
        FROM public.payroll_details pd JOIN public.payroll_runs pr ON pd.payroll_run_id = pr.id
        JOIN public.employees e ON pd.employee_id = e.id LEFT JOIN public.departments d ON e.department_id = d.id
        WHERE pr.company_id = p_company_id AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
          AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search)
        ORDER BY pr.period_year DESC, pr.period_month DESC, e.employee_no ASC
        LIMIT p_page_size OFFSET v_offset
      ) sub;
    ELSE
      SELECT COUNT(*) INTO v_total
      FROM public.salary_profiles sp JOIN public.employees e ON e.id = sp.employee_id
      WHERE e.company_id = p_company_id AND sp.effective_to IS NULL
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search);

      SELECT jsonb_agg(row_data) INTO v_result
      FROM (
        SELECT jsonb_build_object(
          'id', sp.id,
          'period_year', EXTRACT(year FROM CURRENT_DATE)::int,
          'period_month', EXTRACT(month FROM CURRENT_DATE)::int,
          'employee_no', e.employee_no,
          'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
          'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
          'is_saudi', (e.nationality LIKE '%سعود%' OR upper(COALESCE(e.nationality, '')) IN ('SA', 'SAUDI')),
          'iban', CASE WHEN p_can_view_sensitive THEN COALESCE(sp.iban, e.iban, e.bank_iban, '—') ELSE 'SA******************' END,
          'basic_salary', CASE WHEN p_can_view_sensitive THEN sp.basic_salary ELSE NULL END,
          'housing_allowance', CASE WHEN p_can_view_sensitive THEN COALESCE(sp.housing_allowance, 0) ELSE NULL END,
          'transport_allowance', CASE WHEN p_can_view_sensitive THEN COALESCE(sp.transport_allowance, 0) ELSE NULL END,
          'other_allowances', CASE WHEN p_can_view_sensitive THEN public.jsonb_allowances_total(sp.other_allowances) ELSE NULL END,
          'gross_salary', CASE WHEN p_can_view_sensitive THEN (
            sp.basic_salary + COALESCE(sp.housing_allowance, 0) + COALESCE(sp.transport_allowance, 0)
            + public.jsonb_allowances_total(sp.other_allowances)
          ) ELSE NULL END,
          'statutory_employee', CASE WHEN p_can_view_sensitive THEN
            CASE WHEN (e.nationality LIKE '%سعود%' OR upper(COALESCE(e.nationality, '')) IN ('SA', 'SAUDI'))
              THEN ROUND(LEAST(45000, sp.basic_salary + COALESCE(sp.housing_allowance, 0)) * 0.0975, 2)
              ELSE 0 END
          ELSE NULL END,
          'statutory_employer', CASE WHEN p_can_view_sensitive THEN
            CASE WHEN (e.nationality LIKE '%سعود%' OR upper(COALESCE(e.nationality, '')) IN ('SA', 'SAUDI'))
              THEN ROUND(LEAST(45000, sp.basic_salary + COALESCE(sp.housing_allowance, 0)) * 0.1175, 2)
              ELSE ROUND(LEAST(45000, sp.basic_salary + COALESCE(sp.housing_allowance, 0)) * 0.02, 2) END
          ELSE NULL END,
          'status', 'active_profile'
        ) AS row_data
        FROM public.salary_profiles sp JOIN public.employees e ON e.id = sp.employee_id LEFT JOIN public.departments d ON e.department_id = d.id
        WHERE e.company_id = p_company_id AND sp.effective_to IS NULL
          AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
          AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search)
        ORDER BY e.employee_no ASC
        LIMIT p_page_size OFFSET v_offset
      ) sub;
    END IF;

  ELSIF v_code LIKE 'EXP_%' THEN
    SELECT COUNT(*) INTO v_total
    FROM public.expense_claims c JOIN public.employees e ON c.employee_id = e.id
    WHERE e.company_id = p_company_id AND (v_status IS NULL OR c.status = v_status)
      AND (v_start_date IS NULL OR c.spent_at >= v_start_date) AND (v_end_date IS NULL OR c.spent_at <= v_end_date)
      AND (v_search IS NULL OR lower(COALESCE(c.claim_number, '')) LIKE v_search OR lower(COALESCE(c.merchant_name, '')) LIKE v_search);

    SELECT jsonb_agg(row_data) INTO v_result
    FROM (
      SELECT jsonb_build_object(
        'id', c.id, 'claim_number', c.claim_number, 'employee_no', e.employee_no,
        'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
        'category_name_ar', COALESCE(ec.name_ar, 'مصروفات عامة'),
        'merchant_name', c.merchant_name, 'amount', c.amount, 'total_amount', COALESCE(c.converted_amount, c.amount),
        'currency', COALESCE(c.currency, 'SAR'), 'spent_at', c.spent_at, 'status', c.status, 'description', c.description
      ) AS row_data
      FROM public.expense_claims c JOIN public.employees e ON c.employee_id = e.id LEFT JOIN public.expense_categories ec ON ec.id = c.category_id
      WHERE e.company_id = p_company_id AND (v_status IS NULL OR c.status = v_status)
        AND (v_start_date IS NULL OR c.spent_at >= v_start_date) AND (v_end_date IS NULL OR c.spent_at <= v_end_date)
        AND (v_search IS NULL OR lower(COALESCE(c.claim_number, '')) LIKE v_search OR lower(COALESCE(c.merchant_name, '')) LIKE v_search)
      ORDER BY c.spent_at DESC LIMIT p_page_size OFFSET v_offset
    ) sub;

  ELSIF v_code LIKE 'WKF_%' THEN
    SELECT COUNT(*) INTO v_total
    FROM public.requests r JOIN public.employees e ON r.employee_id = e.id
    WHERE e.company_id = p_company_id AND (v_status IS NULL OR r.status::text = v_status)
      AND (v_search IS NULL OR lower(COALESCE(r.reference, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search);

    SELECT jsonb_agg(row_data) INTO v_result
    FROM (
      SELECT jsonb_build_object(
        'id', r.id, 'reference', r.reference, 'type', r.type::text, 'status', r.status::text,
        'employee_no', e.employee_no,
        'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
        'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
        'current_step_index', r.current_step_index, 'total_steps', r.total_steps,
        'created_at', r.created_at, 'reason', r.reason
      ) AS row_data
      FROM public.requests r JOIN public.employees e ON r.employee_id = e.id LEFT JOIN public.departments d ON e.department_id = d.id
      WHERE e.company_id = p_company_id AND (v_status IS NULL OR r.status::text = v_status)
        AND (v_search IS NULL OR lower(COALESCE(r.reference, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search)
      ORDER BY r.created_at DESC LIMIT p_page_size OFFSET v_offset
    ) sub;

  ELSIF v_code LIKE 'REC_%' THEN
    IF v_code = 'REC_REQUISITIONS' THEN
      SELECT COUNT(*) INTO v_total FROM public.recruitment_requisitions rr
      WHERE rr.company_id = p_company_id AND (v_dept_id IS NULL OR rr.department_id = v_dept_id) AND (v_status IS NULL OR rr.status = v_status);

      SELECT jsonb_agg(row_data) INTO v_result FROM (
        SELECT jsonb_build_object(
          'id', rr.id, 'requisition_no', rr.requisition_no, 'title_ar', rr.title_ar,
          'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
          'openings_count', rr.openings_count, 'filled_count', rr.filled_count,
          'employment_type', rr.employment_type, 'status', rr.status, 'created_at', rr.created_at
        ) AS row_data
        FROM public.recruitment_requisitions rr LEFT JOIN public.departments d ON d.id = rr.department_id
        WHERE rr.company_id = p_company_id AND (v_dept_id IS NULL OR rr.department_id = v_dept_id) AND (v_status IS NULL OR rr.status = v_status)
        ORDER BY rr.created_at DESC LIMIT p_page_size OFFSET v_offset
      ) sub;
    ELSE
      SELECT COUNT(*) INTO v_total FROM public.candidates c
      WHERE c.company_id = p_company_id AND (v_status IS NULL OR c.stage = v_status)
        AND (v_search IS NULL OR lower(c.full_name) LIKE v_search OR lower(c.email) LIKE v_search);

      SELECT jsonb_agg(row_data) INTO v_result FROM (
        SELECT jsonb_build_object(
          'id', c.id, 'candidate_code', c.candidate_code, 'full_name', c.full_name,
          'email', c.email, 'job_title_ar', COALESCE(jo.title_ar, 'غير محدد'),
          'stage', c.stage, 'source', c.source, 'rating_score', c.rating_score, 'created_at', c.created_at
        ) AS row_data
        FROM public.candidates c LEFT JOIN public.job_openings jo ON jo.id = c.job_id
        WHERE c.company_id = p_company_id AND (v_status IS NULL OR c.stage = v_status)
          AND (v_search IS NULL OR lower(c.full_name) LIKE v_search OR lower(c.email) LIKE v_search)
        ORDER BY c.created_at DESC LIMIT p_page_size OFFSET v_offset
      ) sub;
    END IF;

  ELSIF v_code LIKE 'PRF_%' THEN
    SELECT COUNT(*) INTO v_total FROM public.performance_cycle_participants p
    WHERE p.company_id = p_company_id AND (v_dept_id IS NULL OR p.department_id = v_dept_id) AND (v_status IS NULL OR p.status = v_status);

    SELECT jsonb_agg(row_data) INTO v_result FROM (
      SELECT jsonb_build_object(
        'id', p.id, 'cycle_title_ar', COALESCE(pc.title_ar, 'دورة تقييم'),
        'employee_name_ar', p.employee_name_ar, 'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
        'job_title_ar', p.job_title, 'final_goal_score', p.final_goal_score,
        'final_competency_score', p.final_competency_score,
        'final_overall_score', COALESCE(p.calibrated_score, p.final_overall_score, p.final_score),
        'final_rating_label', COALESCE(p.final_rating_label, p.rating_label),
        'nine_box_cell', p.nine_box_cell, 'status', p.status
      ) AS row_data
      FROM public.performance_cycle_participants p
      LEFT JOIN public.performance_cycles pc ON pc.id = p.cycle_id
      LEFT JOIN public.departments d ON d.id = p.department_id
      WHERE p.company_id = p_company_id AND (v_dept_id IS NULL OR p.department_id = v_dept_id) AND (v_status IS NULL OR p.status = v_status)
      ORDER BY COALESCE(p.calibrated_score, p.final_overall_score, p.final_score) DESC NULLS LAST
      LIMIT p_page_size OFFSET v_offset
    ) sub;

  ELSIF v_code LIKE 'WFP_%' THEN
    SELECT COUNT(*) INTO v_total FROM public.departments d WHERE d.company_id = p_company_id;

    SELECT jsonb_agg(row_data) INTO v_result FROM (
      SELECT jsonb_build_object(
        'id', d.id, 'department_code', d.code, 'department_name_ar', COALESCE(d.name_ar, d.name),
        'actual_headcount', COUNT(e.id) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave')),
        'saudi_count', COUNT(e.id) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave') AND (e.nationality LIKE '%سعود%' OR upper(COALESCE(e.nationality, '')) IN ('SA', 'SAUDI'))),
        'saudization_pct', CASE WHEN COUNT(e.id) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave')) > 0
          THEN ROUND((COUNT(e.id) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave') AND (e.nationality LIKE '%سعود%' OR upper(COALESCE(e.nationality, '')) IN ('SA', 'SAUDI')))::numeric / COUNT(e.id) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave'))::numeric) * 100, 1)
          ELSE 0 END,
        'monthly_payroll_cost', CASE WHEN p_can_view_sensitive THEN COALESCE(SUM(
          sp.basic_salary + COALESCE(sp.housing_allowance, 0) + COALESCE(sp.transport_allowance, 0)
          + public.jsonb_allowances_total(sp.other_allowances)
        ), 0) ELSE NULL END
      ) AS row_data
      FROM public.departments d
      LEFT JOIN public.employees e ON e.department_id = d.id AND e.company_id = p_company_id
      LEFT JOIN public.salary_profiles sp ON sp.employee_id = e.id AND sp.effective_to IS NULL
      WHERE d.company_id = p_company_id
      GROUP BY d.id, d.code, d.name_ar, d.name
      ORDER BY COUNT(e.id) DESC
      LIMIT p_page_size OFFSET v_offset
    ) sub;

  ELSIF v_code LIKE 'DOC_%' THEN
    SELECT COUNT(*) INTO v_total FROM public.employees e
    WHERE e.company_id = p_company_id AND e.status::text <> 'terminated'
      AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
      AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search);

    SELECT jsonb_agg(row_data) INTO v_result FROM (
      SELECT jsonb_build_object(
        'id', e.id, 'employee_no', e.employee_no,
        'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
        'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
        'nationality', e.nationality,
        'national_id_or_iqama', CASE WHEN p_can_view_sensitive THEN e.national_id_or_iqama ELSE '********' END,
        'national_id_expiry', e.national_id_expiry, 'passport_expiry', e.passport_expiry, 'contract_end_date', e.contract_end_date,
        'status', CASE
          WHEN e.national_id_expiry IS NOT NULL AND e.national_id_expiry < CURRENT_DATE THEN 'expired'
          WHEN e.national_id_expiry IS NOT NULL AND e.national_id_expiry <= CURRENT_DATE + 60 THEN 'expiring_soon'
          ELSE 'valid'
        END
      ) AS row_data
      FROM public.employees e LEFT JOIN public.departments d ON d.id = e.department_id
      WHERE e.company_id = p_company_id AND e.status::text <> 'terminated'
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search)
      ORDER BY e.national_id_expiry ASC NULLS LAST, e.employee_no ASC
      LIMIT p_page_size OFFSET v_offset
    ) sub;

  ELSIF v_code LIKE 'AST_%' AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'assets') THEN
    SELECT COUNT(*) INTO v_total FROM public.assets a WHERE a.company_id = p_company_id AND (v_status IS NULL OR a.status = v_status);
    SELECT jsonb_agg(row_data) INTO v_result FROM (
      SELECT jsonb_build_object(
        'id', a.id, 'asset_tag', a.asset_tag, 'name', a.name, 'category', a.category,
        'serial_number', a.serial_number, 'status', a.status, 'created_at', a.created_at
      ) AS row_data
      FROM public.assets a
      WHERE a.company_id = p_company_id AND (v_status IS NULL OR a.status = v_status)
      ORDER BY a.created_at DESC LIMIT p_page_size OFFSET v_offset
    ) sub;
  END IF;

  RETURN jsonb_build_object(
    'report_code', p_report_code, 'company_id', p_company_id,
    'page', p_page, 'page_size', p_page_size,
    'total_count', v_total,
    'total_pages', CASE WHEN v_total > 0 THEN CEIL(v_total::numeric / p_page_size::numeric) ELSE 0 END,
    'data', COALESCE(v_result, '[]'::jsonb),
    'sensitive_data_masked', NOT p_can_view_sensitive
  );
END;
$$;

-- 4. Fix legacy JWT-claim RLS policies on Movements & Contract Versions tables
ALTER POLICY movement_policies_company_isolation ON public.movement_policies
  USING (
    public.can_access_core_company(company_id)
    AND (
      private_sec.hr_can_access_company(company_id)
      OR public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','line_manager','finance_officer','payroll_officer'])
    )
  )
  WITH CHECK (private_sec.hr_can_access_company(company_id));

ALTER POLICY movements_company_isolation ON public.employee_movements
  USING (
    public.can_access_core_company(company_id)
    AND (
      private_sec.hr_can_access_company(company_id)
      OR employee_id = public.current_employee_id()
      OR public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','line_manager','finance_officer','payroll_officer'])
    )
  )
  WITH CHECK (
    private_sec.hr_can_access_company(company_id)
    OR (public.can_access_core_company(company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','line_manager']))
  );

ALTER POLICY movement_changes_company_isolation ON public.employee_movement_changes
  USING (
    public.can_access_core_company(company_id)
    AND (
      private_sec.hr_can_access_company(company_id)
      OR public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','line_manager','finance_officer','payroll_officer'])
      OR EXISTS (
        SELECT 1 FROM public.employee_movements m
        WHERE m.id = employee_movement_changes.movement_id
          AND m.employee_id = public.current_employee_id()
      )
    )
  )
  WITH CHECK (
    private_sec.hr_can_access_company(company_id)
    OR (public.can_access_core_company(company_id) AND public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','line_manager']))
  );

ALTER POLICY contract_versions_company_isolation ON public.employee_contract_versions
  USING (
    public.can_access_core_company(company_id)
    AND (
      private_sec.hr_can_access_company(company_id)
      OR employee_id = public.current_employee_id()
      OR public.current_user_has_any_role(ARRAY['super_admin','org_admin','hr_manager','payroll_officer','finance_officer'])
    )
  )
  WITH CHECK (private_sec.hr_can_access_company(company_id));
