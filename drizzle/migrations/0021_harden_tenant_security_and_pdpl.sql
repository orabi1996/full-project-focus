-- ============================================================================
-- Migration: 0021_harden_tenant_security_and_pdpl.sql
-- Purpose:   Wave 1 P0 Multi-Tenant Security Hardening & PDPL Persistence
--            in the Drizzle (Lovable Cloud) migration track:
--              1. Re-harden ALL 13 unpatched SECURITY DEFINER RPCs with
--                 SET search_path = public, pg_temp, auth.uid() enforcement
--                 (allowing service_role), strict tenant scoping via
--                 public.can_access_core_company / super_admin (or employee
--                 ownership where applicable), and explicit REVOKE/GRANT:
--                   - public.revoke_delegation_rule(uuid)
--                   - public.approve_overtime_request(uuid)
--                   - public.reject_overtime_request(uuid)
--                   - public.approve_attendance_correction(uuid)
--                   - public.reject_attendance_correction(uuid)
--                   - public.archive_file_object(uuid)
--                   - public.archive_business_document(uuid, text)
--                   - public.get_dashboard_summary(date, date)
--                   - public.get_dashboard_attendance_trend(date, integer)
--                   - public.get_dashboard_integration_health()
--                   - public.update_goal_progress_atomic(uuid, numeric, numeric, text)
--                   - public.submit_performance_review_atomic(uuid, jsonb, text, text, text)
--                   - public.log_file_download_access(uuid, text)
--              2. Fix cross-tenant leak on public.company_documents
--                 (`company_documents_select` from 0010): enforce
--                 public.can_access_core_company(company_id) for both HR and
--                 visibility_scope = 'all' / 'department' / 'subsidiary'.
--              3. Tighten storage.objects HR policies (0007 / 0008): require
--                 super_admin or tenant-scoped folder prefix
--                 (`companies/<company_id>/...` via public.can_access_core_company)
--                 — NEVER unscoped global HR access across all tenants.
--              4. Create public.pdpl_consents and public.pdpl_dsar_requests
--                 tables with strict tenant & owner RLS (NEVER USING (true)).
--              5. End with NOTIFY pgrst, 'reload schema'.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PREREQUISITE PRIVATE SECURITY SCHEMA & TENANT HELPERS
-- ----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private_sec;
REVOKE ALL ON SCHEMA private_sec FROM PUBLIC;
GRANT USAGE ON SCHEMA private_sec TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private_sec.hr_can_access_company(p_company_id uuid)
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
          private_sec.current_user_is_hr()
          AND p_company_id IS NOT NULL
          AND public.can_access_core_company(p_company_id)
        )
      )
    );
$$;

