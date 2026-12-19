-- ============================================================================
-- Migration: 0020_restore_leave_accrual_carryover_rpcs.sql
-- Purpose: Restore leave lifecycle tables, compatibility columns, and hardened
--          SECURITY DEFINER RPCs in the Drizzle (Lovable Cloud) migration track:
--            Tables:
--              1. public.leave_accrual_runs
--              2. public.leave_carryover_runs
--              3. public.leave_carryover_expiry_runs
--              4. public.leave_attachment_staging
--            RPCs:
--              1. public.run_leave_accrual(p_year, p_period_month, p_leave_type_id, p_company_id)
--              2. public.run_leave_carryover(p_source_year, p_target_year, p_leave_type_id, p_company_id)
--              3. public.run_leave_carryover_expiry(p_year, p_as_of_date, p_company_id)
--              4. public.get_my_leave_balances(p_year, p_employee_id)
--              5. public.get_company_leave_balances(p_year, p_department_id)
--              6. public.get_team_leave_calendar(p_start_date, p_end_date, p_department_id)
--              7. public.resubmit_leave_request(...)
--              8. public.stage_leave_attachment(p_file_id, p_target_employee_id)
--          100% idempotent, strict tenant & role scoping (never USING (true)),
--          SET search_path = public, pg_temp, explicit REVOKE/GRANT, and ends
--          with NOTIFY pgrst, 'reload schema'.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. IDEMPOTENT COLUMN & TABLE ALIGNMENT
-- ----------------------------------------------------------------------------
ALTER TABLE public.leave_types
  ADD COLUMN IF NOT EXISTS allow_negative_balance boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS carryover_limit_days numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS carryover_expiry_months integer NOT NULL DEFAULT 0;

ALTER TABLE public.leave_balances
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS year integer NOT NULL DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::integer,
  ADD COLUMN IF NOT EXISTS annual_entitlement numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS accrued_days numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS used_days numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reserved_days numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS carried_over_days numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS carried_over_used_days numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS carried_over_expired_days numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS transferred_out_days numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS expired_days numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS balance numeric,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.requests
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS payload jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.leave_balance_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type_id uuid NOT NULL REFERENCES public.leave_types(id) ON DELETE RESTRICT,
  year integer NOT NULL,
  transaction_type text NOT NULL,
  days numeric(10,2) NOT NULL,
  request_id uuid REFERENCES public.requests(id) ON DELETE SET NULL,
  reason text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.leave_balance_transactions
  ADD COLUMN IF NOT EXISTS request_id uuid REFERENCES public.requests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.leave_accrual_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  leave_type_id uuid NOT NULL REFERENCES public.leave_types(id) ON DELETE CASCADE,
  period_year integer NOT NULL,
  period_month integer NOT NULL CHECK (period_month BETWEEN 1 AND 12),
  employees_processed integer NOT NULL DEFAULT 0,
  total_days_accrued numeric(10,2) NOT NULL DEFAULT 0,
  executed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  executed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_leave_accrual_runs_period UNIQUE (company_id, leave_type_id, period_year, period_month)
);

CREATE TABLE IF NOT EXISTS public.leave_carryover_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  leave_type_id uuid NOT NULL REFERENCES public.leave_types(id) ON DELETE CASCADE,
  source_year integer NOT NULL,
  target_year integer NOT NULL,
  employees_processed integer NOT NULL DEFAULT 0,
  total_days_carried_over numeric(10,2) NOT NULL DEFAULT 0,
  total_days_expired numeric(10,2) NOT NULL DEFAULT 0,
  executed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  executed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_leave_carryover_runs_period UNIQUE (company_id, leave_type_id, source_year, target_year)
);

CREATE TABLE IF NOT EXISTS public.leave_carryover_expiry_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  leave_type_id uuid NOT NULL REFERENCES public.leave_types(id) ON DELETE CASCADE,
  year integer NOT NULL,
  expiry_date date NOT NULL,
  expired_days numeric(10,2) NOT NULL DEFAULT 0,
  executed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  executed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_leave_carryover_expiry_run UNIQUE (company_id, leave_type_id, year, expiry_date)
);

