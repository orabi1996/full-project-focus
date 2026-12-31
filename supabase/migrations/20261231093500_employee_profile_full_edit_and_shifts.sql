-- ============================================================================
-- Migration: 20261231093500_employee_profile_full_edit_and_shifts.sql
-- Purpose:
--   1. Include metadata, emergency_contact, user_id, job_title_en in get_employee_detail
--      and metadata, personal_email, work_location_id, work_location_name, contract dates
--      in get_authenticated_employee_context so Employee 360 & ESS hydrate 100% live DB state.
--   2. Allow self-service employees to securely update their own contact, national/home
--      address, emergency contact, qualifications, certificates, and document attachments
--      (via employees_self_update RLS + guard_employee_self_update trigger) while keeping
--      salary, banking, status, role, and company columns strictly protected.
--   3. Allow HR & self-service employees to register file_objects / employee_documents
--      and read their own uploaded qualification/certificate attachments.
--   4. Allow company org members to read company shifts (shifts_read) and seed
--      3 standard Al-Andalus Schools shifts linked to all 40 branch work_locations.
-- ============================================================================

-- 1. Upgrade public.get_employee_detail(uuid) to return user_id, job_title_en, emergency_contact, metadata
CREATE OR REPLACE FUNCTION public.get_employee_detail(p_employee_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_company_id uuid := public.current_company_id();
  v_is_super boolean;
  v_caller_emp_id uuid;
  v_is_self boolean;
  v_is_hr boolean;
  v_is_manager boolean;
  v_is_auditor boolean;
  v_is_payroll boolean;
  v_can_view_hr boolean;
  v_can_view_payroll boolean;
  v_emp RECORD;
  v_mgr_name text := NULL;
  v_dept_name text;
  v_sub_name text;
  v_loc_name text;
  v_res jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يرجى تسجيل الدخول.';
  END IF;

  v_is_super := public.current_user_has_any_role(ARRAY['super_admin']);
  v_caller_emp_id := public.current_employee_id();

  SELECT * INTO v_emp
  FROM public.employees
  WHERE id = p_employee_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الموظف المطلوب غير موجود.';
  END IF;

  IF NOT v_is_super AND v_emp.company_id IS DISTINCT FROM v_company_id THEN
    RAISE EXCEPTION 'الموظف المطلوب غير موجود أو لا تملك صلاحية الوصول إليه.';
  END IF;

  v_is_self := (v_emp.user_id = v_user_id OR v_emp.id = v_caller_emp_id);
  v_is_hr := v_is_super OR (
    public.current_user_has_any_role(ARRAY['hr_manager', 'org_admin'])
    AND public.current_user_can_manage_company(v_emp.company_id)
  );
  v_is_manager := (v_caller_emp_id IS NOT NULL AND v_emp.manager_id = v_caller_emp_id);
  v_is_auditor := public.current_user_has_any_role(ARRAY['auditor']);
  v_is_payroll := v_is_super OR public.current_user_has_any_role(ARRAY['payroll_officer', 'finance_officer']);

  IF NOT (v_is_self OR v_is_super OR v_is_hr OR v_is_manager OR v_is_auditor OR v_is_payroll) THEN
    RAISE EXCEPTION 'غير مصرح لك باستعراض الملف الشخصي الكامل لهذا الموظف.';
  END IF;

  v_can_view_hr := v_is_super OR v_is_hr OR v_is_self OR v_is_auditor;
  v_can_view_payroll := v_is_super OR v_is_payroll OR v_is_self;

  SELECT name INTO v_dept_name FROM public.departments WHERE id = v_emp.department_id;
  SELECT name_ar INTO v_sub_name FROM public.subsidiaries WHERE id = v_emp.subsidiary_id;
  SELECT name_ar INTO v_loc_name FROM public.work_locations WHERE id = v_emp.work_location_id;

  IF v_emp.manager_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(btrim(COALESCE(first_name_ar, '') || ' ' || COALESCE(last_name_ar, '')), ''), full_name)
      INTO v_mgr_name
      FROM public.employees
     WHERE id = v_emp.manager_id;
  END IF;

  v_res := jsonb_build_object(
    'id', v_emp.id,
    'user_id', v_emp.user_id,
    'employee_no', v_emp.employee_no,
    'first_name_ar', v_emp.first_name_ar,
    'last_name_ar', v_emp.last_name_ar,
    'first_name_en', v_emp.first_name_en,
    'last_name_en', v_emp.last_name_en,
    'full_name', v_emp.full_name,
    'email', v_emp.email,
    'personal_email', CASE WHEN v_can_view_hr OR v_is_self THEN v_emp.personal_email ELSE NULL END,
    'phone', v_emp.phone,
    'job_title', v_emp.job_title,
    'job_title_en', v_emp.job_title_en,
    'status', v_emp.status,
    'gender', v_emp.gender,
    'birth_date', CASE WHEN v_can_view_hr OR v_is_self THEN v_emp.birth_date ELSE NULL END,
    'marital_status', CASE WHEN v_can_view_hr OR v_is_self THEN v_emp.marital_status ELSE NULL END,
    'nationality', v_emp.nationality,
    'national_id_or_iqama', CASE WHEN v_can_view_hr OR v_is_self THEN v_emp.national_id_or_iqama ELSE NULL END,
    'national_id_expiry', CASE WHEN v_can_view_hr OR v_is_self THEN v_emp.national_id_expiry ELSE NULL END,
    'passport_no', CASE WHEN v_can_view_hr OR v_is_self THEN v_emp.passport_no ELSE NULL END,
    'passport_expiry', CASE WHEN v_can_view_hr OR v_is_self THEN v_emp.passport_expiry ELSE NULL END,
    'blood_type', v_emp.blood_type,
    'dependents_count', v_emp.dependents_count,
    'company_id', v_emp.company_id,
    'subsidiary_id', v_emp.subsidiary_id,
    'subsidiary_name', v_sub_name,
    'department_id', v_emp.department_id,
    'department_name', v_dept_name,
    'work_location_id', v_emp.work_location_id,
    'work_location_name', v_loc_name,
    'job_position_id', v_emp.job_position_id
  ) || jsonb_build_object(
    'cost_center_id', v_emp.cost_center_id,
    'manager_id', v_emp.manager_id,
    'manager_name', v_mgr_name,
    'job_grade', v_emp.job_grade,
    'work_type', v_emp.work_type,
    'hire_date', v_emp.hire_date,
    'contract_type', v_emp.contract_type,
    'contract_start_date', v_emp.contract_start_date,
    'contract_end_date', v_emp.contract_end_date,
    'qiwa_contract_no', v_emp.qiwa_contract_no,
    'termination_date', v_emp.termination_date,
    'last_working_date', v_emp.last_working_date,
    'termination_reason', CASE WHEN v_can_view_hr THEN v_emp.termination_reason ELSE NULL END,
    'termination_type', CASE WHEN v_can_view_hr THEN v_emp.termination_type ELSE NULL END,
    'rehire_date', v_emp.rehire_date,
    'avatar_url', v_emp.avatar_url,
    'avatar_storage_path', v_emp.avatar_storage_path,
    'completion_score', v_emp.completion_score,
    'emergency_contact', CASE WHEN v_can_view_hr OR v_is_self THEN v_emp.emergency_contact ELSE NULL END,
    'metadata', CASE WHEN v_can_view_hr OR v_is_self THEN COALESCE(v_emp.metadata, '{}'::jsonb) ELSE '{}'::jsonb END,
    'basic_salary', CASE WHEN v_can_view_payroll THEN v_emp.basic_salary ELSE NULL END,
    'total_salary', CASE WHEN v_can_view_payroll THEN v_emp.total_salary ELSE NULL END,
    'housing_allowance', CASE WHEN v_can_view_payroll THEN v_emp.housing_allowance ELSE NULL END,
    'transport_allowance', CASE WHEN v_can_view_payroll THEN v_emp.transport_allowance ELSE NULL END,
    'other_allowances', CASE WHEN v_can_view_payroll THEN v_emp.other_allowances ELSE NULL END,
    'bank_name', CASE WHEN v_can_view_payroll THEN v_emp.bank_name ELSE NULL END,
    'iban', CASE WHEN v_can_view_payroll THEN v_emp.iban ELSE NULL END,
    'gosi_number', CASE WHEN v_can_view_payroll THEN v_emp.gosi_number ELSE NULL END
  );

  RETURN v_res;
