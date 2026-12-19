-- ============================================================================
-- Migration: 0019_restore_attendance_and_leave_setup_rpcs.sql
-- Purpose: Restore attendance_policies table (with strict tenant-scoped RLS)
--          and hardened SECURITY DEFINER RPCs for attendance policy setup,
--          manual leave balance adjustments, and leave request decisions in
--          the Drizzle (Lovable Cloud) migration track:
--            1. public.attendance_policies (table + strict RLS, never USING (true))
--            2. public.save_attendance_policy(p_policy jsonb)
--            3. public.adjust_leave_balance(p_employee_id uuid, p_leave_type_id uuid, p_amount numeric, p_reason text, p_year integer)
--            4. public.decide_leave_request(p_request_id uuid, p_decision text, p_note text)
--          100% idempotent, tenant-scoped, explicit REVOKE/GRANT, and reloads
--          PostgREST schema cache upon completion.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. IDEMPOTENT SCHEMA ALIGNMENT: public.attendance_policies & LEAVE TABLES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name_ar text NOT NULL DEFAULT 'سياسة الدوام الرسمية',
  version integer NOT NULL DEFAULT 1,
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  effective_to date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft', 'archived')),
  jurisdiction text,
  max_gps_accuracy_meters integer,
  gps_accuracy_action text CHECK (gps_accuracy_action IS NULL OR gps_accuracy_action IN ('reject', 'flag', 'allow')),
  grace_period_in_minutes integer,
  grace_period_out_minutes integer,
  overtime_regular_multiplier numeric(3,2),
  overtime_holiday_multiplier numeric(3,2),
  default_work_hours_per_day numeric(4,2),
  ramadan_work_hours_per_day numeric(4,2),
  max_work_hours_per_week numeric(4,2),
  ramadan_max_work_hours_per_week numeric(4,2),
  geofence_enforced boolean NOT NULL DEFAULT true,
  geofence_radius_meters integer,
  auto_deduct_breaks boolean NOT NULL DEFAULT true,
  break_duration_minutes integer,
  max_consecutive_hours_without_break numeric(4,2),
  require_biometric_or_gps boolean NOT NULL DEFAULT true,
  allow_mobile_punch boolean NOT NULL DEFAULT true,
  overtime_pre_approval_required boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_attendance_policies_company_version UNIQUE (company_id, version)
);

-- Align columns idempotently if public.attendance_policies existed in an earlier layout
ALTER TABLE public.attendance_policies
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS effective_from date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS effective_to date,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS jurisdiction text,
  ADD COLUMN IF NOT EXISTS max_gps_accuracy_meters integer,
  ADD COLUMN IF NOT EXISTS gps_accuracy_action text,
  ADD COLUMN IF NOT EXISTS grace_period_in_minutes integer,
  ADD COLUMN IF NOT EXISTS grace_period_out_minutes integer,
  ADD COLUMN IF NOT EXISTS overtime_regular_multiplier numeric(3,2),
  ADD COLUMN IF NOT EXISTS overtime_holiday_multiplier numeric(3,2),
  ADD COLUMN IF NOT EXISTS default_work_hours_per_day numeric(4,2),
  ADD COLUMN IF NOT EXISTS ramadan_work_hours_per_day numeric(4,2),
  ADD COLUMN IF NOT EXISTS max_work_hours_per_week numeric(4,2),
  ADD COLUMN IF NOT EXISTS ramadan_max_work_hours_per_week numeric(4,2),
  ADD COLUMN IF NOT EXISTS geofence_enforced boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS geofence_radius_meters integer,
  ADD COLUMN IF NOT EXISTS auto_deduct_breaks boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS break_duration_minutes integer,
  ADD COLUMN IF NOT EXISTS max_consecutive_hours_without_break numeric(4,2),
  ADD COLUMN IF NOT EXISTS require_biometric_or_gps boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS allow_mobile_punch boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS overtime_pre_approval_required boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.attendance_policies
  DROP CONSTRAINT IF EXISTS uq_attendance_policies_company;

ALTER TABLE public.attendance_policies
  DROP CONSTRAINT IF EXISTS chk_attendance_policies_status;
ALTER TABLE public.attendance_policies
  ADD CONSTRAINT chk_attendance_policies_status
  CHECK (status IN ('active', 'draft', 'archived'));

ALTER TABLE public.attendance_policies
  DROP CONSTRAINT IF EXISTS chk_attendance_policies_gps_accuracy_action;
ALTER TABLE public.attendance_policies
  ADD CONSTRAINT chk_attendance_policies_gps_accuracy_action
  CHECK (gps_accuracy_action IS NULL OR gps_accuracy_action IN ('reject', 'flag', 'allow'));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_attendance_policies_company_version'
      AND conrelid = 'public.attendance_policies'::regclass
  ) THEN
    ALTER TABLE public.attendance_policies
      ADD CONSTRAINT uq_attendance_policies_company_version UNIQUE (company_id, version);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_attendance_policies_company_status_version
  ON public.attendance_policies (company_id, status, version DESC);

REVOKE ALL ON public.attendance_policies FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.attendance_policies TO authenticated;
GRANT ALL ON public.attendance_policies TO service_role;

ALTER TABLE public.attendance_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS attendance_policies_read ON public.attendance_policies;
DROP POLICY IF EXISTS attendance_policies_select ON public.attendance_policies;
CREATE POLICY attendance_policies_select ON public.attendance_policies
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.current_user_is_hr()
        OR public.has_role(auth.uid(), 'attendance_officer'::public.app_role)
        OR public.has_role(auth.uid(), 'line_manager'::public.app_role)
        OR public.has_role(auth.uid(), 'payroll_officer'::public.app_role)
        OR public.has_role(auth.uid(), 'auditor'::public.app_role)
        OR private_sec.current_user_is_org_member()
      )
    )
  );