CREATE TABLE IF NOT EXISTS public.leave_attachment_staging (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id uuid NOT NULL UNIQUE REFERENCES public.file_objects(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  is_finalized boolean NOT NULL DEFAULT false,
  finalized_request_id uuid REFERENCES public.requests(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_leave_attachment_staging_comp_emp
  ON public.leave_attachment_staging (company_id, employee_id, is_finalized);

CREATE INDEX IF NOT EXISTS idx_leave_attachment_staging_file
  ON public.leave_attachment_staging (file_id);

-- Strict RLS on all leave lifecycle run/ledger/staging tables
ALTER TABLE public.leave_balance_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_accrual_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_carryover_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_carryover_expiry_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_attachment_staging ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.leave_balance_transactions, public.leave_accrual_runs, public.leave_carryover_runs, public.leave_carryover_expiry_runs FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE ON public.leave_balance_transactions, public.leave_accrual_runs, public.leave_carryover_runs, public.leave_carryover_expiry_runs FROM authenticated;
GRANT SELECT ON public.leave_balance_transactions, public.leave_accrual_runs, public.leave_carryover_runs, public.leave_carryover_expiry_runs TO authenticated;
GRANT ALL ON public.leave_balance_transactions, public.leave_accrual_runs, public.leave_carryover_runs, public.leave_carryover_expiry_runs TO service_role;

REVOKE ALL ON public.leave_attachment_staging FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leave_attachment_staging TO authenticated;
GRANT ALL ON public.leave_attachment_staging TO service_role;

DROP POLICY IF EXISTS accrual_ledger_read ON public.leave_balance_transactions;
CREATE POLICY accrual_ledger_read ON public.leave_balance_transactions
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.current_user_is_hr()
        OR EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.id = employee_id AND e.user_id = auth.uid()
        )
      )
    )
  );

DROP POLICY IF EXISTS accrual_run_read ON public.leave_accrual_runs;
CREATE POLICY accrual_run_read ON public.leave_accrual_runs
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (public.can_access_core_company(company_id) AND private_sec.current_user_is_hr())
  );

DROP POLICY IF EXISTS leave_carryover_runs_select ON public.leave_carryover_runs;
CREATE POLICY leave_carryover_runs_select ON public.leave_carryover_runs
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (public.can_access_core_company(company_id) AND private_sec.current_user_is_hr())
  );

DROP POLICY IF EXISTS leave_carryover_expiry_runs_select ON public.leave_carryover_expiry_runs;
CREATE POLICY leave_carryover_expiry_runs_select ON public.leave_carryover_expiry_runs
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (public.can_access_core_company(company_id) AND private_sec.current_user_is_hr())
  );

DROP POLICY IF EXISTS leave_attachment_staging_select ON public.leave_attachment_staging;
CREATE POLICY leave_attachment_staging_select ON public.leave_attachment_staging
  FOR SELECT TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.user_id = auth.uid())
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (public.can_access_core_company(company_id) AND private_sec.current_user_is_hr())
  );

DROP POLICY IF EXISTS leave_attachment_staging_insert ON public.leave_attachment_staging;
CREATE POLICY leave_attachment_staging_insert ON public.leave_attachment_staging
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND (
      EXISTS (SELECT 1 FROM public.employees e WHERE e.id = employee_id AND e.user_id = auth.uid())
      OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
      OR (public.can_access_core_company(company_id) AND private_sec.current_user_is_hr())
    )
  );

DROP POLICY IF EXISTS leave_attachment_staging_delete ON public.leave_attachment_staging;
CREATE POLICY leave_attachment_staging_delete ON public.leave_attachment_staging
  FOR DELETE TO authenticated
  USING (
    is_finalized = false
    AND (
      uploaded_by = auth.uid()
      OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
      OR (public.can_access_core_company(company_id) AND private_sec.current_user_is_hr())
    )
  );

