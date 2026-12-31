-- ============================================================================
-- Migration: 20261231151000_andalus_attendance_policy_hierarchy_and_multistep_workflows.sql
-- Purpose:
--   1. Wire complete reporting hierarchy (manager_id + manager_employee_id +
--      departments.manager_employee_id) across all 500 Al-Andalus employees.
--   2. Seed active Saudi Labor Law `attendance_policies` row for Al-Andalus.
--   3. Normalize all 5 `approval_chains.steps` JSONB arrays so both `order` /
--      `approverRole` and `sequence` / `resolverType` exist on every step.
--   4. Fix `materialize_step_approver` (use `departments.manager_employee_id`,
--      `COALESCE(manager_employee_id, manager_id)`, `user_roles` fallback for
--      `finance_manager`, and exclude self-approval).
--   5. Upgrade `submit_workflow_request` to materialize full multi-step chains
--      from `public.approval_chains` for loans, expenses, attendance corrections,
--      and overtime requests.
-- ============================================================================

DO $$
DECLARE
  v_company_id  uuid := '11111111-1111-4111-8111-111111111101';
  v_ceo_id      uuid; -- AND-1001 Khaled Al-Muhairi
  v_hr_mgr_id   uuid; -- AND-1002 Sara Al-Otaibi
  v_fin_mgr_id  uuid; -- AND-1003 Noura Al-Tamimi
  v_line_mgr_id uuid; -- AND-1004 Faisal bin Salman
  v_ess_emp_id  uuid; -- AND-1005 Mohammed Al-Ghamdi
  v_owner_id    uuid; -- AND-0001 Ashraf Oraby
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.companies WHERE id = v_company_id) THEN
    RETURN;
  END IF;

  SELECT id INTO v_owner_id    FROM public.employees WHERE company_id = v_company_id AND employee_no = 'AND-0001' LIMIT 1;
  SELECT id INTO v_ceo_id      FROM public.employees WHERE company_id = v_company_id AND employee_no = 'AND-1001' LIMIT 1;
  SELECT id INTO v_hr_mgr_id   FROM public.employees WHERE company_id = v_company_id AND employee_no = 'AND-1002' LIMIT 1;
  SELECT id INTO v_fin_mgr_id  FROM public.employees WHERE company_id = v_company_id AND employee_no = 'AND-1003' LIMIT 1;
  SELECT id INTO v_line_mgr_id FROM public.employees WHERE company_id = v_company_id AND employee_no = 'AND-1004' LIMIT 1;
  SELECT id INTO v_ess_emp_id  FROM public.employees WHERE company_id = v_company_id AND employee_no = 'AND-1005' LIMIT 1;

  -- 1. Assign department heads on departments.manager_employee_id
  UPDATE public.departments SET manager_employee_id = v_ceo_id,      updated_at = now() WHERE company_id = v_company_id AND code = 'EXEC' AND v_ceo_id IS NOT NULL;
  UPDATE public.departments SET manager_employee_id = v_hr_mgr_id,   updated_at = now() WHERE company_id = v_company_id AND code = 'HR'   AND v_hr_mgr_id IS NOT NULL;
  UPDATE public.departments SET manager_employee_id = v_fin_mgr_id,  updated_at = now() WHERE company_id = v_company_id AND code = 'FIN'  AND v_fin_mgr_id IS NOT NULL;
  UPDATE public.departments SET manager_employee_id = v_line_mgr_id, updated_at = now() WHERE company_id = v_company_id AND code IN ('IT', 'ACAD', 'OPS', 'QUAL', 'STUD') AND v_line_mgr_id IS NOT NULL;

  -- 2. Wire persona hierarchy cleanly (both manager_id and manager_employee_id)
  IF v_ceo_id IS NOT NULL THEN
    UPDATE public.employees
    SET manager_id = v_ceo_id, manager_employee_id = v_ceo_id, updated_at = now()
    WHERE id IN (v_hr_mgr_id, v_fin_mgr_id, v_line_mgr_id)
      AND id IS NOT NULL;
  END IF;

  IF v_line_mgr_id IS NOT NULL AND v_ess_emp_id IS NOT NULL THEN
    UPDATE public.employees
    SET manager_id = v_line_mgr_id, manager_employee_id = v_line_mgr_id, updated_at = now()
    WHERE id = v_ess_emp_id;
  END IF;

  -- Wire all remaining employees to their department head (never self-referencing)
  UPDATE public.employees e
  SET manager_id = d.manager_employee_id,
      manager_employee_id = d.manager_employee_id,
      updated_at = now()
  FROM public.departments d
  WHERE e.company_id = v_company_id
    AND e.department_id = d.id
    AND d.manager_employee_id IS NOT NULL
    AND e.id <> d.manager_employee_id
    AND e.id NOT IN (COALESCE(v_owner_id, gen_random_uuid()), COALESCE(v_ceo_id, gen_random_uuid()))
    AND (e.manager_id IS NULL OR e.manager_employee_id IS NULL);

  -- Mirror any existing manager_id -> manager_employee_id
  UPDATE public.employees
  SET manager_employee_id = manager_id
  WHERE company_id = v_company_id
    AND manager_id IS NOT NULL
    AND manager_employee_id IS NULL;

  -- 3. Seed active Saudi Labor Law Attendance Policy for Al-Andalus Schools
  INSERT INTO public.attendance_policies (
    company_id, name_ar, version, effective_from, effective_to, status, jurisdiction,
    grace_period_in_minutes, grace_period_out_minutes,
    overtime_regular_multiplier, overtime_holiday_multiplier,
    default_work_hours_per_day, ramadan_work_hours_per_day,
    max_work_hours_per_week, ramadan_max_work_hours_per_week,
    geofence_enforced, geofence_radius_meters,
    auto_deduct_breaks, break_duration_minutes, max_consecutive_hours_without_break,
    require_biometric_or_gps, allow_mobile_punch, overtime_pre_approval_required,
    max_gps_accuracy_meters, gps_accuracy_action, updated_at
  ) VALUES (
    v_company_id,
    'سياسة الحضور والانصراف المعتمدة — مدارس الأندلس (نظام العمل السعودي)',
    1, DATE '2026-01-01', NULL, 'active', 'SA',
    15, 10,
    1.5, 2.0,
    8, 6,
    48, 36,
    true, 200,
    false, 60, 5,
    true, true, true,
    150, 'flag', now()
  )
  ON CONFLICT (company_id, version) DO UPDATE SET
    name_ar = EXCLUDED.name_ar,
    status = 'active',
    geofence_enforced = EXCLUDED.geofence_enforced,
    geofence_radius_meters = EXCLUDED.geofence_radius_meters,
    allow_mobile_punch = EXCLUDED.allow_mobile_punch,
    max_gps_accuracy_meters = EXCLUDED.max_gps_accuracy_meters,
    gps_accuracy_action = EXCLUDED.gps_accuracy_action,
    updated_at = now();

  -- 4. Normalize all 5 approval_chains.steps so both (order, approverRole) AND
  --    (sequence, resolverType) exist on every step
  UPDATE public.approval_chains
  SET steps = jsonb_build_array(
    jsonb_build_object('order', 1, 'sequence', 1, 'approverRole', 'line_manager', 'resolverType', 'direct_manager', 'stepNameAr', 'اعتماد المدير المباشر', 'stepNameEn', 'Direct Manager Approval'),
    jsonb_build_object('order', 2, 'sequence', 2, 'approverRole', 'hr_manager',   'resolverType', 'hr_manager',     'stepNameAr', 'اعتماد الموارد البشرية', 'stepNameEn', 'HR Manager Approval')
  ), updated_at = now()
  WHERE company_id = v_company_id AND request_type = 'leave';

  UPDATE public.approval_chains
  SET steps = jsonb_build_array(
    jsonb_build_object('order', 1, 'sequence', 1, 'approverRole', 'line_manager',    'resolverType', 'direct_manager',  'stepNameAr', 'موافقة المدير المباشر', 'stepNameEn', 'Direct Manager'),
    jsonb_build_object('order', 2, 'sequence', 2, 'approverRole', 'finance_officer', 'resolverType', 'finance_manager', 'stepNameAr', 'التدقيق والاعتماد المالي', 'stepNameEn', 'Finance Review & Approval')
  ), updated_at = now()
  WHERE company_id = v_company_id AND request_type = 'expense_claim';

  UPDATE public.approval_chains
  SET steps = jsonb_build_array(
    jsonb_build_object('order', 1, 'sequence', 1, 'approverRole', 'line_manager', 'resolverType', 'direct_manager', 'stepNameAr', 'تأكيد المدير المباشر', 'stepNameEn', 'Direct Manager Verification'),
    jsonb_build_object('order', 2, 'sequence', 2, 'approverRole', 'hr_manager',   'resolverType', 'hr_manager',     'stepNameAr', 'اعتماد شؤون الموظفين', 'stepNameEn', 'HR Approval')
  ), updated_at = now()
  WHERE company_id = v_company_id AND request_type = 'attendance_correction';

  UPDATE public.approval_chains
  SET steps = jsonb_build_array(
    jsonb_build_object('order', 1, 'sequence', 1, 'approverRole', 'line_manager',    'resolverType', 'direct_manager',  'stepNameAr', 'موافقة المدير المباشر', 'stepNameEn', 'Direct Manager'),
    jsonb_build_object('order', 2, 'sequence', 2, 'approverRole', 'hr_manager',      'resolverType', 'hr_manager',      'stepNameAr', 'مراجعة الموارد البشرية', 'stepNameEn', 'HR Review'),
    jsonb_build_object('order', 3, 'sequence', 3, 'approverRole', 'finance_officer', 'resolverType', 'finance_manager', 'stepNameAr', 'الاعتماد المالي للترحيل', 'stepNameEn', 'Finance Payroll Approval')
  ), updated_at = now()
  WHERE company_id = v_company_id AND request_type = 'overtime';

  UPDATE public.approval_chains
  SET steps = jsonb_build_array(
    jsonb_build_object('order', 1, 'sequence', 1, 'approverRole', 'finance_officer', 'resolverType', 'finance_manager', 'stepNameAr', 'الاعتماد المالي وفحص م93', 'stepNameEn', 'Financial Approval'),
    jsonb_build_object('order', 2, 'sequence', 2, 'approverRole', 'hr_manager',      'resolverType', 'hr_manager',      'stepNameAr', 'جدولة الأقساط ومراجعة الاستحقاق', 'stepNameEn', 'Installment Scheduling'),
    jsonb_build_object('order', 3, 'sequence', 3, 'approverRole', 'finance_officer', 'resolverType', 'finance_manager', 'stepNameAr', 'الصرف والترحيل للحسابات', 'stepNameEn', 'Disbursement & GL Posting')
  ), updated_at = now()
  WHERE company_id = v_company_id AND request_type = 'loan_advance';
