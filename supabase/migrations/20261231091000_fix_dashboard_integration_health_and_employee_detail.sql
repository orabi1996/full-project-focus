-- Fix get_dashboard_integration_health (biometric_devices.company_id) and get_employee_detail (unassigned RECORD v_mgr)
ALTER TABLE public.biometric_devices
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id);

CREATE OR REPLACE FUNCTION public.get_dashboard_integration_health()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$;

GRANT EXECUTE ON FUNCTION public.get_dashboard_integration_health() TO authenticated, service_role;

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

GRANT EXECUTE ON FUNCTION public.get_employee_detail(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
