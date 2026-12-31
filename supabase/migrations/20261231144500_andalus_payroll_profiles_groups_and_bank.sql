-- ============================================================================
-- Migration: 20261231144500_andalus_payroll_profiles_groups_and_bank.sql
-- Purpose:
--   1. Initialize active `company_payroll_configs` for «مدارس الأندلس».
--   2. Seed 2 Al-Andalus `payroll_groups` (Educational & Leadership vs
--      Administrative & Operations) and assign all 500 active employees.
--   3. Seed 2 Mod-97 validated `company_bank_accounts` (Al Rajhi Primary WPS
--      + SABB Secondary Treasury) for WPS export and bank disbursement.
--   4. Backfill `salary_profiles` and `employee_compensation_versions` for all
--      500 employees with full basic + housing + transport + other allowances
--      (total 5,977,400 SAR) so payroll computation & GOSI never drop allowances.
--   5. Install an automatic trigger `sync_employee_salary_profile_on_change` so
--      future employee hires or salary updates stay synced with `salary_profiles`.
-- ============================================================================

DO $$
DECLARE
  v_company_id uuid := '11111111-1111-4111-8111-111111111101';
  v_pg_edu_id  uuid := '22222222-2222-4222-8222-222222222201';
  v_pg_adm_id  uuid := '22222222-2222-4222-8222-222222222202';
  v_bank_1_id  uuid := '33333333-3333-4333-8333-333333333301';
  v_bank_2_id  uuid := '33333333-3333-4333-8333-333333333302';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.companies WHERE id = v_company_id) THEN
    RETURN;
  END IF;

  -- 1. Active company payroll config (Saudi GOSI, SAR, Asia/Riyadh, fixed 30 days)
  INSERT INTO public.company_payroll_configs (
    company_id, currency, timezone, pay_frequency,
    payroll_cutoff_day, payday, calculation_basis, working_days_per_month,
    rounding_rule, proration_policy, overtime_treatment, overtime_custom_multiplier,
    unpaid_leave_treatment, statutory_regime, status, updated_at
  ) VALUES (
    v_company_id, 'SAR', 'Asia/Riyadh', 'monthly',
    24, 27, 'fixed_30_days', 22,
    'round_2', 'fixed_30', 'statutory_article_107', 1.5,
    'fixed_30_basis', 'saudi_gosi', 'active', now()
  )
  ON CONFLICT (company_id) DO UPDATE SET
    currency = EXCLUDED.currency,
    timezone = EXCLUDED.timezone,
    payroll_cutoff_day = EXCLUDED.payroll_cutoff_day,
    payday = EXCLUDED.payday,
    calculation_basis = EXCLUDED.calculation_basis,
    statutory_regime = EXCLUDED.statutory_regime,
    status = 'active',
    updated_at = now();

  -- 2. Payroll Groups for Al-Andalus Schools
  INSERT INTO public.payroll_groups (
    id, company_id, code, name_ar, name_en,
    calculation_basis, cutoff_day, payday, currency, status,
    employee_eligibility_rules, updated_at
  ) VALUES
  (
    v_pg_edu_id, v_company_id, 'AND-PG-EDU',
    'الكادر التعليمي والقيادي — مدارس الأندلس',
    'Academic & Leadership Payroll',
    'fixed_30_days', 24, 27, 'SAR', 'active',
    jsonb_build_object('category', 'educational_and_academic', 'description', 'المعلمون، المعلمات، المشرفون التربويون، وقيادات المدارس'),
    now()
  ),
  (
    v_pg_adm_id, v_company_id, 'AND-PG-ADM',
    'الكادر الإداري والتشغيلي — مدارس الأندلس',
    'Administrative & Operations Payroll',
    'fixed_30_days', 24, 27, 'SAR', 'active',
    jsonb_build_object('category', 'administrative_and_operations', 'description', 'الإدارة العامة، الموارد البشرية، المالية، التقنية، والعمليات'),
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    name_ar = EXCLUDED.name_ar,
    name_en = EXCLUDED.name_en,
    code = EXCLUDED.code,
    calculation_basis = EXCLUDED.calculation_basis,
    cutoff_day = EXCLUDED.cutoff_day,
    payday = EXCLUDED.payday,
    currency = EXCLUDED.currency,
    status = 'active',
    updated_at = now();

  -- Assign payroll_group_id to all Al-Andalus employees lacking one
  UPDATE public.employees e
  SET payroll_group_id = CASE
    WHEN COALESCE(d.code, '') = 'ACAD'
      OR COALESCE(e.job_title, '') ~* '(معلم|معلمة|مدرس|مدرسة|مشرف تربوي|مشرفة تربوية|قائد مدرسة|قائدة مدرسة|مدير مدرسة|مديرة مدرسة|وكيل|وكيلة|teacher|principal|academic supervisor)'
    THEN v_pg_edu_id
    ELSE v_pg_adm_id
  END,
  updated_at = now()
  FROM public.departments d
  WHERE e.company_id = v_company_id
    AND e.department_id = d.id
    AND e.payroll_group_id IS NULL;

  UPDATE public.employees e
  SET payroll_group_id = v_pg_adm_id,
      updated_at = now()
  WHERE e.company_id = v_company_id
    AND e.payroll_group_id IS NULL;

  -- 3. Company Bank Accounts (valid Mod-97 Saudi IBANs for WPS & Treasury)
  INSERT INTO public.company_bank_accounts (
    id, company_id, bank_name, account_name, iban,
    bank_code, swift_code, currency, current_balance, is_primary, updated_at
  ) VALUES
  (
    v_bank_1_id, v_company_id,
    'مصرف الراجحي',
    'حساب الرواتب وحماية الأجور (WPS) — مدارس الأندلس',
    'SA4780000014829100010001',
    'RJHI', 'RJHISARI', 'SAR', 18500000, true, now()
  ),
  (
    v_bank_2_id, v_company_id,
    'البنك السعودي الأول (ساب)',
    'حساب الخزينة والرواتب المساند — مدارس الأندلس',
    'SA7445000014829100020002',
    'SABB', 'SABBSARI', 'SAR', 6200000, false, now()
  )
  ON CONFLICT (id) DO UPDATE SET
    bank_name = EXCLUDED.bank_name,
    account_name = EXCLUDED.account_name,
    iban = EXCLUDED.iban,
    bank_code = EXCLUDED.bank_code,
    swift_code = EXCLUDED.swift_code,
    currency = EXCLUDED.currency,
    is_primary = EXCLUDED.is_primary,
    updated_at = now();

  -- 4. Backfill salary_profiles for all 500 active employees (preserving 100% of allowances)
  INSERT INTO public.salary_profiles (
    employee_id, effective_from, effective_to,
    basic_salary, housing_allowance, transport_allowance, other_allowances,
    bank_name, iban, payroll_group_id, is_active
  )
  SELECT
    e.id,
    COALESCE(e.hire_date, DATE '2026-01-01'),
    NULL,
    COALESCE(e.basic_salary, 0),
    COALESCE(e.housing_allowance, 0),
    COALESCE(e.transport_allowance, 0),
    CASE
      WHEN COALESCE(e.other_allowances, 0) > 0 THEN
        jsonb_build_array(
          jsonb_build_object(
            'code', 'OTHER_ALLOW',
            'name_ar', 'بدلات أخرى معتمدة',
            'amount', COALESCE(e.other_allowances, 0)
          )
        )
      ELSE '[]'::jsonb
    END,
    e.bank_name,
    COALESCE(NULLIF(btrim(e.iban), ''), NULLIF(btrim(e.bank_iban), '')),
    e.payroll_group_id,
    true
  FROM public.employees e
  WHERE e.company_id = v_company_id
    AND NOT EXISTS (
      SELECT 1 FROM public.salary_profiles sp
      WHERE sp.employee_id = e.id AND sp.is_active = true
    );

  -- 5. Backfill employee_compensation_versions for SQL atomic payroll engine parity
  INSERT INTO public.employee_compensation_versions (
    employee_id, company_id, version, effective_from, effective_to,
    basic_salary, housing_allowance, transport_allowance, other_allowances,
    currency, bank_name, iban, payroll_group_id,
    statutory_applicable, statutory_scheme, gosi_scheme_tier,
    reason, status, approved_at
  )
  SELECT
    e.id,
    e.company_id,
    1,
    COALESCE(e.hire_date, DATE '2026-01-01'),
    NULL,
    COALESCE(e.basic_salary, 0),
    COALESCE(e.housing_allowance, 0),
    COALESCE(e.transport_allowance, 0),
    CASE
      WHEN COALESCE(e.other_allowances, 0) > 0 THEN
        jsonb_build_array(
          jsonb_build_object(
            'code', 'OTHER_ALLOW',
            'name_ar', 'بدلات أخرى معتمدة',
            'amount', COALESCE(e.other_allowances, 0)
          )
        )
      ELSE '[]'::jsonb
    END,
    'SAR',
    e.bank_name,
    COALESCE(NULLIF(btrim(e.iban), ''), NULLIF(btrim(e.bank_iban), '')),
    e.payroll_group_id,
    true,
    'saudi_gosi',
    CASE
      WHEN (COALESCE(e.nationality, '') ~* '(سعود|saudi|^sa$|^sau$)')
           AND e.hire_date >= DATE '2024-07-03'
      THEN 'new_1445'
      ELSE 'legacy'
    END,
    'تأسيس حزمة الراتب والبدلات لمدارس الأندلس',
    'approved',
    now()
  FROM public.employees e
  WHERE e.company_id = v_company_id
    AND NOT EXISTS (
      SELECT 1 FROM public.employee_compensation_versions cv
      WHERE cv.employee_id = e.id AND cv.status = 'approved'
    );
END;
$$;

-- 6. Keep salary_profiles automatically synced on future employee inserts/salary updates
CREATE OR REPLACE FUNCTION public.sync_employee_salary_profile_on_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_other_json jsonb;
  v_iban text;
  v_existing_id uuid;
BEGIN
  v_iban := COALESCE(NULLIF(btrim(NEW.iban), ''), NULLIF(btrim(NEW.bank_iban), ''));
  v_other_json := CASE
    WHEN COALESCE(NEW.other_allowances, 0) > 0 THEN
      jsonb_build_array(
        jsonb_build_object(
          'code', 'OTHER_ALLOW',
          'name_ar', 'بدلات أخرى معتمدة',
          'amount', COALESCE(NEW.other_allowances, 0)
        )
      )
    ELSE '[]'::jsonb
  END;

  SELECT id INTO v_existing_id
  FROM public.salary_profiles
  WHERE employee_id = NEW.id AND is_active = true
  ORDER BY effective_from DESC, created_at DESC
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.salary_profiles
    SET basic_salary = COALESCE(NEW.basic_salary, 0),
        housing_allowance = COALESCE(NEW.housing_allowance, 0),
        transport_allowance = COALESCE(NEW.transport_allowance, 0),
        other_allowances = v_other_json,
        bank_name = NEW.bank_name,
        iban = v_iban,
        payroll_group_id = NEW.payroll_group_id
    WHERE id = v_existing_id;
  ELSE
    INSERT INTO public.salary_profiles (
      employee_id, effective_from, effective_to,
      basic_salary, housing_allowance, transport_allowance, other_allowances,
      bank_name, iban, payroll_group_id, is_active
    ) VALUES (
      NEW.id, COALESCE(NEW.hire_date, CURRENT_DATE), NULL,
      COALESCE(NEW.basic_salary, 0),
      COALESCE(NEW.housing_allowance, 0),
      COALESCE(NEW.transport_allowance, 0),
      v_other_json,
      NEW.bank_name,
      v_iban,
      NEW.payroll_group_id,
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_sync_employee_salary_profile'
      AND tgrelid = 'public.employees'::regclass
  ) THEN
    CREATE TRIGGER trg_sync_employee_salary_profile
      AFTER INSERT OR UPDATE OF basic_salary, housing_allowance, transport_allowance, other_allowances, bank_name, iban, bank_iban, payroll_group_id
      ON public.employees
      FOR EACH ROW
      EXECUTE FUNCTION public.sync_employee_salary_profile_on_change();
  END IF;
END;
$$;
