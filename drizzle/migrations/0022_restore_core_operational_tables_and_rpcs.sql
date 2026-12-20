-- ============================================================================
-- Migration: 0022_restore_core_operational_tables_and_rpcs.sql
-- Purpose:   Wave 2 Core Operational Tables & Hardened SECURITY DEFINER RPCs
--            for the Drizzle (Lovable Cloud) migration track.
--            Eliminates PGRST202 / PGRST205 errors on live operational screens.
--
--            Core Tables Restored (15 required + supporting tables):
--              1.  public.cost_centers
--              2.  public.job_positions
--              3.  public.employee_profile_change_requests
--              4.  public.attendance_periods
--              5.  public.attendance_exceptions
--              6.  public.roster_periods
--              7.  public.roster_assignments (+ public.schedule_assignments sync)
--              8.  public.shift_swap_requests
--              9.  public.roster_templates
--              10. public.rotation_patterns
--              11. public.company_payroll_configs
--              12. public.payroll_run_employees
--              13. public.loan_installments
--              14. public.employee_separations
--              15. public.clearance_items
--
--            Hardened SECURITY DEFINER RPCs Restored (48 RPCs across 8 repos):
--              - Operational / Org / Loans / Settlements (8)
--              - ESS & Manager Self-Service (6)
--              - Attendance Engine (7)
--              - Shifts & Rosters Engine (9)
--              - Workflow & Approvals Engine (8)
--              - Payroll Engine (4)
--              - Documents Engine (2)
--              - Assets Engine (4)
--
--            100% idempotent, strict tenant-scoped RLS (never open predicates),
--            SET search_path = public, pg_temp, explicit REVOKE/GRANT, and
--            NOTIFY pgrst, 'reload schema'.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PRIVATE SECURITY HELPERS (TENANT, ROLE, IDENTITY & ENUM SAFETY)
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private_sec;
REVOKE ALL ON SCHEMA private_sec FROM PUBLIC;
GRANT USAGE ON SCHEMA private_sec TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private_sec.resolve_my_employee_id(
  p_company_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_emp_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT e.id
    INTO v_emp_id
    FROM public.employees e
   WHERE e.user_id = v_uid
     AND (p_company_id IS NULL OR e.company_id = p_company_id)
   ORDER BY CASE WHEN e.company_id IS NOT NULL THEN 0 ELSE 1 END, e.id
   LIMIT 1;

  IF v_emp_id IS NULL THEN
    SELECT e.id
      INTO v_emp_id
      FROM public.employees e
      JOIN auth.users u ON lower(u.email) = lower(e.email)
     WHERE u.id = v_uid
       AND (p_company_id IS NULL OR e.company_id = p_company_id)
     ORDER BY CASE WHEN e.company_id IS NOT NULL THEN 0 ELSE 1 END, e.id
     LIMIT 1;
  END IF;

  RETURN v_emp_id;
END;
$$;

REVOKE ALL ON FUNCTION private_sec.resolve_my_employee_id(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.resolve_my_employee_id(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private_sec.resolve_my_company_id(
  p_company_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_comp_id uuid := p_company_id;
BEGIN
  IF v_comp_id IS NOT NULL THEN
    RETURN v_comp_id;
  END IF;

  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT e.company_id
    INTO v_comp_id
    FROM public.employees e
   WHERE e.user_id = v_uid
     AND e.company_id IS NOT NULL
   ORDER BY e.id
   LIMIT 1;

  RETURN v_comp_id;
END;
$$;

REVOKE ALL ON FUNCTION private_sec.resolve_my_company_id(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.resolve_my_company_id(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private_sec.can_manage_attendance_company(
  p_company_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.role() = 'service_role'
    OR (
      auth.uid() IS NOT NULL
      AND (
        public.has_role(auth.uid(), 'super_admin'::public.app_role)
        OR (
          p_company_id IS NOT NULL
          AND public.can_access_core_company(p_company_id)
          AND (
            private_sec.current_user_is_hr()
            OR EXISTS (
              SELECT 1
                FROM public.user_roles ur
               WHERE ur.user_id = auth.uid()
                 AND ur.role::text = ANY(ARRAY['org_admin', 'hr_manager', 'attendance_officer'])
            )
          )
        )
      )
    );
$$;

REVOKE ALL ON FUNCTION private_sec.can_manage_attendance_company(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.can_manage_attendance_company(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private_sec.can_manage_payroll_ops(
  p_company_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.role() = 'service_role'
    OR (
      auth.uid() IS NOT NULL
      AND (
        public.has_role(auth.uid(), 'super_admin'::public.app_role)
        OR (
          p_company_id IS NOT NULL
          AND public.can_access_core_company(p_company_id)
          AND (
            private_sec.current_user_is_hr()
            OR EXISTS (
              SELECT 1
                FROM public.user_roles ur
               WHERE ur.user_id = auth.uid()
                 AND ur.role::text = ANY(ARRAY['org_admin', 'hr_manager', 'payroll_officer', 'finance_officer'])
            )
          )
        )
      )
    );
$$;

REVOKE ALL ON FUNCTION private_sec.can_manage_payroll_ops(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.can_manage_payroll_ops(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private_sec.resolve_request_status_text(
  p_desired text
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_type_oid oid;
BEGIN
  SELECT t.oid
    INTO v_type_oid
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
   WHERE n.nspname = 'public'
     AND t.typname = 'request_status'
     AND t.typtype = 'e';

  IF v_type_oid IS NULL THEN
    RETURN p_desired;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = v_type_oid AND enumlabel = p_desired) THEN
    RETURN p_desired;
  END IF;

  IF p_desired IN ('pending_approval', 'submitted') THEN
    RETURN 'pending';
  ELSIF p_desired IN ('cancelled', 'withdrawn') THEN
    IF EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = v_type_oid AND enumlabel = 'withdrawn') THEN
      RETURN 'withdrawn';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = v_type_oid AND enumlabel = 'cancelled') THEN
      RETURN 'cancelled';
    END IF;
    RETURN 'rejected';
  END IF;

  RETURN 'pending';
END;
$$;

REVOKE ALL ON FUNCTION private_sec.resolve_request_status_text(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.resolve_request_status_text(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private_sec.resolve_request_type_text(
  p_desired text
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_type_oid oid;
BEGIN
  SELECT t.oid
    INTO v_type_oid
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
   WHERE n.nspname = 'public'
     AND t.typname = 'request_type'
     AND t.typtype = 'e';

  IF v_type_oid IS NULL THEN
    RETURN p_desired;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = v_type_oid AND enumlabel = p_desired) THEN
    RETURN p_desired;
  END IF;

  IF p_desired IN ('loan_advance', 'loan') THEN
    IF EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = v_type_oid AND enumlabel = 'advance') THEN
      RETURN 'advance';
    END IF;
  ELSIF p_desired IN ('attendance_correction') THEN
    IF EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = v_type_oid AND enumlabel = 'attendance_fix') THEN
      RETURN 'attendance_fix';
    END IF;
  ELSIF p_desired IN ('expense_claim') THEN
    IF EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = v_type_oid AND enumlabel = 'expense') THEN
      RETURN 'expense';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = v_type_oid AND enumlabel = 'leave') THEN
    RETURN 'leave';
  END IF;

  RETURN p_desired;
END;
$$;

REVOKE ALL ON FUNCTION private_sec.resolve_request_type_text(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.resolve_request_type_text(text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. IDEMPOTENT COLUMN ALIGNMENT ON EXISTING CORE TABLES
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.departments') IS NOT NULL THEN
    ALTER TABLE public.departments
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS subsidiary_id uuid REFERENCES public.subsidiaries(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS name_ar text,
      ADD COLUMN IF NOT EXISTS name_en text,
      ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
      ADD COLUMN IF NOT EXISTS description_ar text,
      ADD COLUMN IF NOT EXISTS description_en text,
      ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
  END IF;

  IF to_regclass('public.subsidiaries') IS NOT NULL THEN
    ALTER TABLE public.subsidiaries
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
      ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
  END IF;

  IF to_regclass('public.work_locations') IS NOT NULL THEN
    ALTER TABLE public.work_locations
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS subsidiary_id uuid REFERENCES public.subsidiaries(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
      ADD COLUMN IF NOT EXISTS timezone text DEFAULT 'Asia/Riyadh',
      ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
  END IF;

  IF to_regclass('public.employees') IS NOT NULL THEN
    ALTER TABLE public.employees
      ADD COLUMN IF NOT EXISTS manager_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS subsidiary_id uuid REFERENCES public.subsidiaries(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS work_location_id uuid REFERENCES public.work_locations(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS payroll_group_id uuid,
      ADD COLUMN IF NOT EXISTS exit_date date,
      ADD COLUMN IF NOT EXISTS personal_email text,
      ADD COLUMN IF NOT EXISTS job_title_en text,
      ADD COLUMN IF NOT EXISTS gender text,
      ADD COLUMN IF NOT EXISTS marital_status text,
      ADD COLUMN IF NOT EXISTS avatar_url text,
      ADD COLUMN IF NOT EXISTS bank_name text,
      ADD COLUMN IF NOT EXISTS bank_iban text,
      ADD COLUMN IF NOT EXISTS iban text,
      ADD COLUMN IF NOT EXISTS housing_allowance numeric(12,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS transport_allowance numeric(12,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS total_salary numeric(12,2),
      ADD COLUMN IF NOT EXISTS emergency_contact jsonb,
      ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
  END IF;

  IF to_regclass('public.attendance_records') IS NOT NULL THEN
    ALTER TABLE public.attendance_records
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS shift_id uuid REFERENCES public.shifts(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS scheduled_in time,
      ADD COLUMN IF NOT EXISTS scheduled_out time,
      ADD COLUMN IF NOT EXISTS late_minutes integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS early_departure_minutes integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS worked_minutes integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS worked_hours numeric(6,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS overtime_minutes integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS punch_source text DEFAULT 'mobile_gps',
      ADD COLUMN IF NOT EXISTS geofence_valid boolean DEFAULT true,
      ADD COLUMN IF NOT EXISTS violations_count integer DEFAULT 0,
      ADD COLUMN IF NOT EXISTS is_manual boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
  END IF;

  IF to_regclass('public.requests') IS NOT NULL THEN
    ALTER TABLE public.requests
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS approval_chain_id uuid,
      ADD COLUMN IF NOT EXISTS approval_chain_version integer NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS current_step_index integer NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS total_steps integer NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS current_approver_role text,
      ADD COLUMN IF NOT EXISTS revision_number integer NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS idempotency_key text,
      ADD COLUMN IF NOT EXISTS reference text,
      ADD COLUMN IF NOT EXISTS payload jsonb DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS due_at timestamptz,
      ADD COLUMN IF NOT EXISTS is_overdue boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS decision_note text,
      ADD COLUMN IF NOT EXISTS decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS decided_at timestamptz,
      ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz,
      ADD COLUMN IF NOT EXISTS withdrawn_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS withdrawal_reason text,
      ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
  END IF;

  IF to_regclass('public.delegation_rules') IS NOT NULL THEN
    ALTER TABLE public.delegation_rules
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS request_types text[] DEFAULT '{}'::text[],
      ADD COLUMN IF NOT EXISTS reason text,
      ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
      ADD COLUMN IF NOT EXISTS revoked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;

  IF to_regclass('public.payroll_runs') IS NOT NULL THEN
    ALTER TABLE public.payroll_runs
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'SAR',
      ADD COLUMN IF NOT EXISTS calculation_basis text NOT NULL DEFAULT 'fixed_30_days',
      ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'not_processed',
      ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS approved_at timestamptz,
      ADD COLUMN IF NOT EXISTS locked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS locked_at timestamptz,
      ADD COLUMN IF NOT EXISTS reopened_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS reopened_at timestamptz,
      ADD COLUMN IF NOT EXISTS reopen_reason text,
      ADD COLUMN IF NOT EXISTS blocking_exceptions_count integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS warnings_count integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
  END IF;

  IF to_regclass('public.loans') IS NOT NULL THEN
    ALTER TABLE public.loans
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS request_id uuid REFERENCES public.requests(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS reason text,
      ADD COLUMN IF NOT EXISTS approved_amount numeric(12,2),
      ADD COLUMN IF NOT EXISTS disbursement_status text DEFAULT 'pending',
      ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
  END IF;

  IF to_regclass('public.settlements') IS NOT NULL THEN
    ALTER TABLE public.settlements
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS separation_type text DEFAULT 'contract_expiration',
      ADD COLUMN IF NOT EXISTS service_days integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS total_service_years_decimal numeric(8,4) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS resignation_multiplier numeric(5,4) NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS leave_balance_payout_days numeric(8,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS pending_salary_amount numeric(12,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS loan_deduction_amount numeric(12,2) NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS notice_period_served boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS asset_clearance_complete boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS calculation_snapshot jsonb DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS notes text,
      ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'not_ready',
      ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
  END IF;

  IF to_regclass('public.hardware_assets') IS NOT NULL THEN
    ALTER TABLE public.hardware_assets
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS acquisition_date date,
      ADD COLUMN IF NOT EXISTS purchase_value numeric(14,2),
      ADD COLUMN IF NOT EXISTS condition text NOT NULL DEFAULT 'good',
      ADD COLUMN IF NOT EXISTS location text,
      ADD COLUMN IF NOT EXISTS notes text,
      ADD COLUMN IF NOT EXISTS retired_at timestamptz,
      ADD COLUMN IF NOT EXISTS lifecycle_state text NOT NULL DEFAULT 'available',
      ADD COLUMN IF NOT EXISTS assigned_to_employee_name text;
  END IF;

  IF to_regclass('public.company_documents') IS NOT NULL THEN
    ALTER TABLE public.company_documents
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS doc_state text NOT NULL DEFAULT 'draft',
      ADD COLUMN IF NOT EXISTS effective_date date,
      ADD COLUMN IF NOT EXISTS description_ar text,
      ADD COLUMN IF NOT EXISTS file_id text,
      ADD COLUMN IF NOT EXISTS file_size text,
      ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS approved_at timestamptz,
      ADD COLUMN IF NOT EXISTS superseded_by uuid REFERENCES public.company_documents(id) ON DELETE SET NULL;
  END IF;

  IF to_regclass('public.shifts') IS NOT NULL THEN
    ALTER TABLE public.shifts
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. CORE OPERATIONAL TABLES (15 REQUIRED + SUPPORTING TABLES) & STRICT RLS
-- ----------------------------------------------------------------------------

-- 3.1 public.cost_centers
CREATE TABLE IF NOT EXISTS public.cost_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  manager_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  annual_budget numeric(16,2) NOT NULL DEFAULT 0 CHECK (annual_budget >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cost_centers DROP CONSTRAINT IF EXISTS cost_centers_status_check;
ALTER TABLE public.cost_centers ADD CONSTRAINT cost_centers_status_check
  CHECK (status IN ('active', 'inactive', 'archived'));

CREATE INDEX IF NOT EXISTS idx_cost_centers_company_id ON public.cost_centers (company_id, status);

ALTER TABLE public.departments
  ADD COLUMN IF NOT EXISTS cost_center_id uuid REFERENCES public.cost_centers(id) ON DELETE SET NULL;

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS cost_center_id uuid REFERENCES public.cost_centers(id) ON DELETE SET NULL;

ALTER TABLE public.cost_centers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cost_centers FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cost_centers TO authenticated;
GRANT ALL ON public.cost_centers TO service_role;

DROP POLICY IF EXISTS cost_centers_select ON public.cost_centers;
CREATE POLICY cost_centers_select ON public.cost_centers
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.can_access_core_company(company_id)
  );

DROP POLICY IF EXISTS cost_centers_manage ON public.cost_centers;
CREATE POLICY cost_centers_manage ON public.cost_centers
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(company_id))
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(company_id))
  );

-- 3.2 public.job_positions
CREATE TABLE IF NOT EXISTS public.job_positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  subsidiary_id uuid REFERENCES public.subsidiaries(id) ON DELETE SET NULL,
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  cost_center_id uuid REFERENCES public.cost_centers(id) ON DELETE SET NULL,
  reports_to_position_id uuid REFERENCES public.job_positions(id) ON DELETE SET NULL,
  code text NOT NULL UNIQUE,
  title_ar text NOT NULL,
  title_en text NOT NULL,
  grade text,
  employment_type text NOT NULL DEFAULT 'full_time',
  planned_headcount integer NOT NULL DEFAULT 1 CHECK (planned_headcount >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.job_positions DROP CONSTRAINT IF EXISTS job_positions_status_check;
ALTER TABLE public.job_positions ADD CONSTRAINT job_positions_status_check
  CHECK (status IN ('active', 'inactive', 'archived'));

CREATE INDEX IF NOT EXISTS idx_job_positions_company_dept ON public.job_positions (company_id, department_id, status);

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS job_position_id uuid REFERENCES public.job_positions(id) ON DELETE SET NULL;

ALTER TABLE public.job_positions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.job_positions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.job_positions TO authenticated;
GRANT ALL ON public.job_positions TO service_role;

DROP POLICY IF EXISTS job_positions_select ON public.job_positions;
CREATE POLICY job_positions_select ON public.job_positions
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.can_access_core_company(company_id)
  );

DROP POLICY IF EXISTS job_positions_manage ON public.job_positions;
CREATE POLICY job_positions_manage ON public.job_positions
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(company_id))
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(company_id))
  );

-- 3.3 public.employee_profile_change_requests
CREATE TABLE IF NOT EXISTS public.employee_profile_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  request_number text NOT NULL,
  field_name text NOT NULL,
  field_label_ar text NOT NULL,
  field_label_en text NOT NULL,
  old_value text,
  requested_value text NOT NULL,
  reason text NOT NULL,
  attachment_file_id uuid,
  attachment_name text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_pcr_request_number_company UNIQUE (company_id, request_number)
);

CREATE INDEX IF NOT EXISTS idx_pcr_company_emp ON public.employee_profile_change_requests (company_id, employee_id);
CREATE INDEX IF NOT EXISTS idx_pcr_status ON public.employee_profile_change_requests (company_id, status);

ALTER TABLE public.employee_profile_change_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_profile_change_requests FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.employee_profile_change_requests TO authenticated;
GRANT ALL ON public.employee_profile_change_requests TO service_role;

DROP POLICY IF EXISTS pcr_select_policy ON public.employee_profile_change_requests;
CREATE POLICY pcr_select_policy ON public.employee_profile_change_requests
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.current_user_is_hr()
        OR employee_id = private_sec.resolve_my_employee_id(company_id)
        OR EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = employee_profile_change_requests.employee_id
            AND e.manager_id = private_sec.resolve_my_employee_id(company_id)
        )
      )
    )
  );

DROP POLICY IF EXISTS pcr_insert_policy ON public.employee_profile_change_requests;
CREATE POLICY pcr_insert_policy ON public.employee_profile_change_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    public.can_access_core_company(company_id)
    AND employee_id = private_sec.resolve_my_employee_id(company_id)
    AND status = 'pending'
    AND reviewed_by IS NULL
  );

DROP POLICY IF EXISTS pcr_update_policy ON public.employee_profile_change_requests;
CREATE POLICY pcr_update_policy ON public.employee_profile_change_requests
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.current_user_is_hr()
        OR EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = employee_profile_change_requests.employee_id
            AND e.manager_id = private_sec.resolve_my_employee_id(company_id)
        )
      )
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.current_user_is_hr()
        OR EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = employee_profile_change_requests.employee_id
            AND e.manager_id = private_sec.resolve_my_employee_id(company_id)
        )
      )
    )
  );

-- 3.4 public.attendance_periods
CREATE TABLE IF NOT EXISTS public.attendance_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  period_year integer NOT NULL CHECK (period_year BETWEEN 2000 AND 2100),
  period_month integer NOT NULL CHECK (period_month BETWEEN 1 AND 12),
  from_date date NOT NULL,
  to_date date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closing', 'closed', 'reopened', 'exported_to_payroll')),
  version integer NOT NULL DEFAULT 1,
  closed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  closed_at timestamptz,
  reopened_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reopened_at timestamptz,
  reopen_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_attendance_periods_company_month UNIQUE (company_id, period_year, period_month)
);

ALTER TABLE public.attendance_periods
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_attendance_periods_company_dates
  ON public.attendance_periods (company_id, from_date, to_date);

ALTER TABLE public.attendance_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.attendance_periods FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.attendance_periods TO authenticated;
GRANT ALL ON public.attendance_periods TO service_role;

DROP POLICY IF EXISTS attendance_periods_select ON public.attendance_periods;
CREATE POLICY attendance_periods_select ON public.attendance_periods
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.can_access_core_company(company_id)
  );

DROP POLICY IF EXISTS attendance_periods_manage ON public.attendance_periods;
CREATE POLICY attendance_periods_manage ON public.attendance_periods
  FOR ALL TO authenticated
  USING (private_sec.can_manage_attendance_company(company_id))
  WITH CHECK (private_sec.can_manage_attendance_company(company_id));

-- 3.5 public.attendance_exceptions
CREATE TABLE IF NOT EXISTS public.attendance_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  work_date date NOT NULL,
  exception_type text NOT NULL CHECK (exception_type IN (
    'late_arrival',
    'early_departure',
    'missing_in',
    'missing_out',
    'unexcused_absence',
    'geofence_breach',
    'overtime_without_approval',
    'excessive_break'
  )),
  severity text NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'violation')),
  minutes integer NOT NULL DEFAULT 0,
  description text,
  resolved boolean NOT NULL DEFAULT false,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attendance_exceptions_company_date
  ON public.attendance_exceptions (company_id, work_date, resolved);
CREATE INDEX IF NOT EXISTS idx_attendance_exceptions_emp_date
  ON public.attendance_exceptions (employee_id, work_date);

ALTER TABLE public.attendance_exceptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.attendance_exceptions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.attendance_exceptions TO authenticated;
GRANT ALL ON public.attendance_exceptions TO service_role;

DROP POLICY IF EXISTS attendance_exceptions_select ON public.attendance_exceptions;
CREATE POLICY attendance_exceptions_select ON public.attendance_exceptions
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.can_manage_attendance_company(company_id)
        OR employee_id = private_sec.resolve_my_employee_id(company_id)
        OR EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = attendance_exceptions.employee_id
            AND e.manager_id = private_sec.resolve_my_employee_id(company_id)
        )
      )
    )
  );

DROP POLICY IF EXISTS attendance_exceptions_manage ON public.attendance_exceptions;
CREATE POLICY attendance_exceptions_manage ON public.attendance_exceptions
  FOR ALL TO authenticated
  USING (
    private_sec.can_manage_attendance_company(company_id)
    OR (
      public.can_access_core_company(company_id)
      AND EXISTS (
        SELECT 1 FROM public.employees e
        WHERE e.id = attendance_exceptions.employee_id
          AND e.manager_id = private_sec.resolve_my_employee_id(company_id)
      )
    )
  )
  WITH CHECK (
    private_sec.can_manage_attendance_company(company_id)
    OR (
      public.can_access_core_company(company_id)
      AND EXISTS (
        SELECT 1 FROM public.employees e
        WHERE e.id = attendance_exceptions.employee_id
          AND e.manager_id = private_sec.resolve_my_employee_id(company_id)
      )
    )
  );

-- 3.6 public.roster_periods
CREATE TABLE IF NOT EXISTS public.roster_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  period_start date NOT NULL,
  period_end date NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'validation_failed', 'ready', 'published', 'superseded', 'locked', 'archived')),
  version integer NOT NULL DEFAULT 1,
  timezone text NOT NULL DEFAULT 'Asia/Riyadh',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at timestamptz,
  locked_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_roster_period_dates CHECK (period_end >= period_start),
  CONSTRAINT uq_roster_period_company_range UNIQUE (company_id, period_start, period_end, version)
);

ALTER TABLE public.roster_periods DROP CONSTRAINT IF EXISTS roster_periods_status_check;
ALTER TABLE public.roster_periods ADD CONSTRAINT roster_periods_status_check
  CHECK (status IN ('draft', 'validation_failed', 'ready', 'published', 'superseded', 'locked', 'archived'));

CREATE INDEX IF NOT EXISTS idx_roster_periods_company_dates
  ON public.roster_periods (company_id, period_start, period_end);

ALTER TABLE public.roster_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.roster_periods FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.roster_periods TO authenticated;
GRANT ALL ON public.roster_periods TO service_role;

DROP POLICY IF EXISTS roster_periods_select ON public.roster_periods;
CREATE POLICY roster_periods_select ON public.roster_periods
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.can_access_core_company(company_id)
  );

DROP POLICY IF EXISTS roster_periods_manage ON public.roster_periods;
CREATE POLICY roster_periods_manage ON public.roster_periods
  FOR ALL TO authenticated
  USING (private_sec.can_manage_attendance_company(company_id))
  WITH CHECK (private_sec.can_manage_attendance_company(company_id));

