-- ============================================================================
-- Migration: 20261231154500_fix_approval_decisions_triggers_and_loan_chain.sql
-- Purpose:
--   1. Fix trg_sync_expense_workflow (sync_expense_workflow_status) crash:
--      public.requests has column `type` (not `request_type`); add clean loan
--      status synchronization when loan_advance workflow requests transition.
--   2. Fix decide_leave_request:
--      - Accept 'pending_approval' & 'submitted' statuses (created by submit_leave_request)
--      - Resolve COALESCE(e.manager_employee_id, e.manager_id)
--      - Enforce strict self-approval guard (42501) and step-role authorization
--      - Map 'withdrawn' safely via resolve_request_status_text ('cancelled')
--   3. Fix submit_workflow_request:
--      - Permit self-submission when p_on_behalf_of_employee_id matches caller's
--        own employee row (fixes submit_expense_claim_atomic workflow linking)
--      - Persist approval_chain_id directly on public.requests
--   4. Upgrade submit_loan_request_atomic to route through submit_workflow_request
--      so every loan materializes the full 3-step loan_advance approval chain.
-- ============================================================================

-- 1. Fix workflow status sync trigger function (expense_claims + loans)
CREATE OR REPLACE FUNCTION public.sync_expense_workflow_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_status_text text := NEW.status::text;
  v_req_type_text text := COALESCE(NEW.payload->>'request_type', NEW.type::text, '');
