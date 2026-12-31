-- ============================================================================
-- Migration: 20261231155000_prefer_exact_approval_chain_match.sql
-- Purpose:
--   Ensure submit_workflow_request prefers exact p_request_type match over
--   enum fallback (v_req_type_val) so 'overtime' (3 steps) always resolves its
--   dedicated 3-step chain rather than falling back to an earlier-created chain.
-- ============================================================================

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
    IF NOT v_is_service AND NOT (
      v_emp.user_id = v_uid
      OR private_sec.hr_can_access_company(v_emp.company_id)
      OR (COALESCE(p_request_type, '') = 'loan_advance' AND private_sec.can_manage_payroll_ops(v_emp.company_id))
    ) THEN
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

  SELECT * INTO v_chain
  FROM public.approval_chains
  WHERE company_id = v_emp.company_id
    AND request_type IN (COALESCE(p_request_type, ''), v_req_type_val)
    AND status = 'active'
    AND scope_type = 'department'
    AND v_emp.department_id IS NOT NULL
    AND scope_values @> to_jsonb(v_emp.department_id::text)
  ORDER BY (request_type = COALESCE(p_request_type, '')) DESC, created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT * INTO v_chain
    FROM public.approval_chains
    WHERE company_id = v_emp.company_id
      AND request_type IN (COALESCE(p_request_type, ''), v_req_type_val)
      AND status = 'active'
    ORDER BY (request_type = COALESCE(p_request_type, '')) DESC, is_default DESC, created_at ASC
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
    payload, approval_chain_id, current_step_index, total_steps, current_approver_role,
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
    v_chain.id,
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
