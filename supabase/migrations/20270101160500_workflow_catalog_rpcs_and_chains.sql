-- 1. Upgrade workflow paginated RPCs so canonical request_type stored in payload is returned & filterable cleanly
CREATE OR REPLACE FUNCTION public.get_my_workflow_requests_paginated(p_filters jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller_uid uuid;
  v_caller_emp_id uuid;
  v_page integer;
  v_page_size integer;
  v_offset integer;
  v_search text;
  v_type text;
  v_status text;
  v_total_count integer;
  v_items jsonb;
BEGIN
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RETURN jsonb_build_object('data', '[]'::jsonb, 'total_count', 0, 'page', 1, 'page_size', 20);
  END IF;

  SELECT id INTO v_caller_emp_id
  FROM public.employees
  WHERE user_id = v_caller_uid
  LIMIT 1;

  v_page := GREATEST(COALESCE((p_filters->>'page')::integer, 1), 1);
  v_page_size := LEAST(GREATEST(COALESCE((p_filters->>'pageSize')::integer, 20), 1), 100);
  v_offset := (v_page - 1) * v_page_size;
  v_search := NULLIF(trim(p_filters->>'search'), '');
  v_type := NULLIF(trim(p_filters->>'type'), 'all');
  v_status := NULLIF(trim(p_filters->>'status'), 'all');

  SELECT count(*)
  INTO v_total_count
  FROM public.requests r
  WHERE (r.employee_id = v_caller_emp_id OR r.created_by = v_caller_uid)
    AND (
      v_type IS NULL
      OR COALESCE(
        NULLIF(r.payload->>'request_type', ''),
        CASE r.type::text
          WHEN 'attendance_fix' THEN 'attendance_correction'
          WHEN 'advance' THEN 'loan_advance'
          WHEN 'expense' THEN 'expense_claim'
          ELSE r.type::text
        END
      ) = v_type
      OR r.type::text = v_type
    )
    AND (v_status IS NULL OR r.status::text = v_status)
    AND (
      v_search IS NULL OR (
        r.reference ILIKE '%' || v_search || '%'
        OR r.reason ILIKE '%' || v_search || '%'
        OR COALESCE(r.payload->>'serviceTitleAr', '') ILIKE '%' || v_search || '%'
      )
    );

  SELECT COALESCE(jsonb_agg(item_json), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', r.id,
      'referenceNo', r.reference,
      'type', COALESCE(
        NULLIF(r.payload->>'request_type', ''),
        CASE r.type::text
          WHEN 'attendance_fix' THEN 'attendance_correction'
          WHEN 'advance' THEN 'loan_advance'
          WHEN 'expense' THEN 'expense_claim'
          ELSE r.type::text
        END
      ),
      'requesterId', r.employee_id,
      'requesterName', COALESCE(e.full_name, e.first_name_ar || ' ' || e.last_name_ar, 'أنا'),
      'requesterJobTitle', COALESCE(e.job_title, e.job_title_en),
      'departmentName', COALESCE(d.name_ar, d.name),
      'status', r.status,
      'currentStepIndex', r.current_step_index,
      'totalSteps', r.total_steps,
      'currentApproverRole', r.current_approver_role,
      'submittedAt', to_char(r.created_at, 'YYYY-MM-DD HH24:MI:SS'),
      'updatedAt', to_char(COALESCE(r.updated_at, r.created_at), 'YYYY-MM-DD HH24:MI:SS'),
      'payload', r.payload,
      'decisionNote', r.decision_note,
      'revisionNumber', r.revision_number,
      'attachmentUrls', r.attachment_urls
    ) AS item_json
    FROM public.requests r
    LEFT JOIN public.employees e ON e.id = r.employee_id
    LEFT JOIN public.departments d ON d.id = r.department_id
    WHERE (r.employee_id = v_caller_emp_id OR r.created_by = v_caller_uid)
      AND (
        v_type IS NULL
        OR COALESCE(
          NULLIF(r.payload->>'request_type', ''),
          CASE r.type::text
            WHEN 'attendance_fix' THEN 'attendance_correction'
            WHEN 'advance' THEN 'loan_advance'
            WHEN 'expense' THEN 'expense_claim'
            ELSE r.type::text
          END
        ) = v_type
        OR r.type::text = v_type
      )
      AND (v_status IS NULL OR r.status::text = v_status)
      AND (
        v_search IS NULL OR (
          r.reference ILIKE '%' || v_search || '%'
          OR r.reason ILIKE '%' || v_search || '%'
          OR COALESCE(r.payload->>'serviceTitleAr', '') ILIKE '%' || v_search || '%'
        )
      )
    ORDER BY r.created_at DESC
    LIMIT v_page_size OFFSET v_offset
  ) sub;

  RETURN jsonb_build_object(
    'data', v_items,
    'total_count', v_total_count,
    'page', v_page,
    'page_size', v_page_size
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_workflow_inbox_paginated(p_filters jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_caller_uid uuid;
  v_caller_emp_id uuid;
  v_page integer;
  v_page_size integer;
  v_offset integer;
  v_search text;
  v_type text;
  v_total_count integer;
  v_items jsonb;
BEGIN
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RETURN jsonb_build_object('data', '[]'::jsonb, 'total_count', 0, 'page', 1, 'page_size', 20);
  END IF;

  SELECT id INTO v_caller_emp_id
  FROM public.employees
  WHERE user_id = v_caller_uid
  LIMIT 1;

  v_page := GREATEST(COALESCE((p_filters->>'page')::integer, 1), 1);
  v_page_size := LEAST(GREATEST(COALESCE((p_filters->>'pageSize')::integer, 20), 1), 100);
  v_offset := (v_page - 1) * v_page_size;
  v_search := NULLIF(trim(p_filters->>'search'), '');
  v_type := NULLIF(trim(p_filters->>'type'), 'all');

  SELECT count(*)
  INTO v_total_count
  FROM public.requests r
  JOIN public.approval_steps s ON s.request_id = r.id AND s.step_order = r.current_step_index
  LEFT JOIN public.employees e ON e.id = r.employee_id
  WHERE r.status IN ('pending', 'pending_approval')
    AND s.status = 'pending'
    AND (
      s.approver_user_id = v_caller_uid
      OR s.approver_employee_id = v_caller_emp_id
      OR EXISTS (
        SELECT 1 FROM public.delegation_rules d
        WHERE d.delegator_id = s.approver_employee_id
          AND d.delegate_id = v_caller_emp_id
          AND d.status = 'active'
          AND d.start_date <= CURRENT_DATE
          AND d.end_date >= CURRENT_DATE
      )
      OR (public.is_hr(v_caller_uid) AND r.company_id = public.current_company_id())
    )
    AND (
      v_type IS NULL
      OR COALESCE(
        NULLIF(r.payload->>'request_type', ''),
        CASE r.type::text
          WHEN 'attendance_fix' THEN 'attendance_correction'
          WHEN 'advance' THEN 'loan_advance'
          WHEN 'expense' THEN 'expense_claim'
          ELSE r.type::text
        END
      ) = v_type
      OR r.type::text = v_type
    )
    AND (
      v_search IS NULL OR (
        r.reference ILIKE '%' || v_search || '%'
        OR e.full_name ILIKE '%' || v_search || '%'
        OR e.first_name_ar ILIKE '%' || v_search || '%'
        OR e.last_name_ar ILIKE '%' || v_search || '%'
        OR r.reason ILIKE '%' || v_search || '%'
      )
    );

  SELECT COALESCE(jsonb_agg(item_json), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', r.id,
      'referenceNo', r.reference,
      'type', COALESCE(
        NULLIF(r.payload->>'request_type', ''),
        CASE r.type::text
          WHEN 'attendance_fix' THEN 'attendance_correction'
          WHEN 'advance' THEN 'loan_advance'
          WHEN 'expense' THEN 'expense_claim'
          ELSE r.type::text
        END
      ),
      'requesterId', r.employee_id,
      'requesterName', COALESCE(e.full_name, e.first_name_ar || ' ' || e.last_name_ar, 'الموظف'),
      'requesterJobTitle', COALESCE(e.job_title, e.job_title_en),
      'departmentName', COALESCE(d.name_ar, d.name),
      'status', r.status,
      'currentStepIndex', r.current_step_index,
      'totalSteps', r.total_steps,
      'currentApproverRole', r.current_approver_role,
      'submittedAt', to_char(r.created_at, 'YYYY-MM-DD HH24:MI:SS'),
      'updatedAt', to_char(COALESCE(r.updated_at, r.created_at), 'YYYY-MM-DD HH24:MI:SS'),
      'dueAt', to_char(r.due_at, 'YYYY-MM-DD HH24:MI:SS'),
      'isOverdue', r.is_overdue,
      'payload', r.payload,
      'attachmentUrls', r.attachment_urls
    ) AS item_json
    FROM public.requests r
    JOIN public.approval_steps s ON s.request_id = r.id AND s.step_order = r.current_step_index
    LEFT JOIN public.employees e ON e.id = r.employee_id
    LEFT JOIN public.departments d ON d.id = r.department_id
    WHERE r.status IN ('pending', 'pending_approval')
      AND s.status = 'pending'
      AND (
        s.approver_user_id = v_caller_uid
        OR s.approver_employee_id = v_caller_emp_id
        OR EXISTS (
          SELECT 1 FROM public.delegation_rules del
          WHERE del.delegator_id = s.approver_employee_id
            AND del.delegate_id = v_caller_emp_id
            AND del.status = 'active'
            AND del.start_date <= CURRENT_DATE
            AND del.end_date >= CURRENT_DATE
        )
        OR (public.is_hr(v_caller_uid) AND r.company_id = public.current_company_id())
      )
      AND (
        v_type IS NULL
        OR COALESCE(
          NULLIF(r.payload->>'request_type', ''),
          CASE r.type::text
            WHEN 'attendance_fix' THEN 'attendance_correction'
            WHEN 'advance' THEN 'loan_advance'
            WHEN 'expense' THEN 'expense_claim'
            ELSE r.type::text
          END
        ) = v_type
        OR r.type::text = v_type
      )
      AND (
        v_search IS NULL OR (
          r.reference ILIKE '%' || v_search || '%'
          OR e.full_name ILIKE '%' || v_search || '%'
          OR e.first_name_ar ILIKE '%' || v_search || '%'
          OR e.last_name_ar ILIKE '%' || v_search || '%'
          OR r.reason ILIKE '%' || v_search || '%'
        )
      )
    ORDER BY r.created_at ASC
    LIMIT v_page_size OFFSET v_offset
  ) sub;

  RETURN jsonb_build_object(
    'data', v_items,
    'total_count', v_total_count,
    'page', v_page,
    'page_size', v_page_size
  );
END;
$function$;

-- 2. Seed default active approval chains for all canonical service request types per company (idempotent)
INSERT INTO public.approval_chains (company_id, request_type, name_ar, name_en, scope_type, scope_values, steps, is_default, status, priority)
SELECT c.id, v.request_type, v.name_ar, v.name_en, 'all_employees', '[]'::jsonb, v.steps::jsonb, true, 'active', 100
FROM public.companies c
CROSS JOIN (
  VALUES
    ('salary_certificate', 'مسار اعتماد مشاهد التعريف بالراتب والخطابات', 'Salary Certificate & Official Letters Chain',
      '[{"sequence":1,"stepNameAr":"اعتماد وإصدار الموارد البشرية","stepNameEn":"HR Approval & Issuance","resolverType":"hr_manager"}]'),
    ('dependents_request', 'مسار اعتماد طلبات المرافقين والتأشيرات والإقامات', 'Dependents, Visa & Iqama Requests Chain',
      '[{"sequence":1,"stepNameAr":"موافقة المدير المباشر","stepNameEn":"Direct Manager Approval","resolverType":"direct_manager"},{"sequence":2,"stepNameAr":"اعتماد الموارد البشرية والشؤون الحكومية","stepNameEn":"HR & Gov Relations Approval","resolverType":"hr_manager"}]'),
    ('aid_allowance', 'مسار اعتماد طلبات الإعانات والبدلات الاستثنائية', 'Aid & Allowances Request Chain',
      '[{"sequence":1,"stepNameAr":"توصية المدير المباشر","stepNameEn":"Direct Manager Recommendation","resolverType":"direct_manager"},{"sequence":2,"stepNameAr":"مراجعة الموارد البشرية","stepNameEn":"HR Review","resolverType":"hr_manager"},{"sequence":3,"stepNameAr":"الاعتماد المالي والصرف","stepNameEn":"Finance Approval","resolverType":"finance_manager"}]'),
    ('permission_request', 'مسار اعتماد طلبات الاستئذان والعمل عن بُعد', 'Permission & Remote Work Chain',
      '[{"sequence":1,"stepNameAr":"موافقة المدير المباشر","stepNameEn":"Direct Manager Approval","resolverType":"direct_manager"}]'),
    ('document_request', 'مسار اعتماد طلبات الوثائق والشهادات الرسمية', 'Official Documents & Renewals Chain',
      '[{"sequence":1,"stepNameAr":"مراجعة واعتماد الموارد البشرية","stepNameEn":"HR Review & Approval","resolverType":"hr_manager"}]'),
    ('asset_request', 'مسار اعتماد طلبات صرف العهد والأجهزة', 'Asset & Custody Request Chain',
      '[{"sequence":1,"stepNameAr":"موافقة المدير المباشر","stepNameEn":"Direct Manager Approval","resolverType":"direct_manager"},{"sequence":2,"stepNameAr":"تخصيص واعتماد الموارد البشرية","stepNameEn":"HR Custody Approval","resolverType":"hr_manager"}]'),
    ('shift_swap', 'مسار اعتماد طلبات تبادل الورديات', 'Shift Swap Approval Chain',
      '[{"sequence":1,"stepNameAr":"موافقة المدير المباشر","stepNameEn":"Direct Manager Approval","resolverType":"direct_manager"}]'),
    ('resignation', 'مسار اعتماد إشعارات الاستقالة وإنهاء الخدمة', 'Resignation & Offboarding Chain',
      '[{"sequence":1,"stepNameAr":"اعتماد المدير المباشر","stepNameEn":"Direct Manager Sign-off","resolverType":"direct_manager"},{"sequence":2,"stepNameAr":"اعتماد الموارد البشرية وإخلاء الطرف","stepNameEn":"HR Offboarding Approval","resolverType":"hr_manager"}]'),
    ('general', 'مسار اعتماد الطلبات المتنوعة والإدارية العامة', 'General & Miscellaneous Requests Chain',
      '[{"sequence":1,"stepNameAr":"موافقة المدير المباشر","stepNameEn":"Direct Manager Approval","resolverType":"direct_manager"},{"sequence":2,"stepNameAr":"اعتماد الموارد البشرية","stepNameEn":"HR Approval","resolverType":"hr_manager"}]')
) AS v(request_type, name_ar, name_en, steps)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.approval_chains ac
  WHERE ac.company_id = c.id
    AND ac.request_type = v.request_type
    AND ac.status = 'active'
);
