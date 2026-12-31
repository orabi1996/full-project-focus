-- ============================================================================
-- Migration: 20261231163000_fix_reports_engine_and_seed_andalus_catalogs.sql
-- Purpose:
--   1. Fix get_executive_kpis (check_in instead of actual_in, live performance
--      metrics, published job openings, active salary_profiles fallback,
--      pending_approval requests, Arabic Saudi nationalities).
--   2. Fix query_report_data_atomic across ALL report categories:
--      EMP_*, ATT_*, LEV_*, PAY_*, EXP_*, WKF_*, REC_*, PRF_*, WFP_*, DOC_*, AST_*.
--   3. Seed clean prerequisite configuration catalogs for Al-Andalus Schools
--      (report_catalog, movement_policies, review_templates + items, job_positions)
--      with zero synthetic operational noise.
-- ============================================================================

-- 1. Fix get_executive_kpis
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
    SELECT COALESCE(SUM(sp.basic_salary + COALESCE(sp.housing_allowance, 0) + COALESCE(sp.transport_allowance, 0) + COALESCE(sp.other_allowances, 0)), 0)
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

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE status IN ('submitted', 'finalized'))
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
    'company_id', p_company_id,
    'start_date', p_start_date,
    'end_date', p_end_date,
    'total_headcount', v_headcount,
    'active_employees', v_active_count,
    'saudi_count', v_saudi_count,
    'expat_count', v_expat_count,
    'saudization_rate', v_saudization_rate,
    'nitaqat_band', v_nitaqat_band,
    'new_hires', v_new_hires,
    'turnover_count', v_turnover_count,
    'turnover_rate', v_turnover_rate,
    'attendance_rate', v_attendance_rate,
    'absence_count', v_absence_count,
    'absence_rate', v_absence_rate,
    'lateness_count', v_lateness_count,
    'overtime_hours', v_overtime_hours,
    'leave_utilization_days', v_leave_utilization_days,
    'payroll_cost', v_payroll_cost,
    'average_employee_cost', v_average_employee_cost,
    'open_positions', v_open_positions,
    'open_vacancies', v_open_vacancies,
    'recruitment_candidates', v_candidates_count,
    'offers_count', v_offers_count,
    'hires_count', v_hires_count,
    'time_to_fill_days', v_time_to_fill_days,
    'performance_review_completion', v_review_completion,
    'average_rating', v_average_rating,
    'workforce_plan_variance', v_workforce_plan_variance,
    'expense_cost', v_expense_cost,
    'outstanding_assets', v_outstanding_assets,
    'expiring_documents', v_expiring_docs,
    'pending_approvals', v_pending_approvals,
    'generated_at', now()
  );
END;
$$;