-- ----------------------------------------------------------------------------
-- 2. RPC: public.run_leave_accrual
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.run_leave_accrual(
  p_year integer DEFAULT NULL,
  p_period_month integer DEFAULT NULL,
  p_leave_type_id uuid DEFAULT NULL,
  p_company_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_comp_id uuid := p_company_id;
  v_company public.companies%ROWTYPE;
  v_year integer;
  v_period_month integer;
  v_company_tz text;
  v_company_now timestamp;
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
  v_hire_month integer;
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

  FOR v_lt IN
    SELECT * FROM public.leave_types
    WHERE (company_id IS NULL OR company_id = v_comp_id)
      AND COALESCE(status, 'active') = 'active'
      AND (p_leave_type_id IS NULL OR id = p_leave_type_id)
  LOOP
    v_types := v_types + 1;
    v_type_processed := 0;
    v_type_credited := 0;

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

    v_entitlement := COALESCE(v_lt.max_days_per_year, v_lt.max_days, 0);

    FOR v_emp IN
      SELECT * FROM public.employees
      WHERE company_id = v_comp_id
        AND status::text IN ('active', 'probation', 'on_leave')
    LOOP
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

REVOKE ALL ON FUNCTION public.run_leave_accrual(integer, integer, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.run_leave_accrual(integer, integer, uuid, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: public.run_leave_carryover
--    Exact named params: (p_source_year, p_target_year, p_leave_type_id, p_company_id)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.run_leave_carryover(
  p_source_year integer,
  p_target_year integer,
  p_leave_type_id uuid DEFAULT NULL,
  p_company_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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
    v_entitlement := COALESCE(v_lt.max_days_per_year, v_lt.max_days, 0);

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

REVOKE ALL ON FUNCTION public.run_leave_carryover(integer, integer, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.run_leave_carryover(integer, integer, uuid, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. RPC: public.run_leave_carryover_expiry
--    Exact named params: (p_year, p_as_of_date, p_company_id)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.run_leave_carryover_expiry(
  p_year integer,
  p_as_of_date date DEFAULT CURRENT_DATE,
  p_company_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_comp_id uuid := p_company_id;
  v_as_of date := COALESCE(p_as_of_date, CURRENT_DATE);
  v_lt RECORD;
  v_bal RECORD;
  v_expiry_date date;
  v_to_expire numeric;
  v_total_expired numeric := 0;
  v_total_processed integer := 0;
  v_type_expired numeric := 0;
  v_type_processed integer := 0;
BEGIN
  IF v_comp_id IS NULL AND v_user_id IS NOT NULL THEN
    SELECT e.company_id INTO v_comp_id
    FROM public.employees e
    WHERE e.user_id = v_user_id
    ORDER BY e.id
    LIMIT 1;
  END IF;

  IF v_comp_id IS NULL THEN
    RAISE EXCEPTION 'معرّف المنشأة مطلوب لتنفيذ انقضاء الأرصدة المرحّلة.' USING ERRCODE = '22023';
  END IF;

  IF auth.role() <> 'service_role' THEN
    IF v_user_id IS NULL OR NOT (
      public.has_role(v_user_id, 'super_admin'::public.app_role)
      OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_comp_id))
    ) THEN
      RAISE EXCEPTION 'غير مصرح: ليس لديك صلاحية تنفيذ انقضاء الأرصدة لهذه المنشأة.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_year IS NULL OR p_year NOT BETWEEN 1900 AND 9999 THEN
    RAISE EXCEPTION 'سنة المعالجة غير صالحة.' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext('leave_carryover_expiry_' || v_comp_id::text || '_' || p_year::text)
  );

  FOR v_lt IN
    SELECT * FROM public.leave_types
    WHERE (company_id IS NULL OR company_id = v_comp_id)
      AND COALESCE(status, 'active') = 'active'
      AND COALESCE(carryover_expiry_months, 0) > 0
  LOOP
    v_expiry_date := (make_date(p_year, 1, 1) + (v_lt.carryover_expiry_months || ' months')::interval)::date;
    IF v_as_of < v_expiry_date THEN
      CONTINUE;
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.leave_carryover_expiry_runs
      WHERE company_id = v_comp_id
        AND leave_type_id = v_lt.id
        AND year = p_year
        AND expiry_date = v_expiry_date
    ) THEN
      CONTINUE;
    END IF;

    v_type_processed := 0;
    v_type_expired := 0;

    FOR v_bal IN
      SELECT * FROM public.leave_balances
      WHERE company_id = v_comp_id
        AND leave_type_id = v_lt.id
        AND year = p_year
        AND COALESCE(carried_over_days, 0) > 0
      FOR UPDATE
    LOOP
      v_to_expire := GREATEST(
        0,
        COALESCE(v_bal.carried_over_days, 0)
          - COALESCE(v_bal.carried_over_used_days, 0)
          - COALESCE(v_bal.carried_over_expired_days, 0)
      );

      IF v_to_expire > 0 THEN
        UPDATE public.leave_balances
        SET carried_over_expired_days = COALESCE(carried_over_expired_days, 0) + v_to_expire,
            balance = (
              COALESCE(accrued_days, 0)
              + GREATEST(0, COALESCE(carried_over_days, 0) - COALESCE(carried_over_used_days, 0) - (COALESCE(carried_over_expired_days, 0) + v_to_expire))
            ) - (
              COALESCE(used_days, 0) + COALESCE(reserved_days, 0) + COALESCE(transferred_out_days, 0) + COALESCE(expired_days, 0)
            ),
            updated_at = now()
        WHERE id = v_bal.id;

        INSERT INTO public.leave_balance_transactions (
          company_id, employee_id, leave_type_id, year,
          transaction_type, days, reason, created_by
        ) VALUES (
          v_comp_id, v_bal.employee_id, v_lt.id, p_year,
          'expiry', v_to_expire,
          format('انقضاء الرصيد المرحّل لتجاوز مهلة الاستخدام (%s أشهر) لسنة %s', v_lt.carryover_expiry_months, p_year),
          v_user_id
        );

        v_type_expired := v_type_expired + v_to_expire;
      END IF;

      v_type_processed := v_type_processed + 1;
    END LOOP;

    INSERT INTO public.leave_carryover_expiry_runs (
      company_id, leave_type_id, year, expiry_date, expired_days, executed_by
    ) VALUES (
      v_comp_id, v_lt.id, p_year, v_expiry_date, v_type_expired, v_user_id
    );

    v_total_processed := v_total_processed + v_type_processed;
    v_total_expired := v_total_expired + v_type_expired;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'success', true,
    'year', p_year,
    'as_of_date', v_as_of,
    'employees_processed', v_total_processed,
    'total_days_expired', v_total_expired,
    'message', CASE
      WHEN v_total_processed = 0 THEN 'لا توجد أرصدة مرحّلة منتهية الصلاحية حالياً.'
      ELSE format('تم تنفيذ انقضاء الأرصدة المرحّلة بإجمالي %s يوماً منقضياً.', v_total_expired)
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.run_leave_carryover_expiry(integer, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.run_leave_carryover_expiry(integer, date, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. RPC: public.get_my_leave_balances
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_my_leave_balances(integer, uuid);
CREATE OR REPLACE FUNCTION public.get_my_leave_balances(
  p_year integer DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::integer,
  p_employee_id uuid DEFAULT NULL
)
RETURNS TABLE (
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
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_caller_emp public.employees%ROWTYPE;
  v_target_emp_id uuid;
  v_target_company_id uuid;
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
      v_target_emp_id := v_caller_emp.id;
      v_target_company_id := v_caller_emp.company_id;
    ELSE
      SELECT company_id INTO v_target_company_id
      FROM public.employees
      WHERE id = p_employee_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'الموظف المحدد غير موجود.' USING ERRCODE = 'P0002';
      END IF;

      IF auth.role() <> 'service_role' AND NOT (
        public.has_role(v_user_id, 'super_admin'::public.app_role)
        OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_target_company_id))
      ) THEN
        RAISE EXCEPTION 'غير مصرح لك باستعراض أرصدة موظف في منشأة أخرى.' USING ERRCODE = '42501';
      END IF;
      v_target_emp_id := p_employee_id;
    END IF;
  ELSE
    IF v_caller_emp.id IS NULL THEN
      RETURN;
    END IF;
    v_target_emp_id := v_caller_emp.id;
    v_target_company_id := v_caller_emp.company_id;
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(b.id, gen_random_uuid()) AS id,
    v_target_emp_id AS employee_id,
    lt.id AS leave_type_id,
    lt.code AS leave_type_code,
    lt.name_ar AS leave_type_name_ar,
    COALESCE(lt.name_en, lt.name_ar) AS leave_type_name_en,
    COALESCE(lt.color, '#004BCE') AS color,
    p_year AS year,
    COALESCE(b.annual_entitlement, lt.max_days_per_year, lt.max_days, 0) AS annual_entitlement,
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
  FROM public.leave_types lt
  LEFT JOIN public.leave_balances b
    ON b.leave_type_id = lt.id
   AND b.employee_id = v_target_emp_id
   AND b.year = p_year
  WHERE (lt.company_id = v_target_company_id OR lt.company_id IS NULL)
    AND COALESCE(lt.status, 'active') = 'active'
  ORDER BY lt.code;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_leave_balances(integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_leave_balances(integer, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. RPC: public.get_company_leave_balances
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_company_leave_balances(integer, uuid);
CREATE OR REPLACE FUNCTION public.get_company_leave_balances(
  p_year integer DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::integer,
  p_department_id uuid DEFAULT NULL
)
RETURNS TABLE (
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
SET search_path = public, pg_temp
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
    COALESCE(d.name, '—') AS department_name_ar,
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
  ORDER BY e.employee_no, lt.code;
END;
$$;

REVOKE ALL ON FUNCTION public.get_company_leave_balances(integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_company_leave_balances(integer, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. RPC: public.get_team_leave_calendar
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.get_team_leave_calendar(date, date, uuid);
CREATE OR REPLACE FUNCTION public.get_team_leave_calendar(
  p_start_date date,
  p_end_date date,
  p_department_id uuid DEFAULT NULL
)
RETURNS TABLE (
  request_id uuid,
  employee_id uuid,
  employee_name text,
  department_name text,
  leave_type_id uuid,
  leave_type_name text,
  color text,
  start_date date,
  end_date date,
  working_days numeric,
  status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_caller_emp public.employees%ROWTYPE;
  v_company_id uuid;
  v_can_manage boolean := false;
  v_is_manager boolean := false;
  v_allow_peer boolean := false;
BEGIN
  IF v_user_id IS NULL AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_caller_emp
  FROM public.employees
  WHERE user_id = v_user_id
  ORDER BY id
  LIMIT 1;

  v_company_id := v_caller_emp.company_id;
  IF v_company_id IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE((to_jsonb(c)->>'allow_peer_leave_calendar_visibility')::boolean, false)
  INTO v_allow_peer
  FROM public.companies c
  WHERE c.id = v_company_id;

  v_can_manage := public.has_role(v_user_id, 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id));

  v_is_manager := v_caller_emp.id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.employees WHERE manager_id = v_caller_emp.id
  );

  RETURN QUERY
  SELECT
    r.id AS request_id,
    e.id AS employee_id,
    COALESCE(NULLIF(btrim(COALESCE(e.first_name_ar, '') || ' ' || COALESCE(e.last_name_ar, '')), ''), e.full_name, 'موظف') AS employee_name,
    COALESCE(d.name, '—') AS department_name,
    NULLIF(r.payload->>'leave_type_id', '')::uuid AS leave_type_id,
    COALESCE(NULLIF(r.payload->>'leave_type_name_ar', ''), lt.name_ar, 'إجازة') AS leave_type_name,
    COALESCE(lt.color, '#004BCE') AS color,
    r.start_date,
    r.end_date,
    COALESCE(r.days, NULLIF(r.payload->>'working_days', '')::numeric, 1) AS working_days,
    r.status::text AS status
  FROM public.requests r
  JOIN public.employees e ON e.id = r.employee_id
  LEFT JOIN public.departments d ON d.id = e.department_id
  LEFT JOIN public.leave_types lt ON lt.id = NULLIF(r.payload->>'leave_type_id', '')::uuid
  WHERE r.type::text = 'leave'
    AND e.company_id = v_company_id
    AND r.status::text IN ('approved', 'pending_approval', 'pending')
    AND r.start_date <= p_end_date
    AND r.end_date >= p_start_date
    AND (p_department_id IS NULL OR e.department_id = p_department_id)
    AND (
      v_can_manage
      OR (v_is_manager AND (e.manager_id = v_caller_emp.id OR e.id = v_caller_emp.id))
      OR (v_allow_peer AND e.department_id = v_caller_emp.department_id)
      OR e.id = v_caller_emp.id
    )
  ORDER BY r.start_date ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_team_leave_calendar(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_team_leave_calendar(date, date, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. RPC: public.resubmit_leave_request
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resubmit_leave_request(
  p_request_id uuid,
  p_start_date date,
  p_end_date date,
  p_is_half_day boolean DEFAULT false,
  p_half_day_period text DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_replacement_employee_id uuid DEFAULT NULL,
  p_emergency_phone text DEFAULT NULL,
  p_attachment_file_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_caller_emp public.employees%ROWTYPE;
  v_request public.requests%ROWTYPE;
  v_company_id uuid;
  v_leave_type_id uuid;
  v_old_days numeric;
  v_new_days numeric := 0;
  v_cur date;
  v_days_diff numeric;
  v_year integer;
  v_balance public.leave_balances%ROWTYPE;
BEGIN
  IF v_user_id IS NULL AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول لإعادة تقديم الطلب.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_caller_emp FROM public.employees WHERE user_id = v_user_id ORDER BY id LIMIT 1;

  SELECT * INTO v_request
  FROM public.requests
  WHERE id = p_request_id AND type::text = 'leave'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود.' USING ERRCODE = 'P0002';
  END IF;

  SELECT e.company_id INTO v_company_id FROM public.employees e WHERE e.id = v_request.employee_id;

  IF v_request.status::text <> 'returned' THEN
    RAISE EXCEPTION 'لا يمكن إعادة تقديم الطلب إلا إذا كانت حالته معاداً للتعديل (returned).' USING ERRCODE = '22023';
  END IF;

  IF auth.role() <> 'service_role' AND (v_caller_emp.id IS NULL OR v_request.employee_id <> v_caller_emp.id) THEN
    IF NOT (
      public.has_role(v_user_id, 'super_admin'::public.app_role)
      OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
    ) THEN
      RAISE EXCEPTION 'غير مصرح لك بإعادة تقديم هذا الطلب.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date THEN
    RAISE EXCEPTION 'نطاق تواريخ الإجازة غير صالح.' USING ERRCODE = '22023';
  END IF;

  IF EXTRACT(YEAR FROM p_start_date)::integer <> EXTRACT(YEAR FROM p_end_date)::integer THEN
    RAISE EXCEPTION 'طلب الإجازة يمتد عبر سنتين تقويميتين مختلفتين.' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(p_is_half_day, false) THEN
    v_new_days := 0.5;
  ELSE
    v_cur := p_start_date;
    WHILE v_cur <= p_end_date LOOP
      IF EXTRACT(DOW FROM v_cur)::integer NOT IN (5, 6) THEN
        v_new_days := v_new_days + 1;
      END IF;
      v_cur := v_cur + 1;
    END LOOP;
    IF v_new_days <= 0 THEN
      v_new_days := (p_end_date - p_start_date) + 1;
    END IF;
  END IF;

  v_year := EXTRACT(YEAR FROM p_start_date)::integer;
  v_old_days := COALESCE(v_request.days, 0);
  v_days_diff := v_new_days - v_old_days;
  v_leave_type_id := NULLIF(v_request.payload->>'leave_type_id', '')::uuid;

  IF v_leave_type_id IS NOT NULL AND v_days_diff <> 0 THEN
    SELECT * INTO v_balance
    FROM public.leave_balances
    WHERE employee_id = v_request.employee_id
      AND leave_type_id = v_leave_type_id
      AND year = v_year
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.leave_balances
      SET reserved_days = GREATEST(0, COALESCE(reserved_days, 0) + v_days_diff),
          updated_at = now()
      WHERE id = v_balance.id;
    END IF;
  END IF;

  UPDATE public.requests
  SET status = 'pending'::public.request_status,
      start_date = p_start_date,
      end_date = p_end_date,
      days = GREATEST(1, ROUND(v_new_days)::integer),
      reason = COALESCE(p_reason, reason),
      payload = COALESCE(payload, '{}'::jsonb) || jsonb_build_object(
        'working_days', v_new_days,
        'is_half_day', COALESCE(p_is_half_day, false),
        'half_day_period', p_half_day_period
      ),
      updated_at = now()
  WHERE id = p_request_id;

  IF p_attachment_file_id IS NOT NULL THEN
    UPDATE public.leave_attachment_staging
    SET is_finalized = true,
        finalized_request_id = p_request_id
    WHERE file_id = p_attachment_file_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'request_id', p_request_id,
    'reference', COALESCE(v_request.reference, ''),
    'chargeable_days', v_new_days,
    'available_remaining', 0,
    'message', 'تم تعديل وإعادة تقديم طلب الإجازة بنجاح.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resubmit_leave_request(uuid, date, date, boolean, text, text, uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resubmit_leave_request(uuid, date, date, boolean, text, text, uuid, text, uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 9. RPC: public.stage_leave_attachment
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.stage_leave_attachment(
  p_file_id uuid,
  p_target_employee_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_caller_emp public.employees%ROWTYPE;
  v_target_emp public.employees%ROWTYPE;
  v_att_file public.file_objects%ROWTYPE;
  v_staging_id uuid;
BEGIN
  IF v_user_id IS NULL AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول لرفع مرفق إجازة.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_caller_emp FROM public.employees WHERE user_id = v_user_id ORDER BY id LIMIT 1;

  IF p_target_employee_id IS NOT NULL THEN
    SELECT * INTO v_target_emp FROM public.employees WHERE id = p_target_employee_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'الموظف المستهدف غير موجود.' USING ERRCODE = 'P0002';
    END IF;
    IF auth.role() <> 'service_role' AND (v_caller_emp.id IS NULL OR v_caller_emp.id <> v_target_emp.id) THEN
      IF NOT (
        public.has_role(v_user_id, 'super_admin'::public.app_role)
        OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_target_emp.company_id))
      ) THEN
        RAISE EXCEPTION 'غير مصرح لك بتجهيز مرفق إجازة لهذا الموظف.' USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSE
    IF v_caller_emp.id IS NULL THEN
      RAISE EXCEPTION 'لا يوجد ملف موظف نشط مرتبط بحسابك الحالي.' USING ERRCODE = '22023';
    END IF;
    v_target_emp := v_caller_emp;
  END IF;

  SELECT * INTO v_att_file FROM public.file_objects WHERE id = p_file_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الملف المحدد غير موجود في سجل الملفات.' USING ERRCODE = 'P0002';
  END IF;

  IF v_att_file.bucket_id <> 'leave-attachments' THEN
    RAISE EXCEPTION 'المرفق يجب أن يكون محفوظاً في حاوية leave-attachments.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.leave_attachment_staging (
    file_id, company_id, employee_id, uploaded_by, is_finalized
  ) VALUES (
    p_file_id, v_target_emp.company_id, v_target_emp.id, v_user_id, false
  )
  ON CONFLICT (file_id) DO UPDATE
    SET company_id = EXCLUDED.company_id,
        employee_id = EXCLUDED.employee_id,
        expires_at = now() + interval '24 hours'
  RETURNING id INTO v_staging_id;

  RETURN jsonb_build_object(
    'success', true,
    'staging_id', v_staging_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stage_leave_attachment(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.stage_leave_attachment(uuid, uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