END;
$$;

-- 5. Fix materialize_step_approver:
--    - Use COALESCE(manager_employee_id, manager_id)
--    - Use departments.manager_employee_id (fixes nonexistent manager_id bug)
--    - Add user_roles fallback for finance_manager / finance_officer / payroll_officer
--    - Avoid assigning the requester as their own approver
CREATE OR REPLACE FUNCTION public.materialize_step_approver(
  p_company_id uuid,
  p_requester_employee_id uuid,
  p_resolver_type text,
  p_resolver_value text
)
RETURNS TABLE(out_user_id uuid, out_employee_id uuid, out_role_label text)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_req_emp record;
  v_mgr_id uuid;
  v_mgr_emp record;
  v_target_emp record;
  v_role_user record;
  v_resolver text := lower(COALESCE(p_resolver_type, 'hr_manager'));
BEGIN
  SELECT id, user_id, COALESCE(manager_employee_id, manager_id) AS eff_manager_id, department_id
  INTO v_req_emp
  FROM public.employees
  WHERE id = p_requester_employee_id;

  IF v_resolver IN ('direct_manager', 'line_manager') THEN
    IF v_req_emp.eff_manager_id IS NOT NULL AND v_req_emp.eff_manager_id <> p_requester_employee_id THEN
      SELECT id, user_id INTO v_mgr_emp
      FROM public.employees
      WHERE id = v_req_emp.eff_manager_id AND status::text <> 'terminated';

      IF v_mgr_emp.id IS NOT NULL THEN
        out_employee_id := v_mgr_emp.id;
        out_user_id := v_mgr_emp.user_id;
        out_role_label := 'المدير المباشر';
        RETURN NEXT;
        RETURN;
      END IF;
    END IF;
    v_resolver := 'hr_manager';
  END IF;

  IF v_resolver = 'department_head' THEN
    IF v_req_emp.department_id IS NOT NULL THEN
      SELECT manager_employee_id INTO v_mgr_id
      FROM public.departments
      WHERE id = v_req_emp.department_id;

      IF v_mgr_id IS NOT NULL AND v_mgr_id <> p_requester_employee_id THEN
        SELECT id, user_id INTO v_target_emp
        FROM public.employees
        WHERE id = v_mgr_id AND status::text <> 'terminated';

        IF v_target_emp.id IS NOT NULL THEN
          out_employee_id := v_target_emp.id;
          out_user_id := v_target_emp.user_id;
          out_role_label := 'مدير الإدارة';
          RETURN NEXT;
          RETURN;
        END IF;
      END IF;
    END IF;
    v_resolver := 'hr_manager';
  END IF;

  IF v_resolver IN ('specific_employee', 'specific_user') THEN
    SELECT id, user_id INTO v_target_emp
    FROM public.employees
    WHERE (id::text = p_resolver_value OR user_id::text = p_resolver_value)
      AND company_id = p_company_id
      AND id <> p_requester_employee_id
      AND status::text <> 'terminated'
    LIMIT 1;

    IF v_target_emp.id IS NOT NULL THEN
      out_employee_id := v_target_emp.id;
      out_user_id := v_target_emp.user_id;
      out_role_label := 'معتمد مخصص';
      RETURN NEXT;
      RETURN;
    END IF;
    v_resolver := 'hr_manager';
  END IF;

  IF v_resolver IN ('finance_manager', 'finance_officer', 'payroll_officer') THEN
    SELECT e.id AS emp_id, ur.user_id AS u_id INTO v_role_user
    FROM public.user_roles ur
    JOIN public.employees e ON e.user_id = ur.user_id AND e.company_id = p_company_id
    WHERE ur.role::text IN ('finance_officer', 'payroll_officer', 'super_admin', 'org_admin')
      AND e.id <> p_requester_employee_id
      AND e.status::text <> 'terminated'
    ORDER BY
      CASE ur.role::text
        WHEN 'finance_officer' THEN 1
        WHEN 'payroll_officer' THEN 2
        WHEN 'org_admin' THEN 3
        ELSE 4
      END
    LIMIT 1;

    IF v_role_user.emp_id IS NOT NULL THEN
      out_employee_id := v_role_user.emp_id;
      out_user_id := v_role_user.u_id;
      out_role_label := 'الإدارة المالية';
      RETURN NEXT;
      RETURN;
    END IF;
    v_resolver := 'hr_manager';
  END IF;

  IF v_resolver IN ('hr_manager', 'hr', 'role') THEN
    SELECT e.id AS emp_id, ur.user_id AS u_id INTO v_role_user
    FROM public.user_roles ur
    JOIN public.employees e ON e.user_id = ur.user_id AND e.company_id = p_company_id
    WHERE ur.role::text IN ('hr_manager', 'org_admin', 'super_admin')
      AND e.id <> p_requester_employee_id
      AND e.status::text <> 'terminated'
    ORDER BY
      CASE ur.role::text
        WHEN 'hr_manager' THEN 1
        WHEN 'org_admin' THEN 2
        ELSE 3
      END
    LIMIT 1;

    out_employee_id := v_role_user.emp_id;
    out_user_id := v_role_user.u_id;
    out_role_label := 'مدير الموارد البشرية';
    RETURN NEXT;
    RETURN;
  END IF;

  out_user_id := NULL;
  out_employee_id := NULL;
  out_role_label := COALESCE(p_resolver_value, p_resolver_type);
  RETURN NEXT;