DROP POLICY IF EXISTS attendance_policies_manage ON public.attendance_policies;
CREATE POLICY attendance_policies_manage ON public.attendance_policies
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      (private_sec.current_user_is_hr() OR public.has_role(auth.uid(), 'attendance_officer'::public.app_role))
      AND public.can_access_core_company(company_id)
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      (private_sec.current_user_is_hr() OR public.has_role(auth.uid(), 'attendance_officer'::public.app_role))
      AND public.can_access_core_company(company_id)
    )
  );

-- Align leave tables & request status enum idempotently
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
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.leave_balance_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type_id uuid NOT NULL REFERENCES public.leave_types(id) ON DELETE RESTRICT,
  year integer NOT NULL,
  transaction_type text NOT NULL,
  days numeric(7,2) NOT NULL,
  request_id uuid REFERENCES public.requests(id) ON DELETE SET NULL,
  reason text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.leave_balance_transactions
  ADD COLUMN IF NOT EXISTS request_id uuid REFERENCES public.requests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;

ALTER TABLE public.requests
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS payload jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'request_status'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'request_status' AND e.enumlabel = 'withdrawn'
  ) THEN
    ALTER TYPE public.request_status ADD VALUE 'withdrawn';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. HARDENED RPC: public.save_attendance_policy(p_policy jsonb)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_attendance_policy(p_policy jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_company_id uuid;
  v_prev public.attendance_policies%ROWTYPE;
  v_has_prev boolean := false;
  v_new_id uuid;
  v_new_version integer := 1;
  v_name_ar text;
  v_effective_from date;
  v_effective_to date;
  v_jurisdiction text;
  v_grace_in integer;
  v_grace_out integer;
  v_ot_reg numeric(3,2);
  v_ot_hol numeric(3,2);
  v_def_hours numeric(4,2);
  v_ram_hours numeric(4,2);
  v_max_week numeric(4,2);
  v_ram_week numeric(4,2);
  v_geofence_enforced boolean;
  v_geofence_radius integer;
  v_max_gps_acc integer;
  v_gps_accuracy_action text;
  v_auto_deduct_breaks boolean;
  v_break_duration integer;
  v_max_consec_hours numeric(4,2);
  v_req_biometric boolean;
  v_allow_mobile boolean;
  v_ot_pre_approval boolean;
BEGIN
  IF p_policy IS NULL OR jsonb_typeof(p_policy) <> 'object' THEN
    RAISE EXCEPTION 'بيانات سياسة الحضور غير صالحة.' USING ERRCODE = '22023';
  END IF;

  -- Resolve target company_id
  v_company_id := NULLIF(trim(COALESCE(p_policy->>'company_id', p_policy->>'companyId', '')), '')::uuid;
  IF v_company_id IS NULL AND v_user_id IS NOT NULL THEN
    SELECT e.company_id
    INTO v_company_id
    FROM public.employees e
    WHERE e.user_id = v_user_id
      AND e.company_id IS NOT NULL
    LIMIT 1;
  END IF;

  -- Strict authorization: super_admin OR ((HR OR attendance_officer) AND can_access_core_company)
  IF auth.role() <> 'service_role' THEN
    IF v_user_id IS NULL THEN
      RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول لإدارة سياسات الحضور.' USING ERRCODE = '42501';
    END IF;

    IF v_company_id IS NULL THEN
      RAISE EXCEPTION 'معرّف المنشأة مطلوب لتهيئة سياسة الحضور.' USING ERRCODE = '22023';
    END IF;

    IF NOT (
      public.has_role(v_user_id, 'super_admin'::public.app_role)
      OR (
        (private_sec.current_user_is_hr() OR public.has_role(v_user_id, 'attendance_officer'::public.app_role))
        AND public.can_access_core_company(v_company_id)
      )
    ) THEN
      RAISE EXCEPTION 'غير مصرح لك بإدارة أو تعديل سياسات الحضور لهذه المنشأة.' USING ERRCODE = '42501';
    END IF;
  ELSIF v_company_id IS NULL THEN
    RAISE EXCEPTION 'معرّف المنشأة مطلوب لتهيئة سياسة الحضور.' USING ERRCODE = '22023';
  END IF;

  -- Serialize policy version allocation per company
  PERFORM pg_advisory_xact_lock(hashtext('attendance_policy_' || v_company_id::text));

  SELECT *
  INTO v_prev
  FROM public.attendance_policies
  WHERE company_id = v_company_id
    AND status = 'active'
  ORDER BY version DESC
  LIMIT 1;
  v_has_prev := FOUND;

  -- Resolve fields with validation and safe fallback to active policy for partial updates
  IF p_policy ? 'name_ar' THEN
    v_name_ar := trim(COALESCE(p_policy->>'name_ar', ''));
    IF v_name_ar = '' THEN
      RAISE EXCEPTION 'اسم سياسة الدوام مطلوب باللغة العربية.' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_name_ar := COALESCE(CASE WHEN v_has_prev THEN v_prev.name_ar END, 'سياسة الدوام الرسمية');
  END IF;

  v_effective_from := COALESCE(
    NULLIF(trim(COALESCE(p_policy->>'effective_from', '')), '')::date,
    CURRENT_DATE
  );

  IF p_policy ? 'effective_to' THEN
    v_effective_to := NULLIF(trim(COALESCE(p_policy->>'effective_to', '')), '')::date;
  ELSE
    v_effective_to := NULL;
  END IF;

  IF v_effective_to IS NOT NULL AND v_effective_to < v_effective_from THEN
    RAISE EXCEPTION 'تاريخ نهاية السريان لا يمكن أن يسبق تاريخ بدء السريان.' USING ERRCODE = '22023';
  END IF;

  v_jurisdiction := CASE
    WHEN p_policy ? 'jurisdiction' THEN NULLIF(trim(COALESCE(p_policy->>'jurisdiction', '')), '')
    WHEN v_has_prev THEN v_prev.jurisdiction
    ELSE (SELECT c.country FROM public.companies c WHERE c.id = v_company_id)
  END;

  v_grace_in := CASE
    WHEN p_policy ? 'grace_period_in_minutes' THEN NULLIF(trim(COALESCE(p_policy->>'grace_period_in_minutes', '')), '')::integer
    WHEN v_has_prev THEN v_prev.grace_period_in_minutes
    ELSE NULL
  END;

  v_grace_out := CASE
    WHEN p_policy ? 'grace_period_out_minutes' THEN NULLIF(trim(COALESCE(p_policy->>'grace_period_out_minutes', '')), '')::integer
    WHEN v_has_prev THEN v_prev.grace_period_out_minutes
    ELSE NULL
  END;

  v_ot_reg := CASE
    WHEN p_policy ? 'overtime_regular_multiplier' THEN NULLIF(trim(COALESCE(p_policy->>'overtime_regular_multiplier', '')), '')::numeric(3,2)
    WHEN v_has_prev THEN v_prev.overtime_regular_multiplier
    ELSE NULL
  END;

  v_ot_hol := CASE
    WHEN p_policy ? 'overtime_holiday_multiplier' THEN NULLIF(trim(COALESCE(p_policy->>'overtime_holiday_multiplier', '')), '')::numeric(3,2)
    WHEN v_has_prev THEN v_prev.overtime_holiday_multiplier
    ELSE NULL
  END;

  v_def_hours := CASE
    WHEN p_policy ? 'default_work_hours_per_day' THEN NULLIF(trim(COALESCE(p_policy->>'default_work_hours_per_day', '')), '')::numeric(4,2)
    WHEN v_has_prev THEN v_prev.default_work_hours_per_day
    ELSE NULL
  END;

  v_ram_hours := CASE
    WHEN p_policy ? 'ramadan_work_hours_per_day' THEN NULLIF(trim(COALESCE(p_policy->>'ramadan_work_hours_per_day', '')), '')::numeric(4,2)
    WHEN v_has_prev THEN v_prev.ramadan_work_hours_per_day
    ELSE NULL
  END;

  v_max_week := CASE
    WHEN p_policy ? 'max_work_hours_per_week' THEN NULLIF(trim(COALESCE(p_policy->>'max_work_hours_per_week', '')), '')::numeric(4,2)
    WHEN v_has_prev THEN v_prev.max_work_hours_per_week
    ELSE NULL
  END;

  v_ram_week := CASE
    WHEN p_policy ? 'ramadan_max_work_hours_per_week' THEN NULLIF(trim(COALESCE(p_policy->>'ramadan_max_work_hours_per_week', '')), '')::numeric(4,2)
    WHEN v_has_prev THEN v_prev.ramadan_max_work_hours_per_week
    ELSE NULL
  END;

  v_geofence_enforced := CASE
    WHEN p_policy ? 'geofence_enforced' AND p_policy->>'geofence_enforced' IS NOT NULL THEN (p_policy->>'geofence_enforced')::boolean
    WHEN v_has_prev THEN v_prev.geofence_enforced
    ELSE true
  END;

  v_geofence_radius := CASE
    WHEN p_policy ? 'geofence_radius_meters' THEN NULLIF(trim(COALESCE(p_policy->>'geofence_radius_meters', '')), '')::integer
    WHEN v_has_prev THEN v_prev.geofence_radius_meters
    ELSE NULL
  END;

  v_max_gps_acc := CASE
    WHEN p_policy ? 'max_gps_accuracy_meters' THEN NULLIF(trim(COALESCE(p_policy->>'max_gps_accuracy_meters', '')), '')::integer
    WHEN v_has_prev THEN v_prev.max_gps_accuracy_meters
    ELSE NULL
  END;

  v_gps_accuracy_action := CASE
    WHEN p_policy ? 'gps_accuracy_action' THEN NULLIF(trim(COALESCE(p_policy->>'gps_accuracy_action', '')), '')
    WHEN v_has_prev THEN v_prev.gps_accuracy_action
    ELSE NULL
  END;

  IF v_gps_accuracy_action IS NOT NULL AND v_gps_accuracy_action NOT IN ('reject', 'flag', 'allow') THEN
    RAISE EXCEPTION 'قيمة إجراء دقة GPS (gps_accuracy_action) يجب أن تكون reject أو flag أو allow.' USING ERRCODE = '22023';
  END IF;

  v_auto_deduct_breaks := CASE
    WHEN p_policy ? 'auto_deduct_breaks' AND p_policy->>'auto_deduct_breaks' IS NOT NULL THEN (p_policy->>'auto_deduct_breaks')::boolean
    WHEN v_has_prev THEN v_prev.auto_deduct_breaks
    ELSE true
  END;

  v_break_duration := CASE
    WHEN p_policy ? 'break_duration_minutes' THEN NULLIF(trim(COALESCE(p_policy->>'break_duration_minutes', '')), '')::integer
    WHEN v_has_prev THEN v_prev.break_duration_minutes
    ELSE NULL
  END;

  v_max_consec_hours := CASE
    WHEN p_policy ? 'max_consecutive_hours_without_break' THEN NULLIF(trim(COALESCE(p_policy->>'max_consecutive_hours_without_break', '')), '')::numeric(4,2)
    WHEN v_has_prev THEN v_prev.max_consecutive_hours_without_break
    ELSE NULL
  END;

  v_req_biometric := CASE
    WHEN p_policy ? 'require_biometric_or_gps' AND p_policy->>'require_biometric_or_gps' IS NOT NULL THEN (p_policy->>'require_biometric_or_gps')::boolean
    WHEN v_has_prev THEN v_prev.require_biometric_or_gps
    ELSE true
  END;

  v_allow_mobile := CASE
    WHEN p_policy ? 'allow_mobile_punch' AND p_policy->>'allow_mobile_punch' IS NOT NULL THEN (p_policy->>'allow_mobile_punch')::boolean
    WHEN v_has_prev THEN v_prev.allow_mobile_punch
    ELSE true
  END;

  v_ot_pre_approval := CASE
    WHEN p_policy ? 'overtime_pre_approval_required' AND p_policy->>'overtime_pre_approval_required' IS NOT NULL THEN (p_policy->>'overtime_pre_approval_required')::boolean
    WHEN v_has_prev THEN v_prev.overtime_pre_approval_required
    ELSE true
  END;

  -- Domain bounds validation
  IF (v_grace_in IS NOT NULL AND v_grace_in < 0)
     OR (v_grace_out IS NOT NULL AND v_grace_out < 0)
     OR (v_geofence_radius IS NOT NULL AND v_geofence_radius < 0)
     OR (v_max_gps_acc IS NOT NULL AND v_max_gps_acc < 0)
     OR (v_break_duration IS NOT NULL AND v_break_duration < 0) THEN
    RAISE EXCEPTION 'القيم الرقمية للفترات والنطاق الجغرافي لا يمكن أن تكون سالبة.' USING ERRCODE = '22023';
  END IF;

  IF (v_ot_reg IS NOT NULL AND v_ot_reg < 1)
     OR (v_ot_hol IS NOT NULL AND v_ot_hol < 1) THEN
    RAISE EXCEPTION 'معامل العمل الإضافي يجب ألا يقل عن 1.00.' USING ERRCODE = '22023';
  END IF;

  -- Archive previous active policy versions for this company
  UPDATE public.attendance_policies
  SET status = 'archived',
      effective_to = LEAST(COALESCE(effective_to, v_effective_from), GREATEST(effective_from, v_effective_from - 1)),
      updated_by = v_user_id,
      updated_at = now()
  WHERE company_id = v_company_id
    AND status = 'active';

  SELECT COALESCE(MAX(version), 0) + 1
  INTO v_new_version
  FROM public.attendance_policies
  WHERE company_id = v_company_id;

  INSERT INTO public.attendance_policies (
    company_id,
    name_ar,
    version,
    effective_from,
    effective_to,
    status,
    jurisdiction,
    grace_period_in_minutes,
    grace_period_out_minutes,
    overtime_regular_multiplier,
    overtime_holiday_multiplier,
    default_work_hours_per_day,
    ramadan_work_hours_per_day,
    max_work_hours_per_week,
    ramadan_max_work_hours_per_week,
    geofence_enforced,
    geofence_radius_meters,
    max_gps_accuracy_meters,
    gps_accuracy_action,
    auto_deduct_breaks,
    break_duration_minutes,
    max_consecutive_hours_without_break,
    require_biometric_or_gps,
    allow_mobile_punch,
    overtime_pre_approval_required,
    created_by,
    updated_by,
    created_at,
    updated_at
  ) VALUES (
    v_company_id,
    v_name_ar,
    v_new_version,
    v_effective_from,
    v_effective_to,
    'active',
    v_jurisdiction,
    v_grace_in,
    v_grace_out,
    v_ot_reg,
    v_ot_hol,
    v_def_hours,
    v_ram_hours,
    v_max_week,
    v_ram_week,
    v_geofence_enforced,
    v_geofence_radius,
    v_max_gps_acc,
    v_gps_accuracy_action,
    v_auto_deduct_breaks,
    v_break_duration,
    v_max_consec_hours,
    v_req_biometric,
    v_allow_mobile,
    v_ot_pre_approval,
    v_user_id,
    v_user_id,
    now(),
    now()
  )
  RETURNING id INTO v_new_id;

  RETURN jsonb_build_object(
    'ok', true,
    'policy_id', v_new_id,
    'version', v_new_version,
    'status', 'active',
    'effective_from', v_effective_from,
    'company_id', v_company_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_attendance_policy(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_attendance_policy(jsonb) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. HARDENED RPC: public.adjust_leave_balance
--    Matches operational-repository.ts exact named parameters:
--    (p_employee_id, p_leave_type_id, p_amount, p_reason, p_year)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.adjust_leave_balance(
  p_employee_id uuid,
  p_leave_type_id uuid,
  p_amount numeric,
  p_reason text DEFAULT NULL,
  p_year integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_company_id uuid;
  v_leave_type_company_id uuid;
  v_year integer := COALESCE(p_year, EXTRACT(YEAR FROM CURRENT_DATE)::integer);
  v_reason text := COALESCE(NULLIF(btrim(COALESCE(p_reason, '')), ''), 'تسوية يدوية للرصيد');
  v_balance public.leave_balances%ROWTYPE;
  v_available numeric;
BEGIN
  IF p_employee_id IS NULL OR p_leave_type_id IS NULL THEN
    RAISE EXCEPTION 'معرّف الموظف ونوع الإجازة مطلوبان لتعديل الرصيد.' USING ERRCODE = '22023';
  END IF;

  IF p_amount IS NULL OR p_amount = 0 THEN
    RAISE EXCEPTION 'قيمة التعديل يجب أن تكون رقماً غير صفري.' USING ERRCODE = '22023';
  END IF;

  SELECT e.company_id
  INTO v_company_id
  FROM public.employees e
  WHERE e.id = p_employee_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الموظف المحدد غير موجود.' USING ERRCODE = 'P0002';
  END IF;

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'الموظف غير مرتبط بمنشأة معتمدة.' USING ERRCODE = '22023';
  END IF;

  -- Strict authorization: HR or super_admin + company scope
  IF auth.role() <> 'service_role' THEN
    IF v_user_id IS NULL THEN
      RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول لتعديل أرصدة الإجازات.' USING ERRCODE = '42501';
    END IF;

    IF NOT (
      public.has_role(v_user_id, 'super_admin'::public.app_role)
      OR (
        private_sec.current_user_is_hr()
        AND public.can_access_core_company(v_company_id)
      )
    ) THEN
      RAISE EXCEPTION 'غير مصرح لك بتعديل أرصدة الإجازات لهذه المنشأة.' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Verify leave type belongs to the same company (or is a global template)
  SELECT lt.company_id
  INTO v_leave_type_company_id
  FROM public.leave_types lt
  WHERE lt.id = p_leave_type_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'نوع الإجازة المحدد غير موجود.' USING ERRCODE = 'P0002';
  END IF;

  IF v_leave_type_company_id IS NOT NULL AND v_leave_type_company_id <> v_company_id THEN
    RAISE EXCEPTION 'نوع الإجازة المحدد لا يتبع نفس المنشأة.' USING ERRCODE = '42501';
  END IF;

  -- Serialize adjustment per (employee, leave_type, year)
  PERFORM pg_advisory_xact_lock(
    hashtext('leave_balance_' || p_employee_id::text || '_' || p_leave_type_id::text || '_' || v_year::text)
  );

  SELECT *
  INTO v_balance
  FROM public.leave_balances
  WHERE employee_id = p_employee_id
    AND leave_type_id = p_leave_type_id
    AND year = v_year
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.leave_balances (
      employee_id,
      leave_type_id,
      company_id,
      year,
      annual_entitlement,
      accrued_days,
      used_days,
      reserved_days,
      carried_over_days,
      carried_over_used_days,
      carried_over_expired_days,
      balance,
      updated_at
    ) VALUES (
      p_employee_id,
      p_leave_type_id,
      v_company_id,
      v_year,
      0,
      p_amount,
      0,
      0,
      0,
      0,
      0,
      p_amount,
      now()
    )
    RETURNING * INTO v_balance;
  ELSE
    UPDATE public.leave_balances
    SET company_id = COALESCE(company_id, v_company_id),
        accrued_days = COALESCE(accrued_days, 0) + p_amount,
        balance = (
          (COALESCE(accrued_days, 0) + p_amount)
          + GREATEST(0, COALESCE(carried_over_days, 0) - COALESCE(carried_over_used_days, 0) - COALESCE(carried_over_expired_days, 0))
        ) - (COALESCE(used_days, 0) + COALESCE(reserved_days, 0)),
        updated_at = now()
    WHERE id = v_balance.id
    RETURNING * INTO v_balance;
  END IF;

  INSERT INTO public.leave_balance_transactions (
    company_id,
    employee_id,
    leave_type_id,
    year,
    transaction_type,
    days,
    reason,
    created_by
  ) VALUES (
    v_company_id,
    p_employee_id,
    p_leave_type_id,
    v_year,
    'adjustment',
    p_amount,
    v_reason,
    v_user_id
  );

  v_available := (
    COALESCE(v_balance.accrued_days, 0)
    + GREATEST(0, COALESCE(v_balance.carried_over_days, 0) - COALESCE(v_balance.carried_over_used_days, 0) - COALESCE(v_balance.carried_over_expired_days, 0))
  ) - (COALESCE(v_balance.used_days, 0) + COALESCE(v_balance.reserved_days, 0));

  RETURN jsonb_build_object(
    'ok', true,
    'success', true,
    'balance_id', v_balance.id,
    'employee_id', p_employee_id,
    'leave_type_id', p_leave_type_id,
    'year', v_year,
    'amount', p_amount,
    'new_accrued_days', v_balance.accrued_days,
    'available', v_available,
    'message', 'تم تعديل الرصيد وتدوين القيد في السجل بنجاح.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_leave_balance(uuid, uuid, numeric, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_leave_balance(uuid, uuid, numeric, text, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. HARDENED RPC: public.decide_leave_request
--    Matches operational-repository.ts exact named parameters:
--    (p_request_id, p_decision, p_note)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.decide_leave_request(
  p_request_id uuid,
  p_decision text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_decision text := lower(btrim(COALESCE(p_decision, '')));
  v_request public.requests%ROWTYPE;
  v_emp_company_id uuid;
  v_emp_manager_id uuid;
  v_company_id uuid;
  v_caller_emp public.employees%ROWTYPE;
  v_current_step public.approval_steps%ROWTYPE;
  v_has_step boolean := false;
  v_is_super boolean := false;
  v_is_hr boolean := false;
  v_is_manager boolean := false;
  v_is_owner boolean := false;
  v_is_delegated boolean := false;
  v_is_authorized boolean := false;
  v_is_final boolean := true;
  v_next_approver_role text;
  v_leave_type_id uuid;
  v_chargeable_days numeric;
  v_year integer;
  v_balance public.leave_balances%ROWTYPE;
  v_rem_carry numeric := 0;
  v_carry_portion numeric := 0;
  v_accrued_portion numeric := 0;
  v_actor_name text;
  v_actor_role text;
BEGIN
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'معرّف طلب الإجازة مطلوب.' USING ERRCODE = '22023';
  END IF;

  IF v_decision NOT IN ('approved', 'rejected', 'returned', 'withdrawn') THEN
    RAISE EXCEPTION 'القرار غير صالح. القيم المسموحة: approved, rejected, returned, withdrawn.' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_request
  FROM public.requests
  WHERE id = p_request_id
    AND type = 'leave'::public.request_type
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود.' USING ERRCODE = 'P0002';
  END IF;

  SELECT e.company_id, e.manager_id
  INTO v_emp_company_id, v_emp_manager_id
  FROM public.employees e
  WHERE e.id = v_request.employee_id;

  v_company_id := COALESCE(v_request.company_id, v_emp_company_id);
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'لا يمكن تحديد المنشأة المرتبطة بطلب الإجازة.' USING ERRCODE = '22023';
  END IF;

  v_chargeable_days := COALESCE(
    v_request.days,
    NULLIF(trim(COALESCE(v_request.payload->>'working_days', v_request.payload->>'chargeable_days', '')), '')::numeric,
    CASE
      WHEN v_request.start_date IS NOT NULL AND v_request.end_date IS NOT NULL
        THEN GREATEST(1, (v_request.end_date - v_request.start_date) + 1)
      ELSE 1
    END
  );

  -- Idempotency on repeated identical terminal decisions
  IF v_request.status::text = 'approved' AND v_decision = 'approved' THEN
    RETURN jsonb_build_object(
      'success', true,
      'status', 'approved',
      'chargeable_days', v_chargeable_days,
      'message', 'تم اعتماد هذا الطلب مسبقاً.'
    );
  END IF;

  IF v_request.status::text = 'rejected' AND v_decision = 'rejected' THEN
    RETURN jsonb_build_object(
      'success', true,
      'status', 'rejected',
      'chargeable_days', v_chargeable_days,
      'message', 'تم رفض هذا الطلب مسبقاً.'
    );
  END IF;

  IF v_request.status::text = 'withdrawn' AND v_decision = 'withdrawn' THEN
    RETURN jsonb_build_object(
      'success', true,
      'status', 'withdrawn',
      'chargeable_days', v_chargeable_days,
      'message', 'تم سحب هذا الطلب مسبقاً.'
    );
  END IF;

  IF v_request.status::text NOT IN ('pending', 'returned') AND v_decision <> 'withdrawn' THEN
    RAISE EXCEPTION 'تمت معالجة هذا الطلب مسبقاً (الحالة الحالية: %).', v_request.status USING ERRCODE = '22023';
  END IF;

  -- Locate current approval step if workflow steps exist
  SELECT *
  INTO v_current_step
  FROM public.approval_steps
  WHERE request_id = p_request_id
    AND step_order = COALESCE(v_request.current_step_index, 1)
  FOR UPDATE;
  v_has_step := FOUND;

  -- Strict authorization: HR / line_manager (or direct manager) / super_admin + company scope
  IF auth.role() = 'service_role' THEN
    v_is_authorized := true;
    v_actor_name := 'النظام';
    v_actor_role := 'service_role';
  ELSE
    IF v_user_id IS NULL THEN
      RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول لمعالجة طلب الإجازة.' USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_caller_emp
    FROM public.employees e
    WHERE e.user_id = v_user_id
    ORDER BY (e.company_id = v_company_id) DESC NULLS LAST
    LIMIT 1;

    v_is_super := public.has_role(v_user_id, 'super_admin'::public.app_role);
    v_is_hr := private_sec.current_user_is_hr();
    v_is_owner := (v_request.created_by = v_user_id)
      OR (v_caller_emp.id IS NOT NULL AND v_request.employee_id = v_caller_emp.id);
    v_is_manager := public.has_role(v_user_id, 'line_manager'::public.app_role)
      OR (v_caller_emp.id IS NOT NULL AND v_emp_manager_id IS NOT NULL AND v_caller_emp.id = v_emp_manager_id);

    -- Check active same-company delegation when caller is an employee in the same company
    IF v_caller_emp.id IS NOT NULL AND v_caller_emp.company_id = v_company_id AND v_emp_manager_id IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.delegation_rules dr
        JOIN public.employees ed ON ed.id = dr.delegator_id
        WHERE dr.delegate_id = v_caller_emp.id
          AND dr.delegator_id = v_emp_manager_id
          AND ed.company_id = v_company_id
          AND dr.status = 'active'
          AND CURRENT_DATE BETWEEN dr.start_date AND dr.end_date
          AND dr.scope IN ('all_requests', 'leave')
      ) INTO v_is_delegated;
    END IF;

    IF v_decision = 'withdrawn' THEN
      v_is_authorized := v_is_super
        OR (v_is_owner AND public.can_access_core_company(v_company_id))
        OR (v_is_hr AND public.can_access_core_company(v_company_id));
    ELSE
      v_is_authorized := v_is_super
        OR (
          public.can_access_core_company(v_company_id)
          AND (
            v_is_hr
            OR v_is_manager
            OR v_is_delegated
            OR (v_has_step AND v_current_step.approver_user_id = v_user_id)
          )
        );
    END IF;

    IF NOT v_is_authorized THEN
      RAISE EXCEPTION 'غير مصرح لك باتخاذ قرار على طلب الإجازة لهذه المنشأة.' USING ERRCODE = '42501';
    END IF;

    v_actor_name := COALESCE(
      NULLIF(btrim(COALESCE(v_caller_emp.full_name, '')), ''),
      NULLIF(btrim(COALESCE(v_caller_emp.first_name_ar, '') || ' ' || COALESCE(v_caller_emp.last_name_ar, '')), ''),
      'المعتمد'
    );
    v_actor_role := CASE
      WHEN v_is_super THEN 'super_admin'
      WHEN v_is_hr THEN 'hr_manager'
      WHEN v_is_delegated THEN 'delegated_approver'
      WHEN v_is_manager THEN 'line_manager'
      WHEN v_decision = 'withdrawn' AND v_is_owner THEN 'employee'
      ELSE COALESCE(v_current_step.approver_role, 'approver')
    END;
  END IF;

  -- Resolve leave balance row if leave_type_id is recorded in payload
  v_leave_type_id := NULLIF(trim(COALESCE(v_request.payload->>'leave_type_id', v_request.payload->>'leaveTypeId', '')), '')::uuid;
  v_year := COALESCE(EXTRACT(YEAR FROM v_request.start_date)::integer, EXTRACT(YEAR FROM CURRENT_DATE)::integer);

  IF v_leave_type_id IS NOT NULL THEN
    SELECT *
    INTO v_balance
    FROM public.leave_balances
    WHERE employee_id = v_request.employee_id
      AND leave_type_id = v_leave_type_id
      AND year = v_year
    FOR UPDATE;
  END IF;

  IF v_decision = 'approved' THEN
    IF v_has_step THEN
      UPDATE public.approval_steps
      SET status = 'approved',
          acted_by = v_user_id,
          acted_at = now(),
          note = p_note
      WHERE id = v_current_step.id;

      v_is_final := (COALESCE(v_request.current_step_index, 1) >= COALESCE(v_request.total_steps, 1));
    ELSE
      v_is_final := true;
    END IF;

    IF NOT v_is_final THEN
      SELECT approver_role
      INTO v_next_approver_role
      FROM public.approval_steps
      WHERE request_id = p_request_id
        AND step_order = COALESCE(v_request.current_step_index, 1) + 1
      LIMIT 1;

      UPDATE public.requests
      SET current_step_index = COALESCE(current_step_index, 1) + 1,
          current_approver_role = v_next_approver_role,
          updated_at = now()
      WHERE id = p_request_id;

      UPDATE public.approval_steps
      SET status = 'pending'
      WHERE request_id = p_request_id
        AND step_order = COALESCE(v_request.current_step_index, 1) + 1;

      INSERT INTO public.request_timeline (
        request_id, step_number, actor_id, actor_name, actor_role, action, note
      ) VALUES (
        p_request_id,
        COALESCE(v_request.current_step_index, 1),
        v_user_id,
        v_actor_name,
        v_actor_role,
        'step_approved',
        COALESCE(p_note, format('تمت الموافقة على الخطوة (%s) وإحالة الطلب للخطوة التالية', COALESCE(v_request.current_step_index, 1)))
      );

      RETURN jsonb_build_object(
        'success', true,
        'status', 'pending',
        'current_step', COALESCE(v_request.current_step_index, 1) + 1,
        'chargeable_days', v_chargeable_days,
        'message', 'تمت الموافقة على الخطوة ونقل الطلب للخطوة التالية في مسار الاعتماد.'
      );
    ELSE
      -- Final approval: settle leave balance (carryover-first)
      IF v_balance.id IS NOT NULL THEN
        v_rem_carry := GREATEST(
          0,
          COALESCE(v_balance.carried_over_days, 0)
            - COALESCE(v_balance.carried_over_used_days, 0)
            - COALESCE(v_balance.carried_over_expired_days, 0)
        );

        IF v_rem_carry > 0 THEN
          v_carry_portion := LEAST(v_chargeable_days, v_rem_carry);
          v_accrued_portion := v_chargeable_days - v_carry_portion;
        ELSE
          v_carry_portion := 0;
          v_accrued_portion := v_chargeable_days;
        END IF;

        UPDATE public.leave_balances
        SET reserved_days = GREATEST(0, COALESCE(reserved_days, 0) - v_chargeable_days),
            carried_over_used_days = COALESCE(carried_over_used_days, 0) + v_carry_portion,
            used_days = COALESCE(used_days, 0) + v_accrued_portion,
            balance = (
              COALESCE(accrued_days, 0)
              + GREATEST(0, COALESCE(carried_over_days, 0) - (COALESCE(carried_over_used_days, 0) + v_carry_portion) - COALESCE(carried_over_expired_days, 0))
            ) - ((COALESCE(used_days, 0) + v_accrued_portion) + GREATEST(0, COALESCE(reserved_days, 0) - v_chargeable_days)),
            updated_at = now()
        WHERE id = v_balance.id;

        INSERT INTO public.leave_balance_transactions (
          company_id, employee_id, leave_type_id, year,
          transaction_type, days, request_id, reason, created_by
        ) VALUES (
          v_company_id,
          v_request.employee_id,
          v_leave_type_id,
          v_year,
          'usage',
          v_chargeable_days,
          p_request_id,
          COALESCE(p_note, format('اعتماد نهائي لطلب الإجازة (خصم مرحل: %s، خصم مستحق سنوي: %s)', v_carry_portion, v_accrued_portion)),
          v_user_id
        );
      END IF;

      UPDATE public.requests
      SET status = 'approved'::public.request_status,
          decided_by = v_user_id,
          decided_at = now(),
          decision_note = p_note,
          updated_at = now()
      WHERE id = p_request_id;

      INSERT INTO public.request_timeline (
        request_id, step_number, actor_id, actor_name, actor_role, action, note
      ) VALUES (
        p_request_id,
        COALESCE(v_request.current_step_index, 1),
        v_user_id,
        v_actor_name,
        v_actor_role,
        'approved',
        COALESCE(p_note, 'تم الاعتماد النهائي لطلب الإجازة وتسوية الرصيد')
      );

      RETURN jsonb_build_object(
        'success', true,
        'status', 'approved',
        'chargeable_days', v_chargeable_days,
        'message', 'تم الاعتماد النهائي لطلب الإجازة وتسوية الرصيد بنجاح.'
      );
    END IF;

  ELSIF v_decision = 'rejected' THEN
    IF v_has_step THEN
      UPDATE public.approval_steps
      SET status = 'rejected',
          acted_by = v_user_id,
          acted_at = now(),
          note = p_note
      WHERE id = v_current_step.id;
    END IF;

    UPDATE public.requests
    SET status = 'rejected'::public.request_status,
        decided_by = v_user_id,
        decided_at = now(),
        decision_note = p_note,
        updated_at = now()
    WHERE id = p_request_id;

    IF v_balance.id IS NOT NULL THEN
      UPDATE public.leave_balances
      SET reserved_days = GREATEST(0, COALESCE(reserved_days, 0) - v_chargeable_days),
          balance = (
            COALESCE(accrued_days, 0)
            + GREATEST(0, COALESCE(carried_over_days, 0) - COALESCE(carried_over_used_days, 0) - COALESCE(carried_over_expired_days, 0))
          ) - (COALESCE(used_days, 0) + GREATEST(0, COALESCE(reserved_days, 0) - v_chargeable_days)),
          updated_at = now()
      WHERE id = v_balance.id;

      INSERT INTO public.leave_balance_transactions (
        company_id, employee_id, leave_type_id, year,
        transaction_type, days, request_id, reason, created_by
      ) VALUES (
        v_company_id,
        v_request.employee_id,
        v_leave_type_id,
        v_year,
        'reservation_release',
        v_chargeable_days,
        p_request_id,
        COALESCE(p_note, 'إلغاء حجز الرصيد لرفض طلب الإجازة'),
        v_user_id
      );
    END IF;

    INSERT INTO public.request_timeline (
      request_id, step_number, actor_id, actor_name, actor_role, action, note
    ) VALUES (
      p_request_id,
      COALESCE(v_request.current_step_index, 1),
      v_user_id,
      v_actor_name,
      v_actor_role,
      'rejected',
      COALESCE(p_note, 'تم رفض طلب الإجازة وإلغاء حجز الرصيد')
    );

    RETURN jsonb_build_object(
      'success', true,
      'status', 'rejected',
      'chargeable_days', v_chargeable_days,
      'message', 'تم رفض طلب الإجازة وإلغاء حجز الرصيد بنجاح.'
    );

  ELSIF v_decision = 'returned' THEN
    IF v_has_step THEN
      UPDATE public.approval_steps
      SET status = 'waiting',
          acted_by = v_user_id,
          acted_at = now(),
          note = p_note
      WHERE id = v_current_step.id;
    END IF;

    UPDATE public.requests
    SET status = 'returned'::public.request_status,
        decision_note = p_note,
        updated_at = now()
    WHERE id = p_request_id;

    INSERT INTO public.request_timeline (
      request_id, step_number, actor_id, actor_name, actor_role, action, note
    ) VALUES (
      p_request_id,
      COALESCE(v_request.current_step_index, 1),
      v_user_id,
      v_actor_name,
      v_actor_role,
      'returned',
      COALESCE(p_note, 'تمت إعادة الطلب للموظف لإجراء التعديلات المطلوبة')
    );

    RETURN jsonb_build_object(
      'success', true,
      'status', 'returned',
      'chargeable_days', v_chargeable_days,
      'message', 'تمت إعادة طلب الإجازة للموظف للمراجعة والتعديل.'
    );

  ELSE
    -- withdrawn
    UPDATE public.requests
    SET status = 'withdrawn'::public.request_status,
        decided_by = v_user_id,
        decided_at = now(),
        decision_note = p_note,
        updated_at = now()
    WHERE id = p_request_id;

    IF v_balance.id IS NOT NULL THEN
      UPDATE public.leave_balances
      SET reserved_days = GREATEST(0, COALESCE(reserved_days, 0) - v_chargeable_days),
          balance = (
            COALESCE(accrued_days, 0)
            + GREATEST(0, COALESCE(carried_over_days, 0) - COALESCE(carried_over_used_days, 0) - COALESCE(carried_over_expired_days, 0))
          ) - (COALESCE(used_days, 0) + GREATEST(0, COALESCE(reserved_days, 0) - v_chargeable_days)),
          updated_at = now()
      WHERE id = v_balance.id;

      INSERT INTO public.leave_balance_transactions (
        company_id, employee_id, leave_type_id, year,
        transaction_type, days, request_id, reason, created_by
      ) VALUES (
        v_company_id,
        v_request.employee_id,
        v_leave_type_id,
        v_year,
        'reservation_release',
        v_chargeable_days,
        p_request_id,
        COALESCE(p_note, 'إلغاء حجز الرصيد لسحب طلب الإجازة'),
        v_user_id
      );
    END IF;

    INSERT INTO public.request_timeline (
      request_id, step_number, actor_id, actor_name, actor_role, action, note
    ) VALUES (
      p_request_id,
      COALESCE(v_request.current_step_index, 1),
      v_user_id,
      v_actor_name,
      v_actor_role,
      'withdrawn',
      COALESCE(p_note, 'تم سحب طلب الإجازة وإلغاء حجز الرصيد')
    );

    RETURN jsonb_build_object(
      'success', true,
      'status', 'withdrawn',
      'chargeable_days', v_chargeable_days,
      'message', 'تم سحب طلب الإجازة وإلغاء حجز الرصيد بنجاح.'
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.decide_leave_request(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_leave_request(uuid, text, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