-- 2. Fix & expand query_report_data_atomic across ALL report categories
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

  -- ── EMPLOYEES REPORTS ─────────────────────────────────────────────────────
  IF v_code LIKE 'EMP_%' THEN
    SELECT COUNT(*) INTO v_total
    FROM public.employees e
    LEFT JOIN public.departments d ON e.department_id = d.id
    WHERE e.company_id = p_company_id
      AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
      AND (
        (v_code = 'EMP_LEAVERS' AND e.status::text = 'terminated')
        OR (v_code <> 'EMP_LEAVERS' AND (v_status IS NULL OR e.status::text = v_status))
      )
      AND (v_code <> 'EMP_JOINERS' OR v_start_date IS NULL OR e.hire_date >= v_start_date)
      AND (v_code <> 'EMP_JOINERS' OR v_end_date IS NULL OR e.hire_date <= v_end_date)
      AND (v_search IS NULL OR (
        lower(COALESCE(e.employee_no, '')) LIKE v_search
        OR lower(COALESCE(e.full_name, '')) LIKE v_search
        OR lower(COALESCE(e.first_name_ar, '')) LIKE v_search
        OR lower(COALESCE(e.last_name_ar, '')) LIKE v_search
        OR lower(COALESCE(e.email, '')) LIKE v_search
      ));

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
        'branch_name_ar', COALESCE(wl.name_ar, wl.name, 'المركز الرئيسي'),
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
          + COALESCE(sp.other_allowances, e.other_allowances, 0)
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
        AND (
          (v_code = 'EMP_LEAVERS' AND e.status::text = 'terminated')
          OR (v_code <> 'EMP_LEAVERS' AND (v_status IS NULL OR e.status::text = v_status))
        )
        AND (v_code <> 'EMP_JOINERS' OR v_start_date IS NULL OR e.hire_date >= v_start_date)
        AND (v_code <> 'EMP_JOINERS' OR v_end_date IS NULL OR e.hire_date <= v_end_date)
        AND (v_search IS NULL OR (
          lower(COALESCE(e.employee_no, '')) LIKE v_search
          OR lower(COALESCE(e.full_name, '')) LIKE v_search
          OR lower(COALESCE(e.first_name_ar, '')) LIKE v_search
          OR lower(COALESCE(e.last_name_ar, '')) LIKE v_search
          OR lower(COALESCE(e.email, '')) LIKE v_search
        ))
      ORDER BY CASE WHEN v_code = 'EMP_JOINERS' THEN e.hire_date END DESC NULLS LAST, e.employee_no ASC
      LIMIT p_page_size OFFSET v_offset
    ) sub;

  -- ── ATTENDANCE REPORTS ────────────────────────────────────────────────────
  ELSIF v_code LIKE 'ATT_%' THEN
    SELECT COUNT(*) INTO v_total
    FROM public.attendance_records a
    JOIN public.employees e ON a.employee_id = e.id
    WHERE e.company_id = p_company_id
      AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
      AND (
        (v_code = 'ATT_LATENESS' AND (a.status::text = 'late' OR COALESCE(a.late_minutes, 0) > 0))
        OR (v_code = 'ATT_ABSENCE' AND a.status::text = 'absent')
        OR (v_code = 'ATT_OVERTIME' AND COALESCE(a.overtime_hours, GREATEST(0, COALESCE(a.worked_hours, 0) - 8.0)) > 0)
        OR (v_code NOT IN ('ATT_LATENESS', 'ATT_ABSENCE', 'ATT_OVERTIME') AND (v_status IS NULL OR a.status::text = v_status))
      )
      AND (v_start_date IS NULL OR a.work_date >= v_start_date)
      AND (v_end_date IS NULL OR a.work_date <= v_end_date)
      AND (v_search IS NULL OR (
        lower(COALESCE(e.employee_no, '')) LIKE v_search
        OR lower(COALESCE(e.full_name, '')) LIKE v_search
      ));

    SELECT jsonb_agg(row_data) INTO v_result
    FROM (
      SELECT jsonb_build_object(
        'id', a.id,
        'work_date', a.work_date,
        'employee_no', e.employee_no,
        'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
        'department_name_ar', COALESCE(d.name_ar, d.name, 'العمليات'),
        'check_in', a.check_in,
        'check_out', a.check_out,
        'worked_hours', COALESCE(a.worked_hours, 0),
        'late_minutes', COALESCE(a.late_minutes, 0),
        'overtime_hours', COALESCE(a.overtime_hours, GREATEST(0, COALESCE(a.worked_hours, 0) - 8.0)),
        'status', a.status::text,
        'geofence_valid', a.geofence_valid,
        'note', a.note
      ) AS row_data
      FROM public.attendance_records a
      JOIN public.employees e ON a.employee_id = e.id
      LEFT JOIN public.departments d ON e.department_id = d.id
      WHERE e.company_id = p_company_id
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND (
          (v_code = 'ATT_LATENESS' AND (a.status::text = 'late' OR COALESCE(a.late_minutes, 0) > 0))
          OR (v_code = 'ATT_ABSENCE' AND a.status::text = 'absent')
          OR (v_code = 'ATT_OVERTIME' AND COALESCE(a.overtime_hours, GREATEST(0, COALESCE(a.worked_hours, 0) - 8.0)) > 0)
          OR (v_code NOT IN ('ATT_LATENESS', 'ATT_ABSENCE', 'ATT_OVERTIME') AND (v_status IS NULL OR a.status::text = v_status))
        )
        AND (v_start_date IS NULL OR a.work_date >= v_start_date)
        AND (v_end_date IS NULL OR a.work_date <= v_end_date)
        AND (v_search IS NULL OR (
          lower(COALESCE(e.employee_no, '')) LIKE v_search
          OR lower(COALESCE(e.full_name, '')) LIKE v_search
        ))
      ORDER BY a.work_date DESC, a.created_at DESC
      LIMIT p_page_size OFFSET v_offset
    ) sub;

  -- ── LEAVE REPORTS ─────────────────────────────────────────────────────────
  ELSIF v_code LIKE 'LEV_%' THEN
    IF v_code = 'LEV_BALANCES' THEN
      SELECT COUNT(*) INTO v_total
      FROM public.leave_balances b
      JOIN public.employees e ON b.employee_id = e.id
      WHERE e.company_id = p_company_id
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND (v_search IS NULL OR (
          lower(COALESCE(e.employee_no, '')) LIKE v_search
          OR lower(COALESCE(e.full_name, '')) LIKE v_search
        ));

      SELECT jsonb_agg(row_data) INTO v_result
      FROM (
        SELECT jsonb_build_object(
          'id', b.id,
          'employee_no', e.employee_no,
          'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
          'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
          'leave_type_name_ar', COALESCE(lt.name_ar, 'إجازة سنوية'),
          'year', COALESCE(b.year, 2026),
          'entitlement_days', COALESCE(b.accrued_days, b.annual_entitlement, 0),
          'used_days', COALESCE(b.used_days, 0),
          'pending_days', COALESCE(b.reserved_days, 0),
          'carried_over_days', COALESCE(b.carried_over_days, 0),
          'remaining_days', COALESCE(b.balance, GREATEST(0, COALESCE(b.accrued_days, 0) + COALESCE(b.carried_over_days, 0) - COALESCE(b.used_days, 0) - COALESCE(b.reserved_days, 0)))
        ) AS row_data
        FROM public.leave_balances b
        JOIN public.employees e ON b.employee_id = e.id
        LEFT JOIN public.departments d ON e.department_id = d.id
        LEFT JOIN public.leave_types lt ON lt.id = b.leave_type_id
        WHERE e.company_id = p_company_id
          AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
          AND (v_search IS NULL OR (
            lower(COALESCE(e.employee_no, '')) LIKE v_search
            OR lower(COALESCE(e.full_name, '')) LIKE v_search
          ))
        ORDER BY b.year DESC, e.employee_no ASC, lt.code ASC
        LIMIT p_page_size OFFSET v_offset
      ) sub;
    ELSE
      SELECT COUNT(*) INTO v_total
      FROM public.requests r
      JOIN public.employees e ON r.employee_id = e.id
      WHERE e.company_id = p_company_id
        AND r.type = 'leave'::public.request_type
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND (v_status IS NULL OR r.status::text = v_status)
        AND (v_search IS NULL OR (
          lower(COALESCE(e.employee_no, '')) LIKE v_search
          OR lower(COALESCE(e.full_name, '')) LIKE v_search
          OR lower(COALESCE(r.reference, '')) LIKE v_search
        ));

      SELECT jsonb_agg(row_data) INTO v_result
      FROM (
        SELECT jsonb_build_object(
          'id', r.id,
          'reference', r.reference,
          'employee_no', e.employee_no,
          'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
          'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
          'start_date', r.start_date,
          'end_date', r.end_date,
          'days', r.days,
          'reason', r.reason,
          'status', r.status::text,
          'created_at', r.created_at
        ) AS row_data
        FROM public.requests r
        JOIN public.employees e ON r.employee_id = e.id
        LEFT JOIN public.departments d ON e.department_id = d.id
        WHERE e.company_id = p_company_id
          AND r.type = 'leave'::public.request_type
          AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
          AND (v_status IS NULL OR r.status::text = v_status)
          AND (v_search IS NULL OR (
            lower(COALESCE(e.employee_no, '')) LIKE v_search
            OR lower(COALESCE(e.full_name, '')) LIKE v_search
            OR lower(COALESCE(r.reference, '')) LIKE v_search
          ))
        ORDER BY r.created_at DESC
        LIMIT p_page_size OFFSET v_offset
      ) sub;
    END IF;

  -- ── PAYROLL REPORTS (payroll_details + live salary_profiles fallback) ─────
  ELSIF v_code LIKE 'PAY_%' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.payroll_details pd
      JOIN public.payroll_runs pr ON pd.payroll_run_id = pr.id
      WHERE pr.company_id = p_company_id
    ) INTO v_has_payroll_details;

    IF v_has_payroll_details THEN
      SELECT COUNT(*) INTO v_total
      FROM public.payroll_details pd
      JOIN public.payroll_runs pr ON pd.payroll_run_id = pr.id
      JOIN public.employees e ON pd.employee_id = e.id
      WHERE pr.company_id = p_company_id
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND (v_search IS NULL OR (
          lower(COALESCE(e.employee_no, '')) LIKE v_search
          OR lower(COALESCE(e.full_name, '')) LIKE v_search
        ));

      SELECT jsonb_agg(row_data) INTO v_result
      FROM (
        SELECT jsonb_build_object(
          'id', pd.id,
          'period_year', pr.period_year,
          'period_month', pr.period_month,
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
        FROM public.payroll_details pd
        JOIN public.payroll_runs pr ON pd.payroll_run_id = pr.id
        JOIN public.employees e ON pd.employee_id = e.id
        LEFT JOIN public.departments d ON e.department_id = d.id
        WHERE pr.company_id = p_company_id
          AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
          AND (v_search IS NULL OR (
            lower(COALESCE(e.employee_no, '')) LIKE v_search
            OR lower(COALESCE(e.full_name, '')) LIKE v_search
          ))
        ORDER BY pr.period_year DESC, pr.period_month DESC, e.employee_no ASC
        LIMIT p_page_size OFFSET v_offset
      ) sub;
    ELSE
      -- Live baseline projection from active salary_profiles (ready before 1st payroll run)
      SELECT COUNT(*) INTO v_total
      FROM public.salary_profiles sp
      JOIN public.employees e ON e.id = sp.employee_id
      WHERE e.company_id = p_company_id
        AND sp.effective_to IS NULL
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND (v_search IS NULL OR (
          lower(COALESCE(e.employee_no, '')) LIKE v_search
          OR lower(COALESCE(e.full_name, '')) LIKE v_search
        ));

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
          'other_allowances', CASE WHEN p_can_view_sensitive THEN COALESCE(sp.other_allowances, 0) ELSE NULL END,
          'gross_salary', CASE WHEN p_can_view_sensitive THEN (sp.basic_salary + COALESCE(sp.housing_allowance, 0) + COALESCE(sp.transport_allowance, 0) + COALESCE(sp.other_allowances, 0)) ELSE NULL END,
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
        FROM public.salary_profiles sp
        JOIN public.employees e ON e.id = sp.employee_id
        LEFT JOIN public.departments d ON e.department_id = d.id
        WHERE e.company_id = p_company_id
          AND sp.effective_to IS NULL
          AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
          AND (v_search IS NULL OR (
            lower(COALESCE(e.employee_no, '')) LIKE v_search
            OR lower(COALESCE(e.full_name, '')) LIKE v_search
          ))
        ORDER BY e.employee_no ASC
        LIMIT p_page_size OFFSET v_offset
      ) sub;
    END IF;

  -- ── EXPENSE REPORTS ───────────────────────────────────────────────────────
  ELSIF v_code LIKE 'EXP_%' THEN
    SELECT COUNT(*) INTO v_total
    FROM public.expense_claims c
    JOIN public.employees e ON c.employee_id = e.id
    WHERE e.company_id = p_company_id
      AND (v_status IS NULL OR c.status = v_status)
      AND (v_start_date IS NULL OR c.spent_at >= v_start_date)
      AND (v_end_date IS NULL OR c.spent_at <= v_end_date)
      AND (v_search IS NULL OR (lower(COALESCE(c.claim_number, '')) LIKE v_search OR lower(COALESCE(c.merchant_name, '')) LIKE v_search));

    SELECT jsonb_agg(row_data) INTO v_result
    FROM (
      SELECT jsonb_build_object(
        'id', c.id,
        'claim_number', c.claim_number,
        'employee_no', e.employee_no,
        'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
        'category_name_ar', COALESCE(ec.name_ar, 'مصروفات عامة'),
        'merchant_name', c.merchant_name,
        'amount', c.amount,
        'total_amount', COALESCE(c.converted_amount, c.amount),
        'currency', COALESCE(c.currency, 'SAR'),
        'spent_at', c.spent_at,
        'status', c.status,
        'description', c.description
      ) AS row_data
      FROM public.expense_claims c
      JOIN public.employees e ON c.employee_id = e.id
      LEFT JOIN public.expense_categories ec ON ec.id = c.category_id
      WHERE e.company_id = p_company_id
        AND (v_status IS NULL OR c.status = v_status)
        AND (v_start_date IS NULL OR c.spent_at >= v_start_date)
        AND (v_end_date IS NULL OR c.spent_at <= v_end_date)
        AND (v_search IS NULL OR (lower(COALESCE(c.claim_number, '')) LIKE v_search OR lower(COALESCE(c.merchant_name, '')) LIKE v_search))
      ORDER BY c.spent_at DESC
      LIMIT p_page_size OFFSET v_offset
    ) sub;

  -- ── WORKFLOW REPORTS ──────────────────────────────────────────────────────
  ELSIF v_code LIKE 'WKF_%' THEN
    SELECT COUNT(*) INTO v_total
    FROM public.requests r
    JOIN public.employees e ON r.employee_id = e.id
    WHERE e.company_id = p_company_id
      AND (v_status IS NULL OR r.status::text = v_status)
      AND (v_search IS NULL OR lower(COALESCE(r.reference, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search);

    SELECT jsonb_agg(row_data) INTO v_result
    FROM (
      SELECT jsonb_build_object(
        'id', r.id,
        'reference', r.reference,
        'type', r.type::text,
        'status', r.status::text,
        'employee_no', e.employee_no,
        'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
        'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
        'current_step_index', r.current_step_index,
        'total_steps', r.total_steps,
        'created_at', r.created_at,
        'reason', r.reason
      ) AS row_data
      FROM public.requests r
      JOIN public.employees e ON r.employee_id = e.id
      LEFT JOIN public.departments d ON e.department_id = d.id
      WHERE e.company_id = p_company_id
        AND (v_status IS NULL OR r.status::text = v_status)
        AND (v_search IS NULL OR lower(COALESCE(r.reference, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search)
      ORDER BY r.created_at DESC
      LIMIT p_page_size OFFSET v_offset
    ) sub;

  -- ── RECRUITMENT (ATS) REPORTS ─────────────────────────────────────────────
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

  -- ── PERFORMANCE 360° REPORTS ──────────────────────────────────────────────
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

  -- ── WORKFORCE PLANNING DEPARTMENT SUMMARY ─────────────────────────────────
  ELSIF v_code LIKE 'WFP_%' THEN
    SELECT COUNT(*) INTO v_total FROM public.departments d WHERE d.company_id = p_company_id;

    SELECT jsonb_agg(row_data) INTO v_result FROM (
      SELECT jsonb_build_object(
        'id', d.id,
        'department_code', d.code,
        'department_name_ar', COALESCE(d.name_ar, d.name),
        'actual_headcount', COUNT(e.id) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave')),
        'saudi_count', COUNT(e.id) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave') AND (e.nationality LIKE '%سعود%' OR upper(COALESCE(e.nationality, '')) IN ('SA', 'SAUDI'))),
        'saudization_pct', CASE WHEN COUNT(e.id) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave')) > 0
          THEN ROUND((COUNT(e.id) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave') AND (e.nationality LIKE '%سعود%' OR upper(COALESCE(e.nationality, '')) IN ('SA', 'SAUDI')))::numeric / COUNT(e.id) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave'))::numeric) * 100, 1)
          ELSE 0 END,
        'monthly_payroll_cost', CASE WHEN p_can_view_sensitive THEN COALESCE(SUM(sp.basic_salary + COALESCE(sp.housing_allowance, 0) + COALESCE(sp.transport_allowance, 0) + COALESCE(sp.other_allowances, 0)), 0) ELSE NULL END
      ) AS row_data
      FROM public.departments d
      LEFT JOIN public.employees e ON e.department_id = d.id AND e.company_id = p_company_id
      LEFT JOIN public.salary_profiles sp ON sp.employee_id = e.id AND sp.effective_to IS NULL
      WHERE d.company_id = p_company_id
      GROUP BY d.id, d.code, d.name_ar, d.name
      ORDER BY COUNT(e.id) DESC
      LIMIT p_page_size OFFSET v_offset
    ) sub;

  -- ── DOCUMENTS COMPLIANCE REPORT ───────────────────────────────────────────
  ELSIF v_code LIKE 'DOC_%' THEN
    SELECT COUNT(*) INTO v_total FROM public.employees e
    WHERE e.company_id = p_company_id AND e.status::text <> 'terminated'
      AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
      AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search);

    SELECT jsonb_agg(row_data) INTO v_result FROM (
      SELECT jsonb_build_object(
        'id', e.id,
        'employee_no', e.employee_no,
        'employee_name_ar', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
        'department_name_ar', COALESCE(d.name_ar, d.name, 'عام'),
        'nationality', e.nationality,
        'national_id_or_iqama', CASE WHEN p_can_view_sensitive THEN e.national_id_or_iqama ELSE '********' END,
        'national_id_expiry', e.national_id_expiry,
        'passport_expiry', e.passport_expiry,
        'contract_end_date', e.contract_end_date,
        'status', CASE
          WHEN e.national_id_expiry IS NOT NULL AND e.national_id_expiry < CURRENT_DATE THEN 'expired'
          WHEN e.national_id_expiry IS NOT NULL AND e.national_id_expiry <= CURRENT_DATE + 60 THEN 'expiring_soon'
          ELSE 'valid'
        END
      ) AS row_data
      FROM public.employees e
      LEFT JOIN public.departments d ON d.id = e.department_id
      WHERE e.company_id = p_company_id AND e.status::text <> 'terminated'
        AND (v_dept_id IS NULL OR e.department_id = v_dept_id)
        AND (v_search IS NULL OR lower(COALESCE(e.employee_no, '')) LIKE v_search OR lower(COALESCE(e.full_name, '')) LIKE v_search)
      ORDER BY e.national_id_expiry ASC NULLS LAST, e.employee_no ASC
      LIMIT p_page_size OFFSET v_offset
    ) sub;

  -- ── ASSETS REPORTS ────────────────────────────────────────────────────────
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
    'report_code', p_report_code,
    'company_id', p_company_id,
    'page', p_page,
    'page_size', p_page_size,
    'total_count', v_total,
    'total_pages', CASE WHEN v_total > 0 THEN CEIL(v_total::numeric / p_page_size::numeric) ELSE 0 END,
    'data', COALESCE(v_result, '[]'::jsonb),
    'sensitive_data_masked', NOT p_can_view_sensitive
  );