END;
$function$;

-- 2. Upgrade public.get_authenticated_employee_context(uuid) to include work_location_id, personal_email, contract fields, metadata
CREATE OR REPLACE FUNCTION public.get_authenticated_employee_context(p_company_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_emp_id uuid;
  v_emp record;
  v_manager_name text := '';
  v_loc_name text := '';
  v_direct_reports_count integer := 0;
  v_full_name text;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_company_id IS NOT NULL AND NOT v_is_service AND NOT private_sec.current_user_has_role('super_admin'::public.app_role) THEN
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

  IF v_emp.work_location_id IS NOT NULL THEN
    SELECT COALESCE(wl.name_ar, '') INTO v_loc_name FROM public.work_locations wl WHERE wl.id = v_emp.work_location_id;
  END IF;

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
      'personal_email', COALESCE(v_emp.personal_email, ''),
      'phone', COALESCE(v_emp.phone, ''),
      'job_title_ar', COALESCE(v_emp.job_title, ''),
      'job_title_en', COALESCE(v_emp.job_title_en, ''),
      'department_id', v_emp.department_id,
      'department_name', COALESCE(v_emp.resolved_department_name, ''),
      'work_location_id', v_emp.work_location_id,
      'work_location_name', COALESCE(v_loc_name, ''),
      'manager_id', v_emp.manager_id,
      'manager_name', COALESCE(v_manager_name, ''),
      'status', v_emp.status::text,
      'hire_date', v_emp.hire_date,
      'contract_type', COALESCE(v_emp.contract_type::text, 'full_time'),
      'contract_start_date', v_emp.contract_start_date,
      'contract_end_date', v_emp.contract_end_date,
      'qiwa_contract_no', v_emp.qiwa_contract_no,
      'national_id_or_iqama', COALESCE(v_emp.national_id_or_iqama, ''),
      'nationality', COALESCE(v_emp.nationality, ''),
      'gender', COALESCE(v_emp.gender, ''),
      'marital_status', COALESCE(v_emp.marital_status, ''),
      'avatar_url', v_emp.avatar_url
    ) || jsonb_build_object(
      'basic_salary', COALESCE(v_emp.basic_salary, 0),
      'housing_allowance', COALESCE(v_emp.housing_allowance, 0),
      'transport_allowance', COALESCE(v_emp.transport_allowance, 0),
      'total_salary', COALESCE(v_emp.total_salary, COALESCE(v_emp.basic_salary, 0) + COALESCE(v_emp.housing_allowance, 0) + COALESCE(v_emp.transport_allowance, 0)),
      'bank_iban', COALESCE(v_emp.bank_iban, v_emp.iban),
      'bank_name', v_emp.bank_name,
      'emergency_contact', v_emp.emergency_contact,
      'metadata', COALESCE(v_emp.metadata, '{}'::jsonb)
    ),
    'is_manager', (v_direct_reports_count > 0),
    'direct_reports_count', v_direct_reports_count
  );