-- 3.7 public.roster_assignments & public.schedule_assignments alignment
CREATE TABLE IF NOT EXISTS public.schedule_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  roster_period_id uuid REFERENCES public.roster_periods(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  work_date date NOT NULL,
  shift_id uuid REFERENCES public.shifts(id) ON DELETE SET NULL,
  roster_version integer NOT NULL DEFAULT 1,
  shift_version integer NOT NULL DEFAULT 1,
  shift_name_ar text,
  shift_color text,
  is_rest_day boolean NOT NULL DEFAULT false,
  work_location_id uuid REFERENCES public.work_locations(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft',
  source text NOT NULL DEFAULT 'manual',
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.schedule_assignments
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS roster_period_id uuid REFERENCES public.roster_periods(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS roster_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS shift_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS shift_name_ar text,
  ADD COLUMN IF NOT EXISTS shift_color text,
  ADD COLUMN IF NOT EXISTS is_rest_day boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS work_location_id uuid REFERENCES public.work_locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS uq_schedule_assignments_period_emp_date
  ON public.schedule_assignments (roster_period_id, employee_id, work_date)
  WHERE roster_period_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_schedule_assignments_emp_date
  ON public.schedule_assignments (employee_id, work_date);

ALTER TABLE public.schedule_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schedule_assignments FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.schedule_assignments TO authenticated;
GRANT ALL ON public.schedule_assignments TO service_role;

DROP POLICY IF EXISTS schedule_assignments_select_scoped ON public.schedule_assignments;
CREATE POLICY schedule_assignments_select_scoped ON public.schedule_assignments
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.can_manage_attendance_company(company_id)
        OR employee_id = private_sec.resolve_my_employee_id(company_id)
        OR EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = schedule_assignments.employee_id
            AND e.manager_id = private_sec.resolve_my_employee_id(company_id)
        )
      )
    )
  );

DROP POLICY IF EXISTS schedule_assignments_manage_scoped ON public.schedule_assignments;
CREATE POLICY schedule_assignments_manage_scoped ON public.schedule_assignments
  FOR ALL TO authenticated
  USING (private_sec.can_manage_attendance_company(company_id))
  WITH CHECK (private_sec.can_manage_attendance_company(company_id));

CREATE TABLE IF NOT EXISTS public.roster_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  roster_period_id uuid NOT NULL REFERENCES public.roster_periods(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  work_date date NOT NULL,
  shift_id uuid REFERENCES public.shifts(id) ON DELETE SET NULL,
  roster_version integer NOT NULL DEFAULT 1,
  shift_version integer NOT NULL DEFAULT 1,
  shift_name_ar text,
  shift_color text,
  is_rest_day boolean NOT NULL DEFAULT false,
  work_location_id uuid REFERENCES public.work_locations(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived', 'cancelled')),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'template', 'rotation', 'swap', 'copy')),
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_roster_assignments_period_emp_date UNIQUE (roster_period_id, employee_id, work_date)
);

CREATE INDEX IF NOT EXISTS idx_roster_assignments_company_date
  ON public.roster_assignments (company_id, work_date);
CREATE INDEX IF NOT EXISTS idx_roster_assignments_emp_date
  ON public.roster_assignments (employee_id, work_date);

ALTER TABLE public.roster_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.roster_assignments FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.roster_assignments TO authenticated;
GRANT ALL ON public.roster_assignments TO service_role;

DROP POLICY IF EXISTS roster_assignments_select ON public.roster_assignments;
CREATE POLICY roster_assignments_select ON public.roster_assignments
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.can_manage_attendance_company(company_id)
        OR employee_id = private_sec.resolve_my_employee_id(company_id)
        OR EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = roster_assignments.employee_id
            AND e.manager_id = private_sec.resolve_my_employee_id(company_id)
        )
      )
    )
  );

DROP POLICY IF EXISTS roster_assignments_manage ON public.roster_assignments;
CREATE POLICY roster_assignments_manage ON public.roster_assignments
  FOR ALL TO authenticated
  USING (private_sec.can_manage_attendance_company(company_id))
  WITH CHECK (private_sec.can_manage_attendance_company(company_id));

-- 3.8 public.shift_swap_requests
CREATE TABLE IF NOT EXISTS public.shift_swap_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  requester_employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  target_employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  requester_assignment_id uuid NOT NULL REFERENCES public.schedule_assignments(id) ON DELETE CASCADE,
  target_assignment_id uuid NOT NULL REFERENCES public.schedule_assignments(id) ON DELETE CASCADE,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending_approval' CHECK (status IN (
    'draft', 'submitted', 'pending_approval', 'approved', 'rejected', 'cancelled'
  )),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_notes text,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.shift_swap_requests
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rejection_reason text;

CREATE INDEX IF NOT EXISTS idx_shift_swap_requests_company_status
  ON public.shift_swap_requests (company_id, status);

ALTER TABLE public.shift_swap_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shift_swap_requests FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.shift_swap_requests TO authenticated;
GRANT ALL ON public.shift_swap_requests TO service_role;

DROP POLICY IF EXISTS shift_swap_requests_select ON public.shift_swap_requests;
CREATE POLICY shift_swap_requests_select ON public.shift_swap_requests
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.can_manage_attendance_company(company_id)
        OR requester_employee_id = private_sec.resolve_my_employee_id(company_id)
        OR target_employee_id = private_sec.resolve_my_employee_id(company_id)
        OR EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id IN (shift_swap_requests.requester_employee_id, shift_swap_requests.target_employee_id)
            AND e.manager_id = private_sec.resolve_my_employee_id(company_id)
        )
      )
    )
  );

DROP POLICY IF EXISTS shift_swap_requests_insert ON public.shift_swap_requests;
CREATE POLICY shift_swap_requests_insert ON public.shift_swap_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    public.can_access_core_company(company_id)
    AND status IN ('draft', 'pending_approval')
    AND reviewed_by IS NULL
    AND (
      requester_employee_id = private_sec.resolve_my_employee_id(company_id)
      OR private_sec.can_manage_attendance_company(company_id)
    )
  );

DROP POLICY IF EXISTS shift_swap_requests_update ON public.shift_swap_requests;
CREATE POLICY shift_swap_requests_update ON public.shift_swap_requests
  FOR UPDATE TO authenticated
  USING (
    public.can_access_core_company(company_id)
    AND requester_employee_id = private_sec.resolve_my_employee_id(company_id)
    AND status IN ('draft', 'submitted', 'pending_approval')
  )
  WITH CHECK (
    public.can_access_core_company(company_id)
    AND requester_employee_id = private_sec.resolve_my_employee_id(company_id)
    AND status = 'cancelled'
    AND reviewed_by IS NULL
  );

-- 3.9 public.roster_templates
CREATE TABLE IF NOT EXISTS public.roster_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  template_type text NOT NULL DEFAULT 'weekly' CHECK (template_type IN ('weekly', 'cyclical', 'custom')),
  cycle_days integer NOT NULL DEFAULT 7 CHECK (cycle_days > 0),
  pattern jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.roster_templates
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_roster_templates_company ON public.roster_templates (company_id, is_active);

ALTER TABLE public.roster_templates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.roster_templates FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.roster_templates TO authenticated;
GRANT ALL ON public.roster_templates TO service_role;

DROP POLICY IF EXISTS roster_templates_select ON public.roster_templates;
CREATE POLICY roster_templates_select ON public.roster_templates
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.can_access_core_company(company_id)
  );

DROP POLICY IF EXISTS roster_templates_manage ON public.roster_templates;
CREATE POLICY roster_templates_manage ON public.roster_templates
  FOR ALL TO authenticated
  USING (private_sec.can_manage_attendance_company(company_id))
  WITH CHECK (private_sec.can_manage_attendance_company(company_id));

-- 3.10 public.rotation_patterns
CREATE TABLE IF NOT EXISTS public.rotation_patterns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  cycle_days integer NOT NULL DEFAULT 7 CHECK (cycle_days > 0),
  pattern jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rotation_patterns
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_rotation_patterns_company ON public.rotation_patterns (company_id, is_active);

ALTER TABLE public.rotation_patterns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rotation_patterns FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rotation_patterns TO authenticated;
GRANT ALL ON public.rotation_patterns TO service_role;

DROP POLICY IF EXISTS rotation_patterns_select ON public.rotation_patterns;
CREATE POLICY rotation_patterns_select ON public.rotation_patterns
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.can_access_core_company(company_id)
  );

DROP POLICY IF EXISTS rotation_patterns_manage ON public.rotation_patterns;
CREATE POLICY rotation_patterns_manage ON public.rotation_patterns
  FOR ALL TO authenticated
  USING (private_sec.can_manage_attendance_company(company_id))
  WITH CHECK (private_sec.can_manage_attendance_company(company_id));

-- 3.11 public.company_payroll_configs
CREATE TABLE IF NOT EXISTS public.company_payroll_configs (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  currency text NOT NULL DEFAULT 'SAR',
  timezone text NOT NULL DEFAULT 'Asia/Riyadh',
  pay_frequency text NOT NULL DEFAULT 'monthly' CHECK (pay_frequency IN ('monthly', 'bi_weekly', 'weekly')),
  payroll_cutoff_day integer NOT NULL DEFAULT 25 CHECK (payroll_cutoff_day BETWEEN 1 AND 31),
  payday integer NOT NULL DEFAULT 28 CHECK (payday BETWEEN 1 AND 31),
  calculation_basis text NOT NULL DEFAULT 'fixed_30_days' CHECK (calculation_basis IN ('fixed_30_days', 'calendar_days', 'working_days')),
  working_days_per_month integer NOT NULL DEFAULT 22 CHECK (working_days_per_month BETWEEN 15 AND 31),
  rounding_rule text NOT NULL DEFAULT 'round_2' CHECK (rounding_rule IN ('round_2', 'round_0', 'ceil_2', 'floor_2')),
  proration_policy text NOT NULL DEFAULT 'fixed_30' CHECK (proration_policy IN ('fixed_30', 'calendar_days', 'working_days')),
  overtime_treatment text NOT NULL DEFAULT 'statutory_article_107' CHECK (overtime_treatment IN ('statutory_article_107', 'basic_only', 'gross_based', 'fixed_multiplier')),
  overtime_custom_multiplier numeric(5,2) DEFAULT 1.5,
  unpaid_leave_treatment text NOT NULL DEFAULT 'fixed_30_basis' CHECK (unpaid_leave_treatment IN ('fixed_30_basis', 'calendar_day_basis', 'working_day_basis')),
  statutory_regime text NOT NULL DEFAULT 'saudi_gosi' CHECK (statutory_regime IN ('saudi_gosi', 'egypt_social_insurance', 'generic_statutory', 'none')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.company_payroll_configs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_payroll_configs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.company_payroll_configs TO authenticated;
GRANT ALL ON public.company_payroll_configs TO service_role;

DROP POLICY IF EXISTS company_payroll_configs_select ON public.company_payroll_configs;
CREATE POLICY company_payroll_configs_select ON public.company_payroll_configs
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.can_access_core_company(company_id)
  );

DROP POLICY IF EXISTS company_payroll_configs_manage ON public.company_payroll_configs;
CREATE POLICY company_payroll_configs_manage ON public.company_payroll_configs
  FOR ALL TO authenticated
  USING (private_sec.can_manage_payroll_ops(company_id))
  WITH CHECK (private_sec.can_manage_payroll_ops(company_id));

-- 3.12 public.payroll_run_employees
CREATE TABLE IF NOT EXISTS public.payroll_run_employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_run_id uuid NOT NULL REFERENCES public.payroll_runs(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_no text NOT NULL DEFAULT '',
  employee_name_ar text NOT NULL DEFAULT '',
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  department_name_ar text,
  subsidiary_id uuid REFERENCES public.subsidiaries(id) ON DELETE SET NULL,
  work_location_id uuid REFERENCES public.work_locations(id) ON DELETE SET NULL,
  nationality text NOT NULL DEFAULT 'Saudi',
  is_saudi boolean NOT NULL DEFAULT true,
  bank_name text,
  iban text,
  hire_date date,
  termination_date date,
  eligible_days integer NOT NULL DEFAULT 30,
  days_in_period integer NOT NULL DEFAULT 30,
  basic_salary numeric(12,2) NOT NULL DEFAULT 0,
  housing_allowance numeric(12,2) NOT NULL DEFAULT 0,
  transport_allowance numeric(12,2) NOT NULL DEFAULT 0,
  other_allowances numeric(12,2) NOT NULL DEFAULT 0,
  overtime_hours numeric(8,2) NOT NULL DEFAULT 0,
  overtime_amount numeric(12,2) NOT NULL DEFAULT 0,
  bonus_amount numeric(12,2) NOT NULL DEFAULT 0,
  unpaid_leave_days integer NOT NULL DEFAULT 0,
  unpaid_leave_deduction numeric(12,2) NOT NULL DEFAULT 0,
  absence_days integer NOT NULL DEFAULT 0,
  absence_deduction numeric(12,2) NOT NULL DEFAULT 0,
  loan_installment numeric(12,2) NOT NULL DEFAULT 0,
  statutory_employee numeric(12,2) NOT NULL DEFAULT 0,
  statutory_employer numeric(12,2) NOT NULL DEFAULT 0,
  other_deductions numeric(12,2) NOT NULL DEFAULT 0,
  gross_salary numeric(12,2) NOT NULL DEFAULT 0,
  total_deductions numeric(12,2) NOT NULL DEFAULT 0,
  net_salary numeric(12,2) NOT NULL DEFAULT 0,
  has_blocking_exception boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'calculated' CHECK (status IN ('calculated', 'under_review', 'approved', 'locked', 'excluded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_run_employee UNIQUE (payroll_run_id, employee_id)
);

CREATE INDEX IF NOT EXISTS idx_run_emp_lookup ON public.payroll_run_employees (payroll_run_id, employee_id, status);
CREATE INDEX IF NOT EXISTS idx_run_emp_company ON public.payroll_run_employees (company_id, payroll_run_id);

ALTER TABLE public.payroll_run_employees ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payroll_run_employees FROM PUBLIC, anon;
GRANT SELECT ON public.payroll_run_employees TO authenticated;
GRANT ALL ON public.payroll_run_employees TO service_role;

DROP POLICY IF EXISTS payroll_run_employees_select ON public.payroll_run_employees;
CREATE POLICY payroll_run_employees_select ON public.payroll_run_employees
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR private_sec.can_manage_payroll_ops(company_id)
    OR (
      public.can_access_core_company(company_id)
      AND employee_id = private_sec.resolve_my_employee_id(company_id)
    )
  );

-- 3.13 public.loan_installments
CREATE TABLE IF NOT EXISTS public.loan_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id uuid NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  installment_number integer NOT NULL,
  due_payroll_period text NOT NULL,
  due_date date NOT NULL,
  principal_amount numeric(12,2) NOT NULL CHECK (principal_amount >= 0),
  deducted_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (deducted_amount >= 0),
  remaining_balance numeric(12,2) NOT NULL CHECK (remaining_balance >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'deducted', 'waived', 'early_settled')),
  payroll_run_id uuid REFERENCES public.payroll_runs(id) ON DELETE SET NULL,
  recovered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_loan_installment_number UNIQUE (loan_id, installment_number)
);

CREATE INDEX IF NOT EXISTS idx_loan_installments_company_emp ON public.loan_installments (company_id, employee_id, status);

ALTER TABLE public.loan_installments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.loan_installments FROM PUBLIC, anon;
GRANT SELECT ON public.loan_installments TO authenticated;
GRANT ALL ON public.loan_installments TO service_role;

DROP POLICY IF EXISTS loan_installments_select_policy ON public.loan_installments;
CREATE POLICY loan_installments_select_policy ON public.loan_installments
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR private_sec.can_manage_payroll_ops(company_id)
    OR (
      public.can_access_core_company(company_id)
      AND employee_id = private_sec.resolve_my_employee_id(company_id)
    )
  );

-- 3.14 public.employee_separations
CREATE TABLE IF NOT EXISTS public.employee_separations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  separation_type text NOT NULL CHECK (separation_type IN ('resignation', 'contract_expiration', 'termination', 'retirement', 'other')),
  initiated_by text NOT NULL DEFAULT 'employee' CHECK (initiated_by IN ('employee', 'hr')),
  request_id uuid REFERENCES public.requests(id) ON DELETE SET NULL,
  requested_date date NOT NULL DEFAULT CURRENT_DATE,
  last_working_day date NOT NULL,
  reason text NOT NULL,
  notice_period_days integer NOT NULL DEFAULT 30,
  notice_period_served boolean NOT NULL DEFAULT true,
  workflow_status text NOT NULL DEFAULT 'pending' CHECK (workflow_status IN ('draft', 'pending', 'approved', 'rejected', 'withdrawn')),
  clearance_status text NOT NULL DEFAULT 'pending' CHECK (clearance_status IN ('pending', 'in_progress', 'completed', 'blocked')),
  settlement_status text NOT NULL DEFAULT 'not_calculated' CHECK (settlement_status IN ('not_calculated', 'calculated', 'approved', 'paid')),
  settlement_id uuid REFERENCES public.settlements(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_clearance', 'settlement_ready', 'finalized', 'cancelled')),
  finalized_at timestamptz,
  finalized_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  rehire_eligible boolean NOT NULL DEFAULT true,
  rehire_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_separations_company_emp ON public.employee_separations (company_id, employee_id, status);

ALTER TABLE public.settlements
  ADD COLUMN IF NOT EXISTS separation_id uuid REFERENCES public.employee_separations(id) ON DELETE SET NULL;

ALTER TABLE public.employee_separations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_separations FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.employee_separations TO authenticated;
GRANT ALL ON public.employee_separations TO service_role;

DROP POLICY IF EXISTS employee_separations_select_policy ON public.employee_separations;
CREATE POLICY employee_separations_select_policy ON public.employee_separations
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR private_sec.can_manage_payroll_ops(company_id)
    OR (
      public.can_access_core_company(company_id)
      AND employee_id = private_sec.resolve_my_employee_id(company_id)
    )
  );

DROP POLICY IF EXISTS employee_separations_manage_policy ON public.employee_separations;
CREATE POLICY employee_separations_manage_policy ON public.employee_separations
  FOR ALL TO authenticated
  USING (private_sec.can_manage_payroll_ops(company_id))
  WITH CHECK (private_sec.can_manage_payroll_ops(company_id));

-- 3.15 public.clearance_items
CREATE TABLE IF NOT EXISTS public.clearance_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  separation_id uuid NOT NULL REFERENCES public.employee_separations(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('hr', 'manager_handover', 'assets_return', 'documents', 'finance', 'loans', 'it_access')),
  item_key text NOT NULL,
  title_ar text NOT NULL,
  assigned_role text NOT NULL DEFAULT 'hr_manager',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'cleared', 'waived', 'blocked')),
  asset_id uuid REFERENCES public.hardware_assets(id) ON DELETE SET NULL,
  loan_id uuid REFERENCES public.loans(id) ON DELETE SET NULL,
  completed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  completed_at timestamptz,
  notes text,
  evidence_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clearance_items_separation ON public.clearance_items (separation_id, status);
CREATE INDEX IF NOT EXISTS idx_clearance_items_company_emp ON public.clearance_items (company_id, employee_id);

ALTER TABLE public.clearance_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.clearance_items FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.clearance_items TO authenticated;
GRANT ALL ON public.clearance_items TO service_role;

DROP POLICY IF EXISTS clearance_items_select_policy ON public.clearance_items;
CREATE POLICY clearance_items_select_policy ON public.clearance_items
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR private_sec.can_manage_payroll_ops(company_id)
    OR (
      public.can_access_core_company(company_id)
      AND employee_id = private_sec.resolve_my_employee_id(company_id)
    )
  );

DROP POLICY IF EXISTS clearance_items_manage_policy ON public.clearance_items;
CREATE POLICY clearance_items_manage_policy ON public.clearance_items
  FOR ALL TO authenticated
  USING (private_sec.can_manage_payroll_ops(company_id))
  WITH CHECK (private_sec.can_manage_payroll_ops(company_id));

-- ----------------------------------------------------------------------------
-- 4. SUPPORTING OPERATIONAL TABLES FOR RPC INTEGRITY (ALL WITH STRICT RLS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organization_change_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  change_type text NOT NULL,
  before_data jsonb,
  after_data jsonb,
  change_reason text,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.organization_change_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_change_history FROM PUBLIC, anon;
GRANT SELECT ON public.organization_change_history TO authenticated;
GRANT ALL ON public.organization_change_history TO service_role;

DROP POLICY IF EXISTS org_change_history_read ON public.organization_change_history;
CREATE POLICY org_change_history_read ON public.organization_change_history
  FOR SELECT TO authenticated
  USING (private_sec.hr_can_access_company(company_id));

CREATE TABLE IF NOT EXISTS public.attendance_payroll_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  period_id uuid NOT NULL REFERENCES public.attendance_periods(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  total_expected_days integer NOT NULL DEFAULT 0,
  total_present_days integer NOT NULL DEFAULT 0,
  total_absent_days integer NOT NULL DEFAULT 0,
  total_rest_days integer NOT NULL DEFAULT 0,
  total_leave_days integer NOT NULL DEFAULT 0,
  total_late_minutes integer NOT NULL DEFAULT 0,
  total_early_departure_minutes integer NOT NULL DEFAULT 0,
  total_worked_hours numeric(7,2) NOT NULL DEFAULT 0,
  regular_overtime_hours numeric(7,2) NOT NULL DEFAULT 0,
  holiday_overtime_hours numeric(7,2) NOT NULL DEFAULT 0,
  unexcused_absence_days integer NOT NULL DEFAULT 0,
  violations_count integer NOT NULL DEFAULT 0,
  snapshot_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_attendance_payroll_snapshots_ver UNIQUE (period_id, employee_id, version)
);

ALTER TABLE public.attendance_payroll_snapshots
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

ALTER TABLE public.attendance_payroll_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.attendance_payroll_snapshots FROM PUBLIC, anon;
GRANT SELECT ON public.attendance_payroll_snapshots TO authenticated;
GRANT ALL ON public.attendance_payroll_snapshots TO service_role;

DROP POLICY IF EXISTS attendance_payroll_snapshots_select ON public.attendance_payroll_snapshots;
CREATE POLICY attendance_payroll_snapshots_select ON public.attendance_payroll_snapshots
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR private_sec.can_manage_attendance_company(company_id)
    OR private_sec.can_manage_payroll_ops(company_id)
    OR (
      public.can_access_core_company(company_id)
      AND employee_id = private_sec.resolve_my_employee_id(company_id)
    )
  );

CREATE TABLE IF NOT EXISTS public.roster_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  roster_period_id uuid REFERENCES public.roster_periods(id) ON DELETE CASCADE,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.roster_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.roster_audit_logs FROM PUBLIC, anon;
GRANT SELECT ON public.roster_audit_logs TO authenticated;
GRANT ALL ON public.roster_audit_logs TO service_role;

DROP POLICY IF EXISTS roster_audit_logs_select ON public.roster_audit_logs;
CREATE POLICY roster_audit_logs_select ON public.roster_audit_logs
  FOR SELECT TO authenticated
  USING (private_sec.can_manage_attendance_company(company_id));