END;
$$;

-- 3. Seed clean prerequisite configuration catalogs for Al-Andalus Schools
INSERT INTO public.report_catalog (code, name_ar, name_en, module, category_name_ar, category_name_en, description_ar, description_en, required_roles, is_sensitive, icon_name)
VALUES
  ('EMP_DIR', 'دليل الموظفين الشامل', 'Employee Directory', 'employees', 'شؤون الموظفين', 'Employees', 'بيانات كافة الموظفين والإدارات والفروع والحالة الوظيفية.', 'Full directory of employees, departments, branches, and status.', ARRAY['super_admin','hr_manager','line_manager'], false, 'users'),
  ('EMP_MASTER', 'السجل الوظيفي والمالي الموحد', 'Employee Master Register', 'employees', 'شؤون الموظفين', 'Employees', 'بيانات الموظفين الشاملة مع الأجور والبدلات والهويات.', 'Master register including salaries, allowances, and IDs.', ARRAY['super_admin','hr_manager','payroll_officer','finance_officer'], true, 'file-text'),
  ('EMP_HEADCOUNT', 'توزيع القوى العاملة ونطاقات', 'Headcount & Nitaqat', 'employees', 'شؤون الموظفين', 'Employees', 'توزيع الموظفين السعوديين وغير السعوديين حسب الإدارات.', 'Workforce distribution and Saudization breakdown.', ARRAY['super_admin','hr_manager','line_manager'], false, 'pie-chart'),
  ('EMP_JOINERS', 'المنضمون والتعيينات الجديدة', 'New Hires Report', 'employees', 'شؤون الموظفين', 'Employees', 'قائمة الموظفين المعينين حديثاً خلال الفترة المحددة.', 'Employees hired within the selected period.', ARRAY['super_admin','hr_manager'], false, 'user-plus'),
  ('EMP_LEAVERS', 'تقرير ترك الخدمة والدوران', 'Terminations & Turnover', 'employees', 'شؤون الموظفين', 'Employees', 'سجل حالات إنهاء الخدمة والاستقالات.', 'Terminated and exited employees register.', ARRAY['super_admin','hr_manager'], false, 'user-minus'),
  ('ATT_SUMMARY', 'ملخص الحضور والانصراف', 'Attendance Summary', 'attendance', 'الحضور والانصراف', 'Attendance', 'ملخص سجلات الحضور والانصراف اليومية والانضباط.', 'Daily attendance summary and punctuality.', ARRAY['super_admin','hr_manager','line_manager'], false, 'clock'),
  ('ATT_LATENESS', 'تقرير التأخيرات الصباحية', 'Lateness Report', 'attendance', 'الحضور والانصراف', 'Attendance', 'رصد حالات التأخير عن مواعيد الوردية المعتمدة.', 'Tracked late check-ins beyond grace period.', ARRAY['super_admin','hr_manager','line_manager'], false, 'alert-circle'),
  ('ATT_ABSENCE', 'تقرير الغياب غير المبرر', 'Absence Report', 'attendance', 'الحضور والانصراف', 'Attendance', 'حالات الغياب المسجلة للموظفين خلال الفترة.', 'Recorded employee absences for the period.', ARRAY['super_admin','hr_manager','line_manager'], false, 'user-x'),
  ('ATT_OVERTIME', 'تقرير ساعات العمل الإضافي', 'Overtime Report', 'attendance', 'الحضور والانصراف', 'Attendance', 'ساعات العمل الإضافي وفق المادة 107 من نظام العمل.', 'Overtime hours tracked under Labor Law Article 107.', ARRAY['super_admin','hr_manager','payroll_officer'], false, 'timer'),
  ('LEV_BALANCES', 'أرصدة الإجازات السنوية والنظامية', 'Leave Balances Register', 'leaves', 'الإجازات والعطلات', 'Leaves', 'الأرصدة المستحقة والمستخدمة والمحجوزة والمتبقية لجميع الموظفين.', 'Accrued, used, reserved, and remaining leave balances.', ARRAY['super_admin','hr_manager','line_manager'], false, 'calendar'),
  ('LEV_REQUESTS', 'سجل طلبات الإجازات', 'Leave Requests Log', 'leaves', 'الإجازات والعطلات', 'Leaves', 'كافة طلبات الإجازات وحالات الاعتماد والفترات.', 'All submitted leave requests and approval statuses.', ARRAY['super_admin','hr_manager','line_manager'], false, 'calendar-check'),
  ('PAY_REGISTER', 'مسير الرواتب التفصيلي', 'Detailed Payroll Register', 'payroll', 'الرواتب والمالية', 'Payroll', 'تفاصيل الرواتب الأساسية والبدلات والخصومات وصافي الأجر.', 'Detailed earnings, deductions, GOSI, and net pay.', ARRAY['super_admin','hr_manager','payroll_officer','finance_officer'], true, 'wallet'),
  ('PAY_COMPONENTS', 'تحليل مكونات الرواتب والبدلات', 'Salary Components Breakdown', 'payroll', 'الرواتب والمالية', 'Payroll', 'هيكل الأجور والبدلات النشطة لجميع الموظفين.', 'Active salary structure and allowance breakdown.', ARRAY['super_admin','hr_manager','payroll_officer','finance_officer'], true, 'layers'),
  ('PAY_GOSI', 'تقرير التأمينات الاجتماعية (GOSI)', 'GOSI Contributions Report', 'payroll', 'الرواتب والمالية', 'Payroll', 'استقطاعات الموظف وحصة المنشأة وفق تدرج 2024-2028.', 'Employee and employer GOSI contributions.', ARRAY['super_admin','hr_manager','payroll_officer','finance_officer'], true, 'shield-check'),
  ('REC_REQUISITIONS', 'طلبات الاحتياج الوظيفي', 'Recruitment Requisitions', 'recruitment', 'التوظيف والاستقطاب', 'Recruitment', 'حالة طلبات الاستقطاب والشواغر المعتمدة.', 'Approved and pending recruitment requisitions.', ARRAY['super_admin','hr_manager'], false, 'briefcase'),
  ('REC_CANDIDATES', 'مسار المرشحين والاستقطاب (ATS)', 'Candidate Pipeline Report', 'recruitment', 'التوظيف والاستقطاب', 'Recruitment', 'توزيع المرشحين حسب مراحل المقابلة والتقييم والعروض.', 'Candidates across screening, interviews, offers, and hires.', ARRAY['super_admin','hr_manager'], false, 'users'),
  ('PRF_RESULTS', 'نتائج تقييم الأداء 360°', 'Performance 360° Results', 'performance', 'تقييم الأداء', 'Performance', 'درجات الأهداف والكفاءات وتصنيف 9-Box للمشاركين.', 'Goal scores, competencies, and 9-Box ratings.', ARRAY['super_admin','hr_manager','line_manager'], false, 'award'),
  ('WFP_PLAN_VS_ACTUAL', 'توزيع الإدارات وتكاليف القوى العاملة', 'Department Workforce & Cost', 'workforce', 'تخطيط القوى العاملة', 'Workforce', 'تحليل أعداد الموظفين ونسب السعودة وتكاليف الرواتب لكل إدارة.', 'Headcount, Saudization %, and payroll cost by department.', ARRAY['super_admin','hr_manager','finance_officer'], true, 'bar-chart-3'),
  ('EXP_CLAIMS', 'تقرير المصروفات والمطالبات المالية', 'Expense Claims Register', 'expenses', 'المصروفات والعهد', 'Expenses', 'المطالبات المالية والمصروفات المعتمدة وقيد الاعتماد.', 'Submitted and approved employee expense claims.', ARRAY['super_admin','hr_manager','finance_officer'], true, 'receipt'),
  ('DOC_STATUS', 'رادار امتثال الوثائق والهويات والعقود', 'Compliance & Document Expiry', 'documents', 'الوثائق والامتثال', 'Documents', 'حالة صلاحية الهويات والإقامات وجوازات السفر وتواريخ العقود.', 'National ID, Iqama, passport, and contract expiry tracking.', ARRAY['super_admin','hr_manager'], false, 'file-check'),
  ('WKF_PENDING', 'سجل الطلبات وسلاسل الموافقات', 'Workflow & Approvals Audit', 'workflow', 'الطلبات والاعتمادات', 'Workflows', 'متابعة كافة الطلبات ومراحل سلاسل الاعتماد الحالية.', 'Tracking all operational requests and approval steps.', ARRAY['super_admin','hr_manager','line_manager'], false, 'git-branch'),
  ('AST_INVENTORY', 'جرد الأصول والعهد', 'Assets Inventory', 'assets', 'العهد والأصول', 'Assets', 'جرد الأصول والعهد المسجلة في المنشأة.', 'Organization assets and custody inventory.', ARRAY['super_admin','hr_manager'], false, 'laptop')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.movement_policies (company_id, policy_code, movement_type, requires_workflow, allow_cross_legal_entity, cross_entity_action, max_temporary_months, allow_concurrent_scheduled, enforce_position_control)