END;
$function$;

-- 3. Update guard_employee_self_update() to permit self-service updates to emergency_contact, metadata, completion_score
--    while continuing to strictly block all salary, banking, status, contract, and structural columns.
CREATE OR REPLACE FUNCTION public.guard_employee_self_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF auth.uid() IS NULL AND current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF auth.uid() IS NOT NULL AND (
    private_sec.current_user_has_role('super_admin'::public.app_role)
    OR private_sec.current_user_is_hr()
  ) THEN
    RETURN NEW;
  END IF;
  IF auth.uid() IS NULL OR OLD.user_id IS DISTINCT FROM auth.uid() OR
    (to_jsonb(NEW) - ARRAY[
      'phone',
      'personal_email',
      'avatar_url',
      'avatar_storage_path',
      'emergency_contact',
      'metadata',
      'completion_score',
      'updated_at'
    ]) IS DISTINCT FROM
    (to_jsonb(OLD) - ARRAY[
      'phone',
      'personal_email',
      'avatar_url',
      'avatar_storage_path',
      'emergency_contact',
      'metadata',
      'completion_score',
      'updated_at'
    ]) THEN
    RAISE EXCEPTION 'Self-service can update only contact, address, qualifications, and document metadata' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

-- 4. Add employees_self_update RLS policy on public.employees (strictly row-owned + guarded by triggers)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'employees'
      AND policyname = 'employees_self_update'
  ) THEN
    CREATE POLICY "employees_self_update"
      ON public.employees
      FOR UPDATE
      TO authenticated
      USING (user_id = auth.uid() AND public.can_access_core_company(company_id))
      WITH CHECK (user_id = auth.uid() AND public.can_access_core_company(company_id));
  END IF;
END $$;

-- 5. Update shifts_read policy so company org members can view their company's work schedules/shifts
ALTER POLICY "shifts_read" ON public.shifts
  USING (
    private_sec.current_user_is_hr()
    OR private_sec.current_user_has_role('super_admin'::public.app_role)
    OR private_sec.current_user_has_role('attendance_officer'::public.app_role)
    OR private_sec.current_user_has_role('line_manager'::public.app_role)
    OR private_sec.current_user_has_role('auditor'::public.app_role)
    OR (
      public.can_access_core_company(company_id)
      AND private_sec.current_user_is_org_member()
    )
  );

