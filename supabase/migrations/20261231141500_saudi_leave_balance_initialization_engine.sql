-- ============================================================================
-- Migration: 20261231141500_saudi_leave_balance_initialization_engine.sql
-- Purpose:
--   1. Remove legacy unique constraint (employee_id, leave_type_id) without year
--      so multi-year balances (2026 + 2027) and year-end carryover work cleanly.
--   2. Fix broken `lt.max_days` references in get_my_leave_balances,
--      run_leave_accrual, and run_leave_carryover + fix department name_ar in
--      get_company_leave_balances.
--   3. Upgrade get_my_leave_balances so employees see their exact eligible
--      initialized balances (never showing opposite-gender maternity/paternity
--      or duplicate annual tiers).
--   4. Add authoritative `initialize_company_leave_balances(...)` RPC implementing
--      Saudi Labor Law Articles 8, 109, 113, 114, 116, 117, 151 & Al-Andalus
--      Educational 30-day policy with full audit trail in leave_balance_transactions.
-- ============================================================================

-- 1. Drop legacy year-less unique constraint if still present
ALTER TABLE public.leave_balances
  DROP CONSTRAINT IF EXISTS leave_balances_employee_id_leave_type_id_key;

-- Ensure multi-year composite unique index exists
CREATE UNIQUE INDEX IF NOT EXISTS leave_balances_employee_type_year_key
  ON public.leave_balances (employee_id, leave_type_id, year);