VALUES
  ('11111111-1111-4111-8111-111111111101', 'POL-MOV-PROM', 'promotion', true, false, 'internal_transfer', 12, false, true),
  ('11111111-1111-4111-8111-111111111101', 'POL-MOV-TRAN', 'transfer', true, false, 'internal_transfer', 12, false, true),
  ('11111111-1111-4111-8111-111111111101', 'POL-MOV-DEPT', 'department_change', true, false, 'internal_transfer', 12, false, true),
  ('11111111-1111-4111-8111-111111111101', 'POL-MOV-MGR', 'manager_change', false, false, 'internal_transfer', 12, true, false),
  ('11111111-1111-4111-8111-111111111101', 'POL-MOV-ACT', 'acting_assignment', true, false, 'internal_transfer', 6, false, false),
  ('11111111-1111-4111-8111-111111111101', 'POL-MOV-COMP', 'compensation_change', true, false, 'internal_transfer', 12, false, false)
ON CONFLICT (company_id, movement_type) DO NOTHING;

DO $$
DECLARE
  v_cid uuid := '11111111-1111-4111-8111-111111111101';
  v_tpl_acad uuid;
  v_tpl_adm uuid;
BEGIN
  INSERT INTO public.review_templates (company_id, code, title_ar, title_en, target_role, include_goals, include_competencies, include_development, version, is_active)
  VALUES (v_cid, 'TPL-ACAD-360', 'نموذج تقييم الأداء 360° — الكادر التعليمي والأكاديمي', '360° Performance Template — Academic Staff', 'employee', true, true, true, 1, true)
  ON CONFLICT (company_id, code, version) DO NOTHING;

  INSERT INTO public.review_templates (company_id, code, title_ar, title_en, target_role, include_goals, include_competencies, include_development, version, is_active)
  VALUES (v_cid, 'TPL-ADMIN-360', 'نموذج تقييم الأداء 360° — القيادات والإدارة المدرسية', '360° Performance Template — Leadership & Admin', 'manager', true, true, true, 1, true)
  ON CONFLICT (company_id, code, version) DO NOTHING;

  SELECT id INTO v_tpl_acad FROM public.review_templates WHERE company_id = v_cid AND code = 'TPL-ACAD-360' AND version = 1;
  SELECT id INTO v_tpl_adm FROM public.review_templates WHERE company_id = v_cid AND code = 'TPL-ADMIN-360' AND version = 1;

  IF v_tpl_acad IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.review_template_items WHERE template_id = v_tpl_acad) THEN
    INSERT INTO public.review_template_items (template_id, section, question_ar, question_en, item_type, weight, is_required, order_index) VALUES
      (v_tpl_acad, 'goals', 'تحقيق نواتج التعلم المستهدفة ومؤشرات التحصيل الدراسي', 'Achieving target learning outcomes & student performance KPIs', 'rating', 35, true, 1),
      (v_tpl_acad, 'goals', 'الالتزام بالخطة الدراسية وتوظيف التقنية التعليمية', 'Curriculum adherence & educational technology integration', 'rating', 25, true, 2),
      (v_tpl_acad, 'competencies', 'الإدارة الصفية الفعالة والتواصل التربوي مع الطلاب وأولياء الأمور', 'Classroom management & parent/student communication', 'rating', 20, true, 3),
      (v_tpl_acad, 'competencies', 'العمل الجماعي والانضباط المؤسسي والتطوير المهني المستمر', 'Teamwork, institutional discipline & continuous professional growth', 'rating', 20, true, 4);
  END IF;

  IF v_tpl_adm IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.review_template_items WHERE template_id = v_tpl_adm) THEN
    INSERT INTO public.review_template_items (template_id, section, question_ar, question_en, item_type, weight, is_required, order_index) VALUES
      (v_tpl_adm, 'goals', 'تحقيق مستهدفات الفرع التشغيلية والأكاديمية والامتثال', 'Achieving branch operational, academic & compliance KPIs', 'rating', 40, true, 1),
      (v_tpl_adm, 'goals', 'كفاءة إدارة الميزانية والموارد البشرية والاحتفاظ بالكفاءات', 'Budget efficiency, workforce management & talent retention', 'rating', 20, true, 2),
      (v_tpl_adm, 'competencies', 'القيادة الاستراتيجية واتخاذ القرار وحل المشكلات', 'Strategic leadership, decision-making & problem solving', 'rating', 20, true, 3),
      (v_tpl_adm, 'competencies', 'تطوير الفريق والتمكين والحوكمة المؤسسية', 'Team coaching, empowerment & corporate governance', 'rating', 20, true, 4);
  END IF;