-- 6. Allow HR and authenticated self-service employees to register file_objects & employee_documents for their own profile
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'file_objects'
      AND policyname = 'file_objects_self_or_hr_insert'
  ) THEN
    CREATE POLICY "file_objects_self_or_hr_insert"
      ON public.file_objects
      FOR INSERT
      TO authenticated
      WITH CHECK (
        private_sec.current_user_is_hr()
        OR private_sec.current_user_has_role('super_admin'::public.app_role)
        OR (
          uploaded_by = auth.uid()
          AND employee_id = private_sec.current_employee_id()
          AND (company_id IS NULL OR public.can_access_core_company(company_id))
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'employee_documents'
      AND policyname = 'employee_documents_self_insert'
  ) THEN
    CREATE POLICY "employee_documents_self_insert"
      ON public.employee_documents
      FOR INSERT
      TO authenticated
      WITH CHECK (
        employee_id = private_sec.current_employee_id()
        AND (company_id IS NULL OR public.can_access_core_company(company_id))
      );
  END IF;
END $$;

-- 7. Update can_access_storage_object to allow employees to view/download their own uploaded qualification/certificate/document files
CREATE OR REPLACE FUNCTION public.can_access_storage_object(p_bucket_id text, p_object_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_current_emp_id uuid;
  v_is_hr boolean;
  v_is_finance boolean;
  v_is_recruiter boolean;
  v_file public.file_objects%ROWTYPE;
  v_comp_doc public.company_documents%ROWTYPE;
  v_emp_doc public.employee_documents%ROWTYPE;
  v_expense_claim public.expense_claims%ROWTYPE;
  v_candidate public.candidates%ROWTYPE;
  v_job_offer public.job_offers%ROWTYPE;
  v_emp_dept_id uuid;
  v_emp_sub_id uuid;
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN true;
  END IF;

  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  v_current_emp_id := public.current_employee_id();
  v_is_hr := public.current_user_has_any_role(ARRAY['super_admin', 'org_admin', 'hr_manager']);
  v_is_finance := public.current_user_has_any_role(ARRAY['super_admin', 'org_admin', 'hr_manager', 'finance_officer', 'auditor']);
  v_is_recruiter := public.current_user_has_any_role(ARRAY['super_admin', 'org_admin', 'hr_manager', 'recruiter']);

  SELECT * INTO v_file
  FROM public.file_objects
  WHERE bucket_id = p_bucket_id AND object_path = p_object_name
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_file.status IN ('deleted', 'quarantined', 'orphaned', 'cleanup_failed') THEN
    RETURN false;
  END IF;

  IF v_file.status = 'archived' AND NOT v_is_hr THEN
    RETURN false;
  END IF;

  IF p_bucket_id = 'company-documents' THEN
    SELECT * INTO v_comp_doc
    FROM public.company_documents
    WHERE file_id = v_file.id OR id::text = v_file.entity_id
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN false;
    END IF;

    IF v_comp_doc.status IN ('archived', 'inactive') THEN
      RETURN v_is_hr;
    END IF;

    IF v_is_hr THEN
      RETURN true;
    END IF;

    IF v_comp_doc.visibility_scope = 'all' THEN
      RETURN true;
    ELSIF v_comp_doc.visibility_scope = 'department' THEN
      IF v_current_emp_id IS NOT NULL THEN
        SELECT department_id INTO v_emp_dept_id FROM public.employees WHERE id = v_current_emp_id;
        RETURN (v_emp_dept_id IS NOT NULL AND v_comp_doc.department_id = v_emp_dept_id);
      END IF;
      RETURN false;
    ELSIF v_comp_doc.visibility_scope = 'subsidiary' THEN
      IF v_current_emp_id IS NOT NULL THEN
        SELECT subsidiary_id INTO v_emp_sub_id FROM public.employees WHERE id = v_current_emp_id;
        RETURN (v_emp_sub_id IS NOT NULL AND v_comp_doc.subsidiary_id = v_emp_sub_id);
      END IF;
      RETURN false;
    ELSIF v_comp_doc.visibility_scope IN ('hr_only', 'confidential', 'restricted') THEN
      RETURN false;
    END IF;

    RETURN false;

  ELSIF p_bucket_id = 'employee-documents' THEN
    IF v_is_hr THEN
      RETURN true;
    END IF;

    SELECT * INTO v_emp_doc
    FROM public.employee_documents
    WHERE file_id = v_file.id OR id::text = v_file.entity_id
    LIMIT 1;

    IF FOUND THEN
      IF (v_file.employee_id = v_current_emp_id OR v_emp_doc.employee_id = v_current_emp_id) THEN
        IF v_emp_doc.status IN ('archived', 'inactive') THEN
          RETURN false;
        END IF;

        IF v_emp_doc.visibility IN ('hr_only', 'restricted')
           OR v_emp_doc.confidentiality IN ('strictly_confidential')
        THEN
          RETURN false;
        END IF;

        RETURN true;
      END IF;
      RETURN false;
    END IF;

    -- Self-uploaded qualification, certification, contract, or personal document attachments
    IF v_current_emp_id IS NOT NULL
       AND v_file.employee_id = v_current_emp_id
       AND v_file.entity_type IN ('employee_document', 'employee_qualification', 'employee_certification', 'employee_contract')
    THEN
      RETURN true;
    END IF;

    RETURN false;

  ELSIF p_bucket_id = 'expense-receipts' THEN
    SELECT * INTO v_expense_claim
    FROM public.expense_claims
    WHERE receipt_file_id = v_file.id OR id::text = v_file.entity_id
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN false;
    END IF;

    IF v_is_finance THEN
      RETURN true;
    END IF;

    IF (v_expense_claim.employee_id = v_current_emp_id OR v_file.employee_id = v_current_emp_id) THEN
      RETURN true;
    END IF;

    RETURN false;

  ELSIF p_bucket_id = 'candidate-cvs' THEN
    SELECT * INTO v_candidate
    FROM public.candidates
    WHERE cv_file_id = v_file.id OR id::text = v_file.entity_id
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN false;
    END IF;

    RETURN v_is_recruiter;

  ELSIF p_bucket_id = 'job-offers' THEN
    SELECT * INTO v_job_offer
    FROM public.job_offers
    WHERE offer_file_id = v_file.id OR id::text = v_file.entity_id
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN false;
    END IF;

    RETURN v_is_recruiter;
  END IF;

  RETURN false;
END;
$function$;

-- 8. Seed 3 Al-Andalus Schools standard work schedules / shifts & link all 40 branches
INSERT INTO public.shifts (
  company_id,
  code,
  name_ar,
  name_en,
  color,
  type,
  start_time,
  end_time,
  grace_minutes_arrival,
  grace_minutes_departure,
  break_minutes,
  break_type,
  auto_deduct_breaks,
  overtime_eligible,
  allow_single_punch,
  is_overnight,
  work_days,
  rest_days,
  status
)
SELECT
  c.id,
  v.code,
  v.name_ar,
  v.name_en,
  v.color,
  v.type,
  v.start_time::time,
  v.end_time::time,
  v.grace_arr,
  v.grace_dep,
  v.break_mins,
  'unpaid',
  false,
  true,
  false,
  false,
  ARRAY[0,1,2,3,4],
  ARRAY[5,6],
  'active'
FROM public.companies c
CROSS JOIN (
  VALUES
    ('AND-SH-EDU', 'الدوام المدرسي الصباحي (الكادر التعليمي)', 'Morning School Shift (Academic)', '#0284c7', 'fixed', '07:00:00', '14:30:00', 15, 10, 30),
    ('AND-SH-ADM', 'الدوام الإداري الرسمي (الإدارة العامة)', 'Administrative Office Shift', '#10b981', 'fixed', '08:00:00', '16:00:00', 15, 15, 45),
    ('AND-SH-OPS', 'الوردية المسائية (الأنشطة والخدمات المساندة)', 'Evening Operations Shift', '#8b5cf6', 'fixed', '14:00:00', '22:00:00', 15, 10, 30)
) AS v(code, name_ar, name_en, color, type, start_time, end_time, grace_arr, grace_dep, break_mins)
WHERE c.id = '11111111-1111-4111-8111-111111111101'::uuid
ON CONFLICT (code) DO NOTHING;

-- Link Headquarters (AND-BR-01) to Administrative Shift and Academic Branches (AND-BR-02..40) to Morning School Shift
UPDATE public.work_locations wl
SET default_shift_id = (
  SELECT s.id
  FROM public.shifts s
  WHERE s.company_id = wl.company_id
    AND s.code = CASE WHEN wl.code = 'AND-BR-01' THEN 'AND-SH-ADM' ELSE 'AND-SH-EDU' END
  LIMIT 1
)
WHERE wl.company_id = '11111111-1111-4111-8111-111111111101'::uuid
  AND wl.default_shift_id IS NULL;
