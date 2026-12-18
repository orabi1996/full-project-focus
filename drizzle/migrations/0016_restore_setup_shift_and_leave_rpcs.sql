-- ============================================================================
-- Migration: 0016_restore_setup_shift_and_leave_rpcs.sql
-- Purpose: Restore missing /setup shift, workweek, and leave-type RPCs and
--          schema columns in the Drizzle (Lovable Cloud) migration track.
--          100% idempotent, tenant-scoped, SECURITY DEFINER hardened, and
--          reloads PostgREST schema cache upon completion.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. IDEMPOTENT SCHEMA ALIGNMENT (shifts, shift_segments, companies, leave_types)
-- ----------------------------------------------------------------------------
ALTER TABLE public.shifts
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS is_overnight boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS break_minutes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS break_type text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS auto_deduct_breaks boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS min_rest_hours_after numeric(4,2),
  ADD COLUMN IF NOT EXISTS effective_from date NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS effective_to date,
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.shifts DROP CONSTRAINT IF EXISTS chk_shifts_status;
ALTER TABLE public.shifts ADD CONSTRAINT chk_shifts_status CHECK (status IN ('draft', 'active', 'archived'));

ALTER TABLE public.shifts DROP CONSTRAINT IF EXISTS chk_shifts_break_type;
ALTER TABLE public.shifts ADD CONSTRAINT chk_shifts_break_type CHECK (break_type IN ('none', 'paid', 'unpaid'));

ALTER TABLE public.shifts DROP CONSTRAINT IF EXISTS shifts_type_check;
ALTER TABLE public.shifts ADD CONSTRAINT shifts_type_check CHECK (type IN ('fixed', 'overnight', 'flexible', 'split'));

CREATE TABLE IF NOT EXISTS public.shift_segments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  shift_id uuid NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
  segment_order integer NOT NULL DEFAULT 1,
  start_time time NOT NULL,
  end_time time NOT NULL,
  segment_type text NOT NULL DEFAULT 'work' CHECK (segment_type IN ('work', 'break', 'core', 'flex')),
  is_overnight boolean NOT NULL DEFAULT false,
  paid boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_shift_segment_order UNIQUE (shift_id, segment_order)
);

ALTER TABLE public.shift_segments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS shift_segments_select ON public.shift_segments;
CREATE POLICY shift_segments_select ON public.shift_segments
  FOR SELECT TO authenticated
  USING (
    private_sec.current_user_is_hr()
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'attendance_officer'::public.app_role)
    OR public.has_role(auth.uid(), 'line_manager'::public.app_role)
    OR public.has_role(auth.uid(), 'auditor'::public.app_role)
    OR (company_id IS NOT NULL AND public.can_access_core_company(company_id))
  );

DROP POLICY IF EXISTS shift_segments_manage ON public.shift_segments;
CREATE POLICY shift_segments_manage ON public.shift_segments
  FOR ALL TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      (private_sec.current_user_is_hr() OR public.has_role(auth.uid(), 'attendance_officer'::public.app_role))
      AND (company_id IS NULL OR public.can_access_core_company(company_id))
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      (private_sec.current_user_is_hr() OR public.has_role(auth.uid(), 'attendance_officer'::public.app_role))
      AND (company_id IS NULL OR public.can_access_core_company(company_id))
    )
  );

CREATE TABLE IF NOT EXISTS public.roster_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  roster_period_id uuid,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.roster_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS roster_audit_logs_select ON public.roster_audit_logs;
CREATE POLICY roster_audit_logs_select ON public.roster_audit_logs
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      (private_sec.current_user_is_hr() OR public.has_role(auth.uid(), 'auditor'::public.app_role) OR public.has_role(auth.uid(), 'attendance_officer'::public.app_role))
      AND (company_id IS NULL OR public.can_access_core_company(company_id))
    )
  );

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS workweek_config jsonb;