CREATE TABLE IF NOT EXISTS public.company_request_number_counters (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  current_val integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.company_request_number_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_request_number_counters FROM PUBLIC, anon;
GRANT SELECT ON public.company_request_number_counters TO authenticated;
GRANT ALL ON public.company_request_number_counters TO service_role;

DROP POLICY IF EXISTS company_request_counters_select ON public.company_request_number_counters;
CREATE POLICY company_request_counters_select ON public.company_request_number_counters
  FOR SELECT TO authenticated
  USING (private_sec.hr_can_access_company(company_id));

CREATE TABLE IF NOT EXISTS public.approval_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.requests(id) ON DELETE CASCADE,
  step_order integer NOT NULL,
  approver_role text,
  approver_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approver_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  resolver_type text NOT NULL DEFAULT 'role',
  resolver_value text,
  delegation_rule_id uuid REFERENCES public.delegation_rules(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending',
  acted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  acted_at timestamptz,
  note text,
  internal_note text,
  due_at timestamptz,
  is_overdue boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.approval_steps
  ADD COLUMN IF NOT EXISTS approver_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resolver_type text NOT NULL DEFAULT 'role',
  ADD COLUMN IF NOT EXISTS resolver_value text,
  ADD COLUMN IF NOT EXISTS delegation_rule_id uuid REFERENCES public.delegation_rules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS due_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_overdue boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS internal_note text;

CREATE INDEX IF NOT EXISTS idx_approval_steps_request_order ON public.approval_steps (request_id, step_order);

ALTER TABLE public.approval_steps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.approval_steps FROM PUBLIC, anon;
GRANT SELECT ON public.approval_steps TO authenticated;
GRANT ALL ON public.approval_steps TO service_role;

DROP POLICY IF EXISTS approval_steps_select_scoped ON public.approval_steps;
CREATE POLICY approval_steps_select_scoped ON public.approval_steps
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR EXISTS (
      SELECT 1
        FROM public.requests r
        LEFT JOIN public.employees e ON e.id = r.employee_id
       WHERE r.id = approval_steps.request_id
         AND public.can_access_core_company(COALESCE(r.company_id, e.company_id))
         AND (
           private_sec.current_user_is_hr()
           OR r.employee_id = private_sec.resolve_my_employee_id(COALESCE(r.company_id, e.company_id))
           OR approval_steps.approver_user_id = auth.uid()
           OR approval_steps.approver_employee_id = private_sec.resolve_my_employee_id(COALESCE(r.company_id, e.company_id))
         )
    )
  );

CREATE TABLE IF NOT EXISTS public.request_timeline (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.requests(id) ON DELETE CASCADE,
  step_number integer NOT NULL DEFAULT 1,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name text,
  actor_role text,
  action text NOT NULL,
  note text,
  delegator_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  delegation_rule_id uuid REFERENCES public.delegation_rules(id) ON DELETE SET NULL,
  revision_number integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.request_timeline
  ADD COLUMN IF NOT EXISTS delegator_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS delegation_rule_id uuid REFERENCES public.delegation_rules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revision_number integer NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_request_timeline_request ON public.request_timeline (request_id, created_at);

ALTER TABLE public.request_timeline ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.request_timeline FROM PUBLIC, anon;
GRANT SELECT ON public.request_timeline TO authenticated;
GRANT ALL ON public.request_timeline TO service_role;

DROP POLICY IF EXISTS request_timeline_select_scoped ON public.request_timeline;
CREATE POLICY request_timeline_select_scoped ON public.request_timeline
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR EXISTS (
      SELECT 1
        FROM public.requests r
        LEFT JOIN public.employees e ON e.id = r.employee_id
       WHERE r.id = request_timeline.request_id
         AND public.can_access_core_company(COALESCE(r.company_id, e.company_id))
         AND (
           private_sec.current_user_is_hr()
           OR r.employee_id = private_sec.resolve_my_employee_id(COALESCE(r.company_id, e.company_id))
           OR r.created_by = auth.uid()
         )
    )
  );

CREATE TABLE IF NOT EXISTS public.payroll_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payroll_run_id uuid NOT NULL REFERENCES public.payroll_runs(id) ON DELETE CASCADE,
  employee_id uuid REFERENCES public.employees(id) ON DELETE CASCADE,
  exception_code text NOT NULL,
  severity text NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'blocking')),
  message_ar text NOT NULL,
  is_resolved boolean NOT NULL DEFAULT false,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payroll_exceptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payroll_exceptions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.payroll_exceptions TO authenticated;
GRANT ALL ON public.payroll_exceptions TO service_role;

DROP POLICY IF EXISTS payroll_exceptions_select ON public.payroll_exceptions;
CREATE POLICY payroll_exceptions_select ON public.payroll_exceptions
  FOR SELECT TO authenticated
  USING (private_sec.can_manage_payroll_ops(company_id));

DROP POLICY IF EXISTS payroll_exceptions_manage ON public.payroll_exceptions;
CREATE POLICY payroll_exceptions_manage ON public.payroll_exceptions
  FOR ALL TO authenticated
  USING (private_sec.can_manage_payroll_ops(company_id))
  WITH CHECK (private_sec.can_manage_payroll_ops(company_id));

CREATE TABLE IF NOT EXISTS public.payroll_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payroll_run_id uuid REFERENCES public.payroll_runs(id) ON DELETE SET NULL,
  action text NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payroll_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payroll_audit_logs FROM PUBLIC, anon;
GRANT SELECT ON public.payroll_audit_logs TO authenticated;
GRANT ALL ON public.payroll_audit_logs TO service_role;

DROP POLICY IF EXISTS payroll_audit_logs_select ON public.payroll_audit_logs;
CREATE POLICY payroll_audit_logs_select ON public.payroll_audit_logs
  FOR SELECT TO authenticated
  USING (private_sec.can_manage_payroll_ops(company_id));

CREATE TABLE IF NOT EXISTS public.official_document_references (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  doc_type text NOT NULL,
  employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  reference_number text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  issued_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS official_doc_refs_reference_unique
  ON public.official_document_references (company_id, reference_number);

ALTER TABLE public.official_document_references ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.official_document_references FROM PUBLIC, anon;
GRANT SELECT, INSERT ON public.official_document_references TO authenticated;
GRANT ALL ON public.official_document_references TO service_role;

DROP POLICY IF EXISTS official_doc_refs_company ON public.official_document_references;
CREATE POLICY official_doc_refs_company ON public.official_document_references
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.current_user_is_hr()
        OR employee_id = private_sec.resolve_my_employee_id(company_id)
      )
    )
  );

DROP POLICY IF EXISTS official_doc_refs_insert ON public.official_document_references;
CREATE POLICY official_doc_refs_insert ON public.official_document_references
  FOR INSERT TO authenticated
  WITH CHECK (private_sec.hr_can_access_company(company_id));

CREATE TABLE IF NOT EXISTS public.asset_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id uuid NOT NULL REFERENCES public.hardware_assets(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  returned_at timestamptz,
  condition_on_assign text DEFAULT 'good',
  condition_on_return text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.asset_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.asset_assignments FROM PUBLIC, anon;
GRANT SELECT ON public.asset_assignments TO authenticated;
GRANT ALL ON public.asset_assignments TO service_role;

DROP POLICY IF EXISTS asset_assignments_select ON public.asset_assignments;
CREATE POLICY asset_assignments_select ON public.asset_assignments
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR EXISTS (
      SELECT 1
        FROM public.employees e
       WHERE e.id = asset_assignments.employee_id
         AND public.can_access_core_company(e.company_id)
         AND (
           private_sec.current_user_is_hr()
           OR e.user_id = auth.uid()
         )
    )
  );

CREATE TABLE IF NOT EXISTS public.asset_custody_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id uuid NOT NULL REFERENCES public.hardware_assets(id) ON DELETE CASCADE,
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  action text NOT NULL,
  action_date date NOT NULL DEFAULT CURRENT_DATE,
  performed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.asset_custody_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.asset_custody_history FROM PUBLIC, anon;
GRANT SELECT ON public.asset_custody_history TO authenticated;
GRANT ALL ON public.asset_custody_history TO service_role;

DROP POLICY IF EXISTS asset_custody_history_read ON public.asset_custody_history;
CREATE POLICY asset_custody_history_read ON public.asset_custody_history
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.current_user_is_hr()
        OR employee_id = private_sec.resolve_my_employee_id(company_id)
      )
    )
  );

-- ============================================================================
-- 5. GROUP 1: OPERATIONAL, ORGANIZATION, LOANS & SETTLEMENT RPCs (8)
-- ============================================================================

