-- Fix hosted Supabase Auth signup trigger (`supabase_auth_admin`) and avoid invalid enum literal `finance_manager`
CREATE OR REPLACE FUNCTION public.enforce_user_roles_protection()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_is_super_admin boolean := false;
BEGIN
  IF (COALESCE(auth.jwt() ->> 'role', '') = 'service_role') THEN
    RETURN COALESCE(NEW, OLD);
  ELSIF (auth.jwt() IS NULL OR auth.jwt() = '{}'::jsonb)
        AND session_user IN ('postgres', 'service_role', 'supabase_auth_admin')
        AND COALESCE(current_setting('role', true), 'none') NOT IN ('authenticated', 'anon') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول للتعامل مع أدوار المستخدمين';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'super_admin'
  ) INTO v_is_super_admin;

  IF NOT v_is_super_admin THEN
    RAISE EXCEPTION 'غير مصرح: فقط المسؤول العام (super_admin) يملك صلاحية منح أو تعديل أدوار المستخدمين';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_employee_field_protection()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_is_system boolean := false;
  v_can_manage_finance boolean := false;
  v_can_manage_org boolean := false;
BEGIN
  IF (COALESCE(auth.jwt() ->> 'role', '') = 'service_role') THEN
    v_is_system := true;
  ELSIF (auth.jwt() IS NULL OR auth.jwt() = '{}'::jsonb)
        AND session_user IN ('postgres', 'service_role', 'supabase_auth_admin')
        AND COALESCE(current_setting('role', true), 'none') NOT IN ('authenticated', 'anon') THEN
    v_is_system := true;
  END IF;

  IF v_is_system THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول لتعديل بيانات الموظف';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role::text IN ('super_admin', 'finance_officer', 'payroll_officer', 'hr_manager', 'org_admin')
  ) INTO v_can_manage_finance;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role::text IN ('super_admin', 'hr_manager', 'org_admin')
  ) INTO v_can_manage_org;

  IF (NEW.basic_salary IS DISTINCT FROM OLD.basic_salary OR
      NEW.total_salary IS DISTINCT FROM OLD.total_salary OR
      NEW.bank_name IS DISTINCT FROM OLD.bank_name OR
      NEW.iban IS DISTINCT FROM OLD.iban) THEN
    IF NOT v_can_manage_finance THEN
      RAISE EXCEPTION 'غير مصرح لك بتعديل البيانات المالية أو البنكية أو الراتب للموظف دون صلاحية الإدارة المالية المعتمدة';
    END IF;
  END IF;

  IF (NEW.company_id IS DISTINCT FROM OLD.company_id OR
      NEW.user_id IS DISTINCT FROM OLD.user_id OR
      NEW.status IS DISTINCT FROM OLD.status OR
      NEW.job_title IS DISTINCT FROM OLD.job_title OR
      NEW.department_id IS DISTINCT FROM OLD.department_id) THEN
    IF NOT v_can_manage_org THEN
      RAISE EXCEPTION 'غير مصرح لك بتعديل الشركة أو الهيكل التنظيمي أو الحالة الوظيفية للموظف دون صلاحية الموارد البشرية';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Break circular RLS recursion between public.requests and public.approval_steps
CREATE OR REPLACE FUNCTION private_sec.can_view_request_via_approval(p_request_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.approval_steps s
    WHERE s.request_id = p_request_id
      AND (
        s.approver_user_id = auth.uid()
        OR s.approver_employee_id = private_sec.current_employee_id()
        OR EXISTS (
          SELECT 1
          FROM public.delegation_rules d
          WHERE d.delegator_id = s.approver_employee_id
            AND d.delegate_id = private_sec.current_employee_id()
            AND d.status = 'active'
            AND d.start_date <= CURRENT_DATE
            AND d.end_date >= CURRENT_DATE
        )
      )
  );
$function$;

GRANT EXECUTE ON FUNCTION private_sec.can_view_request_via_approval(uuid) TO authenticated, service_role;

ALTER POLICY "requests_select_authorized" ON public.requests
  USING (
    employee_id = private_sec.current_employee_id()
    OR created_by = auth.uid()
    OR (company_id = current_company_id() AND is_hr(auth.uid()))
    OR private_sec.can_view_request_via_approval(id)
  );

NOTIFY pgrst, 'reload schema';

-- Fix resolve_my_employee_id() referencing non-existent employees.custom_fields instead of metadata
CREATE OR REPLACE FUNCTION public.resolve_my_employee_id()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_emp_id uuid;
  v_comp_id uuid := public.current_company_id();
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT id INTO v_emp_id
  FROM public.employees
  WHERE (user_id = auth.uid() OR metadata->>'userId' = auth.uid()::text)
    AND (company_id = v_comp_id OR v_comp_id IS NULL)
  LIMIT 1;

  IF v_emp_id IS NULL THEN
    SELECT e.id INTO v_emp_id
    FROM public.employees e
    JOIN auth.users u ON lower(u.email) = lower(e.email)
    WHERE u.id = auth.uid()
      AND (e.company_id = v_comp_id OR v_comp_id IS NULL)
    LIMIT 1;
  END IF;

  RETURN v_emp_id;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.resolve_my_employee_id() TO authenticated, service_role;

-- Allow line managers to read their own direct reports within their company
ALTER POLICY "employees_self_or_hr_read" ON public.employees
  USING (
    (user_id = auth.uid())
    OR private_sec.current_user_is_hr()
    OR (
      manager_id = private_sec.current_employee_id()
      AND public.can_access_core_company(company_id)
    )
  );