ALTER TABLE public.leave_types
  ADD COLUMN IF NOT EXISTS allow_negative_balance boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS carryover_limit_days numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS carryover_expiry_months integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS jurisdiction text;

-- ----------------------------------------------------------------------------
-- 2. TENANT-SCOPED ROSTER / SHIFT ADMIN PERMISSION HELPER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_roster_admin_permission(p_company_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_super boolean := false;
  v_is_manager boolean := false;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN true;
  END IF;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  v_is_super := public.has_role(v_uid, 'super_admin'::public.app_role);
  IF v_is_super THEN
    RETURN true;
  END IF;

  v_is_manager :=
    private_sec.current_user_is_hr()
    OR public.has_role(v_uid, 'org_admin'::public.app_role)
    OR public.has_role(v_uid, 'hr_manager'::public.app_role)
    OR public.has_role(v_uid, 'attendance_officer'::public.app_role);

  IF NOT v_is_manager THEN
    RAISE EXCEPTION 'غير مصرح: لا تملك صلاحية إدارة الجداول والورديات لهذه المنشأة' USING ERRCODE = '42501';
  END IF;

  IF p_company_id IS NOT NULL AND NOT public.can_access_core_company(p_company_id) THEN
    RAISE EXCEPTION 'غير مصرح: المنشأة المحددة خارج نطاق صلاحيتك' USING ERRCODE = '42501';
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.check_roster_admin_permission(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_roster_admin_permission(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. SECURE SHIFT CODE GENERATOR RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_shift_code(p_company_id uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_company_id uuid := p_company_id;
  v_next_num integer;
BEGIN
  IF v_company_id IS NULL THEN
    SELECT e.company_id INTO v_company_id
    FROM public.employees e
    WHERE e.user_id = auth.uid() AND e.company_id IS NOT NULL
    LIMIT 1;
  END IF;

  PERFORM public.check_roster_admin_permission(v_company_id);

  PERFORM pg_advisory_xact_lock(hashtext('shift_code_' || COALESCE(v_company_id::text, 'global')));

  SELECT COALESCE(MAX(NULLIF(regexp_replace(code, '^SH-', ''), '')::integer), 0) + 1
  INTO v_next_num
  FROM public.shifts
  WHERE code ~ '^SH-[0-9]+$'
    AND (v_company_id IS NULL OR company_id = v_company_id OR company_id IS NULL);

  RETURN 'SH-' || lpad(v_next_num::text, 3, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.generate_shift_code(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_shift_code(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. SECURE CREATE SHIFT DEFINITION RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_shift_definition(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_company_id uuid;
  v_code text;
  v_name_ar text;
  v_name_en text;
  v_type text;
  v_start_time time;
  v_end_time time;
  v_grace_in integer;
  v_grace_out integer;
  v_color text;
  v_overtime_eligible boolean;
  v_allow_single_punch boolean;
  v_flexible_hours numeric;
  v_split_start2 time;
  v_split_end2 time;
  v_break_mins integer;
  v_break_type text;
  v_auto_deduct boolean;
  v_min_rest numeric;
  v_effective_from date;
  v_effective_to date;
  v_is_overnight boolean;
  v_shift_id uuid;
  v_segments jsonb;
  v_seg jsonb;
  v_seg_order integer := 1;
BEGIN
  v_company_id := NULLIF(trim(COALESCE(p_payload->>'company_id', p_payload->>'companyId', '')), '')::uuid;
  IF v_company_id IS NULL THEN
    SELECT e.company_id INTO v_company_id
    FROM public.employees e
    WHERE e.user_id = auth.uid() AND e.company_id IS NOT NULL
    LIMIT 1;
  END IF;

  PERFORM public.check_roster_admin_permission(v_company_id);

  v_name_ar := trim(COALESCE(p_payload->>'name_ar', p_payload->>'nameAr', ''));
  IF v_name_ar = '' THEN
    RAISE EXCEPTION 'اسم الوردية باللغة العربية إلزامي' USING ERRCODE = '22023';
  END IF;
  v_name_en := COALESCE(NULLIF(trim(COALESCE(p_payload->>'name_en', p_payload->>'nameEn', '')), ''), v_name_ar);

  v_type := lower(trim(COALESCE(p_payload->>'type', '')));
  IF v_type = '' OR v_type NOT IN ('fixed', 'overnight', 'flexible', 'split') THEN
    RAISE EXCEPTION 'نوع الوردية إلزامي ويجب أن يكون أحد الخيارات: fixed, overnight, flexible, split' USING ERRCODE = '22023';
  END IF;

  v_break_type := lower(trim(COALESCE(p_payload->>'break_type', p_payload->>'breakType', 'none')));
  IF v_break_type = '' THEN
    v_break_type := 'none';
  END IF;
  IF v_break_type NOT IN ('none', 'paid', 'unpaid') THEN
    RAISE EXCEPTION 'نوع الاستراحة غير صالح (none أو paid أو unpaid)' USING ERRCODE = '22023';
  END IF;

  v_auto_deduct := COALESCE((p_payload->>'auto_deduct_breaks')::boolean, (p_payload->>'autoDeductBreaks')::boolean, false);
  v_effective_from := (COALESCE(NULLIF(trim(COALESCE(p_payload->>'effective_from', p_payload->>'effectiveFrom', '')), '')))::date;
  IF v_effective_from IS NULL THEN
    RAISE EXCEPTION 'تاريخ سريان الوردية (effective_from) إلزامي وصريح ولا يقبل قيماً افتراضية' USING ERRCODE = '22023';
  END IF;
  v_effective_to := NULLIF(trim(COALESCE(p_payload->>'effective_to', p_payload->>'effectiveTo', '')), '')::date;

  v_color := COALESCE(NULLIF(trim(COALESCE(p_payload->>'color', '')), ''), '#0284c7');
  v_overtime_eligible := COALESCE((p_payload->>'overtime_eligible')::boolean, (p_payload->>'overtimeEligible')::boolean, false);
  v_allow_single_punch := COALESCE((p_payload->>'allow_single_punch')::boolean, (p_payload->>'allowSinglePunch')::boolean, false);
  v_break_mins := COALESCE((p_payload->>'break_minutes')::integer, (p_payload->>'breakMinutes')::integer, 0);
  v_min_rest := NULLIF(trim(COALESCE(p_payload->>'min_rest_hours_after', p_payload->>'minRestHoursAfter', '')), '')::numeric;

  IF v_type IN ('fixed', 'overnight') THEN
    v_start_time := NULLIF(trim(COALESCE(p_payload->>'start_time', p_payload->>'startTime', '')), '')::time;
    v_end_time := NULLIF(trim(COALESCE(p_payload->>'end_time', p_payload->>'endTime', '')), '')::time;
    IF v_start_time IS NULL OR v_end_time IS NULL THEN
      RAISE EXCEPTION 'وقت البدء ووقت الانتهاء إلزاميان للوردية الثابتة أو الليلية' USING ERRCODE = '22023';
    END IF;
    v_is_overnight := (v_type = 'overnight') OR (v_end_time <= v_start_time);
  ELSIF v_type = 'flexible' THEN
    v_flexible_hours := NULLIF(trim(COALESCE(p_payload->>'flexible_hours', p_payload->>'flexibleHours', '')), '')::numeric;
    IF v_flexible_hours IS NULL OR v_flexible_hours <= 0 THEN
      RAISE EXCEPTION 'عدد الساعات المرنة المطلوبة إلزامي للوردية المرنة' USING ERRCODE = '22023';
    END IF;
    v_start_time := COALESCE(NULLIF(trim(COALESCE(p_payload->>'start_time', p_payload->>'startTime', '')), '')::time, '09:00'::time);
    v_end_time := COALESCE(NULLIF(trim(COALESCE(p_payload->>'end_time', p_payload->>'endTime', '')), '')::time, '17:00'::time);
    v_is_overnight := false;
  ELSIF v_type = 'split' THEN
    v_start_time := NULLIF(trim(COALESCE(p_payload->>'start_time', p_payload->>'startTime', '')), '')::time;
    v_end_time := NULLIF(trim(COALESCE(p_payload->>'end_time', p_payload->>'endTime', '')), '')::time;
    v_split_start2 := NULLIF(trim(COALESCE(p_payload->>'split_second_start_time', p_payload->>'splitSecondStartTime', '')), '')::time;
    v_split_end2 := NULLIF(trim(COALESCE(p_payload->>'split_second_end_time', p_payload->>'splitSecondEndTime', '')), '')::time;
    IF v_start_time IS NULL OR v_end_time IS NULL OR v_split_start2 IS NULL OR v_split_end2 IS NULL THEN
      RAISE EXCEPTION 'مواعيد الفترتين الأولى والثانية إلزامية لوردية الدوام المجزأ' USING ERRCODE = '22023';
    END IF;
    IF v_split_start2 <= v_end_time THEN
      RAISE EXCEPTION 'بداية الفترة الثانية يجب أن تكون لاحقة لنهاية الفترة الأولى' USING ERRCODE = '22023';
    END IF;
    v_is_overnight := false;
  END IF;

  v_grace_in := COALESCE((p_payload->>'grace_minutes_arrival')::integer, (p_payload->>'graceMinutesArrival')::integer, 0);
  v_grace_out := COALESCE((p_payload->>'grace_minutes_departure')::integer, (p_payload->>'graceMinutesDeparture')::integer, 0);

  v_code := trim(COALESCE(p_payload->>'code', ''));
  IF v_code = '' THEN
    v_code := public.generate_shift_code(v_company_id);
  END IF;

  INSERT INTO public.shifts (
    company_id, code, name_ar, name_en, type, color,
    start_time, end_time, grace_minutes_arrival, grace_minutes_departure,
    flexible_hours, split_second_start_time, split_second_end_time,
    is_overnight, allow_single_punch, overtime_eligible, break_minutes,
    break_type, auto_deduct_breaks, min_rest_hours_after,
    effective_from, effective_to, version, status, created_by
  ) VALUES (
    v_company_id, v_code, v_name_ar, v_name_en, v_type, v_color,
    v_start_time, v_end_time, v_grace_in, v_grace_out,
    v_flexible_hours, v_split_start2, v_split_end2,
    v_is_overnight, v_allow_single_punch, v_overtime_eligible, v_break_mins,
    v_break_type, v_auto_deduct, v_min_rest,
    v_effective_from, v_effective_to, 1, 'active', auth.uid()
  )
  RETURNING id INTO v_shift_id;

  v_segments := p_payload->'segments';
  IF v_segments IS NOT NULL AND jsonb_typeof(v_segments) = 'array' AND jsonb_array_length(v_segments) > 0 THEN
    FOR v_seg IN SELECT * FROM jsonb_array_elements(v_segments)
    LOOP
      INSERT INTO public.shift_segments (
        company_id, shift_id, segment_order, start_time, end_time,
        segment_type, is_overnight, paid
      ) VALUES (
        v_company_id,
        v_shift_id,
        COALESCE((v_seg->>'segment_order')::integer, v_seg_order),
        (v_seg->>'start_time')::time,
        (v_seg->>'end_time')::time,
        COALESCE(v_seg->>'segment_type', 'work'),
        COALESCE((v_seg->>'is_overnight')::boolean, false),
        COALESCE((v_seg->>'paid')::boolean, true)
      );
      v_seg_order := v_seg_order + 1;
    END LOOP;
  ELSIF v_start_time IS NOT NULL AND v_end_time IS NOT NULL THEN
    INSERT INTO public.shift_segments (
      company_id, shift_id, segment_order, start_time, end_time,
      segment_type, is_overnight, paid
    ) VALUES (
      v_company_id, v_shift_id, 1, v_start_time, v_end_time, 'work', v_is_overnight, true
    );
  END IF;

  INSERT INTO public.roster_audit_logs (
    company_id, action, entity_type, entity_id, actor_id, details
  ) VALUES (
    v_company_id, 'shift_created', 'shift', v_shift_id, auth.uid(),
    jsonb_build_object('code', v_code, 'name_ar', v_name_ar, 'type', v_type)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_shift_id,
    'shift_id', v_shift_id,
    'code', v_code,
    'version', 1,
    'message', 'تم إنشاء وحفظ وردية العمل بنجاح'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_shift_definition(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_shift_definition(jsonb) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. SECURE UPDATE SHIFT DEFINITION RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_shift_definition(p_shift_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old_shift public.shifts%ROWTYPE;
BEGIN
  SELECT * INTO v_old_shift FROM public.shifts WHERE id = p_shift_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الوردية المطلوب تعديلها غير موجودة' USING ERRCODE = '22023';
  END IF;

  PERFORM public.check_roster_admin_permission(v_old_shift.company_id);

  UPDATE public.shifts
  SET
    name_ar = COALESCE(NULLIF(trim(COALESCE(p_payload->>'name_ar', p_payload->>'nameAr', '')), ''), name_ar),
    name_en = COALESCE(NULLIF(trim(COALESCE(p_payload->>'name_en', p_payload->>'nameEn', '')), ''), name_en),
    type = COALESCE(NULLIF(trim(COALESCE(p_payload->>'type', '')), ''), type),
    color = COALESCE(NULLIF(trim(COALESCE(p_payload->>'color', '')), ''), color),
    start_time = COALESCE(NULLIF(trim(COALESCE(p_payload->>'start_time', p_payload->>'startTime', '')), '')::time, start_time),
    end_time = COALESCE(NULLIF(trim(COALESCE(p_payload->>'end_time', p_payload->>'endTime', '')), '')::time, end_time),
    grace_minutes_arrival = COALESCE((p_payload->>'grace_minutes_arrival')::integer, (p_payload->>'graceMinutesArrival')::integer, grace_minutes_arrival),
    grace_minutes_departure = COALESCE((p_payload->>'grace_minutes_departure')::integer, (p_payload->>'graceMinutesDeparture')::integer, grace_minutes_departure),
    flexible_hours = COALESCE(NULLIF(trim(COALESCE(p_payload->>'flexible_hours', p_payload->>'flexibleHours', '')), '')::numeric, flexible_hours),
    split_second_start_time = COALESCE(NULLIF(trim(COALESCE(p_payload->>'split_second_start_time', p_payload->>'splitSecondStartTime', '')), '')::time, split_second_start_time),
    split_second_end_time = COALESCE(NULLIF(trim(COALESCE(p_payload->>'split_second_end_time', p_payload->>'splitSecondEndTime', '')), '')::time, split_second_end_time),
    is_overnight = COALESCE((p_payload->>'is_overnight')::boolean, (p_payload->>'isOvernight')::boolean, is_overnight),
    allow_single_punch = COALESCE((p_payload->>'allow_single_punch')::boolean, (p_payload->>'allowSinglePunch')::boolean, allow_single_punch),
    overtime_eligible = COALESCE((p_payload->>'overtime_eligible')::boolean, (p_payload->>'overtimeEligible')::boolean, overtime_eligible),
    break_minutes = COALESCE((p_payload->>'break_minutes')::integer, (p_payload->>'breakMinutes')::integer, break_minutes),
    break_type = COALESCE(NULLIF(trim(COALESCE(p_payload->>'break_type', p_payload->>'breakType', '')), ''), break_type),
    auto_deduct_breaks = COALESCE((p_payload->>'auto_deduct_breaks')::boolean, (p_payload->>'autoDeductBreaks')::boolean, auto_deduct_breaks),
    min_rest_hours_after = COALESCE(NULLIF(trim(COALESCE(p_payload->>'min_rest_hours_after', p_payload->>'minRestHoursAfter', '')), '')::numeric, min_rest_hours_after),
    effective_from = COALESCE(NULLIF(trim(COALESCE(p_payload->>'effective_from', p_payload->>'effectiveFrom', '')), '')::date, effective_from),
    effective_to = COALESCE(NULLIF(trim(COALESCE(p_payload->>'effective_to', p_payload->>'effectiveTo', '')), '')::date, effective_to)
  WHERE id = p_shift_id;

  INSERT INTO public.roster_audit_logs (
    company_id, action, entity_type, entity_id, actor_id, details
  ) VALUES (
    v_old_shift.company_id, 'shift_updated', 'shift', p_shift_id, auth.uid(),
    jsonb_build_object('code', v_old_shift.code)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'id', p_shift_id,
    'version', COALESCE(v_old_shift.version, 1),
    'version_created', false,
    'message', 'تم تحديث تعريف الوردية بنجاح'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_shift_definition(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_shift_definition(uuid, jsonb) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. SECURE ARCHIVE SHIFT DEFINITION RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_shift_definition(p_shift_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shift public.shifts%ROWTYPE;
BEGIN
  SELECT * INTO v_shift FROM public.shifts WHERE id = p_shift_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الوردية غير موجودة' USING ERRCODE = '22023';
  END IF;

  PERFORM public.check_roster_admin_permission(v_shift.company_id);

  UPDATE public.shifts
  SET status = 'archived', effective_to = CURRENT_DATE
  WHERE id = p_shift_id;

  INSERT INTO public.roster_audit_logs (
    company_id, action, entity_type, entity_id, actor_id, details
  ) VALUES (
    v_shift.company_id, 'shift_archived', 'shift', p_shift_id, auth.uid(),
    jsonb_build_object('code', v_shift.code, 'name_ar', v_shift.name_ar)
  );

  RETURN jsonb_build_object('ok', true, 'id', p_shift_id, 'status', 'archived', 'message', 'تمت أرشفة الوردية بنجاح');
END;
$$;

REVOKE ALL ON FUNCTION public.archive_shift_definition(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_shift_definition(uuid) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. SECURE SAVE WORKWEEK CONFIG RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_workweek_config(
  p_company_id uuid,
  p_config jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_weekends jsonb;
  v_max_consec integer;
  v_min_rest numeric;
  v_daily_hrs numeric;
BEGIN
  IF p_company_id IS NULL THEN
    RAISE EXCEPTION 'معرف المنشأة إلزامي' USING ERRCODE = '22023';
  END IF;

  PERFORM public.check_roster_admin_permission(p_company_id);

  v_weekends := COALESCE(p_config->'weekendDays', p_config->'weekend_days', p_config->'rest_days');
  IF v_weekends IS NULL OR jsonb_typeof(v_weekends) != 'array' THEN
    RAISE EXCEPTION 'قائمة أيام الراحة الأسبوعية إلزامية ويجب أن تكون مصفوفة' USING ERRCODE = '22023';
  END IF;

  v_max_consec := (COALESCE(p_config->>'maxConsecutiveWorkDays', p_config->>'max_consecutive_work_days'))::integer;
  IF v_max_consec IS NULL OR v_max_consec <= 0 OR v_max_consec > 14 THEN
    RAISE EXCEPTION 'الحد الأقصى لأيام العمل المتتالية يجب أن يكون بين 1 و 14 يوماً' USING ERRCODE = '22023';
  END IF;

  v_min_rest := (COALESCE(p_config->>'minWeeklyRestHours', p_config->>'min_weekly_rest_hours'))::numeric;
  IF v_min_rest IS NULL OR v_min_rest < 0 THEN
    RAISE EXCEPTION 'الحد الأدنى لساعات الراحة الأسبوعية إلزامي' USING ERRCODE = '22023';
  END IF;

  v_daily_hrs := (COALESCE(p_config->>'defaultDailyHours', p_config->>'default_daily_hours'))::numeric;
  IF v_daily_hrs IS NULL OR v_daily_hrs <= 0 OR v_daily_hrs > 24 THEN
    RAISE EXCEPTION 'ساعات العمل اليومية المعيارية يجب أن تكون بين 1 و 24 ساعة' USING ERRCODE = '22023';
  END IF;

  UPDATE public.companies
  SET workweek_config = p_config
  WHERE id = p_company_id;

  RETURN jsonb_build_object('ok', true, 'company_id', p_company_id, 'message', 'تم حفظ إعدادات أسبوع العمل بنجاح');
END;
$$;

REVOKE ALL ON FUNCTION public.save_workweek_config(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_workweek_config(uuid, jsonb) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. SECURE CREATE LEAVE TYPE RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_leave_type(
  p_name_ar text,
  p_name_en text DEFAULT NULL,
  p_max_days_per_year numeric DEFAULT NULL,
  p_is_paid boolean DEFAULT NULL,
  p_accrual_method text DEFAULT NULL,
  p_deduct_working_days_only boolean DEFAULT NULL,
  p_allow_half_day boolean DEFAULT NULL,
  p_allow_negative_balance boolean DEFAULT NULL,
  p_requires_attachment boolean DEFAULT NULL,
  p_carryover_limit_days numeric DEFAULT NULL,
  p_carryover_expiry_months integer DEFAULT NULL,
  p_code text DEFAULT NULL,
  p_color text DEFAULT '#365F91',
  p_jurisdiction text DEFAULT NULL,
  p_company_id uuid DEFAULT NULL,
  p_is_system_template boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_company_id uuid := p_company_id;
  v_code text;
  v_new_id uuid;
  v_jurisdiction text := p_jurisdiction;
  v_next_num integer;
BEGIN
  IF p_is_system_template THEN
    IF auth.role() != 'service_role' AND NOT public.has_role(auth.uid(), 'super_admin'::public.app_role) THEN
      RAISE EXCEPTION 'فقط المسؤول العام للنظام (super_admin) يمكنه إنشاء قوالب النظام العامة.' USING ERRCODE = '42501';
    END IF;
    v_company_id := NULL;
  ELSE
    IF v_company_id IS NULL THEN
      SELECT e.company_id INTO v_company_id
      FROM public.employees e
      WHERE e.user_id = auth.uid() AND e.company_id IS NOT NULL
      LIMIT 1;
    END IF;
    IF auth.role() != 'service_role' THEN
      IF NOT public.has_role(auth.uid(), 'super_admin'::public.app_role)
         AND NOT (private_sec.current_user_is_hr() AND (v_company_id IS NULL OR public.can_access_core_company(v_company_id))) THEN
        RAISE EXCEPTION 'غير مصرح لك بإضافة نوع إجازة لهذه المنشأة.' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF p_name_ar IS NULL OR trim(p_name_ar) = '' THEN
    RAISE EXCEPTION 'اسم نوع الإجازة بالعربية مطلوب.' USING ERRCODE = '22023';
  END IF;
  IF p_max_days_per_year IS NULL OR p_max_days_per_year < 0 THEN
    RAISE EXCEPTION 'الحد الأقصى لأيام الإجازة سنوياً مطلوب ويجب ألا يقل عن صفر.' USING ERRCODE = '22023';
  END IF;
  IF p_is_paid IS NULL THEN
    RAISE EXCEPTION 'حالة الأجر (مدفوعة الأجر أو بدون أجر) مطلوبة صراحة.' USING ERRCODE = '22023';
  END IF;
  IF p_accrual_method IS NULL OR p_accrual_method NOT IN ('yearly_frontloaded', 'monthly_accrual', 'contract_anniversary') THEN
    RAISE EXCEPTION 'طريقة الاستحقاق مطلوبة صراحة (yearly_frontloaded, monthly_accrual, contract_anniversary).' USING ERRCODE = '22023';
  END IF;
  IF p_deduct_working_days_only IS NULL THEN
    RAISE EXCEPTION 'طريقة الخصم (أيام عمل فقط أم أيام تقويمية) مطلوبة صراحة.' USING ERRCODE = '22023';
  END IF;
  IF p_allow_half_day IS NULL THEN
    RAISE EXCEPTION 'تحديد إمكانية طلب نصف يوم مطلوب صراحة.' USING ERRCODE = '22023';
  END IF;
  IF p_allow_negative_balance IS NULL THEN
    RAISE EXCEPTION 'تحديد إمكانية الرصيد السالب مطلوب صراحة.' USING ERRCODE = '22023';
  END IF;
  IF p_requires_attachment IS NULL THEN
    RAISE EXCEPTION 'تحديد إلزامية المرفق مطلوب صراحة.' USING ERRCODE = '22023';
  END IF;
  IF p_carryover_limit_days IS NULL OR p_carryover_limit_days < 0 THEN
    RAISE EXCEPTION 'الحد الأقصى للترحيل مطلوب ويجب ألا يقل عن صفر.' USING ERRCODE = '22023';
  END IF;
  IF p_carryover_expiry_months IS NULL OR p_carryover_expiry_months < 0 THEN
    RAISE EXCEPTION 'مدة صلاحية الرصيد المرحل بالأشهر مطلوبة ويجب ألا تقل عن صفر.' USING ERRCODE = '22023';
  END IF;

  IF v_jurisdiction IS NULL AND v_company_id IS NOT NULL THEN
    SELECT country INTO v_jurisdiction FROM public.companies WHERE id = v_company_id;
  END IF;

  IF p_code IS NOT NULL AND trim(p_code) <> '' THEN
    v_code := upper(trim(p_code));
  ELSE
    PERFORM pg_advisory_xact_lock(hashtext('leave_type_code_' || COALESCE(v_company_id::text, 'global')));
    SELECT COALESCE(MAX(NULLIF(regexp_replace(code, '^LT-', ''), '')::integer), 0) + 1
    INTO v_next_num
    FROM public.leave_types
    WHERE code ~ '^LT-[0-9]+$'
      AND (v_company_id IS NULL OR company_id = v_company_id OR company_id IS NULL);
    v_code := 'LT-' || lpad(v_next_num::text, 4, '0');
  END IF;

  INSERT INTO public.leave_types (
    company_id, code, name, name_ar, name_en, color,
    is_paid, deduct_working_days_only, max_days, max_days_per_year,
    allow_half_day, allow_negative_balance, requires_attachment,
    accrual_method, carryover_limit_days, carryover_expiry_months,
    jurisdiction, is_active, status
  ) VALUES (
    v_company_id, v_code, trim(p_name_ar), trim(p_name_ar), COALESCE(NULLIF(trim(COALESCE(p_name_en, '')), ''), trim(p_name_ar)), COALESCE(p_color, '#365F91'),
    p_is_paid, p_deduct_working_days_only, p_max_days_per_year, p_max_days_per_year,
    p_allow_half_day, p_allow_negative_balance, p_requires_attachment,
    p_accrual_method, p_carryover_limit_days, p_carryover_expiry_months,
    v_jurisdiction, true, 'active'
  )
  RETURNING id INTO v_new_id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', v_new_id,
    'code', v_code,
    'message', 'تم إنشاء نوع الإجازة بنجاح'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_leave_type(text, text, numeric, boolean, text, boolean, boolean, boolean, boolean, numeric, integer, text, text, text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_leave_type(text, text, numeric, boolean, text, boolean, boolean, boolean, boolean, numeric, integer, text, text, text, uuid, boolean) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