BEGIN
  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    RETURN NEW;
  END IF;

  -- Sync expense_claims when an expense workflow request changes status
  IF NEW.type::text = 'expense' OR v_req_type_text = 'expense_claim' THEN
    UPDATE public.expense_claims
    SET status = CASE v_status_text
          WHEN 'approved' THEN 'approved'
          WHEN 'rejected' THEN 'rejected'
          WHEN 'returned' THEN 'returned'
          WHEN 'cancelled' THEN 'cancelled'
          WHEN 'pending_approval' THEN 'pending_approval'
          WHEN 'pending' THEN 'pending_approval'
          ELSE status
        END,
        reimbursement_status = CASE
          WHEN v_status_text = 'approved' AND is_reimbursable THEN 'unreimbursed'
          ELSE reimbursement_status
        END,
        updated_at = now()
    WHERE workflow_request_id = NEW.id;

    INSERT INTO public.expense_audit_logs (
      company_id,
      claim_id,
      action,
      actor_id,
      notes
    )
    SELECT
      ec.company_id,
      ec.id,
      'workflow_decision_' || v_status_text,
      NEW.decided_by,
      'تحديث حالة المطالبة تلقائياً من محرك الموافقات: ' || v_status_text
    FROM public.expense_claims ec
    WHERE ec.workflow_request_id = NEW.id;
  END IF;

  -- Sync loans when a loan_advance workflow request changes status
  IF NEW.type::text = 'advance' OR v_req_type_text = 'loan_advance' THEN
    UPDATE public.loans
    SET status = CASE v_status_text
          WHEN 'approved' THEN 'approved'
          WHEN 'rejected' THEN 'rejected'
          WHEN 'returned' THEN 'returned'
          WHEN 'cancelled' THEN 'cancelled'
          WHEN 'pending_approval' THEN 'pending_approval'
          WHEN 'pending' THEN 'pending_approval'
          ELSE status
        END,
        updated_at = now()
    WHERE request_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Fix decide_leave_request (pending_approval acceptance, self-approval block,
--    step-role authorization, manager_employee_id resolution, safe withdraw enum)
CREATE OR REPLACE FUNCTION public.decide_leave_request(
  p_request_id uuid,
  p_decision text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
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
  v_is_direct_manager boolean := false;
  v_is_line_manager_role boolean := false;
  v_is_finance boolean := false;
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
  v_withdrawn_status text;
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

  SELECT e.company_id, COALESCE(e.manager_employee_id, e.manager_id)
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

  IF v_request.status::text IN ('withdrawn', 'cancelled') AND v_decision = 'withdrawn' THEN
    RETURN jsonb_build_object(
      'success', true,
      'status', v_request.status::text,
      'chargeable_days', v_chargeable_days,
      'message', 'تم سحب هذا الطلب مسبقاً.'
    );
  END IF;

  IF v_request.status::text NOT IN ('pending', 'pending_approval', 'submitted', 'returned') AND v_decision <> 'withdrawn' THEN
    RAISE EXCEPTION 'تمت معالجة هذا الطلب مسبقاً (الحالة الحالية: %).', v_request.status USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_current_step
  FROM public.approval_steps
  WHERE request_id = p_request_id
    AND step_order = COALESCE(v_request.current_step_index, 1)
  FOR UPDATE;
  v_has_step := FOUND;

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
    v_is_direct_manager := (v_caller_emp.id IS NOT NULL AND v_emp_manager_id IS NOT NULL AND v_caller_emp.id = v_emp_manager_id);
    v_is_line_manager_role := public.has_role(v_user_id, 'line_manager'::public.app_role);
    v_is_finance := public.has_role(v_user_id, 'finance_officer'::public.app_role)
      OR public.has_role(v_user_id, 'payroll_officer'::public.app_role);

    -- Strict self-approval prohibition (owners may only withdraw their own request)
    IF v_is_owner AND v_decision <> 'withdrawn' THEN
      RAISE EXCEPTION 'محاولة مرفوضة: لا يمكن لمقدم الطلب اعتماد أو معالجة طلبه بنفسه.' USING ERRCODE = '42501';
    END IF;

    IF v_caller_emp.id IS NOT NULL AND v_caller_emp.company_id = v_company_id THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.delegation_rules dr
        JOIN public.employees ed ON ed.id = dr.delegator_id
        WHERE dr.delegate_id = v_caller_emp.id
          AND (
            (v_emp_manager_id IS NOT NULL AND dr.delegator_id = v_emp_manager_id)
            OR (v_has_step AND v_current_step.approver_employee_id IS NOT NULL AND dr.delegator_id = v_current_step.approver_employee_id)
          )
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
      IF v_is_super THEN
        v_is_authorized := true;
      ELSIF public.can_access_core_company(v_company_id) THEN
        IF v_has_step THEN
          v_is_authorized :=
            (v_current_step.approver_user_id IS NOT NULL AND v_current_step.approver_user_id = v_user_id)
            OR (v_current_step.approver_employee_id IS NOT NULL AND v_caller_emp.id IS NOT NULL AND v_current_step.approver_employee_id = v_caller_emp.id)
            OR v_is_delegated
            OR v_is_hr
            OR (
              COALESCE(v_current_step.approver_role, '') IN ('line_manager', 'direct_manager', 'department_head')
              AND (v_is_direct_manager OR (v_emp_manager_id IS NULL AND v_is_line_manager_role))
            )
            OR (
              COALESCE(v_current_step.approver_role, '') IN ('finance_manager', 'finance_officer', 'payroll_officer')
              AND v_is_finance
            );
        ELSE
          v_is_authorized := v_is_hr
            OR v_is_direct_manager
            OR v_is_delegated
            OR (v_emp_manager_id IS NULL AND v_is_line_manager_role);
        END IF;
      END IF;
    END IF;

    IF NOT v_is_authorized THEN
      RAISE EXCEPTION 'غير مصرح لك باتخاذ قرار على طلب الإجازة في هذه المرحلة.' USING ERRCODE = '42501';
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
      WHEN v_is_direct_manager OR v_is_line_manager_role THEN 'line_manager'
      WHEN v_decision = 'withdrawn' AND v_is_owner THEN 'employee'
      ELSE COALESCE(v_current_step.approver_role, 'approver')
    END;
  END IF;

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
      SET status = 'pending',
          due_at = now() + interval '48 hours'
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
        'next_approver_role', v_next_approver_role,
        'chargeable_days', v_chargeable_days,
        'message', 'تمت الموافقة على الخطوة ونقل الطلب للخطوة التالية في مسار الاعتماد.'
      );
    ELSE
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
    v_withdrawn_status := private_sec.resolve_request_status_text('withdrawn');

    UPDATE public.requests
    SET status = v_withdrawn_status::public.request_status,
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
      'status', v_withdrawn_status,
      'chargeable_days', v_chargeable_days,
      'message', 'تم سحب طلب الإجازة وإلغاء حجز الرصيد بنجاح.'
    );
  END IF;
END;
$$;

-- 3. Fix submit_workflow_request: allow self-submission when p_on_behalf_of_employee_id
--    is caller's own employee row, allow payroll ops for loans, and store approval_chain_id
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