-- 5.1 public.get_master_data_dependencies
CREATE OR REPLACE FUNCTION public.get_master_data_dependencies(
  p_entity_type text,
  p_entity_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_company_id uuid;
  v_emp_count integer := 0;
  v_child_dept_count integer := 0;
  v_pos_count integer := 0;
  v_loc_count integer := 0;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: المستخدم غير مسجل دخول' USING ERRCODE = '42501';
  END IF;

  IF p_entity_id IS NULL THEN
    RAISE EXCEPTION 'المعرف غير صالح أو مفقود' USING ERRCODE = '22023';
  END IF;

  IF p_entity_type = 'department' THEN
    SELECT company_id INTO v_company_id FROM public.departments WHERE id = p_entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'الإدارة المستهدفة غير موجودة' USING ERRCODE = 'P0002'; END IF;
  ELSIF p_entity_type = 'subsidiary' THEN
    SELECT company_id INTO v_company_id FROM public.subsidiaries WHERE id = p_entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'الشركة التابعة المستهدفة غير موجودة' USING ERRCODE = 'P0002'; END IF;
  ELSIF p_entity_type = 'work_location' THEN
    SELECT company_id INTO v_company_id FROM public.work_locations WHERE id = p_entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'موقع العمل المستهدف غير موجود' USING ERRCODE = 'P0002'; END IF;
  ELSIF p_entity_type = 'cost_center' THEN
    SELECT company_id INTO v_company_id FROM public.cost_centers WHERE id = p_entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'مركز التكلفة المستهدف غير موجود' USING ERRCODE = 'P0002'; END IF;
  ELSIF p_entity_type = 'job_position' THEN
    SELECT company_id INTO v_company_id FROM public.job_positions WHERE id = p_entity_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'المسمى الوظيفي المستهدف غير موجود' USING ERRCODE = 'P0002'; END IF;
  ELSE
    RAISE EXCEPTION 'نوع الكيان غير معروف: %', p_entity_type USING ERRCODE = '22023';
  END IF;

  v_company_id := COALESCE(v_company_id, private_sec.resolve_my_company_id());

  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_company_id) THEN
    RAISE EXCEPTION 'غير مصرح: لا تملك صلاحية الوصول لبيانات هذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF p_entity_type = 'department' THEN
    SELECT count(*) INTO v_emp_count FROM public.employees WHERE department_id = p_entity_id AND status::text <> 'terminated';
    SELECT count(*) INTO v_child_dept_count FROM public.departments WHERE parent_id = p_entity_id AND COALESCE(status, 'active') <> 'archived';
    SELECT count(*) INTO v_pos_count FROM public.job_positions WHERE department_id = p_entity_id AND status <> 'archived';
    RETURN jsonb_build_object(
      'entity_type', 'department',
      'entity_id', p_entity_id,
      'employees_count', v_emp_count,
      'child_departments_count', v_child_dept_count,
      'job_positions_count', v_pos_count,
      'has_dependencies', (v_emp_count > 0 OR v_child_dept_count > 0 OR v_pos_count > 0)
    );
  ELSIF p_entity_type = 'subsidiary' THEN
    SELECT count(*) INTO v_emp_count FROM public.employees WHERE subsidiary_id = p_entity_id AND status::text <> 'terminated';
    SELECT count(*) INTO v_child_dept_count FROM public.departments WHERE subsidiary_id = p_entity_id AND COALESCE(status, 'active') <> 'archived';
    SELECT count(*) INTO v_loc_count FROM public.work_locations WHERE subsidiary_id = p_entity_id AND COALESCE(status, 'active') <> 'archived';
    SELECT count(*) INTO v_pos_count FROM public.job_positions WHERE subsidiary_id = p_entity_id AND status <> 'archived';
    RETURN jsonb_build_object(
      'entity_type', 'subsidiary',
      'entity_id', p_entity_id,
      'employees_count', v_emp_count,
      'departments_count', v_child_dept_count,
      'work_locations_count', v_loc_count,
      'job_positions_count', v_pos_count,
      'has_dependencies', (v_emp_count > 0 OR v_child_dept_count > 0 OR v_loc_count > 0 OR v_pos_count > 0)
    );
  ELSIF p_entity_type = 'work_location' THEN
    SELECT count(*) INTO v_emp_count FROM public.employees WHERE work_location_id = p_entity_id AND status::text <> 'terminated';
    RETURN jsonb_build_object(
      'entity_type', 'work_location',
      'entity_id', p_entity_id,
      'employees_count', v_emp_count,
      'has_dependencies', (v_emp_count > 0)
    );
  ELSIF p_entity_type = 'cost_center' THEN
    SELECT count(*) INTO v_child_dept_count FROM public.departments WHERE cost_center_id = p_entity_id AND COALESCE(status, 'active') <> 'archived';
    SELECT count(*) INTO v_pos_count FROM public.job_positions WHERE cost_center_id = p_entity_id AND status <> 'archived';
    RETURN jsonb_build_object(
      'entity_type', 'cost_center',
      'entity_id', p_entity_id,
      'departments_count', v_child_dept_count,
      'job_positions_count', v_pos_count,
      'has_dependencies', (v_child_dept_count > 0 OR v_pos_count > 0)
    );
  ELSE
    SELECT count(*) INTO v_emp_count FROM public.employees WHERE job_position_id = p_entity_id AND status::text <> 'terminated';
    RETURN jsonb_build_object(
      'entity_type', 'job_position',
      'entity_id', p_entity_id,
      'employees_count', v_emp_count,
      'has_dependencies', (v_emp_count > 0)
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_master_data_dependencies(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_master_data_dependencies(text, uuid) TO authenticated, service_role;

-- 5.2 public.archive_organization_unit
CREATE OR REPLACE FUNCTION public.archive_organization_unit(
  p_department_id uuid,
  p_reassign_department_id uuid DEFAULT NULL,
  p_reparent_children_to uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_dept record;
  v_reassign_dept record;
  v_reparent_dept record;
  v_company_id uuid;
  v_emp_count integer := 0;
  v_child_count integer := 0;
  v_reparent_target uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: المستخدم غير مسجل دخول' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_dept FROM public.departments WHERE id = p_department_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الإدارة المستهدفة غير موجودة' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(v_dept.status, 'active') = 'archived' THEN
    RAISE EXCEPTION 'الإدارة مؤرشفة بالفعل' USING ERRCODE = '22023';
  END IF;

  v_company_id := COALESCE(v_dept.company_id, private_sec.resolve_my_company_id());
  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_company_id) THEN
    RAISE EXCEPTION 'غير مصرح: لا تملك صلاحية إدارة المنشأة التابعة لها هذه الإدارة' USING ERRCODE = '42501';
  END IF;

  IF p_reassign_department_id IS NOT NULL THEN
    IF p_reassign_department_id = p_department_id THEN
      RAISE EXCEPTION 'لا يمكن إعادة تسكين الموظفين في نفس الإدارة المراد أرشفتها' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_reassign_dept FROM public.departments WHERE id = p_reassign_department_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'إدارة إعادة التسكين المستهدفة غير موجودة' USING ERRCODE = 'P0002';
    END IF;
    IF COALESCE(v_reassign_dept.status, 'active') = 'archived' THEN
      RAISE EXCEPTION 'لا يمكن إعادة التسكين إلى إدارة مؤرشفة' USING ERRCODE = '22023';
    END IF;
    IF COALESCE(v_reassign_dept.company_id, v_company_id) <> v_company_id THEN
      RAISE EXCEPTION 'إدارة إعادة التسكين لا تتبع نفس المنشأة' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT count(*) INTO v_emp_count
    FROM public.employees
   WHERE department_id = p_department_id
     AND status::text <> 'terminated';

  IF v_emp_count > 0 AND p_reassign_department_id IS NULL THEN
    RAISE EXCEPTION 'يوجد % موظف مسكن في هذه الإدارة - يجب اختيار إدارة بديلة لنقلهم قبل الأرشفة', v_emp_count USING ERRCODE = '22023';
  END IF;

  IF v_emp_count > 0 AND p_reassign_department_id IS NOT NULL THEN
    UPDATE public.employees
       SET department_id = p_reassign_department_id,
           updated_at = now()
     WHERE department_id = p_department_id
       AND status::text <> 'terminated';
  END IF;

  SELECT count(*) INTO v_child_count
    FROM public.departments
   WHERE parent_id = p_department_id
     AND COALESCE(status, 'active') <> 'archived';

  IF v_child_count > 0 THEN
    IF p_reparent_children_to IS NOT NULL THEN
      IF p_reparent_children_to = p_department_id THEN
        RAISE EXCEPTION 'لا يمكن إعادة تعيين الإدارات التابعة لنفس الإدارة' USING ERRCODE = '22023';
      END IF;
      SELECT * INTO v_reparent_dept FROM public.departments WHERE id = p_reparent_children_to;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'إدارة ربط الفروع المستهدفة غير موجودة' USING ERRCODE = 'P0002';
      END IF;
      IF COALESCE(v_reparent_dept.company_id, v_company_id) <> v_company_id THEN
        RAISE EXCEPTION 'إدارة ربط الفروع لا تتبع نفس المنشأة' USING ERRCODE = '42501';
      END IF;
      v_reparent_target := p_reparent_children_to;
    ELSE
      v_reparent_target := v_dept.parent_id;
    END IF;

    UPDATE public.departments
       SET parent_id = v_reparent_target,
           updated_at = now()
     WHERE parent_id = p_department_id
       AND COALESCE(status, 'active') <> 'archived';
  END IF;

  UPDATE public.departments
     SET status = 'archived',
         updated_at = now()
   WHERE id = p_department_id;

  IF v_company_id IS NOT NULL THEN
    INSERT INTO public.organization_change_history (
      company_id, entity_type, entity_id, change_type, before_data, after_data, change_reason, changed_by
    ) VALUES (
      v_company_id, 'department', p_department_id, 'archive', to_jsonb(v_dept),
      jsonb_build_object('status', 'archived', 'reassigned_employees_count', v_emp_count, 'reparented_children_count', v_child_count),
      'أرشفة وحدة تنظيمية مع نقل الموظفين وإعادة ربط الفروع', v_uid
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'archived_department_id', p_department_id,
    'reassigned_employees_count', v_emp_count,
    'reparented_children_count', v_child_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.archive_organization_unit(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_organization_unit(uuid, uuid, uuid) TO authenticated, service_role;

-- 5.3 public.archive_subsidiary
CREATE OR REPLACE FUNCTION public.archive_subsidiary(
  p_subsidiary_id uuid,
  p_reassign_subsidiary_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_sub record;
  v_reassign_sub record;
  v_company_id uuid;
  v_emp_count integer := 0;
  v_dept_count integer := 0;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_sub FROM public.subsidiaries WHERE id = p_subsidiary_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الشركة التابعة غير موجودة' USING ERRCODE = 'P0002'; END IF;
  IF COALESCE(v_sub.status, 'active') = 'archived' THEN RAISE EXCEPTION 'الشركة التابعة مؤرشفة بالفعل' USING ERRCODE = '22023'; END IF;

  v_company_id := COALESCE(v_sub.company_id, private_sec.resolve_my_company_id());
  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_company_id) THEN
    RAISE EXCEPTION 'غير مصرح: لا تملك صلاحية إدارة الشركة التابعة لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF p_reassign_subsidiary_id IS NOT NULL THEN
    IF p_reassign_subsidiary_id = p_subsidiary_id THEN
      RAISE EXCEPTION 'لا يمكن إعادة التسكين لنفس الشركة المراد أرشفتها' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_reassign_sub FROM public.subsidiaries WHERE id = p_reassign_subsidiary_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'الشركة التابعة لإعادة التسكين غير موجودة' USING ERRCODE = 'P0002'; END IF;
    IF COALESCE(v_reassign_sub.company_id, v_company_id) <> v_company_id THEN
      RAISE EXCEPTION 'الشركة التابعة لإعادة التسكين تتبع منشأة أخرى' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT count(*) INTO v_emp_count FROM public.employees WHERE subsidiary_id = p_subsidiary_id AND status::text <> 'terminated';
  SELECT count(*) INTO v_dept_count FROM public.departments WHERE subsidiary_id = p_subsidiary_id AND COALESCE(status, 'active') <> 'archived';

  IF (v_emp_count > 0 OR v_dept_count > 0) AND p_reassign_subsidiary_id IS NULL THEN
    RAISE EXCEPTION 'الشركة التابعة مرتبطة بـ % موظف و % إدارة - يرجى فك الارتباط أو تحديد شركة بديلة', v_emp_count, v_dept_count USING ERRCODE = '22023';
  END IF;

  IF p_reassign_subsidiary_id IS NOT NULL THEN
    UPDATE public.employees SET subsidiary_id = p_reassign_subsidiary_id, updated_at = now() WHERE subsidiary_id = p_subsidiary_id;
    UPDATE public.departments SET subsidiary_id = p_reassign_subsidiary_id, updated_at = now() WHERE subsidiary_id = p_subsidiary_id;
    UPDATE public.work_locations SET subsidiary_id = p_reassign_subsidiary_id, updated_at = now() WHERE subsidiary_id = p_subsidiary_id;
  END IF;

  UPDATE public.subsidiaries SET status = 'archived', updated_at = now() WHERE id = p_subsidiary_id;

  IF v_company_id IS NOT NULL THEN
    INSERT INTO public.organization_change_history (
      company_id, entity_type, entity_id, change_type, before_data, after_data, change_reason, changed_by
    ) VALUES (
      v_company_id, 'subsidiary', p_subsidiary_id, 'archive', to_jsonb(v_sub),
      jsonb_build_object('status', 'archived'), 'أرشفة شركة تابعة', v_uid
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'archived_id', p_subsidiary_id);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_subsidiary(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_subsidiary(uuid, uuid) TO authenticated, service_role;

-- 5.4 public.archive_work_location
CREATE OR REPLACE FUNCTION public.archive_work_location(
  p_location_id uuid,
  p_reassign_location_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_loc record;
  v_reassign_loc record;
  v_company_id uuid;
  v_emp_count integer := 0;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_loc FROM public.work_locations WHERE id = p_location_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'موقع العمل غير موجود' USING ERRCODE = 'P0002'; END IF;
  IF COALESCE(v_loc.status, 'active') = 'archived' THEN RAISE EXCEPTION 'موقع العمل مؤرشف بالفعل' USING ERRCODE = '22023'; END IF;

  v_company_id := COALESCE(v_loc.company_id, private_sec.resolve_my_company_id());
  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_company_id) THEN
    RAISE EXCEPTION 'غير مصرح: لا تملك صلاحية إدارة موقع العمل لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF p_reassign_location_id IS NOT NULL THEN
    IF p_reassign_location_id = p_location_id THEN
      RAISE EXCEPTION 'لا يمكن إعادة التسكين لنفس موقع العمل المراد أرشفته' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_reassign_loc FROM public.work_locations WHERE id = p_reassign_location_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'موقع العمل لإعادة التسكين غير موجود' USING ERRCODE = 'P0002'; END IF;
    IF COALESCE(v_reassign_loc.company_id, v_company_id) <> v_company_id THEN
      RAISE EXCEPTION 'موقع العمل لإعادة التسكين يتبع منشأة أخرى' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT count(*) INTO v_emp_count FROM public.employees WHERE work_location_id = p_location_id AND status::text <> 'terminated';

  IF v_emp_count > 0 AND p_reassign_location_id IS NULL THEN
    RAISE EXCEPTION 'الموقع مرتبط بـ % موظف - يرجى تحديد موقع بديل لنقلهم قبل الأرشفة', v_emp_count USING ERRCODE = '22023';
  END IF;

  IF v_emp_count > 0 AND p_reassign_location_id IS NOT NULL THEN
    UPDATE public.employees SET work_location_id = p_reassign_location_id, updated_at = now() WHERE work_location_id = p_location_id;
  END IF;

  UPDATE public.work_locations SET status = 'archived', updated_at = now() WHERE id = p_location_id;

  IF v_company_id IS NOT NULL THEN
    INSERT INTO public.organization_change_history (
      company_id, entity_type, entity_id, change_type, before_data, after_data, change_reason, changed_by
    ) VALUES (
      v_company_id, 'work_location', p_location_id, 'archive', to_jsonb(v_loc),
      jsonb_build_object('status', 'archived'), 'أرشفة موقع عمل', v_uid
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'archived_id', p_location_id);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_work_location(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_work_location(uuid, uuid) TO authenticated, service_role;

-- 5.5 public.archive_cost_center
CREATE OR REPLACE FUNCTION public.archive_cost_center(
  p_cost_center_id uuid,
  p_reassign_cost_center_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_cc record;
  v_reassign_cc record;
  v_company_id uuid;
  v_dept_count integer := 0;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cc FROM public.cost_centers WHERE id = p_cost_center_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'مركز التكلفة غير موجود' USING ERRCODE = 'P0002'; END IF;
  IF v_cc.status = 'archived' THEN RAISE EXCEPTION 'مركز التكلفة مؤرشف بالفعل' USING ERRCODE = '22023'; END IF;

  v_company_id := COALESCE(v_cc.company_id, private_sec.resolve_my_company_id());
  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_company_id) THEN
    RAISE EXCEPTION 'غير مصرح: لا تملك صلاحية إدارة مركز التكلفة لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF p_reassign_cost_center_id IS NOT NULL THEN
    IF p_reassign_cost_center_id = p_cost_center_id THEN
      RAISE EXCEPTION 'لا يمكن إعادة التسكين لنفس مركز التكلفة المراد أرشفته' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_reassign_cc FROM public.cost_centers WHERE id = p_reassign_cost_center_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'مركز التكلفة لإعادة التسكين غير موجود' USING ERRCODE = 'P0002'; END IF;
    IF COALESCE(v_reassign_cc.company_id, v_company_id) <> v_company_id THEN
      RAISE EXCEPTION 'مركز التكلفة لإعادة التسكين يتبع منشأة أخرى' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT count(*) INTO v_dept_count FROM public.departments WHERE cost_center_id = p_cost_center_id AND COALESCE(status, 'active') <> 'archived';

  IF v_dept_count > 0 AND p_reassign_cost_center_id IS NULL THEN
    RAISE EXCEPTION 'مركز التكلفة مرتبط بـ % إدارة - يرجى فك الارتباط أو تحديد مركز بديل قبل الأرشفة', v_dept_count USING ERRCODE = '22023';
  END IF;

  IF v_dept_count > 0 AND p_reassign_cost_center_id IS NOT NULL THEN
    UPDATE public.departments SET cost_center_id = p_reassign_cost_center_id, updated_at = now() WHERE cost_center_id = p_cost_center_id;
  END IF;

  UPDATE public.cost_centers SET status = 'archived', updated_at = now() WHERE id = p_cost_center_id;

  IF v_company_id IS NOT NULL THEN
    INSERT INTO public.organization_change_history (
      company_id, entity_type, entity_id, change_type, before_data, after_data, change_reason, changed_by
    ) VALUES (
      v_company_id, 'cost_center', p_cost_center_id, 'archive', to_jsonb(v_cc),
      jsonb_build_object('status', 'archived'), 'أرشفة مركز تكلفة', v_uid
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'archived_id', p_cost_center_id);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_cost_center(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_cost_center(uuid, uuid) TO authenticated, service_role;

-- 5.6 public.archive_job_position
CREATE OR REPLACE FUNCTION public.archive_job_position(
  p_position_id uuid,
  p_reassign_position_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_pos record;
  v_reassign_pos record;
  v_company_id uuid;
  v_emp_count integer := 0;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_pos FROM public.job_positions WHERE id = p_position_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'المسمى الوظيفي غير موجود' USING ERRCODE = 'P0002'; END IF;
  IF v_pos.status = 'archived' THEN RAISE EXCEPTION 'المسمى الوظيفي مؤرشف بالفعل' USING ERRCODE = '22023'; END IF;

  v_company_id := COALESCE(v_pos.company_id, private_sec.resolve_my_company_id());
  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_company_id) THEN
    RAISE EXCEPTION 'غير مصرح: لا تملك صلاحية إدارة المسمى الوظيفي لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF p_reassign_position_id IS NOT NULL THEN
    IF p_reassign_position_id = p_position_id THEN
      RAISE EXCEPTION 'لا يمكن إعادة التسكين لنفس المسمى الوظيفي المراد أرشفته' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_reassign_pos FROM public.job_positions WHERE id = p_reassign_position_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'المسمى الوظيفي لإعادة التسكين غير موجود' USING ERRCODE = 'P0002'; END IF;
    IF COALESCE(v_reassign_pos.company_id, v_company_id) <> v_company_id THEN
      RAISE EXCEPTION 'المسمى الوظيفي لإعادة التسكين يتبع منشأة أخرى' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT count(*) INTO v_emp_count FROM public.employees WHERE job_position_id = p_position_id AND status::text <> 'terminated';

  IF v_emp_count > 0 AND p_reassign_position_id IS NULL THEN
    RAISE EXCEPTION 'المسمى الوظيفي مرتبط بـ % موظف - يرجى تحديد مسمى بديل قبل الأرشفة', v_emp_count USING ERRCODE = '22023';
  END IF;

  IF v_emp_count > 0 AND p_reassign_position_id IS NOT NULL THEN
    UPDATE public.employees SET job_position_id = p_reassign_position_id, updated_at = now() WHERE job_position_id = p_position_id;
  END IF;

  UPDATE public.job_positions SET status = 'archived', updated_at = now() WHERE id = p_position_id;

  IF v_company_id IS NOT NULL THEN
    INSERT INTO public.organization_change_history (
      company_id, entity_type, entity_id, change_type, before_data, after_data, change_reason, changed_by
    ) VALUES (
      v_company_id, 'job_position', p_position_id, 'archive', to_jsonb(v_pos),
      jsonb_build_object('status', 'archived'), 'أرشفة مسمى وظيفي', v_uid
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'archived_id', p_position_id);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_job_position(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_job_position(uuid, uuid) TO authenticated, service_role;

-- 5.7 public.submit_loan_request_atomic
CREATE OR REPLACE FUNCTION public.submit_loan_request_atomic(
  p_loan_type text,
  p_amount numeric,
  p_installments integer,
  p_reason text,
  p_employee_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_target_emp_id uuid;
  v_emp public.employees%ROWTYPE;
  v_monthly_inst numeric(12,2);
  v_request_id uuid;
  v_loan_id uuid;
  v_req_type_val text;
  v_req_status_val text;
  v_due_date date;
  v_rem numeric(12,2);
  v_i integer;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'مبلغ السلفة يجب أن يكون أكبر من صفر' USING ERRCODE = '22023';
  END IF;

  IF p_installments IS NULL OR p_installments < 1 OR p_installments > 60 THEN
    RAISE EXCEPTION 'عدد الأقساط يجب أن يكون بين 1 و 60 قسطاً' USING ERRCODE = '22023';
  END IF;

  IF p_employee_id IS NOT NULL THEN
    SELECT * INTO v_emp FROM public.employees WHERE id = p_employee_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'الموظف المحدد غير موجود' USING ERRCODE = 'P0002';
    END IF;
    IF NOT v_is_service AND NOT (
      v_emp.user_id = v_uid
      OR private_sec.hr_can_access_company(v_emp.company_id)
      OR private_sec.can_manage_payroll_ops(v_emp.company_id)
    ) THEN
      RAISE EXCEPTION 'غير مصرح لك بتقديم طلب سلفة نيابة عن موظف آخر' USING ERRCODE = '42501';
    END IF;
    v_target_emp_id := p_employee_id;
  ELSE
    v_target_emp_id := private_sec.resolve_my_employee_id();
    IF v_target_emp_id IS NULL THEN
      RAISE EXCEPTION 'لا يوجد ملف موظف مرتبط بحسابك الحالي لتقديم طلب السلفة' USING ERRCODE = 'P0002';
    END IF;
    SELECT * INTO v_emp FROM public.employees WHERE id = v_target_emp_id;
  END IF;

  IF v_emp.status::text = 'terminated' THEN
    RAISE EXCEPTION 'لا يمكن تقديم طلب سلفة لموظف منتهية خدمته' USING ERRCODE = '22023';
  END IF;

  v_monthly_inst := ROUND((p_amount / p_installments)::numeric, 2);
  v_req_type_val := private_sec.resolve_request_type_text('loan_advance');
  v_req_status_val := private_sec.resolve_request_status_text('pending');

  INSERT INTO public.requests (
    company_id, employee_id, type, status, amount, reason, payload, created_by
  ) VALUES (
    v_emp.company_id,
    v_target_emp_id,
    v_req_type_val::public.request_type,
    v_req_status_val::public.request_status,
    p_amount,
    COALESCE(NULLIF(btrim(p_reason), ''), 'طلب سلفة مالية'),
    jsonb_build_object(
      'request_type', 'loan_advance',
      'loanType', COALESCE(p_loan_type, 'personal_advance'),
      'amount', p_amount,
      'installmentsCount', p_installments,
      'monthlyInstallment', v_monthly_inst,
      'reason', COALESCE(p_reason, '')
    ),
    v_uid
  )
  RETURNING id INTO v_request_id;

  INSERT INTO public.loans (
    company_id, employee_id, request_id, loan_type,
    principal_amount, approved_amount, monthly_installment,
    total_installments, paid_installments, remaining_balance,
    status, reason, disbursement_status
  ) VALUES (
    v_emp.company_id,
    v_target_emp_id,
    v_request_id,
    COALESCE(p_loan_type, 'personal_advance'),
    p_amount,
    p_amount,
    v_monthly_inst,
    p_installments,
    0,
    p_amount,
    'pending_approval',
    COALESCE(p_reason, ''),
    'pending'
  )
  RETURNING id INTO v_loan_id;

  v_rem := p_amount;
  FOR v_i IN 1..p_installments LOOP
    v_due_date := (date_trunc('month', CURRENT_DATE) + (v_i || ' months')::interval)::date;
    v_rem := GREATEST(0, v_rem - v_monthly_inst);
    INSERT INTO public.loan_installments (
      loan_id, company_id, employee_id, installment_number,
      due_payroll_period, due_date, principal_amount, deducted_amount, remaining_balance, status
    ) VALUES (
      v_loan_id, v_emp.company_id, v_target_emp_id, v_i,
      to_char(v_due_date, 'YYYY-MM'), v_due_date,
      CASE WHEN v_i = p_installments THEN GREATEST(0, p_amount - (v_monthly_inst * (p_installments - 1))) ELSE v_monthly_inst END,
      0, v_rem, 'pending'
    );
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'loan_id', v_loan_id,
    'request_id', v_request_id,
    'monthly_installment', v_monthly_inst,
    'status', 'pending_approval'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_loan_request_atomic(text, numeric, integer, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_loan_request_atomic(text, numeric, integer, text, uuid) TO authenticated, service_role;

-- 5.8 public.create_final_settlement_atomic
CREATE OR REPLACE FUNCTION public.create_final_settlement_atomic(
  p_params jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_emp_id uuid := NULLIF(p_params->>'employee_id', '')::uuid;
  v_term_date date := COALESCE(NULLIF(p_params->>'termination_date', '')::date, CURRENT_DATE);
  v_sep_type text := COALESCE(NULLIF(p_params->>'separation_type', ''), 'contract_expiration');
  v_notes text := p_params->>'notes';
  v_notice_served boolean := COALESCE((p_params->>'notice_period_served')::boolean, true);
  v_asset_cleared boolean := COALESCE((p_params->>'asset_clearance_complete')::boolean, false);
  v_emp public.employees%ROWTYPE;
  v_total_days integer := 0;
  v_years integer := 0;
  v_months integer := 0;
  v_days integer := 0;
  v_years_dec numeric(8,4) := 0;
  v_base_wage numeric(12,2) := 0;
  v_raw_eosb numeric(12,2) := 0;
  v_multiplier numeric(5,4) := 1.0000;
  v_eosb_amount numeric(12,2) := 0;
  v_leave_days numeric(8,2) := 0;
  v_leave_payout numeric(12,2) := 0;
  v_loan_deduction numeric(12,2) := 0;
  v_net_amount numeric(12,2) := 0;
  v_settlement_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF v_emp_id IS NULL THEN
    RAISE EXCEPTION 'معرّف الموظف مطلوب لإنشاء تسوية نهاية الخدمة' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_emp FROM public.employees WHERE id = v_emp_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الموظف المحدد غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT private_sec.can_manage_payroll_ops(v_emp.company_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بإنشاء تسوية نهاية الخدمة لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  v_total_days := GREATEST(0, (v_term_date - COALESCE(v_emp.hire_date, v_term_date)));
  v_years_dec := ROUND((v_total_days / 365.25)::numeric, 4);
  v_years := FLOOR(v_total_days / 365)::integer;
  v_months := FLOOR((v_total_days % 365) / 30)::integer;
  v_days := (v_total_days % 365) % 30;

  v_base_wage := COALESCE(v_emp.total_salary, COALESCE(v_emp.basic_salary, 0) + COALESCE(v_emp.housing_allowance, 0) + COALESCE(v_emp.transport_allowance, 0));

  IF v_years_dec <= 5 THEN
    v_raw_eosb := ROUND((v_base_wage * 0.5 * v_years_dec)::numeric, 2);
  ELSE
    v_raw_eosb := ROUND(((v_base_wage * 0.5 * 5) + (v_base_wage * (v_years_dec - 5)))::numeric, 2);
  END IF;

  IF v_sep_type = 'resignation' THEN
    IF v_years_dec < 2 THEN
      v_multiplier := 0.0000;
    ELSIF v_years_dec < 5 THEN
      v_multiplier := 0.3333;
    ELSIF v_years_dec < 10 THEN
      v_multiplier := 0.6667;
    ELSE
      v_multiplier := 1.0000;
    END IF;
  END IF;

  v_eosb_amount := ROUND((v_raw_eosb * v_multiplier)::numeric, 2);

  SELECT COALESCE(SUM(GREATEST(0, COALESCE(lb.balance, 0))), 0)
    INTO v_leave_days
    FROM public.leave_balances lb
   WHERE lb.employee_id = v_emp_id
     AND lb.year = EXTRACT(YEAR FROM v_term_date)::integer;

  v_leave_payout := ROUND(((v_base_wage / 30.0) * v_leave_days)::numeric, 2);

  SELECT COALESCE(SUM(GREATEST(0, COALESCE(l.remaining_balance, 0))), 0)
    INTO v_loan_deduction
    FROM public.loans l
   WHERE l.employee_id = v_emp_id
     AND l.status IN ('active', 'approved');

  v_net_amount := GREATEST(0, ROUND((v_eosb_amount + v_leave_payout - v_loan_deduction)::numeric, 2));

  INSERT INTO public.settlements (
    employee_id, company_id, termination_date, separation_type,
    service_years, service_months, service_days, total_service_years_decimal,
    resignation_multiplier, eosb_amount, leave_balance_payout_days, leave_payout_amount,
    pending_salary_amount, loan_deduction_amount, net_settlement_amount,
    notice_period_served, asset_clearance_complete, calculation_snapshot,
    notes, created_by, status
  ) VALUES (
    v_emp_id, v_emp.company_id, v_term_date, v_sep_type,
    v_years, v_months, v_days, v_years_dec,
    v_multiplier, v_eosb_amount, v_leave_days, v_leave_payout,
    0, v_loan_deduction, v_net_amount,
    v_notice_served, v_asset_cleared,
    jsonb_build_object(
      'base_wage', v_base_wage,
      'raw_eosb', v_raw_eosb,
      'multiplier', v_multiplier,
      'leave_days', v_leave_days,
      'loan_deduction', v_loan_deduction,
      'computed_at', now()
    ),
    v_notes, v_uid, 'draft'
  )
  RETURNING id INTO v_settlement_id;

  IF v_emp.company_id IS NOT NULL THEN
    INSERT INTO public.payroll_audit_logs (company_id, action, actor_id, details)
    VALUES (
      v_emp.company_id,
      'settlement_created',
      v_uid,
      jsonb_build_object(
        'settlement_id', v_settlement_id,
        'employee_id', v_emp_id,
        'net_settlement_amount', v_net_amount
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'settlement_id', v_settlement_id,
    'eosb_amount', v_eosb_amount,
    'leave_payout_amount', v_leave_payout,
    'loan_deduction_amount', v_loan_deduction,
    'net_settlement_amount', v_net_amount,
    'status', 'draft'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_final_settlement_atomic(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_final_settlement_atomic(jsonb) TO authenticated, service_role;

-- ============================================================================
-- 6. GROUP 2: ESS & MANAGER SELF-SERVICE RPCs (6)
-- ============================================================================

-- 6.1 public.get_authenticated_employee_context
CREATE OR REPLACE FUNCTION public.get_authenticated_employee_context(
  p_company_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_emp_id uuid;
  v_emp record;
  v_manager_name text := '';
  v_direct_reports_count integer := 0;
  v_full_name text;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_company_id IS NOT NULL AND NOT v_is_service AND NOT public.has_role(v_uid, 'super_admin'::public.app_role) THEN
    IF NOT public.can_access_core_company(p_company_id) THEN
      RAISE EXCEPTION 'غير مصرح: المنشأة خارج نطاق حسابك' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_emp_id := private_sec.resolve_my_employee_id(p_company_id);

  IF v_emp_id IS NULL THEN
    RETURN jsonb_build_object(
      'found', false,
      'employee', null,
      'is_manager', false,
      'direct_reports_count', 0
    );
  END IF;

  SELECT e.*, COALESCE(d.name_ar, d.name, '') AS resolved_department_name
    INTO v_emp
    FROM public.employees e
    LEFT JOIN public.departments d ON d.id = e.department_id
   WHERE e.id = v_emp_id;

  IF v_emp.manager_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(btrim(m.full_name), ''), btrim(COALESCE(m.first_name_ar, '') || ' ' || COALESCE(m.last_name_ar, '')))
      INTO v_manager_name
      FROM public.employees m
     WHERE m.id = v_emp.manager_id;
  END IF;

  SELECT count(*)
    INTO v_direct_reports_count
    FROM public.employees r
   WHERE r.manager_id = v_emp_id
     AND r.company_id = v_emp.company_id
     AND r.status::text <> 'terminated';

  v_full_name := COALESCE(
    NULLIF(btrim(v_emp.full_name), ''),
    btrim(COALESCE(v_emp.first_name_ar, '') || ' ' || COALESCE(v_emp.last_name_ar, ''))
  );

  RETURN jsonb_build_object(
    'found', true,
    'employee', jsonb_build_object(
      'id', v_emp.id,
      'company_id', v_emp.company_id,
      'employee_no', COALESCE(v_emp.employee_no, ''),
      'first_name_ar', COALESCE(v_emp.first_name_ar, split_part(v_full_name, ' ', 1)),
      'last_name_ar', COALESCE(v_emp.last_name_ar, split_part(v_full_name, ' ', 2)),
      'first_name_en', COALESCE(v_emp.first_name_en, ''),
      'last_name_en', COALESCE(v_emp.last_name_en, ''),
      'full_name', v_full_name,
      'email', COALESCE(v_emp.email, ''),
      'phone', COALESCE(v_emp.phone, ''),
      'job_title_ar', COALESCE(v_emp.job_title, ''),
      'job_title_en', COALESCE(v_emp.job_title_en, ''),
      'department_id', v_emp.department_id,
      'department_name', COALESCE(v_emp.resolved_department_name, ''),
      'manager_id', v_emp.manager_id,
      'manager_name', COALESCE(v_manager_name, ''),
      'status', v_emp.status::text,
      'hire_date', v_emp.hire_date,
      'contract_type', COALESCE(v_emp.contract_type::text, 'full_time'),
      'national_id_or_iqama', COALESCE(v_emp.national_id_or_iqama, ''),
      'nationality', COALESCE(v_emp.nationality, ''),
      'gender', COALESCE(v_emp.gender, ''),
      'marital_status', COALESCE(v_emp.marital_status, ''),
      'avatar_url', v_emp.avatar_url,
      'basic_salary', COALESCE(v_emp.basic_salary, 0),
      'housing_allowance', COALESCE(v_emp.housing_allowance, 0),
      'transport_allowance', COALESCE(v_emp.transport_allowance, 0),
      'total_salary', COALESCE(v_emp.total_salary, COALESCE(v_emp.basic_salary, 0) + COALESCE(v_emp.housing_allowance, 0) + COALESCE(v_emp.transport_allowance, 0)),
      'bank_iban', COALESCE(v_emp.bank_iban, v_emp.iban),
      'bank_name', v_emp.bank_name,
      'emergency_contact', v_emp.emergency_contact
    ),
    'is_manager', (v_direct_reports_count > 0),
    'direct_reports_count', v_direct_reports_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_authenticated_employee_context(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_authenticated_employee_context(uuid) TO authenticated, service_role;

-- 6.2 public.get_manager_team_summary
CREATE OR REPLACE FUNCTION public.get_manager_team_summary(
  p_company_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_comp_id uuid;
  v_mgr_id uuid;
  v_total_team integer := 0;
  v_present_today integer := 0;
  v_on_leave_today integer := 0;
  v_absent_today integer := 0;
  v_pending_leaves integer := 0;
  v_pending_pcr integer := 0;
  v_today date := CURRENT_DATE;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_comp_id := private_sec.resolve_my_company_id(p_company_id);
  IF v_comp_id IS NOT NULL AND NOT v_is_service AND NOT public.has_role(v_uid, 'super_admin'::public.app_role) THEN
    IF NOT public.can_access_core_company(v_comp_id) THEN
      RAISE EXCEPTION 'غير مصرح: المنشأة خارج نطاق حسابك' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_mgr_id := private_sec.resolve_my_employee_id(v_comp_id);
  IF v_mgr_id IS NULL THEN
    RETURN jsonb_build_object(
      'is_manager', false,
      'total_team_members', 0,
      'present_today', 0,
      'on_leave_today', 0,
      'absent_today', 0,
      'pending_leaves_count', 0,
      'pending_profile_changes_count', 0
    );
  END IF;

  SELECT count(*)
    INTO v_total_team
    FROM public.employees e
   WHERE e.manager_id = v_mgr_id
     AND (v_comp_id IS NULL OR e.company_id = v_comp_id)
     AND e.status::text <> 'terminated';

  IF v_total_team = 0 THEN
    RETURN jsonb_build_object(
      'is_manager', false,
      'total_team_members', 0,
      'present_today', 0,
      'on_leave_today', 0,
      'absent_today', 0,
      'pending_leaves_count', 0,
      'pending_profile_changes_count', 0
    );
  END IF;

  SELECT count(DISTINCT ar.employee_id)
    INTO v_present_today
    FROM public.attendance_records ar
    JOIN public.employees e ON e.id = ar.employee_id
   WHERE e.manager_id = v_mgr_id
     AND (v_comp_id IS NULL OR e.company_id = v_comp_id)
     AND ar.work_date = v_today
     AND ar.status::text IN ('present', 'late', 'remote');

  SELECT count(DISTINCT r.employee_id)
    INTO v_on_leave_today
    FROM public.requests r
    JOIN public.employees e ON e.id = r.employee_id
   WHERE e.manager_id = v_mgr_id
     AND (v_comp_id IS NULL OR e.company_id = v_comp_id)
     AND r.type::text = 'leave'
     AND r.status::text = 'approved'
     AND v_today BETWEEN r.start_date AND r.end_date;

  v_absent_today := GREATEST(0, v_total_team - v_present_today - v_on_leave_today);

  SELECT count(*)
    INTO v_pending_leaves
    FROM public.requests r
    JOIN public.employees e ON e.id = r.employee_id
   WHERE e.manager_id = v_mgr_id
     AND (v_comp_id IS NULL OR e.company_id = v_comp_id)
     AND r.type::text = 'leave'
     AND r.status::text IN ('pending', 'pending_approval');

  SELECT count(*)
    INTO v_pending_pcr
    FROM public.employee_profile_change_requests pcr
    JOIN public.employees e ON e.id = pcr.employee_id
   WHERE e.manager_id = v_mgr_id
     AND (v_comp_id IS NULL OR pcr.company_id = v_comp_id)
     AND pcr.status = 'pending';

  RETURN jsonb_build_object(
    'is_manager', true,
    'total_team_members', v_total_team,
    'present_today', v_present_today,
    'on_leave_today', v_on_leave_today,
    'absent_today', v_absent_today,
    'pending_leaves_count', v_pending_leaves,
    'pending_profile_changes_count', v_pending_pcr
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_manager_team_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_manager_team_summary(uuid) TO authenticated, service_role;

-- 6.3 public.get_manager_team_members
CREATE OR REPLACE FUNCTION public.get_manager_team_members(
  p_company_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_comp_id uuid;
  v_mgr_id uuid;
  v_today date := CURRENT_DATE;
  v_res jsonb := '[]'::jsonb;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_comp_id := private_sec.resolve_my_company_id(p_company_id);
  IF v_comp_id IS NOT NULL AND NOT v_is_service AND NOT public.has_role(v_uid, 'super_admin'::public.app_role) THEN
    IF NOT public.can_access_core_company(v_comp_id) THEN
      RAISE EXCEPTION 'غير مصرح: المنشأة خارج نطاق حسابك' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_mgr_id := private_sec.resolve_my_employee_id(v_comp_id);
  IF v_mgr_id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'employee_no', COALESCE(e.employee_no, ''),
        'full_name', COALESCE(NULLIF(btrim(e.full_name), ''), btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, ''))),
        'first_name_ar', COALESCE(e.first_name_ar, ''),
        'last_name_ar', COALESCE(e.last_name_ar, ''),
        'email', COALESCE(e.email, ''),
        'phone', COALESCE(e.phone, ''),
        'job_title_ar', COALESCE(e.job_title, ''),
        'department_name', COALESCE(d.name_ar, d.name, ''),
        'status', e.status::text,
        'avatar_url', e.avatar_url,
        'hire_date', e.hire_date,
        'attendance_today', CASE
          WHEN ar.id IS NOT NULL THEN jsonb_build_object(
            'status', ar.status::text,
            'check_in', ar.check_in,
            'check_out', ar.check_out
          )
          ELSE NULL
        END,
        'on_leave', (
          e.status::text = 'on_leave'
          OR EXISTS (
            SELECT 1 FROM public.requests r
            WHERE r.employee_id = e.id
              AND r.type::text = 'leave'
              AND r.status::text = 'approved'
              AND v_today BETWEEN r.start_date AND r.end_date
          )
        )
      ) ORDER BY e.employee_no ASC
    ),
    '[]'::jsonb
  )
    INTO v_res
    FROM public.employees e
    LEFT JOIN public.departments d ON d.id = e.department_id
    LEFT JOIN public.attendance_records ar ON ar.employee_id = e.id AND ar.work_date = v_today
   WHERE e.manager_id = v_mgr_id
     AND (v_comp_id IS NULL OR e.company_id = v_comp_id)
     AND e.status::text <> 'terminated';

  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.get_manager_team_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_manager_team_members(uuid) TO authenticated, service_role;

-- 6.4 public.submit_profile_change_request
CREATE OR REPLACE FUNCTION public.submit_profile_change_request(
  p_company_id uuid,
  p_field_name text,
  p_field_label_ar text,
  p_field_label_en text,
  p_old_value text,
  p_requested_value text,
  p_reason text,
  p_attachment_file_id uuid DEFAULT NULL,
  p_attachment_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_emp_id uuid;
  v_comp_id uuid;
  v_seq integer;
  v_req_num text;
  v_req_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_emp_id := private_sec.resolve_my_employee_id(p_company_id);
  IF v_emp_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'لا يوجد ملف موظف مرتبط بحسابك الحالي');
  END IF;

  SELECT company_id INTO v_comp_id FROM public.employees WHERE id = v_emp_id;
  v_comp_id := COALESCE(p_company_id, v_comp_id);

  IF v_comp_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'معرّف المنشأة غير محدد');
  END IF;

  IF NOT v_is_service AND NOT public.can_access_core_company(v_comp_id) THEN
    RAISE EXCEPTION 'غير مصرح: المنشأة خارج نطاق حسابك' USING ERRCODE = '42501';
  END IF;

  IF p_requested_value IS NULL OR btrim(p_requested_value) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'القيمة المطلوبة إلزامية');
  END IF;

  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'سبب التعديل مطلوب');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('pcr_seq_' || v_comp_id::text));

  SELECT COALESCE(count(*), 0) + 1
    INTO v_seq
    FROM public.employee_profile_change_requests
   WHERE company_id = v_comp_id;

  v_req_num := 'PCR-' || to_char(now(), 'YYYY') || '-' || lpad(v_seq::text, 4, '0');

  INSERT INTO public.employee_profile_change_requests (
    company_id, employee_id, request_number, field_name,
    field_label_ar, field_label_en, old_value, requested_value,
    reason, attachment_file_id, attachment_name, status
  ) VALUES (
    v_comp_id, v_emp_id, v_req_num, p_field_name,
    COALESCE(p_field_label_ar, p_field_name),
    COALESCE(p_field_label_en, p_field_name),
    p_old_value, btrim(p_requested_value),
    btrim(p_reason), p_attachment_file_id, p_attachment_name, 'pending'
  )
  RETURNING id INTO v_req_id;

  RETURN jsonb_build_object(
    'success', true,
    'id', v_req_id,
    'request_number', v_req_num,
    'message', 'تم تسجيل طلب تعديل البيانات بنجاح'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_profile_change_request(uuid, text, text, text, text, text, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_profile_change_request(uuid, text, text, text, text, text, text, uuid, text) TO authenticated, service_role;

-- 6.5 public.update_my_direct_profile_fields
CREATE OR REPLACE FUNCTION public.update_my_direct_profile_fields(
  p_company_id uuid,
  p_phone text DEFAULT NULL,
  p_personal_email text DEFAULT NULL,
  p_emergency_contact jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_emp_id uuid;
  v_comp_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_emp_id := private_sec.resolve_my_employee_id(p_company_id);
  IF v_emp_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'لا يوجد ملف موظف مرتبط بحسابك الحالي');
  END IF;

  SELECT company_id INTO v_comp_id FROM public.employees WHERE id = v_emp_id;
  IF NOT v_is_service AND v_comp_id IS NOT NULL AND NOT public.can_access_core_company(v_comp_id) THEN
    RAISE EXCEPTION 'غير مصرح: المنشأة خارج نطاق حسابك' USING ERRCODE = '42501';
  END IF;

  UPDATE public.employees
     SET phone = COALESCE(NULLIF(btrim(p_phone), ''), phone),
         personal_email = COALESCE(NULLIF(btrim(p_personal_email), ''), personal_email),
         emergency_contact = COALESCE(p_emergency_contact, emergency_contact),
         updated_at = now()
   WHERE id = v_emp_id;

  RETURN jsonb_build_object('success', true, 'message', 'تم تحديث بيانات الاتصال بنجاح');
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_direct_profile_fields(uuid, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_my_direct_profile_fields(uuid, text, text, jsonb) TO authenticated, service_role;

-- 6.6 public.review_profile_change_request
CREATE OR REPLACE FUNCTION public.review_profile_change_request(
  p_request_id uuid,
  p_status text,
  p_review_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_req public.employee_profile_change_requests%ROWTYPE;
  v_my_emp_id uuid;
  v_is_manager boolean := false;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'الحالة غير صالحة: يجب أن تكون approved أو rejected');
  END IF;

  SELECT * INTO v_req
    FROM public.employee_profile_change_requests
   WHERE id = p_request_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'طلب تعديل البيانات غير موجود');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'تمت معالجة هذا الطلب مسبقاً');
  END IF;

  v_my_emp_id := private_sec.resolve_my_employee_id(v_req.company_id);

  IF v_my_emp_id IS NOT NULL AND v_my_emp_id = v_req.employee_id AND NOT v_is_service THEN
    RAISE EXCEPTION 'غير مصرح: لا يمكن للموظف اعتماد طلب تعديل بياناته بنفسه' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.employees e
    WHERE e.id = v_req.employee_id AND e.manager_id = v_my_emp_id
  ) INTO v_is_manager;

  IF NOT v_is_service AND NOT (
    private_sec.hr_can_access_company(v_req.company_id)
    OR (v_is_manager AND public.can_access_core_company(v_req.company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح لك بمراجعة طلب تعديل البيانات هذا' USING ERRCODE = '42501';
  END IF;

  UPDATE public.employee_profile_change_requests
     SET status = p_status,
         reviewed_by = v_uid,
         reviewed_at = now(),
         review_notes = p_review_notes,
         updated_at = now()
   WHERE id = p_request_id;

  IF p_status = 'approved' THEN
    IF v_req.field_name = 'phone' THEN
      UPDATE public.employees SET phone = v_req.requested_value, updated_at = now() WHERE id = v_req.employee_id;
    ELSIF v_req.field_name = 'marital_status' THEN
      UPDATE public.employees SET marital_status = v_req.requested_value, updated_at = now() WHERE id = v_req.employee_id;
    ELSIF v_req.field_name IN ('bank_iban', 'iban') THEN
      UPDATE public.employees SET bank_iban = v_req.requested_value, iban = v_req.requested_value, updated_at = now() WHERE id = v_req.employee_id;
    ELSIF v_req.field_name = 'bank_name' THEN
      UPDATE public.employees SET bank_name = v_req.requested_value, updated_at = now() WHERE id = v_req.employee_id;
    ELSIF v_req.field_name = 'personal_email' THEN
      UPDATE public.employees SET personal_email = v_req.requested_value, updated_at = now() WHERE id = v_req.employee_id;
    ELSIF v_req.field_name = 'email' THEN
      UPDATE public.employees SET email = v_req.requested_value, updated_at = now() WHERE id = v_req.employee_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'status', p_status,
    'message', 'تمت معالجة طلب تعديل البيانات بنجاح'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.review_profile_change_request(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_profile_change_request(uuid, text, text) TO authenticated, service_role;

-- ============================================================================
-- 7. GROUP 3: ATTENDANCE ENGINE RPCs (7)
-- ============================================================================

-- 7.1 public.get_effective_company_timezone
CREATE OR REPLACE FUNCTION public.get_effective_company_timezone(
  p_company_id uuid
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_tz text;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_company_id IS NULL THEN
    RAISE EXCEPTION 'معرف الشركة غير محدد للتحقق من المنطقة الزمنية.' USING ERRCODE = '22023';
  END IF;

  IF NOT v_is_service AND NOT public.has_role(v_uid, 'super_admin'::public.app_role) AND NOT public.can_access_core_company(p_company_id) THEN
    RAISE EXCEPTION 'غير مصرح: المنشأة خارج نطاق حسابك' USING ERRCODE = '42501';
  END IF;

  SELECT timezone INTO v_tz FROM public.companies WHERE id = p_company_id;

  IF v_tz IS NULL OR btrim(v_tz) = '' THEN
    RAISE EXCEPTION 'لم يتم ضبط المنطقة الزمنية للمنشأة (company.timezone). يرجى إعداد المنطقة الزمنية في ملف المنشأة أولاً.' USING ERRCODE = '22023';
  END IF;

  BEGIN
    PERFORM now() AT TIME ZONE v_tz;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'المنطقة الزمنية المحددة للمنشأة غير صالحة (%).', v_tz USING ERRCODE = '22023';
  END;

  RETURN v_tz;
END;
$$;

REVOKE ALL ON FUNCTION public.get_effective_company_timezone(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_effective_company_timezone(uuid) TO authenticated, service_role;

-- 7.2 public.process_attendance_day
CREATE OR REPLACE FUNCTION public.process_attendance_day(
  p_employee_id uuid,
  p_business_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_emp public.employees%ROWTYPE;
  v_my_emp_id uuid;
  v_tz text := 'Asia/Riyadh';
  v_first_in timestamptz;
  v_last_out timestamptz;
  v_shift_id uuid;
  v_sched_in time;
  v_sched_out time;
  v_grace_in integer := 15;
  v_worked_minutes integer := 0;
  v_late_minutes integer := 0;
  v_early_minutes integer := 0;
  v_overtime_minutes integer := 0;
  v_status text := 'absent';
  v_is_rest boolean := false;
  v_on_leave boolean := false;
  v_rec_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_employee_id IS NULL OR p_business_date IS NULL THEN
    RAISE EXCEPTION 'معرّف الموظف وتاريخ العمل مطلوبان لمعالجة الحضور.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_emp FROM public.employees WHERE id = p_employee_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الموظف غير موجود.' USING ERRCODE = 'P0002';
  END IF;

  v_my_emp_id := private_sec.resolve_my_employee_id(v_emp.company_id);

  IF NOT v_is_service AND NOT (
    private_sec.can_manage_attendance_company(v_emp.company_id)
    OR (v_my_emp_id IS NOT NULL AND (v_my_emp_id = p_employee_id OR v_emp.manager_id = v_my_emp_id) AND public.can_access_core_company(v_emp.company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح لك بمعالجة حضور هذا الموظف.' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.attendance_periods ap
     WHERE ap.company_id = v_emp.company_id
       AND ap.status IN ('closed', 'exported_to_payroll')
       AND p_business_date BETWEEN ap.from_date AND ap.to_date
  ) THEN
    RAISE EXCEPTION 'لا يمكن إعادة معالجة حضور يوم يقع ضمن فترة حضور مغلقة.' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(NULLIF(btrim(c.timezone), ''), 'Asia/Riyadh')
    INTO v_tz
    FROM public.companies c
   WHERE c.id = v_emp.company_id;

  SELECT sa.shift_id, COALESCE(sa.is_rest_day, false)
    INTO v_shift_id, v_is_rest
    FROM public.schedule_assignments sa
   WHERE sa.employee_id = p_employee_id
     AND sa.work_date = p_business_date
     AND COALESCE(sa.status, 'published') IN ('published', 'draft')
   ORDER BY CASE WHEN sa.status = 'published' THEN 0 ELSE 1 END, sa.roster_version DESC
   LIMIT 1;

  IF v_shift_id IS NOT NULL THEN
    SELECT s.start_time, s.end_time, COALESCE(s.grace_minutes_arrival, 15)
      INTO v_sched_in, v_sched_out, v_grace_in
      FROM public.shifts s
     WHERE s.id = v_shift_id;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.requests r
     WHERE r.employee_id = p_employee_id
       AND r.type::text = 'leave'
       AND r.status::text = 'approved'
       AND p_business_date BETWEEN r.start_date AND r.end_date
  ) INTO v_on_leave;

  IF to_regclass('public.punches') IS NOT NULL THEN
    SELECT
      min(p.punch_time) FILTER (WHERE lower(COALESCE(p.punch_type::text, '')) IN ('in', 'check_in')),
      max(p.punch_time) FILTER (WHERE lower(COALESCE(p.punch_type::text, '')) IN ('out', 'check_out'))
      INTO v_first_in, v_last_out
      FROM public.punches p
     WHERE p.employee_id = p_employee_id
       AND (p.punch_time AT TIME ZONE v_tz)::date = p_business_date
       AND COALESCE(p.approval_status, 'approved') <> 'rejected';
  END IF;

  IF v_first_in IS NOT NULL AND v_last_out IS NOT NULL AND v_last_out > v_first_in THEN
    v_worked_minutes := FLOOR(EXTRACT(EPOCH FROM (v_last_out - v_first_in)) / 60)::integer;
  END IF;

  IF v_first_in IS NOT NULL THEN
    IF v_sched_in IS NOT NULL THEN
      v_late_minutes := GREATEST(
        0,
        FLOOR(EXTRACT(EPOCH FROM ((v_first_in AT TIME ZONE v_tz)::time - v_sched_in)) / 60)::integer - v_grace_in
      );
    END IF;
    IF v_last_out IS NOT NULL AND v_sched_out IS NOT NULL THEN
      v_early_minutes := GREATEST(
        0,
        FLOOR(EXTRACT(EPOCH FROM (v_sched_out - (v_last_out AT TIME ZONE v_tz)::time)) / 60)::integer
      );
    END IF;
    IF v_worked_minutes > 480 THEN
      v_overtime_minutes := v_worked_minutes - 480;
    END IF;
    v_status := CASE WHEN v_late_minutes > 0 THEN 'late' ELSE 'present' END;
  ELSIF v_on_leave THEN
    v_status := 'leave';
  ELSIF v_is_rest THEN
    v_status := 'rest_day';
  ELSE
    v_status := 'absent';
  END IF;

  SELECT id INTO v_rec_id
    FROM public.attendance_records
   WHERE employee_id = p_employee_id
     AND work_date = p_business_date
   LIMIT 1;

  IF v_rec_id IS NOT NULL THEN
    UPDATE public.attendance_records
       SET company_id = COALESCE(company_id, v_emp.company_id),
           shift_id = COALESCE(v_shift_id, shift_id),
           scheduled_in = COALESCE(v_sched_in, scheduled_in),
           scheduled_out = COALESCE(v_sched_out, scheduled_out),
           check_in = COALESCE(v_first_in, check_in),
           check_out = COALESCE(v_last_out, check_out),
           status = v_status,
           late_minutes = v_late_minutes,
           early_departure_minutes = v_early_minutes,
           worked_minutes = v_worked_minutes,
           worked_hours = ROUND((v_worked_minutes / 60.0)::numeric, 2),
           overtime_minutes = v_overtime_minutes,
           updated_at = now()
     WHERE id = v_rec_id;
  ELSE
    INSERT INTO public.attendance_records (
      company_id, employee_id, work_date, shift_id,
      scheduled_in, scheduled_out, check_in, check_out,
      status, late_minutes, early_departure_minutes,
      worked_minutes, worked_hours, overtime_minutes, updated_at
    ) VALUES (
      v_emp.company_id, p_employee_id, p_business_date, v_shift_id,
      v_sched_in, v_sched_out, v_first_in, v_last_out,
      v_status, v_late_minutes, v_early_minutes,
      v_worked_minutes, ROUND((v_worked_minutes / 60.0)::numeric, 2), v_overtime_minutes, now()
    )
    RETURNING id INTO v_rec_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'attendance_record_id', v_rec_id,
    'employee_id', p_employee_id,
    'work_date', p_business_date,
    'status', v_status,
    'worked_minutes', v_worked_minutes,
    'late_minutes', v_late_minutes,
    'overtime_minutes', v_overtime_minutes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_attendance_day(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_attendance_day(uuid, date) TO authenticated, service_role;

-- 7.3 public.process_my_attendance_day
CREATE OR REPLACE FUNCTION public.process_my_attendance_day(
  p_business_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_my_emp_id uuid;
  v_comp_id uuid;
  v_tz text := 'Asia/Riyadh';
  v_target_date date;
BEGIN
  IF auth.role() <> 'service_role' AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_my_emp_id := private_sec.resolve_my_employee_id();
  IF v_my_emp_id IS NULL THEN
    RAISE EXCEPTION 'لا يوجد ملف موظف مرتبط بحسابك الحالي.' USING ERRCODE = 'P0002';
  END IF;

  SELECT company_id INTO v_comp_id FROM public.employees WHERE id = v_my_emp_id;
  SELECT COALESCE(NULLIF(btrim(timezone), ''), 'Asia/Riyadh') INTO v_tz FROM public.companies WHERE id = v_comp_id;
  v_target_date := COALESCE(p_business_date, (now() AT TIME ZONE v_tz)::date);

  RETURN public.process_attendance_day(v_my_emp_id, v_target_date);
END;
$$;

REVOKE ALL ON FUNCTION public.process_my_attendance_day(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_my_attendance_day(date) TO authenticated, service_role;

-- 7.4 public.process_company_attendance_range
CREATE OR REPLACE FUNCTION public.process_company_attendance_range(
  p_from_date date,
  p_to_date date,
  p_company_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_target_comp_id uuid;
  v_emp record;
  v_curr_date date;
  v_count integer := 0;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_from_date IS NULL OR p_to_date IS NULL OR p_from_date > p_to_date THEN
    RAISE EXCEPTION 'نطاق التواريخ غير صالح لمعالجة الحضور.' USING ERRCODE = '22023';
  END IF;

  IF (p_to_date - p_from_date) > 93 THEN
    RAISE EXCEPTION 'نطاق المعالجة المجمعة لا يمكن أن يتجاوز 93 يوماً في العملية الواحدة.' USING ERRCODE = '22023';
  END IF;

  v_target_comp_id := private_sec.resolve_my_company_id(p_company_id);
  IF v_target_comp_id IS NULL THEN
    RAISE EXCEPTION 'معرف الشركة غير محدد.' USING ERRCODE = '22023';
  END IF;

  IF NOT v_is_service AND NOT private_sec.can_manage_attendance_company(v_target_comp_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بتشغيل معالجة الحضور المجمعة لهذه المنشأة.' USING ERRCODE = '42501';
  END IF;

  FOR v_emp IN
    SELECT e.id
      FROM public.employees e
     WHERE e.company_id = v_target_comp_id
       AND e.status::text IN ('active', 'probation', 'on_leave')
  LOOP
    v_curr_date := p_from_date;
    WHILE v_curr_date <= p_to_date LOOP
      PERFORM public.process_attendance_day(v_emp.id, v_curr_date);
      v_curr_date := v_curr_date + 1;
      v_count := v_count + 1;
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'company_id', v_target_comp_id,
    'processed_days', v_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_company_attendance_range(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_company_attendance_range(date, date, uuid) TO authenticated, service_role;

-- 7.5 public.close_attendance_period
CREATE OR REPLACE FUNCTION public.close_attendance_period(
  p_period_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_period public.attendance_periods%ROWTYPE;
  v_emp record;
  v_snapshot_count integer := 0;
  v_present integer;
  v_absent integer;
  v_rest integer;
  v_leave integer;
  v_late_mins integer;
  v_early_mins integer;
  v_worked_hrs numeric(7,2);
  v_ot_hrs numeric(7,2);
  v_violations integer;
  v_hash text;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول لإغلاق فترة الحضور.' USING ERRCODE = '42501';
  END IF;

  IF p_period_id IS NULL THEN
    RAISE EXCEPTION 'معرف فترة الحضور مطلوب.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_period FROM public.attendance_periods WHERE id = p_period_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'فترة الحضور المحددة غير موجودة.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT private_sec.can_manage_attendance_company(v_period.company_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بإغلاق فترة الحضور والانصراف لهذه المنشأة.' USING ERRCODE = '42501';
  END IF;

  IF v_period.status NOT IN ('open', 'reopened') THEN
    RAISE EXCEPTION 'لا يمكن إغلاق فترة حضور حالتها الحالية (%).', v_period.status USING ERRCODE = '22023';
  END IF;

  FOR v_emp IN
    SELECT e.id AS employee_id
      FROM public.employees e
     WHERE e.company_id = v_period.company_id
       AND (e.hire_date IS NULL OR e.hire_date <= v_period.to_date)
       AND (e.status::text IN ('active', 'probation', 'on_leave') OR (e.exit_date IS NOT NULL AND e.exit_date >= v_period.from_date))
  LOOP
    SELECT
      count(*) FILTER (WHERE ar.status::text IN ('present', 'late', 'remote')),
      count(*) FILTER (WHERE ar.status::text = 'absent'),
      count(*) FILTER (WHERE ar.status::text IN ('rest_day', 'holiday')),
      count(*) FILTER (WHERE ar.status::text = 'leave'),
      COALESCE(SUM(COALESCE(ar.late_minutes, 0)), 0),
      COALESCE(SUM(COALESCE(ar.early_departure_minutes, 0)), 0),
      COALESCE(SUM(COALESCE(ar.worked_hours, 0)), 0),
      ROUND((COALESCE(SUM(COALESCE(ar.overtime_minutes, 0)), 0) / 60.0)::numeric, 2),
      COALESCE(SUM(COALESCE(ar.violations_count, 0)), 0)
      INTO v_present, v_absent, v_rest, v_leave, v_late_mins, v_early_mins, v_worked_hrs, v_ot_hrs, v_violations
      FROM public.attendance_records ar
     WHERE ar.employee_id = v_emp.employee_id
       AND ar.work_date BETWEEN v_period.from_date AND v_period.to_date;

    v_hash := md5(
      v_period.id::text || ':' || v_period.version::text || ':' || v_emp.employee_id::text
      || ':' || v_present || ':' || v_absent || ':' || v_worked_hrs
    );

    INSERT INTO public.attendance_payroll_snapshots (
      company_id, period_id, employee_id, version,
      total_expected_days, total_present_days, total_absent_days, total_rest_days, total_leave_days,
      total_late_minutes, total_early_departure_minutes, total_worked_hours,
      regular_overtime_hours, unexcused_absence_days, violations_count, snapshot_hash
    ) VALUES (
      v_period.company_id, v_period.id, v_emp.employee_id, v_period.version,
      GREATEST(0, (v_period.to_date - v_period.from_date + 1) - v_rest),
      v_present, v_absent, v_rest, v_leave,
      v_late_mins, v_early_mins, v_worked_hrs,
      v_ot_hrs, v_absent, v_violations, v_hash
    )
    ON CONFLICT (period_id, employee_id, version) DO NOTHING;

    v_snapshot_count := v_snapshot_count + 1;
  END LOOP;

  UPDATE public.attendance_periods
     SET status = 'closed',
         closed_by = v_uid,
         closed_at = now(),
         updated_at = now()
   WHERE id = p_period_id;

  RETURN jsonb_build_object(
    'ok', true,
    'period_id', p_period_id,
    'version', v_period.version,
    'snapshots_created', v_snapshot_count,
    'status', 'closed'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.close_attendance_period(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_attendance_period(uuid) TO authenticated, service_role;

-- 7.6 public.reopen_attendance_period
CREATE OR REPLACE FUNCTION public.reopen_attendance_period(
  p_period_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_period public.attendance_periods%ROWTYPE;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR btrim(p_reason) = '' THEN
    RAISE EXCEPTION 'سبب إعادة فتح فترة الحضور إلزامي.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_period FROM public.attendance_periods WHERE id = p_period_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'فترة الحضور غير موجودة.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_period.company_id) THEN
    RAISE EXCEPTION 'غير مصرح: إعادة فتح فترة الحضور متاحة لمسؤولي الموارد البشرية لنفس المنشأة فقط.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.attendance_periods
     SET status = 'reopened',
         version = version + 1,
         reopened_by = v_uid,
         reopened_at = now(),
         reopen_reason = btrim(p_reason),
         updated_at = now()
   WHERE id = p_period_id;

  RETURN jsonb_build_object(
    'ok', true,
    'period_id', p_period_id,
    'new_version', v_period.version + 1,
    'status', 'reopened'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reopen_attendance_period(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reopen_attendance_period(uuid, text) TO authenticated, service_role;

-- 7.7 public.resolve_attendance_exception
CREATE OR REPLACE FUNCTION public.resolve_attendance_exception(
  p_exception_id uuid,
  p_resolution_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_exc public.attendance_exceptions%ROWTYPE;
  v_my_emp_id uuid;
  v_is_direct_manager boolean := false;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_resolution_note IS NULL OR btrim(p_resolution_note) = '' THEN
    RAISE EXCEPTION 'ملاحظة المعالجة إلزامية لإغلاق الاستثناء.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_exc FROM public.attendance_exceptions WHERE id = p_exception_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'استثناء الدوام غير موجود.' USING ERRCODE = 'P0002';
  END IF;

  v_my_emp_id := private_sec.resolve_my_employee_id(v_exc.company_id);

  SELECT EXISTS (
    SELECT 1 FROM public.employees e
    WHERE e.id = v_exc.employee_id AND e.manager_id = v_my_emp_id
  ) INTO v_is_direct_manager;

  IF NOT v_is_service AND NOT (
    private_sec.can_manage_attendance_company(v_exc.company_id)
    OR (v_is_direct_manager AND public.can_access_core_company(v_exc.company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح لك بمعالجة استثناء دوام خارج نطاق منشأتك أو فريقك المباشر.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.attendance_exceptions
     SET resolved = true,
         resolved_by = v_uid,
         resolved_at = now(),
         resolution_note = btrim(p_resolution_note)
   WHERE id = p_exception_id;

  RETURN jsonb_build_object(
    'ok', true,
    'exception_id', p_exception_id,
    'resolved', true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_attendance_exception(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_attendance_exception(uuid, text) TO authenticated, service_role;

-- ============================================================================
-- 8. GROUP 4: SHIFTS & ROSTERS ENGINE RPCs (9)
-- ============================================================================

-- 8.1 public.create_roster_period
CREATE OR REPLACE FUNCTION public.create_roster_period(
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_company_id uuid;
  v_name text;
  v_start date;
  v_end date;
  v_timezone text;
  v_notes text;
  v_new_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_company_id := private_sec.resolve_my_company_id(NULLIF(p_payload->>'company_id', '')::uuid);
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'معرّف المنشأة مطلوب لإنشاء فترة جدولة' USING ERRCODE = '22023';
  END IF;

  IF NOT v_is_service AND NOT private_sec.can_manage_attendance_company(v_company_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بإنشاء فترات الجدولة لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  v_name := btrim(COALESCE(p_payload->>'name', ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'اسم فترة الجدولة إلزامي' USING ERRCODE = '22023';
  END IF;

  v_start := NULLIF(COALESCE(p_payload->>'startDate', p_payload->>'period_start', p_payload->>'start_date'), '')::date;
  v_end := NULLIF(COALESCE(p_payload->>'endDate', p_payload->>'period_end', p_payload->>'end_date'), '')::date;
  IF v_start IS NULL OR v_end IS NULL OR v_end < v_start THEN
    RAISE EXCEPTION 'تاريخ بداية ونهاية فترة الجدولة غير صالحين' USING ERRCODE = '22023';
  END IF;

  v_timezone := NULLIF(btrim(COALESCE(p_payload->>'timezone', '')), '');
  IF v_timezone IS NULL THEN
    SELECT COALESCE(NULLIF(btrim(timezone), ''), 'Asia/Riyadh') INTO v_timezone FROM public.companies WHERE id = v_company_id;
  END IF;
  v_notes := p_payload->>'notes';

  INSERT INTO public.roster_periods (
    company_id, name, period_start, period_end, status, version, timezone, notes, created_by
  ) VALUES (
    v_company_id, v_name, v_start, v_end, 'draft', 1, v_timezone, v_notes, v_uid
  )
  RETURNING id INTO v_new_id;

  INSERT INTO public.roster_audit_logs (
    company_id, roster_period_id, action, entity_type, entity_id, actor_id, details
  ) VALUES (
    v_company_id, v_new_id, 'period_created', 'roster_period', v_new_id, v_uid,
    jsonb_build_object('name', v_name, 'start', v_start, 'end', v_end)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_new_id,
    'name', v_name,
    'startDate', v_start,
    'endDate', v_end,
    'timezone', v_timezone,
    'status', 'draft',
    'version', 1
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_roster_period(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_roster_period(jsonb) TO authenticated, service_role;

-- 8.2 public.update_roster_period
CREATE OR REPLACE FUNCTION public.update_roster_period(
  p_roster_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_period public.roster_periods%ROWTYPE;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_period FROM public.roster_periods WHERE id = p_roster_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'فترة الجدولة غير موجودة' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT private_sec.can_manage_attendance_company(v_period.company_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بتعديل فترة الجدولة لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF v_period.status IN ('published', 'locked') THEN
    RAISE EXCEPTION 'لا يمكن تعديل فترة جدولة منشورة أو مقفلة مباشرة.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.roster_periods
     SET name = COALESCE(NULLIF(btrim(p_payload->>'name'), ''), name),
         period_start = COALESCE(NULLIF(COALESCE(p_payload->>'startDate', p_payload->>'period_start'), '')::date, period_start),
         period_end = COALESCE(NULLIF(COALESCE(p_payload->>'endDate', p_payload->>'period_end'), '')::date, period_end),
         timezone = COALESCE(NULLIF(btrim(p_payload->>'timezone'), ''), timezone),
         notes = COALESCE(p_payload->>'notes', notes),
         updated_at = now()
   WHERE id = p_roster_id;

  RETURN jsonb_build_object('ok', true, 'id', p_roster_id, 'status', v_period.status);
END;
$$;

REVOKE ALL ON FUNCTION public.update_roster_period(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_roster_period(uuid, jsonb) TO authenticated, service_role;

-- 8.3 public.set_roster_assignment
CREATE OR REPLACE FUNCTION public.set_roster_assignment(
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_period_id uuid;
  v_period public.roster_periods%ROWTYPE;
  v_emp_id uuid;
  v_emp public.employees%ROWTYPE;
  v_shift_id uuid;
  v_shift public.shifts%ROWTYPE;
  v_work_date date;
  v_is_rest boolean;
  v_loc_id uuid;
  v_asg_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_period_id := NULLIF(COALESCE(p_payload->>'roster_period_id', p_payload->>'rosterPeriodId'), '')::uuid;
  IF v_period_id IS NULL THEN
    RAISE EXCEPTION 'معرف فترة الجدولة إلزامي' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_period FROM public.roster_periods WHERE id = v_period_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'فترة الجدولة غير موجودة' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT private_sec.can_manage_attendance_company(v_period.company_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بتعديل إسنادات الجدول لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF v_period.status IN ('published', 'locked') THEN
    RAISE EXCEPTION 'لا يمكن تعديل إسنادات فترة جدولة منشورة أو مقفلة مباشرة.' USING ERRCODE = '22023';
  END IF;

  v_emp_id := NULLIF(COALESCE(p_payload->>'employee_id', p_payload->>'employeeId'), '')::uuid;
  SELECT * INTO v_emp FROM public.employees WHERE id = v_emp_id AND company_id = v_period.company_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الموظف غير موجود أو لا ينتمي إلى نفس المنشأة' USING ERRCODE = '22023';
  END IF;

  v_work_date := NULLIF(COALESCE(p_payload->>'work_date', p_payload->>'date'), '')::date;
  IF v_work_date IS NULL OR v_work_date < v_period.period_start OR v_work_date > v_period.period_end THEN
    RAISE EXCEPTION 'تاريخ العمل يقع خارج نطاق فترة الجدولة' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.attendance_periods ap
     WHERE ap.company_id = v_period.company_id
       AND ap.status IN ('closed', 'exported_to_payroll')
       AND v_work_date BETWEEN ap.from_date AND ap.to_date
  ) THEN
    RAISE EXCEPTION 'لا يمكن تعديل جدول العمل: يقع التاريخ ضمن فترة حضور مغلقة رسمياً' USING ERRCODE = '22023';
  END IF;

  v_is_rest := COALESCE(NULLIF(COALESCE(p_payload->>'is_rest_day', p_payload->>'isRestDay'), '')::boolean, false);
  v_shift_id := NULLIF(COALESCE(p_payload->>'shift_id', p_payload->>'shiftId'), '')::uuid;

  IF NOT v_is_rest THEN
    IF v_shift_id IS NULL THEN
      RAISE EXCEPTION 'تحديد الوردية إلزامي لأيام العمل' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_shift FROM public.shifts WHERE id = v_shift_id AND (company_id IS NULL OR company_id = v_period.company_id);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'الوردية غير موجودة أو تابعة لمنشأة أخرى' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_loc_id := NULLIF(COALESCE(p_payload->>'work_location_id', p_payload->>'workLocationId'), '')::uuid;

  INSERT INTO public.schedule_assignments (
    company_id, roster_period_id, employee_id, work_date,
    shift_id, roster_version, shift_version, shift_name_ar, shift_color,
    is_rest_day, work_location_id, status, source, notes, created_by
  ) VALUES (
    v_period.company_id, v_period_id, v_emp_id, v_work_date,
    v_shift_id, v_period.version, COALESCE(v_shift.version, 1),
    CASE WHEN v_is_rest THEN 'راحة أسبوعية' ELSE v_shift.name_ar END,
    CASE WHEN v_is_rest THEN '#94a3b8' ELSE v_shift.color END,
    v_is_rest, v_loc_id, 'draft',
    COALESCE(NULLIF(p_payload->>'source', ''), 'manual'),
    p_payload->>'notes',
    v_uid
  )
  ON CONFLICT (roster_period_id, employee_id, work_date) WHERE roster_period_id IS NOT NULL
  DO UPDATE SET
    shift_id = EXCLUDED.shift_id,
    shift_version = EXCLUDED.shift_version,
    shift_name_ar = EXCLUDED.shift_name_ar,
    shift_color = EXCLUDED.shift_color,
    is_rest_day = EXCLUDED.is_rest_day,
    work_location_id = EXCLUDED.work_location_id,
    source = EXCLUDED.source,
    notes = EXCLUDED.notes,
    updated_at = now()
  RETURNING id INTO v_asg_id;

  -- Mirror to public.roster_assignments for dual-table consistency
  INSERT INTO public.roster_assignments (
    id, company_id, roster_period_id, employee_id, work_date,
    shift_id, roster_version, shift_version, shift_name_ar, shift_color,
    is_rest_day, work_location_id, status, source, notes, created_by
  ) VALUES (
    v_asg_id, v_period.company_id, v_period_id, v_emp_id, v_work_date,
    v_shift_id, v_period.version, COALESCE(v_shift.version, 1),
    CASE WHEN v_is_rest THEN 'راحة أسبوعية' ELSE v_shift.name_ar END,
    CASE WHEN v_is_rest THEN '#94a3b8' ELSE v_shift.color END,
    v_is_rest, v_loc_id, 'draft',
    COALESCE(NULLIF(p_payload->>'source', ''), 'manual'),
    p_payload->>'notes',
    v_uid
  )
  ON CONFLICT (roster_period_id, employee_id, work_date)
  DO UPDATE SET
    shift_id = EXCLUDED.shift_id,
    shift_version = EXCLUDED.shift_version,
    shift_name_ar = EXCLUDED.shift_name_ar,
    shift_color = EXCLUDED.shift_color,
    is_rest_day = EXCLUDED.is_rest_day,
    work_location_id = EXCLUDED.work_location_id,
    source = EXCLUDED.source,
    notes = EXCLUDED.notes,
    updated_at = now();

  RETURN jsonb_build_object('ok', true, 'id', v_asg_id, 'employee_id', v_emp_id, 'work_date', v_work_date);
END;
$$;

REVOKE ALL ON FUNCTION public.set_roster_assignment(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_roster_assignment(jsonb) TO authenticated, service_role;

-- 8.4 public.delete_roster_assignment
CREATE OR REPLACE FUNCTION public.delete_roster_assignment(
  p_assignment_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_asg public.schedule_assignments%ROWTYPE;
  v_period public.roster_periods%ROWTYPE;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_asg FROM public.schedule_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'إسناد الوردية غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT private_sec.can_manage_attendance_company(v_asg.company_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بحذف إسناد وردية خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;

  IF v_asg.roster_period_id IS NOT NULL THEN
    SELECT * INTO v_period FROM public.roster_periods WHERE id = v_asg.roster_period_id;
    IF v_period.status IN ('published', 'locked') THEN
      RAISE EXCEPTION 'لا يمكن حذف إسناد وردية لجدول معتمد أو مقفل مباشرة' USING ERRCODE = '22023';
    END IF;
  END IF;

  DELETE FROM public.schedule_assignments WHERE id = p_assignment_id;
  DELETE FROM public.roster_assignments WHERE id = p_assignment_id;

  RETURN jsonb_build_object('ok', true, 'id', p_assignment_id);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_roster_assignment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_roster_assignment(uuid) TO authenticated, service_role;

-- 8.5 public.publish_roster
CREATE OR REPLACE FUNCTION public.publish_roster(
  p_roster_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_target public.roster_periods%ROWTYPE;
  v_old_published_id uuid;
  v_published_count integer := 0;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_target FROM public.roster_periods WHERE id = p_roster_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'فترة الجدولة غير موجودة' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT private_sec.can_manage_attendance_company(v_target.company_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بنشر جدول الورديات لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF v_target.status NOT IN ('draft', 'ready', 'validation_failed') THEN
    RAISE EXCEPTION 'فترة الجدولة بحالة (%) ولا يمكن نشرها مجدداً', v_target.status USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.attendance_periods ap
     WHERE ap.company_id = v_target.company_id
       AND ap.status IN ('closed', 'exported_to_payroll')
       AND ap.from_date <= v_target.period_end
       AND ap.to_date >= v_target.period_start
  ) THEN
    RAISE EXCEPTION 'لا يمكن نشر الجدول: يتقاطع مع فترات حضور مقفلة' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.roster_periods rp
     WHERE rp.company_id = v_target.company_id
       AND rp.status = 'published'
       AND rp.id <> p_roster_id
       AND rp.period_start <= v_target.period_end
       AND rp.period_end >= v_target.period_start
       AND NOT (rp.period_start = v_target.period_start AND rp.period_end = v_target.period_end)
  ) THEN
    RAISE EXCEPTION 'لا يمكن اعتماد ونشر الجدول: يوجد جدول منشور متداخل مع هذه الفترة' USING ERRCODE = '22023';
  END IF;

  SELECT id INTO v_old_published_id
    FROM public.roster_periods
   WHERE company_id = v_target.company_id
     AND period_start = v_target.period_start
     AND period_end = v_target.period_end
     AND status = 'published'
     AND id <> p_roster_id
   LIMIT 1;

  IF v_old_published_id IS NOT NULL THEN
    UPDATE public.roster_periods SET status = 'superseded', updated_at = now() WHERE id = v_old_published_id;
    UPDATE public.schedule_assignments SET status = 'archived', updated_at = now() WHERE roster_period_id = v_old_published_id;
    UPDATE public.roster_assignments SET status = 'archived', updated_at = now() WHERE roster_period_id = v_old_published_id;
  END IF;

  UPDATE public.schedule_assignments
     SET status = 'published',
         published_at = now(),
         updated_at = now()
   WHERE roster_period_id = p_roster_id;
  GET DIAGNOSTICS v_published_count = ROW_COUNT;

  UPDATE public.roster_assignments
     SET status = 'published',
         published_at = now(),
         updated_at = now()
   WHERE roster_period_id = p_roster_id;

  UPDATE public.roster_periods
     SET status = 'published',
         published_by = v_uid,
         published_at = now(),
         updated_at = now()
   WHERE id = p_roster_id;

  INSERT INTO public.roster_audit_logs (
    company_id, roster_period_id, action, entity_type, entity_id, actor_id, details
  ) VALUES (
    v_target.company_id, p_roster_id, 'published', 'roster_period', p_roster_id, v_uid,
    jsonb_build_object('published_assignments', v_published_count, 'version', v_target.version)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'published_assignments', v_published_count,
    'roster_version', v_target.version,
    'message', format('تم نشر جدول الورديات بنجاح (%s إسناد)', v_published_count)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.publish_roster(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_roster(uuid) TO authenticated, service_role;

-- 8.6 public.create_shift_swap_request
CREATE OR REPLACE FUNCTION public.create_shift_swap_request(
  p_requester_assignment_id uuid,
  p_target_employee_id uuid,
  p_target_assignment_id uuid,
  p_reason text,
  p_requester_employee_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_my_emp_id uuid;
  v_req_emp_id uuid;
  v_emp_req public.employees%ROWTYPE;
  v_emp_tgt public.employees%ROWTYPE;
  v_asg_req public.schedule_assignments%ROWTYPE;
  v_asg_tgt public.schedule_assignments%ROWTYPE;
  v_swap_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_my_emp_id := private_sec.resolve_my_employee_id();

  IF p_requester_employee_id IS NOT NULL AND (v_my_emp_id IS NULL OR v_my_emp_id <> p_requester_employee_id) THEN
    SELECT * INTO v_emp_req FROM public.employees WHERE id = p_requester_employee_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'الموظف صاحب الطلب غير موجود' USING ERRCODE = 'P0002';
    END IF;
    IF NOT v_is_service AND NOT private_sec.can_manage_attendance_company(v_emp_req.company_id) THEN
      RAISE EXCEPTION 'غير مصرح لك بتقديم طلب تبادل وردية نيابة عن موظف آخر' USING ERRCODE = '42501';
    END IF;
    v_req_emp_id := p_requester_employee_id;
  ELSE
    IF v_my_emp_id IS NULL THEN
      RAISE EXCEPTION 'تعذر التحقق من هوية الموظف مقدم الطلب' USING ERRCODE = '42501';
    END IF;
    v_req_emp_id := v_my_emp_id;
    SELECT * INTO v_emp_req FROM public.employees WHERE id = v_req_emp_id;
  END IF;

  IF p_target_employee_id = v_req_emp_id THEN
    RAISE EXCEPTION 'لا يمكن تقديم طلب تبادل وردية مع نفس الموظف' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_emp_tgt FROM public.employees WHERE id = p_target_employee_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الموظف المستهدف غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF v_emp_req.company_id <> v_emp_tgt.company_id THEN
    RAISE EXCEPTION 'لا يمكن التبادل بين موظفين من منشآت مختلفة' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_asg_req FROM public.schedule_assignments WHERE id = p_requester_assignment_id;
  SELECT * INTO v_asg_tgt FROM public.schedule_assignments WHERE id = p_target_assignment_id;
  IF v_asg_req.id IS NULL OR v_asg_tgt.id IS NULL THEN
    RAISE EXCEPTION 'أحد إسنادات الورديات المحددة غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF v_asg_req.employee_id <> v_req_emp_id OR v_asg_tgt.employee_id <> p_target_employee_id THEN
    RAISE EXCEPTION 'إسنادات الورديات لا تطابق الموظفين المحددين' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.shift_swap_requests (
    company_id, requester_employee_id, requester_assignment_id,
    target_employee_id, target_assignment_id,
    status, reason, created_by
  ) VALUES (
    v_emp_req.company_id, v_req_emp_id, p_requester_assignment_id,
    p_target_employee_id, p_target_assignment_id,
    'pending_approval', COALESCE(NULLIF(btrim(p_reason), ''), 'طلب تبادل وردية'), v_uid
  )
  RETURNING id INTO v_swap_id;

  RETURN jsonb_build_object(
    'ok', true,
    'swap_request_id', v_swap_id,
    'status', 'pending_approval',
    'message', 'تم تقديم طلب تبادل الوردية بنجاح وهو قيد المراجعة'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_shift_swap_request(uuid, uuid, uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_shift_swap_request(uuid, uuid, uuid, text, uuid) TO authenticated, service_role;

-- 8.7 public.approve_shift_swap
DROP FUNCTION IF EXISTS public.approve_shift_swap(uuid);
DROP FUNCTION IF EXISTS public.approve_shift_swap(uuid, text);
CREATE OR REPLACE FUNCTION public.approve_shift_swap(
  p_swap_request_id uuid,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_swap public.shift_swap_requests%ROWTYPE;
  v_asg_req public.schedule_assignments%ROWTYPE;
  v_asg_tgt public.schedule_assignments%ROWTYPE;
  v_emp_req public.employees%ROWTYPE;
  v_emp_tgt public.employees%ROWTYPE;
  v_my_emp_id uuid;
  v_temp_shift uuid;
  v_temp_rest boolean;
  v_temp_loc uuid;
  v_temp_color text;
  v_temp_name text;
  v_temp_version integer;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_swap FROM public.shift_swap_requests WHERE id = p_swap_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب تبادل الوردية غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF v_swap.status <> 'pending_approval' THEN
    RAISE EXCEPTION 'طلب التبادل ليس قيد الاعتماد (الحالة: %)', v_swap.status USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_emp_req FROM public.employees WHERE id = v_swap.requester_employee_id;
  SELECT * INTO v_emp_tgt FROM public.employees WHERE id = v_swap.target_employee_id;
  v_my_emp_id := private_sec.resolve_my_employee_id(v_swap.company_id);

  IF NOT v_is_service AND v_my_emp_id IS NOT NULL AND v_my_emp_id = v_swap.requester_employee_id THEN
    RAISE EXCEPTION 'غير مصرح: لا يمكن لمقدم طلب التبادل اعتماد طلبه بنفسه' USING ERRCODE = '42501';
  END IF;

  IF NOT v_is_service AND NOT (
    private_sec.can_manage_attendance_company(v_swap.company_id)
    OR (v_my_emp_id IS NOT NULL AND (v_my_emp_id = v_emp_req.manager_id OR v_my_emp_id = v_emp_tgt.manager_id) AND public.can_access_core_company(v_swap.company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح لك باعتماد طلب تبادل الوردية هذا' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_asg_req FROM public.schedule_assignments WHERE id = v_swap.requester_assignment_id FOR UPDATE;
  SELECT * INTO v_asg_tgt FROM public.schedule_assignments WHERE id = v_swap.target_assignment_id FOR UPDATE;
  IF v_asg_req.id IS NULL OR v_asg_tgt.id IS NULL THEN
    RAISE EXCEPTION 'أحد إسنادات الورديات المرتبطة بالطلب لم يعد موجوداً' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.attendance_periods ap
     WHERE ap.company_id = v_swap.company_id
       AND ap.status IN ('closed', 'exported_to_payroll')
       AND (v_asg_req.work_date BETWEEN ap.from_date AND ap.to_date OR v_asg_tgt.work_date BETWEEN ap.from_date AND ap.to_date)
  ) THEN
    RAISE EXCEPTION 'لا يمكن تبديل الورديات ضمن فترة حضور مغلقة' USING ERRCODE = '22023';
  END IF;

  v_temp_shift := v_asg_req.shift_id;
  v_temp_rest := v_asg_req.is_rest_day;
  v_temp_loc := v_asg_req.work_location_id;
  v_temp_color := v_asg_req.shift_color;
  v_temp_name := v_asg_req.shift_name_ar;
  v_temp_version := v_asg_req.shift_version;

  UPDATE public.schedule_assignments
     SET shift_id = v_asg_tgt.shift_id,
         is_rest_day = v_asg_tgt.is_rest_day,
         work_location_id = v_asg_tgt.work_location_id,
         shift_color = v_asg_tgt.shift_color,
         shift_name_ar = v_asg_tgt.shift_name_ar,
         shift_version = v_asg_tgt.shift_version,
         source = 'swap',
         updated_at = now()
   WHERE id = v_asg_req.id;

  UPDATE public.schedule_assignments
     SET shift_id = v_temp_shift,
         is_rest_day = v_temp_rest,
         work_location_id = v_temp_loc,
         shift_color = v_temp_color,
         shift_name_ar = v_temp_name,
         shift_version = v_temp_version,
         source = 'swap',
         updated_at = now()
   WHERE id = v_asg_tgt.id;

  UPDATE public.shift_swap_requests
     SET status = 'approved',
         reviewed_by = v_uid,
         reviewed_at = now(),
         review_notes = COALESCE(p_notes, 'تم اعتماد تبادل الورديتين بنجاح'),
         updated_at = now()
   WHERE id = p_swap_request_id;

  RETURN jsonb_build_object(
    'ok', true,
    'message', 'تم اعتماد طلب تبادل الوردية وتحديث إسنادات الموظفين بنجاح'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.approve_shift_swap(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_shift_swap(uuid, text) TO authenticated, service_role;

-- 8.8 public.reject_shift_swap (EXACT param names from shifts-repository.ts)
DROP FUNCTION IF EXISTS public.reject_shift_swap(uuid, text);
CREATE OR REPLACE FUNCTION public.reject_shift_swap(
  p_swap_request_id uuid,
  p_rejection_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_swap public.shift_swap_requests%ROWTYPE;
  v_emp_req public.employees%ROWTYPE;
  v_emp_tgt public.employees%ROWTYPE;
  v_my_emp_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_swap FROM public.shift_swap_requests WHERE id = p_swap_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب تبادل الوردية غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF v_swap.status <> 'pending_approval' THEN
    RAISE EXCEPTION 'طلب التبادل ليس قيد الاعتماد (الحالة: %)', v_swap.status USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_emp_req FROM public.employees WHERE id = v_swap.requester_employee_id;
  SELECT * INTO v_emp_tgt FROM public.employees WHERE id = v_swap.target_employee_id;
  v_my_emp_id := private_sec.resolve_my_employee_id(v_swap.company_id);

  IF NOT v_is_service AND NOT (
    private_sec.can_manage_attendance_company(v_swap.company_id)
    OR (v_my_emp_id IS NOT NULL AND (v_my_emp_id = v_emp_req.manager_id OR v_my_emp_id = v_emp_tgt.manager_id) AND public.can_access_core_company(v_swap.company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح لك برفض طلب تبادل الوردية هذا' USING ERRCODE = '42501';
  END IF;

  UPDATE public.shift_swap_requests
     SET status = 'rejected',
         rejection_reason = p_rejection_reason,
         reviewed_by = v_uid,
         reviewed_at = now(),
         review_notes = COALESCE(p_rejection_reason, 'تم رفض طلب تبادل الوردية'),
         updated_at = now()
   WHERE id = p_swap_request_id;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 'rejected',
    'message', 'تم رفض طلب تبادل الوردية'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reject_shift_swap(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_shift_swap(uuid, text) TO authenticated, service_role;

-- 8.9 public.get_effective_published_schedule
CREATE OR REPLACE FUNCTION public.get_effective_published_schedule(
  p_employee_id uuid,
  p_work_date date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_target_emp public.employees%ROWTYPE;
  v_my_emp_id uuid;
  v_row record;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_target_emp FROM public.employees WHERE id = p_employee_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الموظف المحدد غير موجود' USING ERRCODE = 'P0002';
  END IF;

  v_my_emp_id := private_sec.resolve_my_employee_id(v_target_emp.company_id);

  IF NOT v_is_service AND NOT (
    private_sec.can_manage_attendance_company(v_target_emp.company_id)
    OR (v_my_emp_id IS NOT NULL AND (v_my_emp_id = p_employee_id OR v_target_emp.manager_id = v_my_emp_id) AND public.can_access_core_company(v_target_emp.company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح: ليس لديك صلاحية للاطلاع على جدول هذا الموظف' USING ERRCODE = '42501';
  END IF;

  SELECT
    sa.id AS assignment_id,
    sa.company_id,
    sa.roster_period_id,
    sa.roster_version,
    sa.employee_id,
    sa.work_date,
    sa.shift_id,
    sa.shift_version,
    sa.is_rest_day,
    sa.work_location_id,
    s.code AS shift_code,
    COALESCE(sa.shift_name_ar, s.name_ar) AS shift_name_ar,
    s.name_en AS shift_name_en,
    s.start_time,
    s.end_time,
    COALESCE(sa.shift_color, s.color) AS shift_color,
    COALESCE(s.grace_minutes_arrival, 15) AS grace_minutes_arrival,
    COALESCE(s.grace_minutes_departure, 15) AS grace_minutes_departure
    INTO v_row
    FROM public.schedule_assignments sa
    LEFT JOIN public.roster_periods rp ON rp.id = sa.roster_period_id
    LEFT JOIN public.shifts s ON s.id = sa.shift_id
   WHERE sa.employee_id = p_employee_id
     AND sa.work_date = p_work_date
     AND sa.status = 'published'
     AND (rp.id IS NULL OR rp.status = 'published')
   ORDER BY sa.roster_version DESC, sa.published_at DESC NULLS LAST
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'assignment_id', v_row.assignment_id,
    'company_id', v_row.company_id,
    'roster_period_id', v_row.roster_period_id,
    'roster_version', v_row.roster_version,
    'employee_id', v_row.employee_id,
    'work_date', v_row.work_date,
    'shift_id', v_row.shift_id,
    'shift_version', v_row.shift_version,
    'is_rest_day', v_row.is_rest_day,
    'work_location_id', v_row.work_location_id,
    'shift_code', v_row.shift_code,
    'shift_name_ar', v_row.shift_name_ar,
    'shift_name_en', v_row.shift_name_en,
    'start_time', v_row.start_time,
    'end_time', v_row.end_time,
    'shift_color', v_row.shift_color,
    'grace_minutes_arrival', v_row.grace_minutes_arrival,
    'grace_minutes_departure', v_row.grace_minutes_departure
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_effective_published_schedule(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_effective_published_schedule(uuid, date) TO authenticated, service_role;

-- ============================================================================
-- 9. GROUP 5: WORKFLOW & APPROVALS ENGINE RPCs (8)
-- ============================================================================

-- 9.1 public.get_workflow_kpis
CREATE OR REPLACE FUNCTION public.get_workflow_kpis(
  p_company_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_cid uuid;
  v_eid uuid;
  v_inbox_pending integer := 0;
  v_my_pending integer := 0;
  v_my_approved integer := 0;
  v_my_rejected integer := 0;
  v_my_returned integer := 0;
  v_overdue_count integer := 0;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_cid := private_sec.resolve_my_company_id(p_company_id);
  IF v_cid IS NOT NULL AND NOT v_is_service AND NOT public.has_role(v_uid, 'super_admin'::public.app_role) THEN
    IF NOT public.can_access_core_company(v_cid) THEN
      RAISE EXCEPTION 'غير مصرح: المنشأة خارج نطاق حسابك' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_eid := private_sec.resolve_my_employee_id(v_cid);

  SELECT count(*)
    INTO v_inbox_pending
    FROM public.requests r
    LEFT JOIN public.employees e ON e.id = r.employee_id
    LEFT JOIN public.approval_steps s
      ON s.request_id = r.id
     AND s.step_order = COALESCE(r.current_step_index, 1)
     AND s.status = 'pending'
   WHERE r.status::text IN ('pending', 'pending_approval', 'submitted')
     AND (v_cid IS NULL OR COALESCE(r.company_id, e.company_id) = v_cid)
     AND (
       s.approver_user_id = v_uid
       OR (v_eid IS NOT NULL AND s.approver_employee_id = v_eid)
       OR (
         v_eid IS NOT NULL AND s.approver_employee_id IS NOT NULL AND EXISTS (
           SELECT 1 FROM public.delegation_rules del
           WHERE del.delegator_id = s.approver_employee_id
             AND del.delegate_id = v_eid
             AND del.status = 'active'
             AND del.start_date <= CURRENT_DATE
             AND del.end_date >= CURRENT_DATE
         )
       )
       OR (
         (v_is_service OR private_sec.hr_can_access_company(COALESCE(r.company_id, e.company_id)))
         AND (v_eid IS NULL OR r.employee_id <> v_eid)
       )
     );

  SELECT
    count(*) FILTER (WHERE r.status::text IN ('pending', 'pending_approval', 'submitted')),
    count(*) FILTER (WHERE r.status::text = 'approved'),
    count(*) FILTER (WHERE r.status::text = 'rejected'),
    count(*) FILTER (WHERE r.status::text = 'returned'),
    count(*) FILTER (WHERE COALESCE(r.is_overdue, false) = true)
    INTO v_my_pending, v_my_approved, v_my_rejected, v_my_returned, v_overdue_count
    FROM public.requests r
   WHERE (v_eid IS NOT NULL AND r.employee_id = v_eid)
      OR r.created_by = v_uid;

  RETURN jsonb_build_object(
    'inboxPending', v_inbox_pending,
    'myPending', v_my_pending,
    'myApproved', v_my_approved,
    'myRejected', v_my_rejected,
    'myReturned', v_my_returned,
    'overdueCount', v_overdue_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_workflow_kpis(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_workflow_kpis(uuid) TO authenticated, service_role;

-- 9.2 public.submit_workflow_request
CREATE OR REPLACE FUNCTION public.submit_workflow_request(
  p_request_type text,
  p_payload jsonb,
  p_on_behalf_of_employee_id uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_emp public.employees%ROWTYPE;
  v_req_id uuid;
  v_ref text;
  v_total_steps integer := 1;
  v_seq integer;
  v_req_type_val text;
  v_req_status_val text;
  v_approver_emp_id uuid;
  v_approver_uid uuid;
  v_approver_role text := 'hr_manager';
  v_due_at timestamptz := now() + interval '48 hours';
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_idempotency_key IS NOT NULL AND btrim(p_idempotency_key) <> '' THEN
    SELECT r.id, r.reference, COALESCE(r.total_steps, 1)
      INTO v_req_id, v_ref, v_total_steps
      FROM public.requests r
     WHERE r.idempotency_key = p_idempotency_key
     LIMIT 1;

    IF v_req_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'ok', true,
        'request_id', v_req_id,
        'reference', v_ref,
        'total_steps', v_total_steps,
        'idempotent', true
      );
    END IF;
  END IF;

  IF p_on_behalf_of_employee_id IS NOT NULL THEN
    SELECT * INTO v_emp FROM public.employees WHERE id = p_on_behalf_of_employee_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'الموظف المحدد غير موجود' USING ERRCODE = 'P0002';
    END IF;
    IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_emp.company_id) THEN
      RAISE EXCEPTION 'غير مصرح لك بتقديم طلبات نيابة عن موظف آخر' USING ERRCODE = '42501';
    END IF;
  ELSE
    SELECT * INTO v_emp
      FROM public.employees
     WHERE id = private_sec.resolve_my_employee_id();
    IF NOT FOUND THEN
      RAISE EXCEPTION 'لا يوجد ملف موظف مرتبط بحساب المستخدم الحالي' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  IF v_emp.company_id IS NULL THEN
    RAISE EXCEPTION 'الموظف غير مرتبط بمنشأة نشطة' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.company_request_number_counters (company_id, current_val, updated_at)
  VALUES (v_emp.company_id, 1, now())
  ON CONFLICT (company_id)
  DO UPDATE SET current_val = company_request_number_counters.current_val + 1, updated_at = now()
  RETURNING current_val INTO v_seq;

  v_ref := 'REQ-' || to_char(CURRENT_DATE, 'YYYY') || '-' || lpad(v_seq::text, 6, '0');
  v_req_type_val := private_sec.resolve_request_type_text(COALESCE(p_request_type, 'general'));
  v_req_status_val := private_sec.resolve_request_status_text('pending');

  IF v_emp.manager_id IS NOT NULL THEN
    v_approver_emp_id := v_emp.manager_id;
    SELECT user_id INTO v_approver_uid FROM public.employees WHERE id = v_emp.manager_id;
    v_approver_role := 'line_manager';
  END IF;

  INSERT INTO public.requests (
    company_id, employee_id, department_id, reference,
    type, status, start_date, end_date, days, amount, reason,
    payload, current_step_index, total_steps, current_approver_role,
    revision_number, idempotency_key, due_at, created_by
  ) VALUES (
    v_emp.company_id,
    v_emp.id,
    v_emp.department_id,
    v_ref,
    v_req_type_val::public.request_type,
    v_req_status_val::public.request_status,
    NULLIF(COALESCE(p_payload->>'startDate', p_payload->>'start_date'), '')::date,
    NULLIF(COALESCE(p_payload->>'endDate', p_payload->>'end_date'), '')::date,
    NULLIF(p_payload->>'days', '')::integer,
    NULLIF(p_payload->>'amount', '')::numeric,
    COALESCE(p_payload->>'reason', ''),
    COALESCE(p_payload, '{}'::jsonb) || jsonb_build_object('request_type', p_request_type),
    1,
    v_total_steps,
    v_approver_role,
    1,
    NULLIF(btrim(COALESCE(p_idempotency_key, '')), ''),
    v_due_at,
    v_uid
  )
  RETURNING id INTO v_req_id;

  INSERT INTO public.approval_steps (
    request_id, step_order, approver_role, approver_user_id, approver_employee_id,
    resolver_type, status, due_at
  ) VALUES (
    v_req_id, 1, v_approver_role, v_approver_uid, v_approver_emp_id,
    CASE WHEN v_approver_emp_id IS NOT NULL THEN 'direct_manager' ELSE 'role' END,
    'pending', v_due_at
  );

  INSERT INTO public.request_timeline (
    request_id, step_number, actor_id, actor_name, actor_role, action, note, revision_number
  ) VALUES (
    v_req_id, 1, v_uid,
    COALESCE(NULLIF(btrim(v_emp.full_name), ''), btrim(COALESCE(v_emp.first_name_ar, '') || ' ' || COALESCE(v_emp.last_name_ar, '')), 'مقدم الطلب'),
    'مقدم الطلب', 'submitted', COALESCE(p_payload->>'reason', 'تم تقديم الطلب'), 1
  );

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', v_req_id,
    'reference', v_ref,
    'total_steps', v_total_steps
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_workflow_request(text, jsonb, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_workflow_request(text, jsonb, uuid, text) TO authenticated, service_role;

-- 9.3 public.decide_workflow_request
CREATE OR REPLACE FUNCTION public.decide_workflow_request(
  p_request_id uuid,
  p_decision text,
  p_note text,
  p_internal_note text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_req public.requests%ROWTYPE;
  v_company_id uuid;
  v_caller_emp public.employees%ROWTYPE;
  v_step public.approval_steps%ROWTYPE;
  v_next_step public.approval_steps%ROWTYPE;
  v_delegation_id uuid;
  v_delegator_id uuid;
  v_is_authorized boolean := false;
  v_is_final boolean := false;
  v_new_status text;
  v_step_order integer;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approved', 'rejected', 'returned') THEN
    RAISE EXCEPTION 'قرار غير صالح: يجب أن يكون approved أو rejected أو returned' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_req FROM public.requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الطلب غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF v_req.status::text NOT IN ('pending', 'pending_approval', 'submitted') THEN
    RAISE EXCEPTION 'تمت معالجة هذا الطلب مسبقاً (الحالة الحالية: %)', v_req.status::text USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(v_req.company_id, e.company_id)
    INTO v_company_id
    FROM public.employees e
   WHERE e.id = v_req.employee_id;

  SELECT * INTO v_caller_emp
    FROM public.employees
   WHERE id = private_sec.resolve_my_employee_id(v_company_id);

  IF NOT v_is_service AND (v_req.employee_id = v_caller_emp.id OR v_req.created_by = v_uid) THEN
    RAISE EXCEPTION 'محاولة مرفوضة: لا يمكن لمقدم الطلب اعتماد طلبه بنفسه' USING ERRCODE = '42501';
  END IF;

  v_step_order := COALESCE(v_req.current_step_index, 1);

  SELECT * INTO v_step
    FROM public.approval_steps
   WHERE request_id = p_request_id
     AND step_order = v_step_order
   FOR UPDATE;

  IF v_is_service THEN
    v_is_authorized := true;
  ELSE
    IF v_step.id IS NOT NULL AND (
      (v_step.approver_user_id IS NOT NULL AND v_step.approver_user_id = v_uid)
      OR (v_step.approver_employee_id IS NOT NULL AND v_step.approver_employee_id = v_caller_emp.id)
    ) AND public.can_access_core_company(v_company_id) THEN
      v_is_authorized := true;
    END IF;

    IF NOT v_is_authorized AND v_caller_emp.id IS NOT NULL AND v_step.approver_employee_id IS NOT NULL THEN
      SELECT d.id, d.delegator_id INTO v_delegation_id, v_delegator_id
        FROM public.delegation_rules d
       WHERE d.delegator_id = v_step.approver_employee_id
         AND d.delegate_id = v_caller_emp.id
         AND d.status = 'active'
         AND d.start_date <= CURRENT_DATE
         AND d.end_date >= CURRENT_DATE
       LIMIT 1;
      IF v_delegation_id IS NOT NULL AND public.can_access_core_company(v_company_id) THEN
        v_is_authorized := true;
      END IF;
    END IF;

    IF NOT v_is_authorized AND private_sec.hr_can_access_company(v_company_id) THEN
      v_is_authorized := true;
    END IF;
  END IF;

  IF NOT v_is_authorized THEN
    RAISE EXCEPTION 'غير مصرح لك باتخاذ قرار على هذا الطلب' USING ERRCODE = '42501';
  END IF;

  IF v_step.id IS NOT NULL THEN
    UPDATE public.approval_steps
       SET status = p_decision,
           acted_by = v_uid,
           acted_at = now(),
           note = p_note,
           internal_note = p_internal_note,
           delegation_rule_id = v_delegation_id
     WHERE id = v_step.id;
  END IF;

  IF p_decision = 'approved' THEN
    SELECT * INTO v_next_step
      FROM public.approval_steps
     WHERE request_id = p_request_id
       AND step_order = v_step_order + 1
     FOR UPDATE;

    IF v_next_step.id IS NOT NULL THEN
      UPDATE public.approval_steps
         SET status = 'pending',
             due_at = now() + interval '48 hours'
       WHERE id = v_next_step.id;

      UPDATE public.requests
         SET current_step_index = v_step_order + 1,
             current_approver_role = v_next_step.approver_role,
             due_at = now() + interval '48 hours',
             updated_at = now()
       WHERE id = p_request_id;

      v_new_status := 'pending';
      v_is_final := false;
    ELSE
      v_new_status := private_sec.resolve_request_status_text('approved');
      UPDATE public.requests
         SET status = v_new_status::public.request_status,
             decided_by = v_uid,
             decided_at = now(),
             decision_note = p_note,
             updated_at = now()
       WHERE id = p_request_id;
      v_is_final := true;
    END IF;
  ELSE
    v_new_status := private_sec.resolve_request_status_text(p_decision);
    UPDATE public.requests
       SET status = v_new_status::public.request_status,
           decided_by = v_uid,
           decided_at = now(),
           decision_note = p_note,
           updated_at = now()
     WHERE id = p_request_id;
    v_is_final := true;
  END IF;

  INSERT INTO public.request_timeline (
    request_id, step_number, actor_id, actor_name, actor_role, action, note,
    delegator_id, delegation_rule_id, revision_number
  ) VALUES (
    p_request_id, v_step_order, v_uid,
    COALESCE(v_caller_emp.full_name, 'المعتمد'),
    COALESCE(v_step.approver_role, 'approver'),
    p_decision, p_note, v_delegator_id, v_delegation_id, COALESCE(v_req.revision_number, 1)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'status', v_new_status,
    'step', v_step_order,
    'is_final', v_is_final
  );
END;
$$;

REVOKE ALL ON FUNCTION public.decide_workflow_request(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_workflow_request(uuid, text, text, text, text) TO authenticated, service_role;

-- 9.4 public.resubmit_workflow_request
CREATE OR REPLACE FUNCTION public.resubmit_workflow_request(
  p_request_id uuid,
  p_payload jsonb,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_req public.requests%ROWTYPE;
  v_caller_emp public.employees%ROWTYPE;
  v_new_revision integer;
  v_pending_status text;
  v_first_role text;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req FROM public.requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الطلب غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF v_req.status::text <> 'returned' THEN
    RAISE EXCEPTION 'لا يمكن إعادة تقديم الطلب: الحالة الحالية ليست returned' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_caller_emp
    FROM public.employees
   WHERE id = private_sec.resolve_my_employee_id(v_req.company_id);

  IF NOT v_is_service AND v_req.created_by <> v_uid AND v_req.employee_id <> v_caller_emp.id THEN
    RAISE EXCEPTION 'غير مصرح لك بإعادة تقديم طلب لا يخصك' USING ERRCODE = '42501';
  END IF;

  v_new_revision := COALESCE(v_req.revision_number, 1) + 1;
  v_pending_status := private_sec.resolve_request_status_text('pending');

  UPDATE public.approval_steps
     SET status = CASE WHEN step_order = 1 THEN 'pending' ELSE 'waiting' END,
         acted_at = NULL,
         acted_by = NULL,
         note = NULL,
         internal_note = NULL,
         due_at = CASE WHEN step_order = 1 THEN now() + interval '48 hours' ELSE NULL END
   WHERE request_id = p_request_id;

  SELECT approver_role INTO v_first_role
    FROM public.approval_steps
   WHERE request_id = p_request_id AND step_order = 1
   LIMIT 1;

  UPDATE public.requests
     SET status = v_pending_status::public.request_status,
         payload = COALESCE(p_payload, payload),
         start_date = COALESCE(NULLIF(p_payload->>'startDate', '')::date, start_date),
         end_date = COALESCE(NULLIF(p_payload->>'endDate', '')::date, end_date),
         days = COALESCE(NULLIF(p_payload->>'days', '')::integer, days),
         amount = COALESCE(NULLIF(p_payload->>'amount', '')::numeric, amount),
         reason = COALESCE(p_payload->>'reason', reason),
         revision_number = v_new_revision,
         current_step_index = 1,
         current_approver_role = COALESCE(v_first_role, current_approver_role),
         due_at = now() + interval '48 hours',
         updated_at = now()
   WHERE id = p_request_id;

  INSERT INTO public.request_timeline (
    request_id, step_number, actor_id, actor_name, actor_role, action, note, revision_number
  ) VALUES (
    p_request_id, 1, v_uid, COALESCE(v_caller_emp.full_name, 'مقدم الطلب'), 'مقدم الطلب',
    'resubmitted', COALESCE(p_note, 'إعادة تقديم الطلب بعد التعديل'), v_new_revision
  );

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', p_request_id,
    'reference', v_req.reference,
    'revision', v_new_revision
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resubmit_workflow_request(uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resubmit_workflow_request(uuid, jsonb, text) TO authenticated, service_role;

-- 9.5 public.withdraw_workflow_request
CREATE OR REPLACE FUNCTION public.withdraw_workflow_request(
  p_request_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_req public.requests%ROWTYPE;
  v_caller_emp public.employees%ROWTYPE;
  v_withdrawn_status text;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_req FROM public.requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الطلب غير موجود' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_caller_emp
    FROM public.employees
   WHERE id = private_sec.resolve_my_employee_id(v_req.company_id);

  IF NOT v_is_service AND v_req.created_by <> v_uid AND v_req.employee_id <> v_caller_emp.id THEN
    RAISE EXCEPTION 'غير مصرح لك بسحب طلب لا يخصك' USING ERRCODE = '42501';
  END IF;

  IF v_req.status::text IN ('approved', 'rejected', 'withdrawn', 'cancelled') THEN
    RAISE EXCEPTION 'لا يمكن سحب طلب تم البت فيه مسبقاً (الحالة الحالية: %)', v_req.status::text USING ERRCODE = '22023';
  END IF;

  v_withdrawn_status := private_sec.resolve_request_status_text('cancelled');

  UPDATE public.requests
     SET status = v_withdrawn_status::public.request_status,
         withdrawn_at = now(),
         withdrawn_by = v_uid,
         withdrawal_reason = p_reason,
         updated_at = now()
   WHERE id = p_request_id;

  INSERT INTO public.request_timeline (
    request_id, step_number, actor_id, actor_name, actor_role, action, note, revision_number
  ) VALUES (
    p_request_id, COALESCE(v_req.current_step_index, 1), v_uid,
    COALESCE(v_caller_emp.full_name, 'مقدم الطلب'), 'مقدم الطلب',
    'withdrawn', COALESCE(p_reason, 'تم سحب الطلب من قبل الموظف'), COALESCE(v_req.revision_number, 1)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'request_id', p_request_id,
    'status', v_withdrawn_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.withdraw_workflow_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_workflow_request(uuid, text) TO authenticated, service_role;

-- 9.6 public.create_delegation_rule_atomic
CREATE OR REPLACE FUNCTION public.create_delegation_rule_atomic(
  p_delegate_id uuid,
  p_start_date date,
  p_end_date date,
  p_scope text,
  p_request_types text[] DEFAULT '{}'::text[],
  p_reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_delegator public.employees%ROWTYPE;
  v_delegate public.employees%ROWTYPE;
  v_rule_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_delegator
    FROM public.employees
   WHERE id = private_sec.resolve_my_employee_id();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'لا يوجد ملف موظف مرتبط بالمستخدم الحالي' USING ERRCODE = 'P0002';
  END IF;

  IF v_delegator.id = p_delegate_id THEN
    RAISE EXCEPTION 'لا يمكن تفويض الصلاحيات لنفسك' USING ERRCODE = '22023';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date THEN
    RAISE EXCEPTION 'تاريخ نهاية التفويض يجب أن يكون مساوياً أو لاحقاً لتاريخ البدء' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_delegate FROM public.employees WHERE id = p_delegate_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الموظف المفوض إليه غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF v_delegate.company_id <> v_delegator.company_id THEN
    RAISE EXCEPTION 'لا يمكن تفويض الصلاحيات لموظف في منشأة أخرى' USING ERRCODE = '42501';
  END IF;

  IF v_delegate.status::text = 'terminated' THEN
    RAISE EXCEPTION 'لا يمكن تفويض الصلاحيات لموظف خدمته منتهية' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.delegation_rules d
     WHERE d.delegator_id = p_delegate_id
       AND d.delegate_id = v_delegator.id
       AND d.status = 'active'
       AND d.start_date <= p_end_date
       AND d.end_date >= p_start_date
  ) THEN
    RAISE EXCEPTION 'تفويض دائري غير مسموح في نفس الفترة' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.delegation_rules (
    company_id, delegator_id, delegate_id, start_date, end_date,
    scope, request_types, reason, status, created_by
  ) VALUES (
    v_delegator.company_id, v_delegator.id, p_delegate_id, p_start_date, p_end_date,
    COALESCE(NULLIF(btrim(p_scope), ''), 'all_requests'),
    COALESCE(p_request_types, '{}'::text[]),
    COALESCE(p_reason, ''),
    'active',
    v_uid
  )
  RETURNING id INTO v_rule_id;

  RETURN jsonb_build_object('ok', true, 'id', v_rule_id);
END;
$$;

REVOKE ALL ON FUNCTION public.create_delegation_rule_atomic(uuid, date, date, text, text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_delegation_rule_atomic(uuid, date, date, text, text[], text) TO authenticated, service_role;

-- 9.7 public.revoke_delegation_rule_atomic
CREATE OR REPLACE FUNCTION public.revoke_delegation_rule_atomic(
  p_rule_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_rule public.delegation_rules%ROWTYPE;
  v_company_id uuid;
  v_caller_emp_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_rule FROM public.delegation_rules WHERE id = p_rule_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'قاعدة التفويض غير موجودة' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(v_rule.company_id, e.company_id)
    INTO v_company_id
    FROM public.employees e
   WHERE e.id = v_rule.delegator_id;

  v_caller_emp_id := private_sec.resolve_my_employee_id(v_company_id);

  IF NOT v_is_service AND NOT (
    private_sec.hr_can_access_company(v_company_id)
    OR (v_caller_emp_id IS NOT NULL AND v_rule.delegator_id = v_caller_emp_id AND public.can_access_core_company(v_company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح لك بإلغاء قاعدة التفويض هذه' USING ERRCODE = '42501';
  END IF;

  UPDATE public.delegation_rules
     SET status = 'revoked',
         revoked_at = now(),
         revoked_by = v_uid
   WHERE id = p_rule_id;

  RETURN jsonb_build_object('ok', true, 'id', p_rule_id, 'status', 'revoked');
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_delegation_rule_atomic(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_delegation_rule_atomic(uuid) TO authenticated, service_role;

-- 9.8 public.bulk_decide_workflow_requests
CREATE OR REPLACE FUNCTION public.bulk_decide_workflow_requests(
  p_request_ids uuid[],
  p_decision text,
  p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req_id uuid;
  v_success_count integer := 0;
  v_failure_count integer := 0;
  v_failures jsonb := '[]'::jsonb;
BEGIN
  IF auth.role() <> 'service_role' AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_request_ids IS NULL OR array_length(p_request_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'success_count', 0, 'failure_count', 0, 'failures', '[]'::jsonb);
  END IF;

  FOREACH v_req_id IN ARRAY p_request_ids LOOP
    BEGIN
      PERFORM public.decide_workflow_request(v_req_id, p_decision, p_note);
      v_success_count := v_success_count + 1;
    EXCEPTION WHEN OTHERS THEN
      v_failure_count := v_failure_count + 1;
      v_failures := v_failures || jsonb_build_object('request_id', v_req_id, 'error', SQLERRM);
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'success_count', v_success_count,
    'failure_count', v_failure_count,
    'failures', v_failures
  );
END;
$$;

REVOKE ALL ON FUNCTION public.bulk_decide_workflow_requests(uuid[], text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bulk_decide_workflow_requests(uuid[], text, text) TO authenticated, service_role;

-- ============================================================================
-- 10. GROUP 6: PAYROLL ENGINE RPCs (4)
-- ============================================================================

-- 10.1 public.get_payroll_kpis
CREATE OR REPLACE FUNCTION public.get_payroll_kpis(
  p_company_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_comp_id uuid;
  v_latest_run public.payroll_runs%ROWTYPE;
  v_active_loans_count integer := 0;
  v_active_loans_balance numeric(14,2) := 0;
  v_pending_approval_runs integer := 0;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_comp_id := private_sec.resolve_my_company_id(p_company_id);
  IF v_comp_id IS NULL THEN
    RAISE EXCEPTION 'معرّف المنشأة مطلوب لعرض مؤشرات الرواتب' USING ERRCODE = '22023';
  END IF;

  IF NOT v_is_service AND NOT private_sec.can_manage_payroll_ops(v_comp_id) THEN
    RAISE EXCEPTION 'غير مصرح بالاطلاع على مؤشرات الرواتب لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_latest_run
    FROM public.payroll_runs
   WHERE company_id = v_comp_id
   ORDER BY period_year DESC, period_month DESC, created_at DESC
   LIMIT 1;

  SELECT count(*), COALESCE(SUM(COALESCE(l.remaining_balance, 0)), 0)
    INTO v_active_loans_count, v_active_loans_balance
    FROM public.loans l
    JOIN public.employees e ON e.id = l.employee_id
   WHERE e.company_id = v_comp_id
     AND l.status = 'active';

  SELECT count(*)
    INTO v_pending_approval_runs
    FROM public.payroll_runs
   WHERE company_id = v_comp_id
     AND status IN ('calculated', 'under_review');

  RETURN jsonb_build_object(
    'latestRunId', v_latest_run.id,
    'latestPeriod', CASE WHEN v_latest_run.id IS NOT NULL THEN (v_latest_run.period_year || '-' || lpad(v_latest_run.period_month::text, 2, '0')) ELSE '' END,
    'latestRunStatus', COALESCE(v_latest_run.status, 'draft'),
    'latestPaymentStatus', COALESCE(v_latest_run.payment_status, 'not_processed'),
    'totalMonthlyNet', COALESCE(v_latest_run.total_net_salary, 0),
    'totalMonthlyEmployerGosi', COALESCE(v_latest_run.total_employer_gosi, 0),
    'activeLoansCount', v_active_loans_count,
    'activeLoansBalance', v_active_loans_balance,
    'pendingApprovalRunsCount', v_pending_approval_runs,
    'blockingExceptionsCount', COALESCE(v_latest_run.blocking_exceptions_count, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_payroll_kpis(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_payroll_kpis(uuid) TO authenticated, service_role;

-- 10.2 public.approve_payroll_run_atomic
CREATE OR REPLACE FUNCTION public.approve_payroll_run_atomic(
  p_payroll_run_id uuid,
  p_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_run public.payroll_runs%ROWTYPE;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_run FROM public.payroll_runs WHERE id = p_payroll_run_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'مسيّر الرواتب غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT private_sec.can_manage_payroll_ops(v_run.company_id) THEN
    RAISE EXCEPTION 'غير مصرح لك باعتماد مسيّر الرواتب لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF v_run.status NOT IN ('draft', 'calculated', 'under_review', 'ready_for_review') THEN
    RAISE EXCEPTION 'لا يمكن اعتماد مسيّر في الحالة الحالية (%)', v_run.status USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payroll_exceptions pe
     WHERE pe.payroll_run_id = p_payroll_run_id
       AND pe.severity = 'blocking'
       AND pe.is_resolved = false
  ) THEN
    RAISE EXCEPTION 'لا يمكن اعتماد مسيّر الرواتب لوجود استثناءات مانعة للاعتماد يجب تصحيحها أولاً' USING ERRCODE = '22023';
  END IF;

  UPDATE public.payroll_runs
     SET status = 'approved',
         approved_by = v_uid,
         approved_at = now(),
         payment_status = 'payment_ready',
         updated_at = now()
   WHERE id = p_payroll_run_id;

  UPDATE public.payroll_run_employees
     SET status = 'approved', updated_at = now()
   WHERE payroll_run_id = p_payroll_run_id;

  IF v_run.company_id IS NOT NULL THEN
    INSERT INTO public.payroll_audit_logs (company_id, payroll_run_id, action, actor_id, details)
    VALUES (v_run.company_id, p_payroll_run_id, 'approved', v_uid, jsonb_build_object('note', COALESCE(p_note, '')));
  END IF;

  RETURN jsonb_build_object('ok', true, 'payroll_run_id', p_payroll_run_id, 'status', 'approved');
END;
$$;

REVOKE ALL ON FUNCTION public.approve_payroll_run_atomic(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_payroll_run_atomic(uuid, text) TO authenticated, service_role;

-- 10.3 public.lock_payroll_run_atomic
CREATE OR REPLACE FUNCTION public.lock_payroll_run_atomic(
  p_payroll_run_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_run public.payroll_runs%ROWTYPE;
  v_rec record;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_run FROM public.payroll_runs WHERE id = p_payroll_run_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'مسيّر الرواتب غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT private_sec.can_manage_payroll_ops(v_run.company_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بقفل مسيّر الرواتب لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF v_run.status NOT IN ('approved', 'calculated', 'under_review') THEN
    RAISE EXCEPTION 'لا يمكن قفل مسيّر الرواتب في الحالة الحالية (%)', v_run.status USING ERRCODE = '22023';
  END IF;

  FOR v_rec IN
    SELECT pre.employee_id, pre.loan_installment
      FROM public.payroll_run_employees pre
     WHERE pre.payroll_run_id = p_payroll_run_id
       AND pre.loan_installment > 0
  LOOP
    UPDATE public.loans
       SET paid_installments = COALESCE(paid_installments, 0) + 1,
           remaining_balance = GREATEST(0, COALESCE(remaining_balance, 0) - v_rec.loan_installment),
           status = CASE WHEN COALESCE(remaining_balance, 0) - v_rec.loan_installment <= 0 THEN 'closed' ELSE status END,
           updated_at = now()
     WHERE employee_id = v_rec.employee_id
       AND status = 'active';
  END LOOP;

  UPDATE public.payroll_runs
     SET status = 'locked',
         locked_by = v_uid,
         locked_at = now(),
         updated_at = now()
   WHERE id = p_payroll_run_id;

  UPDATE public.payroll_run_employees
     SET status = 'locked', updated_at = now()
   WHERE payroll_run_id = p_payroll_run_id;

  IF v_run.company_id IS NOT NULL THEN
    INSERT INTO public.payroll_audit_logs (company_id, payroll_run_id, action, actor_id, details)
    VALUES (v_run.company_id, p_payroll_run_id, 'locked', v_uid, jsonb_build_object('locked_at', now()));
  END IF;

  RETURN jsonb_build_object('ok', true, 'payroll_run_id', p_payroll_run_id, 'status', 'locked');
END;
$$;

REVOKE ALL ON FUNCTION public.lock_payroll_run_atomic(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lock_payroll_run_atomic(uuid) TO authenticated, service_role;

-- 10.4 public.reopen_payroll_run_atomic
CREATE OR REPLACE FUNCTION public.reopen_payroll_run_atomic(
  p_payroll_run_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_run public.payroll_runs%ROWTYPE;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_reason IS NULL OR length(btrim(p_reason)) < 5 THEN
    RAISE EXCEPTION 'يرجى تقديم سبب توضيحي واضح لإعادة فتح مسيّر الرواتب' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_run FROM public.payroll_runs WHERE id = p_payroll_run_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'مسيّر الرواتب غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_run.company_id) THEN
    RAISE EXCEPTION 'إعادة فتح مسيّر الرواتب المقفل تتطلب صلاحية الموارد البشرية أو مدير النظام لنفس المنشأة' USING ERRCODE = '42501';
  END IF;

  IF v_run.status = 'paid' THEN
    RAISE EXCEPTION 'لا يمكن إعادة فتح مسيّر تم صرفه بنكياً وتسويته بالكامل' USING ERRCODE = '22023';
  END IF;

  UPDATE public.payroll_runs
     SET status = 'draft',
         reopened_by = v_uid,
         reopened_at = now(),
         reopen_reason = btrim(p_reason),
         locked_at = NULL,
         locked_by = NULL,
         approved_at = NULL,
         approved_by = NULL,
         updated_at = now()
   WHERE id = p_payroll_run_id;

  IF v_run.company_id IS NOT NULL THEN
    INSERT INTO public.payroll_audit_logs (company_id, payroll_run_id, action, actor_id, details)
    VALUES (v_run.company_id, p_payroll_run_id, 'reopened', v_uid, jsonb_build_object('reason', btrim(p_reason)));
  END IF;

  RETURN jsonb_build_object('ok', true, 'payroll_run_id', p_payroll_run_id, 'status', 'draft');
END;
$$;

REVOKE ALL ON FUNCTION public.reopen_payroll_run_atomic(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reopen_payroll_run_atomic(uuid, text) TO authenticated, service_role;

-- ============================================================================
-- 11. GROUP 7: DOCUMENTS ENGINE RPCs (2)
-- ============================================================================

-- 11.1 public.publish_company_document_atomic
CREATE OR REPLACE FUNCTION public.publish_company_document_atomic(
  p_doc_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_doc public.company_documents%ROWTYPE;
  v_company_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_doc FROM public.company_documents WHERE id = p_doc_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'المستند غير موجود' USING ERRCODE = 'P0002';
  END IF;

  v_company_id := COALESCE(v_doc.company_id, private_sec.resolve_my_company_id());
  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_company_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بنشر مستندات هذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF v_doc.doc_state = 'published' THEN
    RAISE EXCEPTION 'المستند منشور بالفعل' USING ERRCODE = '22023';
  END IF;

  UPDATE public.company_documents
     SET doc_state = 'published',
         status = 'active',
         company_id = COALESCE(company_id, v_company_id),
         approved_by = v_uid,
         approved_at = now()
   WHERE id = p_doc_id;

  RETURN jsonb_build_object('ok', true, 'doc_id', p_doc_id, 'doc_state', 'published');
END;
$$;

REVOKE ALL ON FUNCTION public.publish_company_document_atomic(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_company_document_atomic(uuid) TO authenticated, service_role;

-- 11.2 public.generate_official_document_reference
CREATE OR REPLACE FUNCTION public.generate_official_document_reference(
  p_company_id uuid,
  p_doc_type text,
  p_employee_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_comp_id uuid;
  v_seq integer;
  v_year text;
  v_ref text;
  v_emp_comp uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_comp_id := private_sec.resolve_my_company_id(p_company_id);
  IF v_comp_id IS NULL THEN
    RAISE EXCEPTION 'معرّف المنشأة مطلوب لتوليد الرقم المرجعي للوثيقة' USING ERRCODE = '22023';
  END IF;

  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_comp_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بتوليد أرقام مرجعية رسمية لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF p_employee_id IS NOT NULL THEN
    SELECT company_id INTO v_emp_comp FROM public.employees WHERE id = p_employee_id;
    IF v_emp_comp IS NOT NULL AND v_emp_comp <> v_comp_id THEN
      RAISE EXCEPTION 'الموظف المحدد يتبع لمنشأة أخرى' USING ERRCODE = '42501';
    END IF;
  END IF;

  v_year := to_char(now(), 'YYYY');
  PERFORM pg_advisory_xact_lock(hashtext('official_doc_ref_' || v_comp_id::text || '_' || v_year));

  SELECT COALESCE(MAX(CAST(NULLIF(split_part(reference_number, '-', 3), '') AS integer)), 0) + 1
    INTO v_seq
    FROM public.official_document_references
   WHERE company_id = v_comp_id
     AND reference_number LIKE 'DOC-' || v_year || '-%';

  v_ref := 'DOC-' || v_year || '-' || lpad(v_seq::text, 6, '0');

  INSERT INTO public.official_document_references (
    company_id, doc_type, employee_id, reference_number, issued_by
  ) VALUES (
    v_comp_id, COALESCE(NULLIF(btrim(p_doc_type), ''), 'official_letter'), p_employee_id, v_ref, v_uid
  );

  RETURN jsonb_build_object(
    'ok', true,
    'reference_number', v_ref,
    'year', v_year,
    'sequence', v_seq
  );
END;
$$;

REVOKE ALL ON FUNCTION public.generate_official_document_reference(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_official_document_reference(uuid, text, uuid) TO authenticated, service_role;

-- ============================================================================
-- 12. GROUP 8: ASSETS ENGINE RPCs (4)
-- ============================================================================

-- 12.1 public.create_asset_atomic
CREATE OR REPLACE FUNCTION public.create_asset_atomic(
  p_company_id uuid,
  p_name_ar text,
  p_name_en text,
  p_category text,
  p_serial_number text,
  p_asset_tag text,
  p_acquisition_date date DEFAULT NULL,
  p_purchase_value numeric DEFAULT NULL,
  p_condition text DEFAULT 'good',
  p_location text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_comp_id uuid;
  v_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_comp_id := private_sec.resolve_my_company_id(p_company_id);
  IF v_comp_id IS NULL THEN
    RAISE EXCEPTION 'معرّف المنشأة مطلوب لتسجيل الأصل' USING ERRCODE = '22023';
  END IF;

  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_comp_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بتسجيل أصول لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF p_serial_number IS NULL OR btrim(p_serial_number) = '' THEN
    RAISE EXCEPTION 'الرقم التسلسلي للأصل إلزامي' USING ERRCODE = '22023';
  END IF;

  IF p_asset_tag IS NULL OR btrim(p_asset_tag) = '' THEN
    RAISE EXCEPTION 'رمز الأصل (Asset Tag) إلزامي' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.hardware_assets (
    company_id, name_ar, name_en, category, serial_number, asset_tag,
    acquisition_date, purchase_value, condition, location, notes,
    lifecycle_state, status
  ) VALUES (
    v_comp_id, p_name_ar, COALESCE(NULLIF(btrim(p_name_en), ''), p_name_ar),
    p_category, btrim(p_serial_number), btrim(p_asset_tag),
    p_acquisition_date, p_purchase_value, COALESCE(p_condition, 'good'), p_location, p_notes,
    'available', 'available'
  )
  RETURNING id INTO v_id;

  INSERT INTO public.asset_custody_history (asset_id, company_id, action, performed_by, notes)
  VALUES (v_id, v_comp_id, 'registered', v_uid, 'تسجيل أصل جديد في النظام');

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'asset_tag', btrim(p_asset_tag));
END;
$$;

REVOKE ALL ON FUNCTION public.create_asset_atomic(uuid, text, text, text, text, text, date, numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_asset_atomic(uuid, text, text, text, text, text, date, numeric, text, text, text) TO authenticated, service_role;

-- 12.2 public.assign_asset_atomic
CREATE OR REPLACE FUNCTION public.assign_asset_atomic(
  p_asset_id uuid,
  p_employee_id uuid,
  p_condition text DEFAULT 'good'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_asset public.hardware_assets%ROWTYPE;
  v_emp public.employees%ROWTYPE;
  v_comp_id uuid;
  v_emp_name text;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_asset FROM public.hardware_assets WHERE id = p_asset_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الأصل غير موجود' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_emp FROM public.employees WHERE id = p_employee_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الموظف غير موجود' USING ERRCODE = 'P0002';
  END IF;

  v_comp_id := COALESCE(v_asset.company_id, v_emp.company_id);
  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_comp_id) THEN
    RAISE EXCEPTION 'غير مصرح لك بتسليم عهدة خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;

  IF v_asset.company_id IS NOT NULL AND v_emp.company_id IS NOT NULL AND v_asset.company_id <> v_emp.company_id THEN
    RAISE EXCEPTION 'لا يمكن تسليم أصل لموظف يتبع لمنشأة أخرى' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_asset.lifecycle_state, v_asset.status::text, 'available') <> 'available' OR v_asset.assigned_to_employee_id IS NOT NULL THEN
    RAISE EXCEPTION 'الأصل غير متاح للتسليم حالياً' USING ERRCODE = '22023';
  END IF;

  v_emp_name := COALESCE(
    NULLIF(btrim(v_emp.full_name), ''),
    btrim(COALESCE(v_emp.first_name_ar, '') || ' ' || COALESCE(v_emp.last_name_ar, '')),
    'موظف'
  );

  UPDATE public.hardware_assets
     SET company_id = COALESCE(company_id, v_comp_id),
         lifecycle_state = 'assigned',
         status = 'assigned',
         assigned_to_employee_id = p_employee_id,
         assigned_to_employee_name = v_emp_name,
         assigned_date = CURRENT_DATE,
         condition = COALESCE(p_condition, condition)
   WHERE id = p_asset_id;

  INSERT INTO public.asset_assignments (asset_id, employee_id, assigned_by, condition_on_assign)
  VALUES (p_asset_id, p_employee_id, v_uid, COALESCE(p_condition, 'good'));

  INSERT INTO public.asset_custody_history (asset_id, company_id, employee_id, action, performed_by, notes)
  VALUES (p_asset_id, v_comp_id, p_employee_id, 'assigned', v_uid, 'حالة التسليم: ' || COALESCE(p_condition, 'good'));

  RETURN jsonb_build_object(
    'ok', true,
    'asset_id', p_asset_id,
    'employee_id', p_employee_id,
    'employee_name', v_emp_name,
    'assigned_date', CURRENT_DATE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.assign_asset_atomic(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_asset_atomic(uuid, uuid, text) TO authenticated, service_role;

-- 12.3 public.return_asset_atomic
CREATE OR REPLACE FUNCTION public.return_asset_atomic(
  p_asset_id uuid,
  p_condition text DEFAULT 'good'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_asset public.hardware_assets%ROWTYPE;
  v_prev_emp uuid;
  v_comp_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_asset FROM public.hardware_assets WHERE id = p_asset_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الأصل غير موجود' USING ERRCODE = 'P0002';
  END IF;

  v_prev_emp := v_asset.assigned_to_employee_id;
  v_comp_id := COALESCE(
    v_asset.company_id,
    (SELECT e.company_id FROM public.employees e WHERE e.id = v_prev_emp)
  );

  IF NOT v_is_service AND NOT private_sec.hr_can_access_company(v_comp_id) THEN
    RAISE EXCEPTION 'غير مصرح لك باسترداد عهدة خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;

  UPDATE public.hardware_assets
     SET lifecycle_state = 'available',
         status = 'available',
         assigned_to_employee_id = NULL,
         assigned_to_employee_name = NULL,
         assigned_date = NULL,
         condition = COALESCE(p_condition, condition)
   WHERE id = p_asset_id;

  UPDATE public.asset_assignments
     SET returned_at = now(),
         condition_on_return = COALESCE(p_condition, 'good')
   WHERE asset_id = p_asset_id
     AND returned_at IS NULL;

  INSERT INTO public.asset_custody_history (asset_id, company_id, employee_id, action, performed_by, notes)
  VALUES (p_asset_id, v_comp_id, v_prev_emp, 'returned', v_uid, 'حالة الإرجاع: ' || COALESCE(p_condition, 'good'));

  RETURN jsonb_build_object(
    'ok', true,
    'asset_id', p_asset_id,
    'previous_employee_id', v_prev_emp
  );
END;
$$;

REVOKE ALL ON FUNCTION public.return_asset_atomic(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.return_asset_atomic(uuid, text) TO authenticated, service_role;

-- 12.4 public.check_asset_clearance_block
CREATE OR REPLACE FUNCTION public.check_asset_clearance_block(
  p_employee_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_emp public.employees%ROWTYPE;
  v_count integer := 0;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_emp FROM public.employees WHERE id = p_employee_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الموظف غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT (
    private_sec.hr_can_access_company(v_emp.company_id)
    OR private_sec.can_manage_payroll_ops(v_emp.company_id)
    OR (v_emp.user_id = v_uid AND public.can_access_core_company(v_emp.company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح لك بالتحقق من عهد هذا الموظف' USING ERRCODE = '42501';
  END IF;

  SELECT count(*)
    INTO v_count
    FROM public.hardware_assets ha
   WHERE ha.assigned_to_employee_id = p_employee_id
     AND COALESCE(ha.lifecycle_state, ha.status::text) = 'assigned';

  RETURN jsonb_build_object(
    'ok', true,
    'employee_id', p_employee_id,
    'assigned_asset_count', v_count,
    'blocks_clearance', (v_count > 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_asset_clearance_block(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_asset_clearance_block(uuid) TO authenticated, service_role;

-- ============================================================================
-- 13. RELOAD POSTGREST SCHEMA CACHE
-- ============================================================================
NOTIFY pgrst, 'reload schema';