END;
$$;

INSERT INTO public.job_positions (company_id, department_id, code, title_ar, title_en, grade, employment_type, planned_headcount, status)
VALUES
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222201', 'AND-POS-EXEC-01', 'مدير عام المدارس', 'Schools General Director', 'G12', 'full_time', 2, 'active'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222203', 'AND-POS-ACAD-01', 'قائد مدرسة / مدير فرع', 'School Principal / Branch Director', 'G10', 'full_time', 40, 'active'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222203', 'AND-POS-ACAD-02', 'معلم أول / مشرف مادة', 'Senior Teacher / Subject Lead', 'G8', 'full_time', 60, 'active'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222203', 'AND-POS-ACAD-03', 'معلم صف / مادة دراسية', 'Classroom / Subject Teacher', 'G6', 'full_time', 280, 'active'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222202', 'AND-POS-HR-01', 'مدير الموارد البشرية', 'HR Manager', 'G10', 'full_time', 2, 'active'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222202', 'AND-POS-HR-02', 'أخصائي استقطاب وتوظيف', 'Talent Acquisition Specialist', 'G7', 'full_time', 8, 'active'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222204', 'AND-POS-FIN-01', 'مدير الشؤون المالية والرواتب', 'Finance & Payroll Manager', 'G10', 'full_time', 3, 'active'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222204', 'AND-POS-FIN-02', 'محاسب رواتب وعهد', 'Payroll & Expenses Accountant', 'G7', 'full_time', 15, 'active'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222205', 'AND-POS-IT-01', 'أخصائي تقنية معلومات ودعم فني', 'IT & EdTech Specialist', 'G7', 'full_time', 20, 'active'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222206', 'AND-POS-OPS-01', 'مشرف تشغيل ومرافق مدرسية', 'School Operations & Facilities Supervisor', 'G7', 'full_time', 35, 'active'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222207', 'AND-POS-STUD-01', 'مرشد طلابي وأكاديمي', 'Student & Academic Counselor', 'G7', 'full_time', 25, 'active'),
  ('11111111-1111-4111-8111-111111111101', '22222222-2222-4222-8222-222222222208', 'AND-POS-QUAL-01', 'أخصائي جودة واعتماد أكاديمي', 'Quality & Accreditation Specialist', 'G8', 'full_time', 10, 'active')
ON CONFLICT (code) DO NOTHING;