-- 4. Upgrade submit_loan_request_atomic to materialize the full 3-step loan approval chain
CREATE OR REPLACE FUNCTION public.submit_loan_request_atomic(
  p_loan_type text,
  p_amount numeric,
  p_installments integer,
  p_reason text,
  p_employee_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_service boolean := (auth.role() = 'service_role');
  v_target_emp_id uuid;
  v_emp public.employees%ROWTYPE;
  v_monthly_inst numeric(12,2);
  v_wf_res jsonb;
  v_request_id uuid;
  v_loan_id uuid;
  v_due_date date;
  v_rem numeric(12,2);
  v_i integer;
BEGIN
  IF NOT v_is_service AND v_uid IS NULL THEN
    RAISE EXCEPTION 'غير مصرح: يجب تسجيل الدخول أولاً' USING ERRCODE = '42501';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'مبلغ السلفة يجب أن يكون أكبر من صفر' USING ERRCODE = '22023';
  END IF;

  IF p_installments IS NULL OR p_installments < 1 OR p_installments > 60 THEN
    RAISE EXCEPTION 'عدد الأقساط يجب أن يكون بين 1 و 60 قسطاً' USING ERRCODE = '22023';
  END IF;

  IF p_employee_id IS NOT NULL THEN
    SELECT * INTO v_emp FROM public.employees WHERE id = p_employee_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'الموظف المحدد غير موجود' USING ERRCODE = 'P0002';
    END IF;
    IF NOT v_is_service AND NOT (
      v_emp.user_id = v_uid
      OR private_sec.hr_can_access_company(v_emp.company_id)
      OR private_sec.can_manage_payroll_ops(v_emp.company_id)
    ) THEN
      RAISE EXCEPTION 'غير مصرح لك بتقديم طلب سلفة نيابة عن موظف آخر' USING ERRCODE = '42501';
    END IF;
    v_target_emp_id := p_employee_id;
  ELSE
    v_target_emp_id := private_sec.resolve_my_employee_id();
    IF v_target_emp_id IS NULL THEN
      RAISE EXCEPTION 'لا يوجد ملف موظف مرتبط بحسابك الحالي لتقديم طلب السلفة' USING ERRCODE = 'P0002';
    END IF;
    SELECT * INTO v_emp FROM public.employees WHERE id = v_target_emp_id;
  END IF;

  IF v_emp.status::text = 'terminated' THEN
    RAISE EXCEPTION 'لا يمكن تقديم طلب سلفة لموظف منتهية خدمته' USING ERRCODE = '22023';
  END IF;

  v_monthly_inst := ROUND((p_amount / p_installments)::numeric, 2);

  -- Delegate request & multi-step approval chain creation to submit_workflow_request
  v_wf_res := public.submit_workflow_request(
    p_request_type := 'loan_advance',
    p_payload := jsonb_build_object(
      'request_type', 'loan_advance',
      'loanType', COALESCE(p_loan_type, 'personal_advance'),
      'amount', p_amount,
      'installmentsCount', p_installments,
      'monthlyInstallment', v_monthly_inst,
      'reason', COALESCE(NULLIF(btrim(p_reason), ''), 'طلب سلفة مالية')
    ),
    p_on_behalf_of_employee_id := v_target_emp_id,
    p_idempotency_key := NULL
  );

  v_request_id := (v_wf_res->>'request_id')::uuid;

  INSERT INTO public.loans (
    company_id, employee_id, request_id, loan_type,
    principal_amount, approved_amount, monthly_installment,
    total_installments, paid_installments, remaining_balance,
    status, reason, disbursement_status
  ) VALUES (
    v_emp.company_id,
    v_target_emp_id,
    v_request_id,
    COALESCE(p_loan_type, 'personal_advance'),
    p_amount,
    p_amount,
    v_monthly_inst,
    p_installments,
    0,
    p_amount,
    'pending_approval',
    COALESCE(p_reason, ''),
    'pending'
  )
  RETURNING id INTO v_loan_id;

  v_rem := p_amount;
  FOR v_i IN 1..p_installments LOOP
    v_due_date := (date_trunc('month', CURRENT_DATE) + (v_i || ' months')::interval)::date;
    v_rem := GREATEST(0, v_rem - v_monthly_inst);
    INSERT INTO public.loan_installments (
      loan_id, company_id, employee_id, installment_number,
      due_payroll_period, due_date, principal_amount, deducted_amount, remaining_balance, status
    ) VALUES (
      v_loan_id, v_emp.company_id, v_target_emp_id, v_i,
      to_char(v_due_date, 'YYYY-MM'), v_due_date,
      CASE WHEN v_i = p_installments THEN GREATEST(0, p_amount - (v_monthly_inst * (p_installments - 1))) ELSE v_monthly_inst END,
      0, v_rem, 'pending'
    );
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'loan_id', v_loan_id,
    'request_id', v_request_id,
    'reference', v_wf_res->>'reference',
    'total_steps', COALESCE((v_wf_res->>'total_steps')::int, 1),
    'monthly_installment', v_monthly_inst,
    'status', 'pending_approval'
  );
END;
$$;
