-- ============================================================================
-- Migration: 0018_bulk_excel_import_modules.sql
-- Purpose: Create idempotent, strictly tenant-scoped tables for bulk Excel
--          import modules:
--            1. public.employee_payroll_adjustments (Earnings & Deductions)
--            2. public.employee_contracts (Bulk Contracts Add/Update)
--            3. public.employee_dependents (Bulk Dependents Upload)
--          All tables enforce RLS with role + company membership checks
--          (never USING (true) or sign-in alone) and reload PostgREST cache.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. public.employee_payroll_adjustments (Bulk Earnings & Deductions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_payroll_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('earning', 'deduction')),
  title_ar text NOT NULL,
  category text NOT NULL DEFAULT 'other',
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  recurrence text NOT NULL DEFAULT 'one_time' CHECK (recurrence IN ('one_time', 'monthly')),
  effective_date date NOT NULL,
  payroll_month text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'applied', 'cancelled')),
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_payroll_adjustments_company_emp_type
  ON public.employee_payroll_adjustments (company_id, employee_id, adjustment_type);

CREATE INDEX IF NOT EXISTS idx_employee_payroll_adjustments_company_month
  ON public.employee_payroll_adjustments (company_id, payroll_month);

REVOKE ALL ON public.employee_payroll_adjustments FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_payroll_adjustments TO authenticated;
GRANT ALL ON public.employee_payroll_adjustments TO service_role;

ALTER TABLE public.employee_payroll_adjustments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS employee_payroll_adjustments_select ON public.employee_payroll_adjustments;
CREATE POLICY employee_payroll_adjustments_select ON public.employee_payroll_adjustments
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      (private_sec.current_user_is_hr() OR public.has_role(auth.uid(), 'payroll_officer'::public.app_role))
      AND public.can_access_core_company(company_id)
    )
  );

DROP POLICY IF EXISTS employee_payroll_adjustments_manage ON public.employee_payroll_adjustments;
CREATE POLICY employee_payroll_adjustments_manage ON public.employee_payroll_adjustments
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      (private_sec.current_user_is_hr() OR public.has_role(auth.uid(), 'payroll_officer'::public.app_role))
      AND public.can_access_core_company(company_id)
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      (private_sec.current_user_is_hr() OR public.has_role(auth.uid(), 'payroll_officer'::public.app_role))
      AND public.can_access_core_company(company_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 2. public.employee_contracts (Bulk Contracts Add/Update)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  contract_type text NOT NULL DEFAULT 'full_time',
  contract_start_date date NOT NULL,
  contract_end_date date,
  probation_end_date date,
  qiwa_contract_no text,
  basic_salary numeric(14,2) NOT NULL DEFAULT 0,
  housing_allowance numeric(14,2) NOT NULL DEFAULT 0,
  transport_allowance numeric(14,2) NOT NULL DEFAULT 0,
  other_allowances numeric(14,2) NOT NULL DEFAULT 0,
  work_type text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'expired', 'terminated')),
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ensure idempotent alignment when public.employee_contracts already existed from earlier tracks
ALTER TABLE public.employee_contracts
  ADD COLUMN IF NOT EXISTS contract_type text NOT NULL DEFAULT 'full_time',
  ADD COLUMN IF NOT EXISTS contract_start_date date,
  ADD COLUMN IF NOT EXISTS contract_end_date date,
  ADD COLUMN IF NOT EXISTS probation_end_date date,
  ADD COLUMN IF NOT EXISTS qiwa_contract_no text,
  ADD COLUMN IF NOT EXISTS basic_salary numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS housing_allowance numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS transport_allowance numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS other_allowances numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS work_type text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'employee_contracts' AND column_name = 'start_date'
  ) THEN
    ALTER TABLE public.employee_contracts ALTER COLUMN start_date DROP NOT NULL;
    UPDATE public.employee_contracts
      SET contract_start_date = COALESCE(contract_start_date, start_date)
      WHERE contract_start_date IS NULL AND start_date IS NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'employee_contracts' AND column_name = 'end_date'
  ) THEN
    UPDATE public.employee_contracts
      SET contract_end_date = COALESCE(contract_end_date, end_date)
      WHERE contract_end_date IS NULL AND end_date IS NOT NULL;
  END IF;
