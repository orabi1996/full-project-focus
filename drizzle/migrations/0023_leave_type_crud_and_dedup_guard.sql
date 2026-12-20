-- ============================================================================
-- Migration: 0023_leave_type_crud_and_dedup_guard.sql
-- Purpose:   Leave Type full CRUD (create with dedup guard, update, archive)
--            and Arabic-aware name normalization helper for the Drizzle
--            (Lovable Cloud) migration track.
--            100% idempotent, tenant-scoped, SECURITY DEFINER hardened with
--            SET search_path = public, pg_temp, explicit REVOKE/GRANT, and
--            NOTIFY pgrst, 'reload schema'.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SCHEMA & COLUMN ALIGNMENT (IDEMPOTENT)
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private_sec;
REVOKE ALL ON SCHEMA private_sec FROM PUBLIC;
GRANT USAGE ON SCHEMA private_sec TO authenticated, service_role;

ALTER TABLE public.leave_types
  ADD COLUMN IF NOT EXISTS allow_negative_balance boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS carryover_limit_days numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS carryover_expiry_months integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS jurisdiction text,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

-- ----------------------------------------------------------------------------
-- 2. ARABIC-AWARE LEAVE TYPE NAME NORMALIZATION HELPER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private_sec.normalize_leave_type_name(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT lower(
    translate(
      regexp_replace(btrim(COALESCE(p_name, '')), '\s+', ' ', 'g'),
      'أإآةى',
      'اااهي'
    )
  );
$$;

REVOKE ALL ON FUNCTION private_sec.normalize_leave_type_name(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.normalize_leave_type_name(text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. HARDENED CREATE LEAVE TYPE RPC WITH ACTIVE DUPLICATE-NAME GUARD (23505)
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
  v_norm_name text;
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
      IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً.' USING ERRCODE = '42501';
      END IF;
      IF NOT public.has_role(auth.uid(), 'super_admin'::public.app_role)
         AND NOT (
           private_sec.current_user_is_hr()
           AND (
             (v_company_id IS NOT NULL AND public.can_access_core_company(v_company_id))
             OR (v_company_id IS NULL AND private_sec.current_user_is_org_member())
           )
         ) THEN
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

  -- Serialize and guard against duplicate active normalized Arabic names per company scope
  v_norm_name := private_sec.normalize_leave_type_name(p_name_ar);
  PERFORM pg_advisory_xact_lock(
    hashtext('leave_type_name_' || COALESCE(v_company_id::text, 'global') || '_' || v_norm_name)
  );

  IF EXISTS (
    SELECT 1
    FROM public.leave_types lt
    WHERE COALESCE(lt.status, 'active') NOT IN ('inactive', 'archived')
      AND COALESCE(lt.is_active, true) = true
      AND private_sec.normalize_leave_type_name(lt.name_ar) = v_norm_name
      AND (
        (v_company_id IS NULL AND lt.company_id IS NULL)
        OR (v_company_id IS NOT NULL AND (lt.company_id = v_company_id OR lt.company_id IS NULL))
      )
  ) THEN
    RAISE EXCEPTION 'نوع الإجازة معرّف مسبقاً لهذه المنشأة — يمكنك تعديله بدلاً من تكراره.' USING ERRCODE = '23505';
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

-- ----------------------------------------------------------------------------
-- 4. SECURE UPDATE LEAVE TYPE RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_leave_type(
  p_id uuid,
  p_name_ar text,
  p_name_en text DEFAULT NULL,
  p_color text DEFAULT '#365F91',
  p_is_paid boolean DEFAULT NULL,
  p_deduct_working_days_only boolean DEFAULT NULL,
  p_max_days_per_year numeric DEFAULT NULL,
  p_allow_half_day boolean DEFAULT NULL,
  p_allow_negative_balance boolean DEFAULT NULL,
  p_requires_attachment boolean DEFAULT NULL,
  p_accrual_method text DEFAULT NULL,
  p_carryover_limit_days numeric DEFAULT NULL,
  p_carryover_expiry_months integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing public.leave_types%ROWTYPE;
  v_norm_name text;
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'معرّف نوع الإجازة مطلوب.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM public.leave_types
  WHERE id = p_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'نوع الإجازة المطلوب تعديله غير موجود.' USING ERRCODE = '22023';
  END IF;

  IF auth.role() != 'service_role' THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.has_role(auth.uid(), 'super_admin'::public.app_role)
       AND NOT (
         private_sec.current_user_is_hr()
         AND (
           (v_existing.company_id IS NOT NULL AND public.can_access_core_company(v_existing.company_id))
           OR (v_existing.company_id IS NULL AND private_sec.current_user_is_org_member())
         )
       ) THEN
      RAISE EXCEPTION 'غير مصرح لك بتعديل نوع الإجازة لهذه المنشأة.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_name_ar IS NULL OR trim(p_name_ar) = '' THEN
    RAISE EXCEPTION 'اسم نوع الإجازة بالعربية مطلوب.' USING ERRCODE = '22023';
  END IF;
  IF p_max_days_per_year IS NULL OR p_max_days_per_year < 0 THEN
    RAISE EXCEPTION 'الحد الأقصى لأيام الإجازة سنوياً مطلوب ويجب ألا يقل عن صفر.' USING ERRCODE = '22023';
  END IF;
  IF p_accrual_method IS NOT NULL AND p_accrual_method NOT IN ('yearly_frontloaded', 'monthly_accrual', 'contract_anniversary') THEN
    RAISE EXCEPTION 'طريقة الاستحقاق غير صالحة (yearly_frontloaded, monthly_accrual, contract_anniversary).' USING ERRCODE = '22023';
  END IF;
  IF p_carryover_limit_days IS NOT NULL AND p_carryover_limit_days < 0 THEN
    RAISE EXCEPTION 'الحد الأقصى للترحيل يجب ألا يقل عن صفر.' USING ERRCODE = '22023';
  END IF;
  IF p_carryover_expiry_months IS NOT NULL AND p_carryover_expiry_months < 0 THEN
    RAISE EXCEPTION 'مدة صلاحية الرصيد المرحل بالأشهر يجب ألا تقل عن صفر.' USING ERRCODE = '22023';
  END IF;

  v_norm_name := private_sec.normalize_leave_type_name(p_name_ar);
  PERFORM pg_advisory_xact_lock(
    hashtext('leave_type_name_' || COALESCE(v_existing.company_id::text, 'global') || '_' || v_norm_name)
  );

  IF EXISTS (
    SELECT 1
    FROM public.leave_types lt
    WHERE lt.id <> p_id
      AND COALESCE(lt.status, 'active') NOT IN ('inactive', 'archived')
      AND COALESCE(lt.is_active, true) = true
      AND private_sec.normalize_leave_type_name(lt.name_ar) = v_norm_name
      AND (
        (v_existing.company_id IS NULL AND lt.company_id IS NULL)
        OR (v_existing.company_id IS NOT NULL AND (lt.company_id = v_existing.company_id OR lt.company_id IS NULL))
      )
  ) THEN
    RAISE EXCEPTION 'نوع الإجازة معرّف مسبقاً لهذه المنشأة — يرجى اختيار اسم مختلف.' USING ERRCODE = '23505';
  END IF;

  UPDATE public.leave_types
  SET
    name = trim(p_name_ar),
    name_ar = trim(p_name_ar),
    name_en = COALESCE(NULLIF(trim(COALESCE(p_name_en, '')), ''), name_en, trim(p_name_ar)),
    color = COALESCE(NULLIF(trim(COALESCE(p_color, '')), ''), color, '#365F91'),
    is_paid = COALESCE(p_is_paid, is_paid),
    deduct_working_days_only = COALESCE(p_deduct_working_days_only, deduct_working_days_only),
    max_days = p_max_days_per_year,
    max_days_per_year = p_max_days_per_year,
    allow_half_day = COALESCE(p_allow_half_day, allow_half_day),
    allow_negative_balance = COALESCE(p_allow_negative_balance, allow_negative_balance),
    requires_attachment = COALESCE(p_requires_attachment, requires_attachment),
    accrual_method = COALESCE(p_accrual_method, accrual_method),
    carryover_limit_days = COALESCE(p_carryover_limit_days, carryover_limit_days),
    carryover_expiry_months = COALESCE(p_carryover_expiry_months, carryover_expiry_months)
  WHERE id = p_id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', p_id,
    'message', 'تم تحديث سياسة الإجازة بنجاح'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_leave_type(uuid, text, text, text, boolean, boolean, numeric, boolean, boolean, boolean, text, numeric, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_leave_type(uuid, text, text, text, boolean, boolean, numeric, boolean, boolean, boolean, text, numeric, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. SECURE ARCHIVE LEAVE TYPE RPC (SOFT ARCHIVE)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_leave_type(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing public.leave_types%ROWTYPE;
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'معرّف نوع الإجازة مطلوب.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM public.leave_types
  WHERE id = p_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'نوع الإجازة غير موجود.' USING ERRCODE = '22023';
  END IF;

  IF auth.role() != 'service_role' THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.has_role(auth.uid(), 'super_admin'::public.app_role)
       AND NOT (
         private_sec.current_user_is_hr()
         AND (
           (v_existing.company_id IS NOT NULL AND public.can_access_core_company(v_existing.company_id))
           OR (v_existing.company_id IS NULL AND private_sec.current_user_is_org_member())
         )
       ) THEN
      RAISE EXCEPTION 'غير مصرح لك بأرشفة نوع الإجازة لهذه المنشأة.' USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE public.leave_types
  SET
    status = 'inactive',
    is_active = false
  WHERE id = p_id;

  RETURN jsonb_build_object(
    'ok', true,
    'id', p_id,
    'status', 'inactive',
    'message', 'تمت أرشفة وإزالة نوع الإجازة بنجاح'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.archive_leave_type(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_leave_type(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
