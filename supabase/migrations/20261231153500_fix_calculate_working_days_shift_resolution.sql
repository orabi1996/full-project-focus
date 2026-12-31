-- ============================================================================
-- Migration: 20261231153500_fix_calculate_working_days_shift_resolution.sql
-- Purpose:
--   1. Fix `calculate_working_days` crash (`v_target_emp has no field "shift_id"`):
--      resolve shift from `employees.metadata->>'assignedShiftId'` or
--      `work_locations.default_shift_id` (matching employee-schedule-resolver.ts).
--   2. Ensure Al-Andalus `companies.work_days` / `rest_days` and `shifts.rest_days`
--      are explicitly populated for Saudi work week (Sun-Thu work, Fri-Sat rest).
-- ============================================================================

UPDATE public.companies
SET work_days = ARRAY[0, 1, 2, 3, 4],
    rest_days = ARRAY[5, 6]
WHERE id = '11111111-1111-4111-8111-111111111101'
  AND (rest_days IS NULL OR array_length(rest_days, 1) IS NULL);

UPDATE public.shifts
SET work_days = ARRAY[0, 1, 2, 3, 4],
    rest_days = ARRAY[5, 6]
WHERE company_id = '11111111-1111-4111-8111-111111111101'
  AND (rest_days IS NULL OR array_length(rest_days, 1) IS NULL);