REVOKE ALL ON FUNCTION private_sec.hr_can_access_company(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.hr_can_access_company(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private_sec.storage_object_in_accessible_company(
  p_bucket_id text,
  p_object_name text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_company_id uuid;
  v_employee_id uuid;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN true;
  END IF;

  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  IF public.has_role(v_uid, 'super_admin'::public.app_role) THEN
    RETURN true;
  END IF;

  IF p_object_name IS NULL OR btrim(p_object_name) = '' THEN
    RETURN false;
  END IF;

  -- Primary tenant-scoped folder prefix: companies/<company_id>/...
  IF p_object_name ~ '^companies/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/' THEN
    v_company_id := split_part(p_object_name, '/', 2)::uuid;
    RETURN public.can_access_core_company(v_company_id);
  END IF;

  -- Employee-scoped prefix: employees/<employee_id>/... or avatars/<employee_id>/...
  IF p_object_name ~ '^(employees|avatars)/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/' THEN
    v_employee_id := split_part(p_object_name, '/', 2)::uuid;
    SELECT e.company_id
      INTO v_company_id
      FROM public.employees e
     WHERE e.id = v_employee_id;
    RETURN v_company_id IS NOT NULL AND public.can_access_core_company(v_company_id);
  END IF;

  -- Authoritative metadata fallback: public.file_objects exact (bucket_id, object_path)
  IF to_regclass('public.file_objects') IS NOT NULL THEN
    SELECT COALESCE(f.company_id, e.company_id)
      INTO v_company_id
      FROM public.file_objects f
      LEFT JOIN public.employees e ON e.id = f.employee_id
     WHERE f.bucket_id = p_bucket_id
       AND f.object_path = p_object_name
     LIMIT 1;
    IF v_company_id IS NOT NULL THEN
      RETURN public.can_access_core_company(v_company_id);
    END IF;
  END IF;

  -- Fail closed: never grant unscoped global HR access across tenants
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION private_sec.storage_object_in_accessible_company(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.storage_object_in_accessible_company(text, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. IDEMPOTENT TENANT COLUMN ALIGNMENT (company_documents, biometric_devices)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.company_documents') IS NOT NULL THEN
    ALTER TABLE public.company_documents
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE;

    UPDATE public.company_documents cd
    SET company_id = COALESCE(
      (SELECT d.company_id FROM public.departments d WHERE d.id = cd.department_id),
      (SELECT s.company_id FROM public.subsidiaries s WHERE s.id = cd.subsidiary_id),
      (SELECT f.company_id FROM public.file_objects f WHERE f.id::text = cd.file_id)
    )
    WHERE cd.company_id IS NULL;

    CREATE INDEX IF NOT EXISTS idx_company_documents_company_id
      ON public.company_documents (company_id);
  END IF;

  IF to_regclass('public.biometric_devices') IS NOT NULL THEN
    ALTER TABLE public.biometric_devices
      ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE;

    IF to_regclass('public.work_locations') IS NOT NULL THEN
      UPDATE public.biometric_devices bd
      SET company_id = wl.company_id
      FROM public.work_locations wl
      WHERE bd.company_id IS NULL
        AND bd.work_location_id = wl.id;
    END IF;

    CREATE INDEX IF NOT EXISTS idx_biometric_devices_company_id
      ON public.biometric_devices (company_id);
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. RE-HARDEN ALL 13 UNPATCHED SECURITY DEFINER RPCs
--    Exact signatures preserved; SET search_path = public, pg_temp;
--    strict auth.uid() & tenant scoping; explicit REVOKE/GRANT.
-- ----------------------------------------------------------------------------

-- 3.1 public.revoke_delegation_rule(uuid)
CREATE OR REPLACE FUNCTION public.revoke_delegation_rule(p_delegation_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_rule_id uuid;
  v_status text;
  v_company_id uuid;
  v_delegator_user_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT d.id, d.status, e.company_id, e.user_id
    INTO v_rule_id, v_status, v_company_id, v_delegator_user_id
    FROM public.delegation_rules d
    LEFT JOIN public.employees e ON e.id = d.delegator_id
   WHERE d.id = p_delegation_id;

  IF v_rule_id IS NULL THEN
    IF NOT v_is_service
       AND NOT public.has_role(v_uid, 'super_admin'::public.app_role)
       AND NOT private_sec.current_user_is_hr() THEN
      RAISE EXCEPTION 'غير مصرح: إلغاء التفويض متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'قاعدة التفويض غير موجودة أو غير نشطة' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT (
    public.has_role(v_uid, 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
    OR (v_delegator_user_id = v_uid AND public.can_access_core_company(v_company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح: إلغاء التفويض متاح لمسؤولي الموارد البشرية أو المفوِّض ضمن نفس المنشأة فقط' USING ERRCODE = '42501';
  END IF;

  UPDATE public.delegation_rules
     SET status = 'revoked'
   WHERE id = p_delegation_id
     AND status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'قاعدة التفويض غير موجودة أو غير نشطة' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_delegation_rule(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_delegation_rule(uuid) TO authenticated, service_role;

-- 3.2 public.approve_overtime_request(uuid)
CREATE OR REPLACE FUNCTION public.approve_overtime_request(p_overtime_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_record_id uuid;
  v_company_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF NOT v_is_service
     AND NOT public.has_role(v_uid, 'super_admin'::public.app_role)
     AND NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: اعتماد العمل الإضافي متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;

  SELECT o.id, e.company_id
    INTO v_record_id, v_company_id
    FROM public.overtime_records o
    LEFT JOIN public.employees e ON e.id = o.employee_id
   WHERE o.id = p_overtime_id;

  IF v_record_id IS NULL THEN
    RAISE EXCEPTION 'طلب العمل الإضافي غير موجود أو تمت معالجته مسبقاً' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT (
    public.has_role(v_uid, 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح: طلب العمل الإضافي خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;

  UPDATE public.overtime_records
     SET status = 'approved',
         decided_by = v_uid,
         decided_at = now()
   WHERE id = p_overtime_id
     AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب العمل الإضافي غير موجود أو تمت معالجته مسبقاً' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.approve_overtime_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_overtime_request(uuid) TO authenticated, service_role;

-- 3.3 public.reject_overtime_request(uuid)
CREATE OR REPLACE FUNCTION public.reject_overtime_request(p_overtime_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_record_id uuid;
  v_company_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF NOT v_is_service
     AND NOT public.has_role(v_uid, 'super_admin'::public.app_role)
     AND NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: رفض العمل الإضافي متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;

  SELECT o.id, e.company_id
    INTO v_record_id, v_company_id
    FROM public.overtime_records o
    LEFT JOIN public.employees e ON e.id = o.employee_id
   WHERE o.id = p_overtime_id;

  IF v_record_id IS NULL THEN
    RAISE EXCEPTION 'طلب العمل الإضافي غير موجود أو تمت معالجته مسبقاً' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT (
    public.has_role(v_uid, 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح: طلب العمل الإضافي خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;

  UPDATE public.overtime_records
     SET status = 'rejected',
         decided_by = v_uid,
         decided_at = now()
   WHERE id = p_overtime_id
     AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب العمل الإضافي غير موجود أو تمت معالجته مسبقاً' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.reject_overtime_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_overtime_request(uuid) TO authenticated, service_role;

-- 3.4 public.approve_attendance_correction(uuid)
CREATE OR REPLACE FUNCTION public.approve_attendance_correction(p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_req_id uuid;
  v_company_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF NOT v_is_service
     AND NOT public.has_role(v_uid, 'super_admin'::public.app_role)
     AND NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: اعتماد تصحيح البصمة متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;

  SELECT r.id, COALESCE(r.company_id, e.company_id)
    INTO v_req_id, v_company_id
    FROM public.requests r
    LEFT JOIN public.employees e ON e.id = r.employee_id
   WHERE r.id = p_request_id;

  IF v_req_id IS NULL THEN
    RAISE EXCEPTION 'طلب تصحيح البصمة غير موجود أو تمت معالجته مسبقاً' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT (
    public.has_role(v_uid, 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح: طلب تصحيح البصمة خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;

  UPDATE public.requests
     SET status = 'approved',
         updated_at = now()
   WHERE id = p_request_id
     AND type::text = 'attendance_fix'
     AND status::text IN ('pending', 'submitted');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب تصحيح البصمة غير موجود أو تمت معالجته مسبقاً' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.approve_attendance_correction(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_attendance_correction(uuid) TO authenticated, service_role;

-- 3.5 public.reject_attendance_correction(uuid)
CREATE OR REPLACE FUNCTION public.reject_attendance_correction(p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_req_id uuid;
  v_company_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF NOT v_is_service
     AND NOT public.has_role(v_uid, 'super_admin'::public.app_role)
     AND NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح: رفض تصحيح البصمة متاح لمسؤولي الموارد البشرية فقط' USING ERRCODE = '42501';
  END IF;

  SELECT r.id, COALESCE(r.company_id, e.company_id)
    INTO v_req_id, v_company_id
    FROM public.requests r
    LEFT JOIN public.employees e ON e.id = r.employee_id
   WHERE r.id = p_request_id;

  IF v_req_id IS NULL THEN
    RAISE EXCEPTION 'طلب تصحيح البصمة غير موجود أو تمت معالجته مسبقاً' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT (
    public.has_role(v_uid, 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح: طلب تصحيح البصمة خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;

  UPDATE public.requests
     SET status = 'rejected',
         updated_at = now()
   WHERE id = p_request_id
     AND type::text = 'attendance_fix'
     AND status::text IN ('pending', 'submitted');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب تصحيح البصمة غير موجود أو تمت معالجته مسبقاً' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.reject_attendance_correction(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_attendance_correction(uuid) TO authenticated, service_role;

-- 3.6 public.archive_file_object(uuid)
CREATE OR REPLACE FUNCTION public.archive_file_object(p_file_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_file_id uuid;
  v_company_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF NOT v_is_service
     AND NOT public.has_role(v_uid, 'super_admin'::public.app_role)
     AND NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح بأرشفة الملفات' USING ERRCODE = '42501';
  END IF;

  SELECT f.id, COALESCE(f.company_id, e.company_id)
    INTO v_file_id, v_company_id
    FROM public.file_objects f
    LEFT JOIN public.employees e ON e.id = f.employee_id
   WHERE f.id = p_file_id;

  IF v_file_id IS NULL THEN
    RAISE EXCEPTION 'الملف غير موجود' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_is_service AND NOT (
    public.has_role(v_uid, 'super_admin'::public.app_role)
    OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
  ) THEN
    RAISE EXCEPTION 'غير مصرح: الملف خارج نطاق منشأتك' USING ERRCODE = '42501';
  END IF;

  UPDATE public.file_objects
     SET status = 'archived',
         archived_at = now()
   WHERE id = p_file_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_file_object(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_file_object(uuid) TO authenticated, service_role;

-- 3.7 public.archive_business_document(uuid, text)
CREATE OR REPLACE FUNCTION public.archive_business_document(
  p_document_id uuid,
  p_document_type text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_doc_id uuid;
  v_company_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF NOT v_is_service
     AND NOT public.has_role(v_uid, 'super_admin'::public.app_role)
     AND NOT private_sec.current_user_is_hr() THEN
    RAISE EXCEPTION 'غير مصرح بأرشفة المستندات' USING ERRCODE = '42501';
  END IF;

  IF p_document_type = 'company' THEN
    SELECT cd.id, COALESCE(cd.company_id, d.company_id, s.company_id, f.company_id)
      INTO v_doc_id, v_company_id
      FROM public.company_documents cd
      LEFT JOIN public.departments d ON d.id = cd.department_id
      LEFT JOIN public.subsidiaries s ON s.id = cd.subsidiary_id
      LEFT JOIN public.file_objects f ON f.id::text = cd.file_id
     WHERE cd.id = p_document_id;

    IF v_doc_id IS NULL THEN
      RAISE EXCEPTION 'المستند غير موجود' USING ERRCODE = 'P0002';
    END IF;

    IF NOT v_is_service AND NOT (
      public.has_role(v_uid, 'super_admin'::public.app_role)
      OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
    ) THEN
      RAISE EXCEPTION 'غير مصرح: المستند خارج نطاق منشأتك' USING ERRCODE = '42501';
    END IF;

    UPDATE public.company_documents
       SET status = 'archived'
     WHERE id = p_document_id;
  ELSE
    SELECT ed.id, e.company_id
      INTO v_doc_id, v_company_id
      FROM public.employee_documents ed
      LEFT JOIN public.employees e ON e.id = ed.employee_id
     WHERE ed.id = p_document_id;

    IF v_doc_id IS NULL THEN
      RAISE EXCEPTION 'المستند غير موجود' USING ERRCODE = 'P0002';
    END IF;

    IF NOT v_is_service AND NOT (
      public.has_role(v_uid, 'super_admin'::public.app_role)
      OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
    ) THEN
      RAISE EXCEPTION 'غير مصرح: مستند الموظف خارج نطاق منشأتك' USING ERRCODE = '42501';
    END IF;

    UPDATE public.employee_documents
       SET status = 'archived'
     WHERE id = p_document_id;
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_business_document(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_business_document(uuid, text) TO authenticated, service_role;

-- 3.8 public.get_dashboard_summary(date, date)
CREATE OR REPLACE FUNCTION public.get_dashboard_summary(
  p_start_date date,
  p_end_date date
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
  v_is_super boolean := false;
  v_is_hr boolean := false;
  v_start_day date := COALESCE(p_start_date, (now() AT TIME ZONE 'Asia/Riyadh')::date - 6);
  v_end_day date := COALESCE(p_end_date, (now() AT TIME ZONE 'Asia/Riyadh')::date);
  v_has_company_scope boolean := false;
  v_total int := 0;
  v_active int := 0;
  v_saudi int := 0;
  v_non_saudi int := 0;
  v_pending_requests int := 0;
  v_present_today int := 0;
  v_absent_today int := 0;
  v_headcount jsonb;
  v_docs jsonb;
  v_pending jsonb;
  v_roster jsonb;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_start_day > v_end_day THEN
    RAISE EXCEPTION 'Invalid date range';
  END IF;

  IF v_is_service THEN
    v_is_super := true;
    v_is_hr := true;
    v_has_company_scope := true;
  ELSE
    v_is_super := public.has_role(v_uid, 'super_admin'::public.app_role);
    v_is_hr := v_is_super OR private_sec.current_user_is_hr();
    v_has_company_scope := v_is_super OR EXISTS (
      SELECT 1
        FROM public.employees e
       WHERE e.user_id = v_uid
         AND e.company_id IS NOT NULL
    );
  END IF;

  SELECT
    count(*),
    count(*) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave')),
    count(*) FILTER (
      WHERE e.status::text IN ('active', 'probation', 'on_leave')
        AND (
          lower(btrim(COALESCE(e.nationality, ''))) IN ('سعودي', 'سعودية', 'saudi', 'saudi arabia')
          OR COALESCE(e.nationality, '') ILIKE '%سعود%'
          OR COALESCE(e.nationality, '') ILIKE '%saudi%'
        )
    ),
    jsonb_build_object(
      'available', true,
      'activeCount', count(*) FILTER (WHERE e.status::text IN ('active', 'probation', 'on_leave')),
      'newHires', count(*) FILTER (WHERE e.hire_date BETWEEN v_start_day AND v_end_day),
      'prevNewHires', count(*) FILTER (WHERE e.hire_date BETWEEN v_start_day - (v_end_day - v_start_day + 1) AND v_start_day - 1),
      'saudiCount', count(*) FILTER (
        WHERE e.status::text IN ('active', 'probation', 'on_leave')
          AND (
            lower(btrim(COALESCE(e.nationality, ''))) IN ('سعودي', 'سعودية', 'saudi', 'saudi arabia')
            OR COALESCE(e.nationality, '') ILIKE '%سعود%'
            OR COALESCE(e.nationality, '') ILIKE '%saudi%'
          )
      ),
      'nonSaudiCount', count(*) FILTER (
        WHERE e.status::text IN ('active', 'probation', 'on_leave')
          AND nullif(btrim(e.nationality), '') IS NOT NULL
          AND NOT (
            lower(btrim(e.nationality)) IN ('سعودي', 'سعودية', 'saudi', 'saudi arabia')
            OR e.nationality ILIKE '%سعود%'
            OR e.nationality ILIKE '%saudi%'
          )
      ),
      'unknownNationalityCount', count(*) FILTER (
        WHERE e.status::text IN ('active', 'probation', 'on_leave')
          AND nullif(btrim(e.nationality), '') IS NULL
      ),
      'turnoverRate', NULL,
      'reasonTurnoverUnavailable', 'لا تتوفر بيانات موثوقة لتاريخ انتهاء الخدمة'
    )
    INTO v_total, v_active, v_saudi, v_headcount
    FROM public.employees e
   WHERE v_is_super
      OR (v_is_hr AND public.can_access_core_company(e.company_id))
      OR (NOT v_is_hr AND e.user_id = v_uid AND public.can_access_core_company(e.company_id));

  v_non_saudi := GREATEST(0, v_active - v_saudi);

  SELECT jsonb_build_object(
      'available', v_is_hr,
      'expired', count(*) FILTER (WHERE COALESCE(d.expiry_date, d.expires_at::date) < v_end_day),
      'within7d', count(*) FILTER (WHERE COALESCE(d.expiry_date, d.expires_at::date) BETWEEN v_end_day AND v_end_day + 7),
      'within30d', count(*) FILTER (WHERE COALESCE(d.expiry_date, d.expires_at::date) BETWEEN v_end_day AND v_end_day + 30),
      'within60d', count(*) FILTER (WHERE COALESCE(d.expiry_date, d.expires_at::date) BETWEEN v_end_day AND v_end_day + 60)
    )
    INTO v_docs
    FROM public.employee_documents d
    JOIN public.employees e ON e.id = d.employee_id
   WHERE v_is_hr
     AND (v_is_super OR public.can_access_core_company(e.company_id));

  SELECT
    count(*),
    jsonb_build_object(
      'available', true,
      'count', count(*),
      'items', COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'referenceNo', r.reference,
            'type', r.type,
            'requesterId', r.employee_id,
            'requesterName', e.full_name,
            'submittedAt', r.created_at,
            'reason', r.reason
          ) ORDER BY r.created_at
        ),
        '[]'::jsonb
      )
    )
    INTO v_pending_requests, v_pending
    FROM public.requests r
    JOIN public.employees e ON e.id = r.employee_id
   WHERE r.status::text IN ('pending', 'submitted', 'pending_approval')
     AND (
       v_is_super
       OR (v_is_hr AND public.can_access_core_company(COALESCE(r.company_id, e.company_id)))
       OR (NOT v_is_hr AND e.user_id = v_uid AND public.can_access_core_company(COALESCE(r.company_id, e.company_id)))
     );

  SELECT
    count(*) FILTER (WHERE a.status::text = 'present'),
    count(*) FILTER (WHERE a.status::text = 'absent')
    INTO v_present_today, v_absent_today
    FROM public.attendance_records a
    JOIN public.employees e ON e.id = a.employee_id
   WHERE a.work_date = v_end_day
     AND (
       v_is_super
       OR (v_is_hr AND public.can_access_core_company(e.company_id))
       OR (NOT v_is_hr AND e.user_id = v_uid AND public.can_access_core_company(e.company_id))
     );

  SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', r.id,
          'employeeId', r.employee_id,
          'firstNameAr', e.first_name_ar,
          'lastNameAr', e.last_name_ar,
          'jobTitleAr', e.job_title,
          'leaveType', r.type,
          'startDate', r.start_date,
          'endDate', r.end_date
        )
      ),
      '[]'::jsonb
    )
    INTO v_roster
    FROM public.requests r
    JOIN public.employees e ON e.id = r.employee_id
   WHERE r.type::text = 'leave'
     AND r.status::text = 'approved'
     AND v_end_day BETWEEN r.start_date AND r.end_date
     AND (
       v_is_super
       OR (v_is_hr AND public.can_access_core_company(COALESCE(r.company_id, e.company_id)))
       OR (NOT v_is_hr AND e.user_id = v_uid AND public.can_access_core_company(COALESCE(r.company_id, e.company_id)))
     );

  IF v_is_hr AND NOT v_is_super AND NOT v_has_company_scope THEN
    v_headcount := jsonb_build_object(
      'available', false,
      'reasonUnavailable', 'لا يوجد نطاق منشأة وحيد مرتبط بالحساب'
    );
    v_docs := jsonb_build_object(
      'available', false,
      'expired', 0,
      'within7d', 0,
      'within30d', 0,
      'within60d', 0
    );
  END IF;

  RETURN jsonb_build_object(
    'scope', CASE WHEN v_is_hr THEN 'organization' ELSE 'self' END,
    'timezone', 'Asia/Riyadh',
    'anchorDate', v_end_day,
    'startDate', v_start_day,
    'endDate', v_end_day,
    'headcount', v_headcount,
    'attendance', jsonb_build_object(
      'available', false,
      'reasonUnavailable', 'يلزم التحقق من جداول الدوام قبل حساب نسب الحضور'
    ),
    'pendingApprovals', v_pending,
    'payroll', jsonb_build_object(
      'available', false,
      'reasonUnavailable', 'يلزم التحقق من نطاق المنشأة وربط مسير الرواتب'
    ),
    'documents', v_docs,
    'recruitment', jsonb_build_object(
      'available', false,
      'reasonUnavailable', 'لم يتم التحقق من بيانات التوظيف'
    ),
    'leaveRoster', v_roster,
    'totalEmployees', v_total,
    'activeEmployees', v_active,
    'saudiCount', v_saudi,
    'nonSaudiCount', v_non_saudi,
    'pendingRequests', v_pending_requests,
    'presentToday', v_present_today,
    'absentToday', v_absent_today
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_summary(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_summary(date, date) TO authenticated, service_role;

-- 3.9 public.get_dashboard_attendance_trend(date, integer)
CREATE OR REPLACE FUNCTION public.get_dashboard_attendance_trend(
  p_anchor_date date,
  p_days integer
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
  v_is_super boolean := false;
  v_is_hr boolean := false;
  v_anchor_day date := COALESCE(p_anchor_date, (now() AT TIME ZONE 'Asia/Riyadh')::date);
  v_days integer := GREATEST(1, LEAST(COALESCE(p_days, 7), 90));
  v_points jsonb;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_is_service THEN
    v_is_super := true;
    v_is_hr := true;
  ELSE
    v_is_super := public.has_role(v_uid, 'super_admin'::public.app_role);
    v_is_hr := v_is_super OR private_sec.current_user_is_hr();
  END IF;

  SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'date', x.work_date,
          'dayLabelAr', x.work_date::text,
          'present', x.present,
          'late', x.late,
          'absent', x.absent
        ) ORDER BY x.work_date
      ),
      '[]'::jsonb
    )
    INTO v_points
    FROM (
      SELECT
        a.work_date,
        count(DISTINCT a.employee_id) FILTER (WHERE a.status::text IN ('present', 'late')) AS present,
        count(DISTINCT a.employee_id) FILTER (WHERE a.status::text = 'late') AS late,
        count(DISTINCT a.employee_id) FILTER (WHERE a.status::text = 'absent') AS absent
      FROM public.attendance_records a
      JOIN public.employees e ON e.id = a.employee_id
      WHERE a.work_date BETWEEN v_anchor_day - v_days + 1 AND v_anchor_day
        AND (
          v_is_super
          OR (v_is_hr AND public.can_access_core_company(e.company_id))
          OR (NOT v_is_hr AND e.user_id = v_uid AND public.can_access_core_company(e.company_id))
        )
      GROUP BY a.work_date
    ) x;

  RETURN jsonb_build_object(
    'available', jsonb_array_length(v_points) > 0,
    'timezone', 'Asia/Riyadh',
    'anchorDate', v_anchor_day,
    'days', v_days,
    'trend', v_points,
    'reasonUnavailable', CASE WHEN jsonb_array_length(v_points) = 0 THEN 'لا توجد سجلات حضور ضمن الفترة المحددة' END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_attendance_trend(date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_attendance_trend(date, integer) TO authenticated, service_role;

-- 3.10 public.get_dashboard_integration_health()
CREATE OR REPLACE FUNCTION public.get_dashboard_integration_health()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_is_super boolean := false;
  v_is_hr boolean := false;
  v_devices jsonb := '[]'::jsonb;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_is_service THEN
    v_is_super := true;
    v_is_hr := true;
  ELSE
    v_is_super := public.has_role(v_uid, 'super_admin'::public.app_role);
    v_is_hr := v_is_super OR private_sec.current_user_is_hr();
  END IF;

  IF to_regclass('public.biometric_devices') IS NOT NULL AND (v_is_super OR v_is_hr) THEN
    SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'id', bd.id,
            'name', bd.name_ar,
            'status', bd.status
          ) ORDER BY bd.created_at DESC
        ),
        '[]'::jsonb
      )
      INTO v_devices
      FROM public.biometric_devices bd
      LEFT JOIN public.work_locations wl ON wl.id = bd.work_location_id
     WHERE v_is_super
        OR (
          v_is_hr
          AND public.can_access_core_company(COALESCE(bd.company_id, wl.company_id))
        );
  END IF;

  RETURN jsonb_build_object(
    'available', false,
    'reasonUnavailable', 'لم يتم التحقق من حالة التكاملات',
    'platforms', '[]'::jsonb,
    'biometricDevices', v_devices,
    'checkedAt', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_integration_health() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_integration_health() TO authenticated, service_role;

-- 3.11 public.update_goal_progress_atomic(uuid, numeric, numeric, text)
CREATE OR REPLACE FUNCTION public.update_goal_progress_atomic(
  p_goal_id uuid,
  p_new_value numeric,
  p_percentage numeric,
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
  v_goal public.performance_goals%ROWTYPE;
  v_company_id uuid;
  v_is_owner boolean := false;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_goal FROM public.performance_goals WHERE id = p_goal_id;
  IF v_goal.id IS NULL THEN
    RAISE EXCEPTION 'الهدف غير موجود' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(
      v_goal.company_id,
      (SELECT c.company_id FROM public.performance_cycles c WHERE c.id = v_goal.cycle_id),
      (SELECT e.company_id FROM public.employees e WHERE e.id = v_goal.employee_id)
    )
    INTO v_company_id;

  IF NOT v_is_service THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.employees e
       WHERE e.id = v_goal.employee_id
         AND e.user_id = v_uid
    ) INTO v_is_owner;

    IF NOT (
      public.has_role(v_uid, 'super_admin'::public.app_role)
      OR (v_is_owner AND (v_company_id IS NULL OR public.can_access_core_company(v_company_id)))
      OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
    ) THEN
      RAISE EXCEPTION 'غير مصرح بتحديث هذا الهدف' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_goal.is_locked THEN
    RAISE EXCEPTION 'الهدف مقفل ولا يمكن تعديله' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.goal_progress_history (
    goal_id,
    previous_value,
    new_value,
    percentage,
    note,
    recorded_by
  )
  VALUES (
    p_goal_id,
    v_goal.current_value,
    p_new_value,
    p_percentage,
    p_note,
    v_uid
  );

  UPDATE public.performance_goals
     SET current_value = p_new_value,
         progress_percentage = GREATEST(0, LEAST(100, p_percentage)),
         status = CASE WHEN p_percentage >= 100 THEN 'completed' ELSE status END,
         updated_at = now()
   WHERE id = p_goal_id;

  RETURN jsonb_build_object(
    'success', true,
    'new_percentage', GREATEST(0, LEAST(100, p_percentage))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_goal_progress_atomic(uuid, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_goal_progress_atomic(uuid, numeric, numeric, text) TO authenticated, service_role;

-- 3.12 public.submit_performance_review_atomic(uuid, jsonb, text, text, text)
CREATE OR REPLACE FUNCTION public.submit_performance_review_atomic(
  p_assignment_id uuid,
  p_scores jsonb,
  p_strengths_summary text DEFAULT NULL,
  p_growth_areas_summary text DEFAULT NULL,
  p_general_feedback text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_assignment public.performance_review_assignments%ROWTYPE;
  v_company_id uuid;
  v_is_reviewer boolean := false;
  v_goal_score numeric := 0;
  v_comp_score numeric := 0;
  v_overall numeric := 0;
  v_goals_weight numeric := 60;
  v_comp_weight numeric := 40;
  v_review_id uuid;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_assignment FROM public.performance_review_assignments WHERE id = p_assignment_id;
  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'مهمة التقييم غير موجودة' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(
      v_assignment.company_id,
      (SELECT c.company_id FROM public.performance_cycles c WHERE c.id = v_assignment.cycle_id),
      (SELECT e.company_id FROM public.employees e WHERE e.id = v_assignment.employee_id)
    )
    INTO v_company_id;

  IF NOT v_is_service THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.employees e
       WHERE e.id = v_assignment.reviewer_employee_id
         AND e.user_id = v_uid
    ) INTO v_is_reviewer;

    IF NOT (
      public.has_role(v_uid, 'super_admin'::public.app_role)
      OR (v_is_reviewer AND (v_company_id IS NULL OR public.can_access_core_company(v_company_id)))
      OR (private_sec.current_user_is_hr() AND public.can_access_core_company(v_company_id))
    ) THEN
      RAISE EXCEPTION 'غير مصرح: هذا التقييم مخصص لمقيّم آخر أو خارج نطاق منشأتك' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_assignment.status = 'submitted' THEN
    RAISE EXCEPTION 'تم تقديم هذا التقييم مسبقاً' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(
      SUM((s ->> 'score')::numeric * (s ->> 'weight_pct')::numeric)
      / NULLIF(SUM((s ->> 'weight_pct')::numeric), 0),
      0
    )
    INTO v_goal_score
    FROM jsonb_array_elements(COALESCE(p_scores, '[]'::jsonb)) s
   WHERE s ->> 'item_type' = 'goal';

  SELECT COALESCE(
      SUM((s ->> 'score')::numeric * (s ->> 'weight_pct')::numeric)
      / NULLIF(SUM((s ->> 'weight_pct')::numeric), 0),
      0
    )
    INTO v_comp_score
    FROM jsonb_array_elements(COALESCE(p_scores, '[]'::jsonb)) s
   WHERE s ->> 'item_type' = 'competency';

  SELECT COALESCE(goals_weight_pct, 60), COALESCE(competencies_weight_pct, 40)
    INTO v_goals_weight, v_comp_weight
    FROM public.performance_cycles
   WHERE id = v_assignment.cycle_id;

  v_overall := round(
    (v_goal_score * v_goals_weight + v_comp_score * v_comp_weight)
    / NULLIF(v_goals_weight + v_comp_weight, 0),
    2
  );

  INSERT INTO public.performance_reviews (
    assignment_id,
    cycle_id,
    employee_id,
    reviewer_employee_id,
    review_type,
    is_anonymous,
    goal_score,
    competency_score,
    overall_score,
    strengths_summary,
    growth_areas_summary,
    general_feedback,
    status,
    submitted_at
  )
  VALUES (
    p_assignment_id,
    v_assignment.cycle_id,
    v_assignment.employee_id,
    v_assignment.reviewer_employee_id,
    v_assignment.review_type,
    v_assignment.is_anonymous,
    v_goal_score,
    v_comp_score,
    v_overall,
    p_strengths_summary,
    p_growth_areas_summary,
    p_general_feedback,
    'submitted',
    now()
  )
  RETURNING id INTO v_review_id;

  UPDATE public.performance_review_assignments
     SET status = 'submitted',
         submitted_at = now()
   WHERE id = p_assignment_id;

  RETURN jsonb_build_object(
    'success', true,
    'review_id', v_review_id,
    'overall_score', v_overall,
    'goal_score', v_goal_score,
    'competency_score', v_comp_score
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_performance_review_atomic(uuid, jsonb, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_performance_review_atomic(uuid, jsonb, text, text, text) TO authenticated, service_role;

-- 3.13 public.log_file_download_access(uuid, text)
CREATE OR REPLACE FUNCTION public.log_file_download_access(
  p_file_id uuid,
  p_access_type text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_type text := COALESCE(p_access_type, 'view');
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthenticated');
  END IF;

  IF v_type NOT IN ('view', 'download', 'preview', 'print') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_access_type');
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.file_objects f
      LEFT JOIN public.employees e ON e.id = f.employee_id
     WHERE f.id = p_file_id
       AND (
         v_is_service
         OR public.has_role(v_uid, 'super_admin'::public.app_role)
         OR COALESCE(f.uploaded_by, f.created_by) = v_uid
         OR (
           e.user_id = v_uid
           AND (
             COALESCE(f.company_id, e.company_id) IS NULL
             OR public.can_access_core_company(COALESCE(f.company_id, e.company_id))
           )
         )
         OR (
           private_sec.current_user_is_hr()
           AND public.can_access_core_company(COALESCE(f.company_id, e.company_id))
         )
       )
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  INSERT INTO public.audit_events (actor_id, action, entity_type, entity_id, changes_summary)
  VALUES (v_uid, 'file_' || v_type, 'file_object', p_file_id::text, NULL);

  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('ok', false);
END;
$$;

REVOKE ALL ON FUNCTION public.log_file_download_access(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_file_download_access(uuid, text) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. FIX CROSS-TENANT LEAK ON public.company_documents (`0010` BUG)
--    Both HR and visibility_scope = 'all' / 'department' / 'subsidiary'
--    MUST satisfy public.can_access_core_company(company_id).
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.company_documents') IS NOT NULL THEN
    ALTER TABLE public.company_documents ENABLE ROW LEVEL SECURITY;

    DROP POLICY IF EXISTS company_documents_select ON public.company_documents;
    CREATE POLICY company_documents_select ON public.company_documents
      FOR SELECT TO authenticated
      USING (
        public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
        OR (
          private_sec.current_user_is_hr()
          AND public.can_access_core_company(company_id)
        )
        OR (
          status = 'active'
          AND public.can_access_core_company(company_id)
          AND EXISTS (
            SELECT 1
              FROM public.employees e
             WHERE e.user_id = (SELECT auth.uid())
               AND e.company_id IS NOT NULL
               AND e.company_id = company_documents.company_id
               AND (
                 visibility_scope = 'all'
                 OR (visibility_scope = 'department' AND company_documents.department_id = e.department_id)
                 OR (visibility_scope = 'subsidiary' AND company_documents.subsidiary_id = e.subsidiary_id)
               )
          )
        )
      );
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 5. TIGHTEN storage.objects HR POLICIES (`0007` / `0008`)
--    Enforce super_admin OR tenant-scoped folder prefix (`companies/<company_id>/...`
--    via public.can_access_core_company) for HR SELECT/INSERT/UPDATE/DELETE.
--    NEVER allow unscoped global HR access across tenants.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM information_schema.columns
        WHERE table_schema = 'storage'
          AND table_name = 'objects'
          AND column_name = 'owner_id'
     ) THEN
    DROP POLICY IF EXISTS "app_buckets_read" ON storage.objects;
    CREATE POLICY "app_buckets_read" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id IN ('employee-avatars', 'employee-documents', 'company-documents', 'leave-attachments')
        AND (
          public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
          OR (
            private_sec.current_user_is_hr()
            AND private_sec.storage_object_in_accessible_company(bucket_id, name)
          )
          OR (
            owner_id = (SELECT auth.uid())::text
            AND (
              name NOT LIKE 'companies/%'
              OR private_sec.storage_object_in_accessible_company(bucket_id, name)
            )
          )
        )
      );

    DROP POLICY IF EXISTS "app_buckets_insert" ON storage.objects;
    CREATE POLICY "app_buckets_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id IN ('employee-avatars', 'employee-documents', 'company-documents', 'leave-attachments')
        AND (
          public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
          OR (
            private_sec.current_user_is_hr()
            AND private_sec.storage_object_in_accessible_company(bucket_id, name)
          )
          OR (
            bucket_id <> 'company-documents'
            AND owner_id = (SELECT auth.uid())::text
            AND (
              name NOT LIKE 'companies/%'
              OR private_sec.storage_object_in_accessible_company(bucket_id, name)
            )
          )
        )
      );

    DROP POLICY IF EXISTS "app_buckets_update" ON storage.objects;
    CREATE POLICY "app_buckets_update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id IN ('employee-avatars', 'employee-documents', 'company-documents', 'leave-attachments')
        AND (
          public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
          OR (
            private_sec.current_user_is_hr()
            AND private_sec.storage_object_in_accessible_company(bucket_id, name)
          )
          OR (
            bucket_id <> 'company-documents'
            AND owner_id = (SELECT auth.uid())::text
            AND (
              name NOT LIKE 'companies/%'
              OR private_sec.storage_object_in_accessible_company(bucket_id, name)
            )
          )
        )
      )
      WITH CHECK (
        bucket_id IN ('employee-avatars', 'employee-documents', 'company-documents', 'leave-attachments')
        AND (
          public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
          OR (
            private_sec.current_user_is_hr()
            AND private_sec.storage_object_in_accessible_company(bucket_id, name)
          )
          OR (
            bucket_id <> 'company-documents'
            AND owner_id = (SELECT auth.uid())::text
            AND (
              name NOT LIKE 'companies/%'
              OR private_sec.storage_object_in_accessible_company(bucket_id, name)
            )
          )
        )
      );

    DROP POLICY IF EXISTS "app_buckets_delete" ON storage.objects;
    CREATE POLICY "app_buckets_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id IN ('employee-avatars', 'employee-documents', 'company-documents', 'leave-attachments')
        AND (
          public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
          OR (
            private_sec.current_user_is_hr()
            AND private_sec.storage_object_in_accessible_company(bucket_id, name)
          )
          OR (
            bucket_id <> 'company-documents'
            AND owner_id = (SELECT auth.uid())::text
            AND (
              name NOT LIKE 'companies/%'
              OR private_sec.storage_object_in_accessible_company(bucket_id, name)
            )
          )
        )
      );
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 6. PDPL PERSISTENCE TABLES (public.pdpl_consents & public.pdpl_dsar_requests)
--    Replaces browser localStorage with Postgres-backed, tenant & owner RLS.
--    NEVER uses USING (true).
-- ----------------------------------------------------------------------------

-- 6.1 public.pdpl_consents
CREATE TABLE IF NOT EXISTS public.pdpl_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  subject_id text NOT NULL,
  purpose text NOT NULL CHECK (
    purpose IN (
      'optional_profile_photo',
      'talent_pool_retention',
      'optional_ai_analytics',
      'internal_announcements'
    )
  ),
  label_ar text NOT NULL DEFAULT '',
  description_ar text NOT NULL DEFAULT '',
  granted boolean NOT NULL DEFAULT false,
  legal_basis text NOT NULL DEFAULT 'explicit_consent',
  withdrawable boolean NOT NULL DEFAULT true,
  granted_at timestamptz,
  withdrawn_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_pdpl_consents_company_user_purpose UNIQUE (company_id, user_id, purpose)
);

CREATE INDEX IF NOT EXISTS idx_pdpl_consents_company_user
  ON public.pdpl_consents (company_id, user_id);
CREATE INDEX IF NOT EXISTS idx_pdpl_consents_employee
  ON public.pdpl_consents (employee_id);

REVOKE ALL ON public.pdpl_consents FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.pdpl_consents TO authenticated;
GRANT ALL ON public.pdpl_consents TO service_role;

ALTER TABLE public.pdpl_consents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pdpl_consents_select ON public.pdpl_consents;
CREATE POLICY pdpl_consents_select ON public.pdpl_consents
  FOR SELECT TO authenticated
  USING (
    public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        user_id = (SELECT auth.uid())
        OR employee_id = private_sec.current_employee_id()
        OR private_sec.current_user_is_hr()
        OR public.has_role((SELECT auth.uid()), 'auditor'::public.app_role)
      )
    )
  );

DROP POLICY IF EXISTS pdpl_consents_insert ON public.pdpl_consents;
CREATE POLICY pdpl_consents_insert ON public.pdpl_consents
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        user_id = (SELECT auth.uid())
        OR private_sec.current_user_is_hr()
      )
    )
  );

DROP POLICY IF EXISTS pdpl_consents_update ON public.pdpl_consents;
CREATE POLICY pdpl_consents_update ON public.pdpl_consents
  FOR UPDATE TO authenticated
  USING (
    public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        user_id = (SELECT auth.uid())
        OR private_sec.current_user_is_hr()
      )
    )
  )
  WITH CHECK (
    public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        user_id = (SELECT auth.uid())
        OR private_sec.current_user_is_hr()
      )
    )
  );

DROP POLICY IF EXISTS pdpl_consents_delete ON public.pdpl_consents;
CREATE POLICY pdpl_consents_delete ON public.pdpl_consents
  FOR DELETE TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role));

-- 6.2 public.pdpl_dsar_requests
CREATE TABLE IF NOT EXISTS public.pdpl_dsar_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_no text NOT NULL UNIQUE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  subject_id text NOT NULL,
  subject_name text NOT NULL,
  request_type text NOT NULL CHECK (
    request_type IN (
      'access',
      'correction',
      'erasure',
      'withdraw_consent',
      'portability'
    )
  ),
  details text NOT NULL CHECK (char_length(btrim(details)) BETWEEN 5 AND 2000),
  status text NOT NULL DEFAULT 'submitted' CHECK (
    status IN (
      'submitted',
      'in_review',
      'completed',
      'partially_completed',
      'rejected',
      'withdrawn'
    )
  ),
  sla_days integer NOT NULL DEFAULT 30 CHECK (sla_days > 0),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  due_date timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  statutory_note_ar text NOT NULL DEFAULT '',
  resolution_note text,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pdpl_dsar_requests_company_status_due
  ON public.pdpl_dsar_requests (company_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_pdpl_dsar_requests_user_submitted
  ON public.pdpl_dsar_requests (user_id, submitted_at DESC);

REVOKE ALL ON public.pdpl_dsar_requests FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.pdpl_dsar_requests TO authenticated;
GRANT ALL ON public.pdpl_dsar_requests TO service_role;

ALTER TABLE public.pdpl_dsar_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pdpl_dsar_requests_select ON public.pdpl_dsar_requests;
CREATE POLICY pdpl_dsar_requests_select ON public.pdpl_dsar_requests
  FOR SELECT TO authenticated
  USING (
    public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        user_id = (SELECT auth.uid())
        OR employee_id = private_sec.current_employee_id()
        OR private_sec.current_user_is_hr()
        OR public.has_role((SELECT auth.uid()), 'auditor'::public.app_role)
      )
    )
  );

DROP POLICY IF EXISTS pdpl_dsar_requests_insert ON public.pdpl_dsar_requests;
CREATE POLICY pdpl_dsar_requests_insert ON public.pdpl_dsar_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND user_id = (SELECT auth.uid())
      AND status = 'submitted'
    )
  );

DROP POLICY IF EXISTS pdpl_dsar_requests_update ON public.pdpl_dsar_requests;
CREATE POLICY pdpl_dsar_requests_update ON public.pdpl_dsar_requests
  FOR UPDATE TO authenticated
  USING (
    public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.current_user_is_hr()
        OR (user_id = (SELECT auth.uid()) AND status = 'submitted')
      )
    )
  )
  WITH CHECK (
    public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND (
        private_sec.current_user_is_hr()
        OR (user_id = (SELECT auth.uid()) AND status IN ('submitted', 'withdrawn'))
      )
    )
  );

DROP POLICY IF EXISTS pdpl_dsar_requests_delete ON public.pdpl_dsar_requests;
CREATE POLICY pdpl_dsar_requests_delete ON public.pdpl_dsar_requests
  FOR DELETE TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role));

-- ----------------------------------------------------------------------------
-- 7. RELOAD POSTGREST SCHEMA CACHE
-- ----------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