-- 2. Helper: Determine whether an employee is eligible for a specific leave type
CREATE OR REPLACE FUNCTION public.resolve_employee_annual_leave_tier(
  p_job_title text,
  p_dept_code text,
  p_hire_date date,
  p_metadata jsonb,
  p_ref_date date,
  p_educational_30_policy boolean DEFAULT true
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_duration_type text := lower(COALESCE(p_metadata->>'contractDurationType', ''));
  v_contract_days numeric := NULL;
  v_is_edu boolean := false;
  v_reached_5_years boolean := false;
BEGIN
  IF v_duration_type = 'ajeer' THEN
    RETURN 'AJEER_EXCLUDED';
  END IF;

  IF p_metadata IS NOT NULL AND (p_metadata->>'contractAnnualLeaveDays') ~ '^\d+(\.\d+)?$' THEN
    v_contract_days := (p_metadata->>'contractAnnualLeaveDays')::numeric;
  END IF;

  IF p_educational_30_policy THEN
    v_is_edu :=
      upper(COALESCE(p_dept_code, '')) = 'ACAD'
      OR COALESCE(p_job_title, '') ~* '(معلم|معلمة|مدرس|مدرسة|مشرف تربوي|مشرفة تربوية|قائد مدرسة|قائدة مدرسة|مدير مدرسة|مديرة مدرسة|وكيل|وكيلة|teacher|principal|academic supervisor)';
  END IF;

  IF p_hire_date IS NOT NULL THEN
    v_reached_5_years := p_hire_date <= (p_ref_date - INTERVAL '5 years')::date;
  END IF;

  IF v_is_edu THEN
    RETURN 'SA_ANNUAL_EDU';
  ELSIF v_reached_5_years OR COALESCE(v_contract_days, 0) >= 30 THEN
    RETURN 'SA_ANNUAL_30';
  ELSE
    RETURN 'SA_ANNUAL';
  END IF;
END;
$$;

-- 3. Authoritative Bulk Leave Balance Initializer RPC (Saudi Labor Law compliant)
CREATE OR REPLACE FUNCTION public.initialize_company_leave_balances(
  p_year integer DEFAULT (EXTRACT(year FROM CURRENT_DATE))::integer,
  p_company_id uuid DEFAULT NULL::uuid,
  p_include_statutory boolean DEFAULT true,
  p_educational_30_policy boolean DEFAULT true,
  p_prorate_new_hires boolean DEFAULT true,
  p_overwrite_unmodified boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_comp_id uuid := p_company_id;
  v_year integer := COALESCE(p_year, EXTRACT(YEAR FROM CURRENT_DATE)::integer);
  v_year_start date;
  v_year_end date;
  v_days_in_year numeric;
  v_emp RECORD;
  v_existing public.leave_balances%ROWTYPE;

  v_lt_annual_21 public.leave_types%ROWTYPE;
  v_lt_annual_30 public.leave_types%ROWTYPE;
  v_lt_annual_edu public.leave_types%ROWTYPE;
  v_lt_target public.leave_types%ROWTYPE;
  v_lt_stat RECORD;

  v_tier text;
  v_entitlement numeric;
  v_opening_days numeric;
  v_is_prorated boolean;
  v_gender text;
  v_religion text;
  v_reached_2_years boolean;
  v_is_non_muslim boolean;
  v_eligible_stat boolean;

  v_employees_processed integer := 0;
  v_balances_created integer := 0;
  v_balances_updated integer := 0;
  v_balances_skipped integer := 0;
  v_total_days_opened numeric := 0;

  v_annual_21_count integer := 0;
  v_annual_30_art109_count integer := 0;
  v_annual_30_edu_count integer := 0;
  v_ajeer_excluded_count integer := 0;
  v_prorated_count integer := 0;
  v_maternity_count integer := 0;
  v_paternity_count integer := 0;
  v_hajj_eligible_count integer := 0;
  v_statutory_rows_created integer := 0;
BEGIN
  IF v_year NOT BETWEEN 1900 AND 2200 THEN
    RAISE EXCEPTION 'السنة المحددة (%) غير صالحة لفتح أرصدة الإجازات.', v_year USING ERRCODE = '22023';
  END IF;

  IF v_comp_id IS NULL AND v_user_id IS NOT NULL THEN
    SELECT e.company_id INTO v_comp_id
    FROM public.employees e
    WHERE e.user_id = v_user_id
    ORDER BY e.id
    LIMIT 1;
  END IF;

  IF v_comp_id IS NULL THEN
    RAISE EXCEPTION 'معرّف المنشأة مطلوب لفتح أرصدة الإجازات.' USING ERRCODE = '22023';
  END IF;

  IF auth.role() <> 'service_role' THEN
    IF v_user_id IS NULL OR NOT (
      public.has_role(v_user_id, 'super_admin'::public.app_role)
      OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_comp_id))
    ) THEN
      RAISE EXCEPTION 'غير مصرح: ليس لديك صلاحية تأسيس أرصدة الإجازات لهذه المنشأة.' USING ERRCODE = '42501';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext('init_leave_balances_' || v_comp_id::text || '_' || v_year::text)
  );

  v_year_start := make_date(v_year, 1, 1);
  v_year_end := make_date(v_year, 12, 31);
  v_days_in_year := (v_year_end - v_year_start + 1)::numeric;

  -- Resolve the three Saudi annual leave tiers configured in company leave_types
  SELECT * INTO v_lt_annual_21
  FROM public.leave_types
  WHERE (company_id = v_comp_id OR company_id IS NULL)
    AND COALESCE(status, 'active') = 'active'
    AND (upper(code) IN ('SA_ANNUAL', 'SA_ANNUAL_21') OR (upper(code) LIKE '%ANNUAL%' AND COALESCE(max_days_per_year, 0) = 21))
  ORDER BY (company_id = v_comp_id) DESC, created_at ASC
  LIMIT 1;

  SELECT * INTO v_lt_annual_30
  FROM public.leave_types
  WHERE (company_id = v_comp_id OR company_id IS NULL)
    AND COALESCE(status, 'active') = 'active'
    AND upper(code) = 'SA_ANNUAL_30'
  ORDER BY (company_id = v_comp_id) DESC, created_at ASC
  LIMIT 1;

  SELECT * INTO v_lt_annual_edu
  FROM public.leave_types
  WHERE (company_id = v_comp_id OR company_id IS NULL)
    AND COALESCE(status, 'active') = 'active'
    AND upper(code) = 'SA_ANNUAL_EDU'
  ORDER BY (company_id = v_comp_id) DESC, created_at ASC
  LIMIT 1;

  IF v_lt_annual_21.id IS NULL AND v_lt_annual_30.id IS NULL AND v_lt_annual_edu.id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'success', false,
      'year', v_year,
      'employees_processed', 0,
      'balances_created', 0,
      'balances_updated', 0,
      'balances_skipped', 0,
      'total_days_opened', 0,
      'tier_breakdown', jsonb_build_object(),
      'message', 'لا توجد أنواع إجازة سنوية نشطة في لائحة الإجازات — يرجى تهيئة لائحة الإجازات أولاً.'
    );
  END IF;

  FOR v_emp IN
    SELECT
      e.id,
      e.employee_no,
      e.hire_date,
      e.gender,
      e.job_title,
      e.metadata,
      d.code AS dept_code
    FROM public.employees e
    LEFT JOIN public.departments d ON d.id = e.department_id
    WHERE e.company_id = v_comp_id
      AND e.status::text IN ('active', 'probation', 'on_leave')
    ORDER BY e.employee_no
  LOOP
    v_employees_processed := v_employees_processed + 1;

    -- ----------------------------------------------------------------------
    -- A. Exclusive Annual Leave Tier (Art. 109 / Art. 8 / Al-Andalus Edu)
    -- ----------------------------------------------------------------------
    v_tier := public.resolve_employee_annual_leave_tier(
      v_emp.job_title,
      v_emp.dept_code,
      v_emp.hire_date,
      v_emp.metadata,
      v_year_end,
      p_educational_30_policy
    );

    IF v_tier = 'AJEER_EXCLUDED' THEN
      v_ajeer_excluded_count := v_ajeer_excluded_count + 1;
    ELSE
      v_lt_target := NULL;
      IF v_tier = 'SA_ANNUAL_EDU' AND v_lt_annual_edu.id IS NOT NULL THEN
        v_lt_target := v_lt_annual_edu;
        v_entitlement := COALESCE(v_lt_annual_edu.max_days_per_year, 30);
        v_annual_30_edu_count := v_annual_30_edu_count + 1;
      ELSIF v_tier IN ('SA_ANNUAL_30', 'SA_ANNUAL_EDU') AND v_lt_annual_30.id IS NOT NULL THEN
        v_lt_target := v_lt_annual_30;
        v_entitlement := COALESCE(v_lt_annual_30.max_days_per_year, 30);
        v_annual_30_art109_count := v_annual_30_art109_count + 1;
      ELSIF v_lt_annual_21.id IS NOT NULL THEN
        v_lt_target := v_lt_annual_21;
        v_entitlement := COALESCE(v_lt_annual_21.max_days_per_year, 21);
        v_annual_21_count := v_annual_21_count + 1;
      END IF;

      IF v_lt_target.id IS NOT NULL THEN
        v_is_prorated := false;
        IF p_prorate_new_hires
           AND v_emp.hire_date IS NOT NULL
           AND v_emp.hire_date > v_year_start
           AND v_emp.hire_date <= v_year_end
        THEN
          v_opening_days := ROUND((v_entitlement * ((v_year_end - v_emp.hire_date + 1)::numeric / v_days_in_year)), 2);
          v_is_prorated := true;
          v_prorated_count := v_prorated_count + 1;
        ELSIF v_emp.hire_date IS NOT NULL AND v_emp.hire_date > v_year_end THEN
          v_opening_days := 0;
          v_is_prorated := true;
          v_prorated_count := v_prorated_count + 1;
        ELSE
          v_opening_days := v_entitlement;
        END IF;

        SELECT * INTO v_existing
        FROM public.leave_balances
        WHERE employee_id = v_emp.id
          AND leave_type_id = v_lt_target.id
          AND year = v_year
        FOR UPDATE;

        IF NOT FOUND THEN
          INSERT INTO public.leave_balances (
            company_id, employee_id, leave_type_id, year,
            annual_entitlement, accrued_days, used_days, reserved_days,
            carried_over_days, carried_over_used_days, carried_over_expired_days,
            transferred_out_days, expired_days, balance, updated_at
          ) VALUES (
            v_comp_id, v_emp.id, v_lt_target.id, v_year,
            v_entitlement, v_opening_days, 0, 0,
            0, 0, 0, 0, 0, v_opening_days, now()
          );

          INSERT INTO public.leave_balance_transactions (
            company_id, employee_id, leave_type_id, year,
            transaction_type, days, reason, created_by
          ) VALUES (
            v_comp_id, v_emp.id, v_lt_target.id, v_year,
            'opening', v_opening_days,
            CASE
              WHEN v_is_prorated THEN format('فتح رصيد سنوي نسبي (Pro-Rata) لسنة %s وفق نظام العمل (%s)', v_year, v_lt_target.code)
              ELSE format('فتح الرصيد السنوي لسنة %s وفق نظام العمل (%s)', v_year, v_lt_target.code)
            END,
            v_user_id
          );

          v_balances_created := v_balances_created + 1;
          v_total_days_opened := v_total_days_opened + v_opening_days;
        ELSIF p_overwrite_unmodified
              AND COALESCE(v_existing.used_days, 0) = 0
              AND COALESCE(v_existing.reserved_days, 0) = 0
              AND (COALESCE(v_existing.annual_entitlement, 0) <> v_entitlement OR COALESCE(v_existing.accrued_days, 0) <> v_opening_days)
        THEN
          UPDATE public.leave_balances
          SET annual_entitlement = v_entitlement,
              accrued_days = v_opening_days,
              balance = (
                v_opening_days
                + GREATEST(0, COALESCE(carried_over_days, 0) - COALESCE(carried_over_used_days, 0) - COALESCE(carried_over_expired_days, 0))
              ) - (COALESCE(transferred_out_days, 0) + COALESCE(expired_days, 0)),
              updated_at = now()
          WHERE id = v_existing.id;

          v_balances_updated := v_balances_updated + 1;
          v_total_days_opened := v_total_days_opened + GREATEST(0, v_opening_days - COALESCE(v_existing.accrued_days, 0));
        ELSE
          v_balances_skipped := v_balances_skipped + 1;
        END IF;
      END IF;
    END IF;

    -- ----------------------------------------------------------------------
    -- B. Statutory Special Leaves (filtered by gender & service eligibility)
    -- ----------------------------------------------------------------------
    IF p_include_statutory THEN
      v_gender := lower(COALESCE(v_emp.gender, ''));
      v_religion := lower(COALESCE(v_emp.metadata->>'religion', ''));
      v_reached_2_years := v_emp.hire_date IS NOT NULL AND v_emp.hire_date <= (v_year_end - INTERVAL '2 years')::date;
      v_is_non_muslim :=
        v_religion <> ''
        AND v_religion !~ '(مسلم|إسلام|اسلام|islam|muslim)'
        AND v_religion ~ '(مسيح|نصران|christian|hindu|هندوس|buddh|غير مسلم|non-muslim|other)';

      FOR v_lt_stat IN
        SELECT * FROM public.leave_types
        WHERE (company_id = v_comp_id OR company_id IS NULL)
          AND COALESCE(status, 'active') = 'active'
          AND upper(code) IN (
            'SA_SICK', 'SA_MARRIAGE', 'SA_BEREAVEMENT', 'SA_SIBLING_BEREAVEMENT',
            'SA_MATERNITY', 'SA_PATERNITY', 'SA_HAJJ', 'SA_UNPAID'
          )
        ORDER BY code
      LOOP
        v_eligible_stat := true;

        IF upper(v_lt_stat.code) = 'SA_MATERNITY' THEN
          v_eligible_stat := v_gender IN ('female', 'f', 'أنثى', 'انثى');
          IF v_eligible_stat THEN v_maternity_count := v_maternity_count + 1; END IF;
        ELSIF upper(v_lt_stat.code) = 'SA_PATERNITY' THEN
          v_eligible_stat := v_gender IN ('male', 'm', 'ذكر');
          IF v_eligible_stat THEN v_paternity_count := v_paternity_count + 1; END IF;
        ELSIF upper(v_lt_stat.code) = 'SA_HAJJ' THEN
          v_eligible_stat := v_reached_2_years AND NOT v_is_non_muslim;
          IF v_eligible_stat THEN v_hajj_eligible_count := v_hajj_eligible_count + 1; END IF;
        END IF;

        IF NOT v_eligible_stat THEN
          CONTINUE;
        END IF;

        v_entitlement := COALESCE(v_lt_stat.max_days_per_year, 0);

        SELECT * INTO v_existing
        FROM public.leave_balances
        WHERE employee_id = v_emp.id
          AND leave_type_id = v_lt_stat.id
          AND year = v_year
        FOR UPDATE;

        IF NOT FOUND THEN
          INSERT INTO public.leave_balances (
            company_id, employee_id, leave_type_id, year,
            annual_entitlement, accrued_days, used_days, reserved_days,
            carried_over_days, carried_over_used_days, carried_over_expired_days,
            transferred_out_days, expired_days, balance, updated_at
          ) VALUES (
            v_comp_id, v_emp.id, v_lt_stat.id, v_year,
            v_entitlement, v_entitlement, 0, 0,
            0, 0, 0, 0, 0, v_entitlement, now()
          );

          INSERT INTO public.leave_balance_transactions (
            company_id, employee_id, leave_type_id, year,
            transaction_type, days, reason, created_by
          ) VALUES (
            v_comp_id, v_emp.id, v_lt_stat.id, v_year,
            'opening', v_entitlement,
            format('فتح رصيد الإجازة النظامية (%s) لسنة %s', v_lt_stat.name_ar, v_year),
            v_user_id
          );

          v_balances_created := v_balances_created + 1;
          v_statutory_rows_created := v_statutory_rows_created + 1;
        ELSE
          v_balances_skipped := v_balances_skipped + 1;
        END IF;
      END LOOP;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'success', true,
    'year', v_year,
    'employees_processed', v_employees_processed,
    'balances_created', v_balances_created,
    'balances_updated', v_balances_updated,
    'balances_skipped', v_balances_skipped,
    'total_days_opened', ROUND(v_total_days_opened, 2),
    'tier_breakdown', jsonb_build_object(
      'annual_21_count', v_annual_21_count,
      'annual_30_art109_count', v_annual_30_art109_count,
      'annual_30_edu_count', v_annual_30_edu_count,
      'ajeer_excluded_count', v_ajeer_excluded_count,
      'prorated_count', v_prorated_count,
      'maternity_count', v_maternity_count,
      'paternity_count', v_paternity_count,
      'hajj_eligible_count', v_hajj_eligible_count,
      'statutory_rows_created', v_statutory_rows_created
    ),
    'message', format(
      'تم تأسيس أرصدة الإجازات لسنة %s لـ %s موظفاً بنجاح (إنشاء %s سجل رصيد، تحديث %s، تخطي %s موجود مسبقاً).',
      v_year, v_employees_processed, v_balances_created, v_balances_updated, v_balances_skipped
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.initialize_company_leave_balances(integer, uuid, boolean, boolean, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.initialize_company_leave_balances(integer, uuid, boolean, boolean, boolean, boolean) TO authenticated, service_role;

-- 4. Fix get_my_leave_balances: remove broken `lt.max_days` and return only the
--    employee's initialized balances when present (no cross-gender/duplicate tiers)
CREATE OR REPLACE FUNCTION public.get_my_leave_balances(
  p_year integer DEFAULT (EXTRACT(year FROM CURRENT_DATE))::integer,
  p_employee_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(
  id uuid,
  employee_id uuid,
  leave_type_id uuid,
  leave_type_code text,
  leave_type_name_ar text,
  leave_type_name_en text,
  color text,
  year integer,
  annual_entitlement numeric,
  accrued_days numeric,
  used_days numeric,
  reserved_days numeric,
  carried_over_days numeric,
  transferred_out_days numeric,
  expired_days numeric,
  available_balance numeric,
  allow_negative_balance boolean,
  requires_attachment boolean,
  deduct_working_days_only boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_caller_emp public.employees%ROWTYPE;
  v_target_emp public.employees%ROWTYPE;
  v_has_initialized boolean := false;
BEGIN
  IF v_user_id IS NULL AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_caller_emp
  FROM public.employees
  WHERE user_id = v_user_id
  ORDER BY id
  LIMIT 1;

  IF p_employee_id IS NOT NULL THEN
    IF v_caller_emp.id IS NOT NULL AND v_caller_emp.id = p_employee_id THEN
      v_target_emp := v_caller_emp;
    ELSE
      SELECT * INTO v_target_emp
      FROM public.employees
      WHERE id = p_employee_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'الموظف المحدد غير موجود.' USING ERRCODE = 'P0002';
      END IF;

      IF auth.role() <> 'service_role' AND NOT (
        public.has_role(v_user_id, 'super_admin'::public.app_role)
        OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_target_emp.company_id))
      ) THEN
        RAISE EXCEPTION 'غير مصرح لك باستعراض أرصدة موظف في منشأة أخرى.' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSE
    IF v_caller_emp.id IS NULL THEN
      RETURN;
    END IF;
    v_target_emp := v_caller_emp;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.leave_balances b
    WHERE b.employee_id = v_target_emp.id
      AND b.year = p_year
  ) INTO v_has_initialized;

  IF v_has_initialized THEN
    RETURN QUERY
    SELECT
      b.id,
      v_target_emp.id AS employee_id,
      lt.id AS leave_type_id,
      lt.code AS leave_type_code,
      lt.name_ar AS leave_type_name_ar,
      COALESCE(lt.name_en, lt.name_ar) AS leave_type_name_en,
      COALESCE(lt.color, '#004BCE') AS color,
      b.year,
      COALESCE(b.annual_entitlement, lt.max_days_per_year, 0) AS annual_entitlement,
      COALESCE(b.accrued_days, 0) AS accrued_days,
      COALESCE(b.used_days, 0) AS used_days,
      COALESCE(b.reserved_days, 0) AS reserved_days,
      COALESCE(b.carried_over_days, 0) AS carried_over_days,
      COALESCE(b.transferred_out_days, 0) AS transferred_out_days,
      COALESCE(b.expired_days, 0) AS expired_days,
      (
        COALESCE(b.accrued_days, 0)
        + GREATEST(0, COALESCE(b.carried_over_days, 0) - COALESCE(b.carried_over_used_days, 0) - COALESCE(b.carried_over_expired_days, 0))
      ) - (
        COALESCE(b.used_days, 0) + COALESCE(b.reserved_days, 0) + COALESCE(b.transferred_out_days, 0) + COALESCE(b.expired_days, 0)
      ) AS available_balance,
      COALESCE(lt.allow_negative_balance, false) AS allow_negative_balance,
      COALESCE(lt.requires_attachment, false) AS requires_attachment,
      COALESCE(lt.deduct_working_days_only, true) AS deduct_working_days_only
    FROM public.leave_balances b
    JOIN public.leave_types lt ON lt.id = b.leave_type_id
    WHERE b.employee_id = v_target_emp.id
      AND b.year = p_year
      AND COALESCE(lt.status, 'active') = 'active'
    ORDER BY
      CASE WHEN upper(lt.code) LIKE 'SA_ANNUAL%' THEN 0 ELSE 1 END,
      lt.code;
  ELSE
    RETURN QUERY
    SELECT
      gen_random_uuid() AS id,
      v_target_emp.id AS employee_id,
      lt.id AS leave_type_id,
      lt.code AS leave_type_code,
      lt.name_ar AS leave_type_name_ar,
      COALESCE(lt.name_en, lt.name_ar) AS leave_type_name_en,
      COALESCE(lt.color, '#004BCE') AS color,
      p_year AS year,
      COALESCE(lt.max_days_per_year, 0)::numeric AS annual_entitlement,
      0::numeric AS accrued_days,
      0::numeric AS used_days,
      0::numeric AS reserved_days,
      0::numeric AS carried_over_days,
      0::numeric AS transferred_out_days,
      0::numeric AS expired_days,
      0::numeric AS available_balance,
      COALESCE(lt.allow_negative_balance, false) AS allow_negative_balance,
      COALESCE(lt.requires_attachment, false) AS requires_attachment,
      COALESCE(lt.deduct_working_days_only, true) AS deduct_working_days_only
    FROM public.leave_types lt
    WHERE (lt.company_id = v_target_emp.company_id OR lt.company_id IS NULL)
      AND COALESCE(lt.status, 'active') = 'active'
      AND (upper(lt.code) <> 'SA_MATERNITY' OR lower(COALESCE(v_target_emp.gender, '')) IN ('female', 'f', 'أنثى', 'انثى'))
      AND (upper(lt.code) <> 'SA_PATERNITY' OR lower(COALESCE(v_target_emp.gender, '')) IN ('male', 'm', 'ذكر'))
    ORDER BY
      CASE WHEN upper(lt.code) LIKE 'SA_ANNUAL%' THEN 0 ELSE 1 END,
      lt.code;
  END IF;
END;
$$;

-- 5. Fix get_company_leave_balances: prefer departments.name_ar
CREATE OR REPLACE FUNCTION public.get_company_leave_balances(
  p_year integer DEFAULT (EXTRACT(year FROM CURRENT_DATE))::integer,
  p_department_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(
  id uuid,
  employee_id uuid,
  employee_no text,
  employee_name_ar text,
  employee_name_en text,
  department_name_ar text,
  leave_type_id uuid,
  leave_type_code text,
  leave_type_name_ar text,
  leave_type_name_en text,
  color text,
  year integer,
  annual_entitlement numeric,
  accrued_days numeric,
  used_days numeric,
  reserved_days numeric,
  carried_over_days numeric,
  transferred_out_days numeric,
  expired_days numeric,
  available_balance numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_company_id uuid;
BEGIN
  IF v_user_id IS NULL AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول.' USING ERRCODE = '42501';
  END IF;

  SELECT e.company_id INTO v_company_id
  FROM public.employees e
  WHERE e.user_id = v_user_id
  ORDER BY e.id
  LIMIT 1;

  IF v_company_id IS NULL THEN
    RETURN;
  END IF;

  IF auth.role() <> 'service_role' AND NOT (
    public.has_role(v_user_id, 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح لك باستعراض أرصدة موظفي المنشأة.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    b.id,
    e.id AS employee_id,
    e.employee_no,
    COALESCE(NULLIF(btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, '')), ''), e.full_name, 'موظف') AS employee_name_ar,
    COALESCE(NULLIF(btrim(COALESCE(e.first_name_en, '') || ' ' || COALESCE(e.last_name_en, '')), ''), e.full_name, 'Employee') AS employee_name_en,
    COALESCE(NULLIF(btrim(d.name_ar), ''), d.name, '—') AS department_name_ar,
    lt.id AS leave_type_id,
    lt.code AS leave_type_code,
    lt.name_ar AS leave_type_name_ar,
    COALESCE(lt.name_en, lt.name_ar) AS leave_type_name_en,
    COALESCE(lt.color, '#004BCE') AS color,
    b.year,
    COALESCE(b.annual_entitlement, 0) AS annual_entitlement,
    COALESCE(b.accrued_days, 0) AS accrued_days,
    COALESCE(b.used_days, 0) AS used_days,
    COALESCE(b.reserved_days, 0) AS reserved_days,
    COALESCE(b.carried_over_days, 0) AS carried_over_days,
    COALESCE(b.transferred_out_days, 0) AS transferred_out_days,
    COALESCE(b.expired_days, 0) AS expired_days,
    (
      COALESCE(b.accrued_days, 0)
      + GREATEST(0, COALESCE(b.carried_over_days, 0) - COALESCE(b.carried_over_used_days, 0) - COALESCE(b.carried_over_expired_days, 0))
    ) - (
      COALESCE(b.used_days, 0) + COALESCE(b.reserved_days, 0) + COALESCE(b.transferred_out_days, 0) + COALESCE(b.expired_days, 0)
    ) AS available_balance
  FROM public.leave_balances b
  JOIN public.employees e ON e.id = b.employee_id
  JOIN public.leave_types lt ON lt.id = b.leave_type_id
  LEFT JOIN public.departments d ON d.id = e.department_id
  WHERE b.company_id = v_company_id
    AND b.year = p_year
    AND (p_department_id IS NULL OR e.department_id = p_department_id)
    AND COALESCE(lt.status, 'active') = 'active'
    AND e.status::text IN ('active', 'probation', 'on_leave')
  ORDER BY e.employee_no, CASE WHEN upper(lt.code) LIKE 'SA_ANNUAL%' THEN 0 ELSE 1 END, lt.code;
END;
$$;

-- 6. Fix run_leave_accrual: remove broken `v_lt.max_days` & honor Saudi Labor Law eligibility
CREATE OR REPLACE FUNCTION public.run_leave_accrual(
  p_year integer DEFAULT NULL::integer,
  p_period_month integer DEFAULT NULL::integer,
  p_leave_type_id uuid DEFAULT NULL::uuid,
  p_company_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_comp_id uuid := p_company_id;
  v_company public.companies%ROWTYPE;
  v_year integer;
  v_period_month integer;
  v_company_tz text;
  v_company_now timestamp;
  v_year_end date;
  v_lt RECORD;
  v_emp RECORD;
  v_bal public.leave_balances%ROWTYPE;
  v_monthly_rate numeric;
  v_cap numeric;
  v_old_accrued numeric;
  v_new_accrued numeric;
  v_actual_credit numeric;
  v_type_processed integer := 0;
  v_type_credited numeric := 0;
  v_total_processed integer := 0;
  v_total_credited numeric := 0;
  v_types integer := 0;
  v_skipped integer := 0;
  v_entitlement numeric;
  v_matched_tier text;
  v_gender text;
  v_code text;
BEGIN
  IF v_comp_id IS NULL AND v_user_id IS NOT NULL THEN
    SELECT e.company_id INTO v_comp_id
    FROM public.employees e
    WHERE e.user_id = v_user_id
    ORDER BY e.id
    LIMIT 1;
  END IF;

  IF v_comp_id IS NULL THEN
    RAISE EXCEPTION 'معرّف المنشأة مطلوب لتنفيذ استحقاق الإجازات.' USING ERRCODE = '22023';
  END IF;

  IF auth.role() <> 'service_role' THEN
    IF v_user_id IS NULL OR NOT (
      public.has_role(v_user_id, 'super_admin'::public.app_role)
      OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_comp_id))
    ) THEN
      RAISE EXCEPTION 'غير مصرح: ليس لديك صلاحية تنفيذ استحقاق الإجازات لهذه المنشأة.' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT * INTO v_company FROM public.companies WHERE id = v_comp_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'المنشأة غير موجودة.' USING ERRCODE = 'P0002';
  END IF;

  IF p_year IS NULL OR p_period_month IS NULL THEN
    v_company_tz := NULLIF(btrim(COALESCE(to_jsonb(v_company)->>'timezone', '')), '');
    IF v_company_tz IS NULL THEN
      RAISE EXCEPTION 'لم يتم ضبط المنطقة الزمنية للمنشأة (company.timezone).' USING ERRCODE = '22023';
    END IF;
    BEGIN
      v_company_now := now() AT TIME ZONE v_company_tz;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'المنطقة الزمنية المحددة للمنشأة غير صالحة (%).', v_company_tz USING ERRCODE = '22023';
    END;
    v_year := COALESCE(p_year, EXTRACT(YEAR FROM v_company_now)::integer);
    v_period_month := COALESCE(p_period_month, EXTRACT(MONTH FROM v_company_now)::integer);
  ELSE
    v_year := p_year;
    v_period_month := p_period_month;
  END IF;

  IF v_year NOT BETWEEN 1900 AND 9999 OR v_period_month NOT BETWEEN 1 AND 12 THEN
    RAISE EXCEPTION 'فترة الاستحقاق غير صالحة.' USING ERRCODE = '22023';
  END IF;

  v_year_end := make_date(v_year, 12, 31);

  FOR v_lt IN
    SELECT * FROM public.leave_types
    WHERE (company_id IS NULL OR company_id = v_comp_id)
      AND COALESCE(status, 'active') = 'active'
      AND (p_leave_type_id IS NULL OR id = p_leave_type_id)
  LOOP
    v_types := v_types + 1;
    v_type_processed := 0;
    v_type_credited := 0;
    v_code := upper(COALESCE(v_lt.code, ''));

    IF EXISTS (
      SELECT 1 FROM public.leave_accrual_runs
      WHERE company_id = v_comp_id
        AND leave_type_id = v_lt.id
        AND period_year = v_year
        AND period_month = v_period_month
    ) THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_entitlement := COALESCE(v_lt.max_days_per_year, 0);

    FOR v_emp IN
      SELECT e.*, d.code AS dept_code
      FROM public.employees e
      LEFT JOIN public.departments d ON d.id = e.department_id
      WHERE e.company_id = v_comp_id
        AND e.status::text IN ('active', 'probation', 'on_leave')
    LOOP
      v_gender := lower(COALESCE(v_emp.gender, ''));

      -- Filter by legal eligibility so accrual never creates invalid rows
      IF v_code = 'SA_MATERNITY' AND v_gender NOT IN ('female', 'f', 'أنثى', 'انثى') THEN
        CONTINUE;
      END IF;
      IF v_code = 'SA_PATERNITY' AND v_gender NOT IN ('male', 'm', 'ذكر') THEN
        CONTINUE;
      END IF;
      IF v_code = 'SA_HAJJ' AND (v_emp.hire_date IS NULL OR v_emp.hire_date > (v_year_end - INTERVAL '2 years')::date) THEN
        CONTINUE;
      END IF;
      IF v_code IN ('SA_ANNUAL', 'SA_ANNUAL_30', 'SA_ANNUAL_EDU') THEN
        v_matched_tier := public.resolve_employee_annual_leave_tier(
          v_emp.job_title, v_emp.dept_code, v_emp.hire_date, v_emp.metadata, v_year_end, true
        );
        IF v_matched_tier <> v_code THEN
          CONTINUE;
        END IF;
      END IF;

      SELECT * INTO v_bal
      FROM public.leave_balances
      WHERE employee_id = v_emp.id AND leave_type_id = v_lt.id AND year = v_year
      FOR UPDATE;

      IF NOT FOUND THEN
        INSERT INTO public.leave_balances (
          employee_id, leave_type_id, company_id, year,
          annual_entitlement, accrued_days, used_days, reserved_days,
          carried_over_days, carried_over_used_days, carried_over_expired_days,
          transferred_out_days, expired_days, balance, updated_at
        ) VALUES (
          v_emp.id, v_lt.id, v_comp_id, v_year,
          v_entitlement, 0, 0, 0, 0, 0, 0, 0, 0, 0, now()
        )
        RETURNING * INTO v_bal;
      END IF;

      v_old_accrued := COALESCE(v_bal.accrued_days, 0);

      IF COALESCE(v_lt.accrual_method, 'yearly_frontloaded') = 'yearly_frontloaded' THEN
        v_new_accrued := v_entitlement;
        v_actual_credit := GREATEST(0, v_new_accrued - v_old_accrued);
      ELSIF v_lt.accrual_method = 'monthly_accrual' THEN
        v_monthly_rate := ROUND((v_entitlement / 12.0)::numeric, 2);
        v_cap := v_entitlement + COALESCE(v_bal.carried_over_days, 0);
        v_new_accrued := LEAST(v_cap, v_old_accrued + v_monthly_rate);
        v_actual_credit := GREATEST(0, v_new_accrued - v_old_accrued);
      ELSIF v_lt.accrual_method = 'contract_anniversary' THEN
        IF v_emp.hire_date IS NOT NULL AND EXTRACT(MONTH FROM v_emp.hire_date)::integer = v_period_month THEN
          v_new_accrued := v_old_accrued + v_entitlement;
          v_actual_credit := GREATEST(0, v_new_accrued - v_old_accrued);
        ELSE
          v_new_accrued := v_old_accrued;
          v_actual_credit := 0;
        END IF;
      ELSE
        v_new_accrued := v_old_accrued;
        v_actual_credit := 0;
      END IF;

      IF v_actual_credit > 0 THEN
        UPDATE public.leave_balances
        SET company_id = COALESCE(company_id, v_comp_id),
            annual_entitlement = v_entitlement,
            accrued_days = v_new_accrued,
            balance = (
              v_new_accrued
              + GREATEST(0, COALESCE(carried_over_days, 0) - COALESCE(carried_over_used_days, 0) - COALESCE(carried_over_expired_days, 0))
            ) - (
              COALESCE(used_days, 0) + COALESCE(reserved_days, 0) + COALESCE(transferred_out_days, 0) + COALESCE(expired_days, 0)
            ),
            updated_at = now()
        WHERE id = v_bal.id;

        INSERT INTO public.leave_balance_transactions (
          company_id, employee_id, leave_type_id, year,
          transaction_type, days, reason, created_by
        ) VALUES (
          v_comp_id, v_emp.id, v_lt.id, v_year,
          'accrual', v_actual_credit,
          format('استحقاق دوري (%s) لشهر %s لسنة %s', COALESCE(v_lt.accrual_method, 'yearly_frontloaded'), v_period_month, v_year),
          v_user_id
        );

        v_type_credited := v_type_credited + v_actual_credit;
      END IF;

      v_type_processed := v_type_processed + 1;
    END LOOP;

    INSERT INTO public.leave_accrual_runs (
      company_id, leave_type_id, period_year, period_month,
      employees_processed, total_days_accrued, executed_by
    ) VALUES (
      v_comp_id, v_lt.id, v_year, v_period_month,
      v_type_processed, v_type_credited, v_user_id
    );

    v_total_processed := v_total_processed + v_type_processed;
    v_total_credited := v_total_credited + v_type_credited;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'success', true,
    'already_processed', v_types > 0 AND v_skipped = v_types,
    'year', v_year,
    'period_month', v_period_month,
    'total_processed', v_total_processed,
    'total_days_credited', v_total_credited,
    'message', CASE
      WHEN v_types = 0 THEN 'لا توجد أنواع إجازات معرّفة حالياً لتشغيل الاستحقاق — أضف أنواع الإجازات من تهيئة النظام أولاً.'
      WHEN v_skipped = v_types THEN format('تم تشغيل استحقاق شهر %s لسنة %s مسبقاً.', v_period_month, v_year)
      ELSE format('تم تشغيل استحقاق الإجازات بنجاح لمعالجة %s سجل بإجمالي %s يوماً مستحقاً.', v_total_processed, v_total_credited)
    END
  );
END;
$$;

-- 7. Fix run_leave_carryover: remove broken `v_lt.max_days`
CREATE OR REPLACE FUNCTION public.run_leave_carryover(
  p_source_year integer,
  p_target_year integer,
  p_leave_type_id uuid DEFAULT NULL::uuid,
  p_company_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_comp_id uuid := p_company_id;
  v_lt RECORD;
  v_b_source RECORD;
  v_b_target public.leave_balances%ROWTYPE;
  v_unused numeric;
  v_carryover_limit numeric;
  v_carried numeric;
  v_expired numeric;
  v_type_processed integer := 0;
  v_type_carried numeric := 0;
  v_type_expired numeric := 0;
  v_total_processed integer := 0;
  v_total_carried numeric := 0;
  v_total_expired numeric := 0;
  v_types integer := 0;
  v_skipped integer := 0;
  v_entitlement numeric;
BEGIN
  IF v_comp_id IS NULL AND v_user_id IS NOT NULL THEN
    SELECT e.company_id INTO v_comp_id
    FROM public.employees e
    WHERE e.user_id = v_user_id
    ORDER BY e.id
    LIMIT 1;
  END IF;

  IF v_comp_id IS NULL THEN
    RAISE EXCEPTION 'معرّف المنشأة مطلوب لترحيل أرصدة الإجازات.' USING ERRCODE = '22023';
  END IF;

  IF auth.role() <> 'service_role' THEN
    IF v_user_id IS NULL OR NOT (
      public.has_role(v_user_id, 'super_admin'::public.app_role)
      OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_comp_id))
    ) THEN
      RAISE EXCEPTION 'غير مصرح: ليس لديك صلاحية ترحيل الإجازات لهذه المنشأة.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_source_year IS NULL OR p_target_year IS NULL OR p_target_year <= p_source_year THEN
    RAISE EXCEPTION 'سنة الهدف للترحيل (%) يجب أن تكون لاحقة لسنة المصدر (%).', p_target_year, p_source_year USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext('leave_carryover_' || v_comp_id::text || '_' || p_source_year::text || '_' || p_target_year::text)
  );

  FOR v_lt IN
    SELECT * FROM public.leave_types
    WHERE (company_id IS NULL OR company_id = v_comp_id)
      AND COALESCE(status, 'active') = 'active'
      AND (p_leave_type_id IS NULL OR id = p_leave_type_id)
  LOOP
    v_types := v_types + 1;
    v_type_processed := 0;
    v_type_carried := 0;
    v_type_expired := 0;

    IF EXISTS (
      SELECT 1 FROM public.leave_carryover_runs
      WHERE company_id = v_comp_id
        AND leave_type_id = v_lt.id
        AND source_year = p_source_year
        AND target_year = p_target_year
    ) THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_carryover_limit := GREATEST(0, COALESCE(v_lt.carryover_limit_days, 0));
    v_entitlement := COALESCE(v_lt.max_days_per_year, 0);

    FOR v_b_source IN
      SELECT * FROM public.leave_balances
      WHERE company_id = v_comp_id
        AND leave_type_id = v_lt.id
        AND year = p_source_year
      FOR UPDATE
    LOOP
      v_unused := GREATEST(
        0,
        (
          COALESCE(v_b_source.accrued_days, 0)
          + GREATEST(0, COALESCE(v_b_source.carried_over_days, 0) - COALESCE(v_b_source.carried_over_used_days, 0) - COALESCE(v_b_source.carried_over_expired_days, 0))
        ) - (
          COALESCE(v_b_source.used_days, 0) + COALESCE(v_b_source.reserved_days, 0) + COALESCE(v_b_source.transferred_out_days, 0) + COALESCE(v_b_source.expired_days, 0)
        )
      );

      IF v_unused > 0 THEN
        v_carried := LEAST(v_unused, v_carryover_limit);
        v_expired := v_unused - v_carried;

        UPDATE public.leave_balances
        SET transferred_out_days = COALESCE(transferred_out_days, 0) + v_carried,
            expired_days = COALESCE(expired_days, 0) + v_expired,
            balance = 0,
            updated_at = now()
        WHERE id = v_b_source.id;

        SELECT * INTO v_b_target
        FROM public.leave_balances
        WHERE employee_id = v_b_source.employee_id
          AND leave_type_id = v_lt.id
          AND year = p_target_year
        FOR UPDATE;

        IF NOT FOUND THEN
          INSERT INTO public.leave_balances (
            employee_id, leave_type_id, company_id, year,
            annual_entitlement, accrued_days, used_days, reserved_days,
            carried_over_days, carried_over_used_days, carried_over_expired_days,
            transferred_out_days, expired_days, balance, updated_at
          ) VALUES (
            v_b_source.employee_id, v_lt.id, v_comp_id, p_target_year,
            v_entitlement, 0, 0, 0, v_carried, 0, 0, 0, 0, v_carried, now()
          );
        ELSE
          UPDATE public.leave_balances
          SET carried_over_days = COALESCE(carried_over_days, 0) + v_carried,
              balance = (
                COALESCE(accrued_days, 0)
                + GREATEST(0, (COALESCE(carried_over_days, 0) + v_carried) - COALESCE(carried_over_used_days, 0) - COALESCE(carried_over_expired_days, 0))
              ) - (
                COALESCE(used_days, 0) + COALESCE(reserved_days, 0) + COALESCE(transferred_out_days, 0) + COALESCE(expired_days, 0)
              ),
              updated_at = now()
          WHERE id = v_b_target.id;
        END IF;

        IF v_carried > 0 THEN
          INSERT INTO public.leave_balance_transactions (
            company_id, employee_id, leave_type_id, year,
            transaction_type, days, reason, created_by
          ) VALUES (
            v_comp_id, v_b_source.employee_id, v_lt.id, p_target_year,
            'carryover', v_carried,
            format('ترحيل رصيد متبقٍ من سنة %s إلى سنة %s', p_source_year, p_target_year),
            v_user_id
          );
        END IF;

        IF v_expired > 0 THEN
          INSERT INTO public.leave_balance_transactions (
            company_id, employee_id, leave_type_id, year,
            transaction_type, days, reason, created_by
          ) VALUES (
            v_comp_id, v_b_source.employee_id, v_lt.id, p_source_year,
            'expiry', v_expired,
            format('انقضاء وسقوط رصيد متجاوز للحد الأقصى للترحيل لسنة %s', p_source_year),
            v_user_id
          );
        END IF;

        v_type_carried := v_type_carried + v_carried;
        v_type_expired := v_type_expired + v_expired;
      END IF;

      v_type_processed := v_type_processed + 1;
    END LOOP;

    INSERT INTO public.leave_carryover_runs (
      company_id, leave_type_id, source_year, target_year,
      employees_processed, total_days_carried_over, total_days_expired, executed_by
    ) VALUES (
      v_comp_id, v_lt.id, p_source_year, p_target_year,
      v_type_processed, v_type_carried, v_type_expired, v_user_id
    );

    v_total_processed := v_total_processed + v_type_processed;
    v_total_carried := v_total_carried + v_type_carried;
    v_total_expired := v_total_expired + v_type_expired;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'success', true,
    'source_year', p_source_year,
    'target_year', p_target_year,
    'employees_processed', v_total_processed,
    'total_carried', v_total_carried,
    'total_expired', v_total_expired,
    'message', CASE
      WHEN v_types = 0 THEN 'لا توجد أنواع إجازات معرّفة حالياً لترحيل الأرصدة — أضف أنواع الإجازات من تهيئة النظام أولاً.'
      WHEN v_skipped = v_types THEN format('تم تنفيذ ترحيل الأرصدة من %s إلى %s مسبقاً.', p_source_year, p_target_year)
      ELSE format('تم ترحيل أرصدة الإجازات بنجاح بإجمالي %s يوماً مرحّلاً و %s يوماً منقضياً.', v_total_carried, v_total_expired)
    END
  );
END;
$$;