END $$;

ALTER TABLE public.employee_contracts DROP CONSTRAINT IF EXISTS chk_employee_contracts_status;
ALTER TABLE public.employee_contracts
  ADD CONSTRAINT chk_employee_contracts_status
  CHECK (status IN ('draft', 'active', 'expired', 'terminated'));

CREATE INDEX IF NOT EXISTS idx_employee_contracts_company_emp_status
  ON public.employee_contracts (company_id, employee_id, status);

REVOKE ALL ON public.employee_contracts FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_contracts TO authenticated;
GRANT ALL ON public.employee_contracts TO service_role;

ALTER TABLE public.employee_contracts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "contracts_company_read" ON public.employee_contracts;
DROP POLICY IF EXISTS "contracts_manage_write" ON public.employee_contracts;
DROP POLICY IF EXISTS employee_contracts_select ON public.employee_contracts;
CREATE POLICY employee_contracts_select ON public.employee_contracts
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      (private_sec.current_user_is_hr() OR public.has_role(auth.uid(), 'payroll_officer'::public.app_role))
      AND public.can_access_core_company(company_id)
    )
    OR (
      employee_id = private_sec.current_employee_id()
      AND public.can_access_core_company(company_id)
    )
  );

DROP POLICY IF EXISTS employee_contracts_manage ON public.employee_contracts;
CREATE POLICY employee_contracts_manage ON public.employee_contracts
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      (private_sec.current_user_is_hr() OR public.has_role(auth.uid(), 'payroll_officer'::public.app_role))
      AND public.can_access_core_company(company_id)
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      (private_sec.current_user_is_hr() OR public.has_role(auth.uid(), 'payroll_officer'::public.app_role))
      AND public.can_access_core_company(company_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 3. public.employee_dependents (Bulk Dependents Upload)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_dependents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  full_name_ar text NOT NULL,
  full_name_en text,
  relationship text NOT NULL,
  national_id_or_iqama text,
  birth_date date,
  gender text,
  nationality text,
  passport_no text,
  insurance_class text,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Ensure idempotent alignment when public.employee_dependents already existed from earlier tracks
ALTER TABLE public.employee_dependents
  ADD COLUMN IF NOT EXISTS full_name_en text,
  ADD COLUMN IF NOT EXISTS national_id_or_iqama text,
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS nationality text,
  ADD COLUMN IF NOT EXISTS passport_no text,
  ADD COLUMN IF NOT EXISTS insurance_class text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.employee_dependents
  ALTER COLUMN birth_date DROP NOT NULL,
  ALTER COLUMN gender DROP NOT NULL;

ALTER TABLE public.employee_dependents
  DROP CONSTRAINT IF EXISTS employee_dependents_relationship_check,
  DROP CONSTRAINT IF EXISTS employee_dependents_gender_check;

CREATE INDEX IF NOT EXISTS idx_employee_dependents_company_emp
  ON public.employee_dependents (company_id, employee_id);

REVOKE ALL ON public.employee_dependents FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employee_dependents TO authenticated;
GRANT ALL ON public.employee_dependents TO service_role;

ALTER TABLE public.employee_dependents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "employee_dependents_isolation" ON public.employee_dependents;
DROP POLICY IF EXISTS employee_dependents_select ON public.employee_dependents;
CREATE POLICY employee_dependents_select ON public.employee_dependents
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      private_sec.current_user_is_hr()
      AND public.can_access_core_company(company_id)
    )
    OR (
      employee_id = private_sec.current_employee_id()
      AND public.can_access_core_company(company_id)
    )
  );

DROP POLICY IF EXISTS employee_dependents_manage ON public.employee_dependents;
CREATE POLICY employee_dependents_manage ON public.employee_dependents
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      private_sec.current_user_is_hr()
      AND public.can_access_core_company(company_id)
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      private_sec.current_user_is_hr()
      AND public.can_access_core_company(company_id)
    )
  );

COMMIT;

NOTIFY pgrst, 'reload schema';