END;
$$;

-- 6. Upgrade submit_workflow_request to materialize full multi-step approval_chains
CREATE OR REPLACE FUNCTION public.submit_workflow_request(
  p_request_type text,
  p_payload jsonb,
  p_on_behalf_of_employee_id uuid DEFAULT NULL::uuid,
  p_idempotency_key text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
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
  v_chain public.approval_chains%ROWTYPE;
  v_steps jsonb;
  v_step_idx integer;
  v_step_item jsonb;
  v_step_order integer;
  v_step_resolver text;
  v_step_role text;
  v_step_mat record;
  v_first_role text := 'hr_manager';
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

  -- Resolve active company approval chain for p_request_type (department -> all_employees -> default)
  SELECT * INTO v_chain
  FROM public.approval_chains
  WHERE company_id = v_emp.company_id
    AND request_type IN (COALESCE(p_request_type, ''), v_req_type_val)
    AND status = 'active'
    AND scope_type = 'department'
    AND v_emp.department_id IS NOT NULL
    AND scope_values @> to_jsonb(v_emp.department_id::text)
  ORDER BY created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT * INTO v_chain
    FROM public.approval_chains
    WHERE company_id = v_emp.company_id
      AND request_type IN (COALESCE(p_request_type, ''), v_req_type_val)
      AND status = 'active'
    ORDER BY is_default DESC, created_at ASC
    LIMIT 1;
  END IF;

  IF v_chain.id IS NOT NULL AND v_chain.steps IS NOT NULL AND jsonb_array_length(v_chain.steps) > 0 THEN
    v_steps := v_chain.steps;
    v_total_steps := jsonb_array_length(v_steps);
    v_first_role := COALESCE(
      v_steps->0->>'approverRole',
      v_steps->0->>'role',
      CASE v_steps->0->>'resolverType'
        WHEN 'direct_manager' THEN 'line_manager'
        WHEN 'finance_manager' THEN 'finance_officer'
        ELSE COALESCE(v_steps->0->>'resolverType', 'hr_manager')
      END
    );
  ELSE
    v_steps := NULL;
    v_total_steps := 1;
    IF COALESCE(v_emp.manager_employee_id, v_emp.manager_id) IS NOT NULL THEN
      v_first_role := 'line_manager';
    ELSE
      v_first_role := 'hr_manager';
    END IF;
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
    COALESCE(p_payload, '{}'::jsonb) || jsonb_build_object(
      'request_type', p_request_type,
      'approval_chain_id', v_chain.id
    ),
    1,
    v_total_steps,
    v_first_role,
    1,
    NULLIF(btrim(COALESCE(p_idempotency_key, '')), ''),
    v_due_at,
    v_uid
  )
  RETURNING id INTO v_req_id;

  IF v_steps IS NOT NULL THEN
    FOR v_step_idx IN 0..(v_total_steps - 1) LOOP
      v_step_item := v_steps->v_step_idx;
      v_step_order := COALESCE((v_step_item->>'order')::int, (v_step_item->>'sequence')::int, v_step_idx + 1);
      v_step_resolver := COALESCE(v_step_item->>'resolverType', v_step_item->>'approverRole', 'hr_manager');
      v_step_role := COALESCE(
        v_step_item->>'approverRole',
        v_step_item->>'role',
        CASE v_step_resolver
          WHEN 'direct_manager' THEN 'line_manager'
          WHEN 'finance_manager' THEN 'finance_officer'
          ELSE v_step_resolver
        END
      );

      SELECT out_user_id, out_employee_id, out_role_label
      INTO v_step_mat
      FROM public.materialize_step_approver(
        v_emp.company_id,
        v_emp.id,
        v_step_resolver,
        COALESCE(v_step_item->>'resolverValue', v_step_item->>'approverEmployeeId', '')
      )
      LIMIT 1;

      INSERT INTO public.approval_steps (
        request_id, step_order, approver_role, approver_user_id, approver_employee_id,
        resolver_type, status, due_at
      ) VALUES (
        v_req_id,
        v_step_order,
        v_step_role,
        v_step_mat.out_user_id,
        v_step_mat.out_employee_id,
        v_step_resolver,
        CASE WHEN v_step_idx = 0 THEN 'pending' ELSE 'waiting' END,
        CASE WHEN v_step_idx = 0 THEN v_due_at ELSE NULL END
      );
    END LOOP;
  ELSE
    v_approver_emp_id := COALESCE(v_emp.manager_employee_id, v_emp.manager_id);
    IF v_approver_emp_id IS NOT NULL THEN
      SELECT user_id INTO v_approver_uid FROM public.employees WHERE id = v_approver_emp_id;
      v_approver_role := 'line_manager';
    END IF;

    INSERT INTO public.approval_steps (
      request_id, step_order, approver_role, approver_user_id, approver_employee_id,
      resolver_type, status, due_at
    ) VALUES (
      v_req_id, 1, v_approver_role, v_approver_uid, v_approver_emp_id,
      CASE WHEN v_approver_emp_id IS NOT NULL THEN 'direct_manager' ELSE 'role' END,
      'pending', v_due_at
    );
  END IF;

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