CREATE OR REPLACE FUNCTION public.calculate_working_days(
  p_company_id uuid DEFAULT NULL::uuid,
  p_employee_id uuid DEFAULT NULL::uuid,
  p_leave_type_id uuid DEFAULT NULL::uuid,
  p_start_date date DEFAULT NULL::date,
  p_end_date date DEFAULT NULL::date,
  p_is_half_day boolean DEFAULT false
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_caller_emp public.employees%ROWTYPE;
  v_target_emp public.employees%ROWTYPE;
  v_resolved_company_id uuid;
  v_company public.companies%ROWTYPE;
  v_shift_id uuid := NULL;
  v_shift public.shifts%ROWTYPE;
  v_effective_rest_days integer[];
  v_curr_date date;
  v_dow integer;
  v_is_rest boolean;
  v_is_holiday boolean;
  v_working_days numeric := 0;
  v_has_schedule boolean := false;
  v_is_sched_rest boolean := false;
  v_meta_shift_text text;
BEGIN
  IF p_start_date IS NULL OR p_end_date IS NULL THEN
    RAISE EXCEPTION 'تاريخ البداية والنهاية مطلوبان لاحتساب أيام العمل.';
  END IF;

  IF p_end_date < p_start_date THEN
    RETURN 0;
  END IF;

  IF v_user_id IS NOT NULL THEN
    SELECT * INTO v_caller_emp FROM public.employees WHERE user_id = v_user_id ORDER BY id LIMIT 1;
  END IF;

  IF p_employee_id IS NOT NULL THEN
    SELECT * INTO v_target_emp FROM public.employees WHERE id = p_employee_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'الموظف المحدد غير موجود.';
    END IF;

    IF v_caller_emp.id IS NULL OR v_caller_emp.id <> v_target_emp.id THEN
      IF NOT public.current_user_can_manage_company(v_target_emp.company_id)
         AND NOT public.current_user_has_any_role(ARRAY['super_admin'])
         AND COALESCE(v_target_emp.manager_employee_id, v_target_emp.manager_id) IS DISTINCT FROM v_caller_emp.id THEN
        RAISE EXCEPTION 'غير مصرح لك باحتساب أيام العمل لموظف خارج صلاحياتك الإدارية.';
      END IF;
    END IF;
    v_resolved_company_id := v_target_emp.company_id;
  ELSE
    IF v_caller_emp.id IS NOT NULL THEN
      v_target_emp := v_caller_emp;
      v_resolved_company_id := v_caller_emp.company_id;
    ELSE
      v_resolved_company_id := COALESCE(p_company_id, public.current_company_id());
    END IF;
  END IF;

  IF p_company_id IS NOT NULL AND p_company_id <> v_resolved_company_id THEN
    IF NOT public.current_user_can_manage_company(p_company_id)
       AND NOT public.current_user_has_any_role(ARRAY['super_admin']) THEN
      RAISE EXCEPTION 'غير مصرح لك باحتساب أيام العمل لمنشأة أخرى.';
    END IF;
    v_resolved_company_id := p_company_id;
  END IF;

  SELECT * INTO v_company FROM public.companies WHERE id = v_resolved_company_id;

  -- Resolve employee's shift via metadata.assignedShiftId -> work_locations.default_shift_id
  IF v_target_emp.id IS NOT NULL THEN
    v_meta_shift_text := NULLIF(btrim(COALESCE(v_target_emp.metadata->>'assignedShiftId', '')), '');
    IF v_meta_shift_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      v_shift_id := v_meta_shift_text::uuid;
    ELSIF v_target_emp.work_location_id IS NOT NULL THEN
      SELECT wl.default_shift_id INTO v_shift_id
      FROM public.work_locations wl
      WHERE wl.id = v_target_emp.work_location_id;
    END IF;

    IF v_shift_id IS NOT NULL THEN
      SELECT * INTO v_shift FROM public.shifts WHERE id = v_shift_id;
    END IF;
  END IF;

  IF v_shift.rest_days IS NOT NULL AND array_length(v_shift.rest_days, 1) > 0 THEN
    v_effective_rest_days := v_shift.rest_days;
  ELSIF v_company.rest_days IS NOT NULL AND array_length(v_company.rest_days, 1) > 0 THEN
    v_effective_rest_days := v_company.rest_days;
  END IF;

  IF v_effective_rest_days IS NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.schedule_assignments
      WHERE employee_id = v_target_emp.id AND work_date BETWEEN p_start_date AND p_end_date
    ) INTO v_has_schedule;

    IF NOT v_has_schedule THEN
      RAISE EXCEPTION 'لم يتم إعداد أيام العمل والراحة للمنشأة.';
    END IF;
  END IF;

  IF p_is_half_day THEN
    IF p_start_date <> p_end_date THEN
      RAISE EXCEPTION 'إجازة نصف اليوم يجب أن تكون لتاريخ يوم واحد فقط.';
    END IF;
  END IF;

  v_curr_date := p_start_date;
  WHILE v_curr_date <= p_end_date LOOP
    v_is_rest := false;
    v_is_holiday := false;
    v_has_schedule := false;

    IF v_target_emp.id IS NOT NULL THEN
      SELECT is_rest_day INTO v_is_sched_rest
      FROM public.schedule_assignments
      WHERE employee_id = v_target_emp.id AND work_date = v_curr_date
      LIMIT 1;

      IF FOUND THEN
        v_is_rest := COALESCE(v_is_sched_rest, false);
        v_has_schedule := true;
      END IF;
    END IF;

    IF NOT v_has_schedule THEN
      IF v_effective_rest_days IS NOT NULL THEN
        v_dow := EXTRACT(DOW FROM v_curr_date)::int;
        IF v_effective_rest_days @> ARRAY[v_dow] THEN
          v_is_rest := true;
        END IF;
      END IF;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public.company_holidays
      WHERE company_id = v_resolved_company_id
        AND v_curr_date BETWEEN start_date AND end_date
        AND is_paid = true
    ) INTO v_is_holiday;

    IF NOT v_is_rest AND NOT v_is_holiday THEN
      v_working_days := v_working_days + 1;
    END IF;

    v_curr_date := v_curr_date + 1;
  END LOOP;

  IF p_is_half_day THEN
    IF v_working_days >= 1 THEN
      RETURN 0.5;
    ELSE
      RETURN 0;
    END IF;
  END IF;

  RETURN v_working_days;
END;
$$;
