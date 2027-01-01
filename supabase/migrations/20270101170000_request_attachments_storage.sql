-- ============================================================================
-- Migration: 20270101170000_request_attachments_storage.sql
-- Purpose:
--   1. Create dedicated private bucket `request-attachments` (public = false)
--      so employees upload real files directly to Supabase Storage instead of
--      pasting external URLs, with full in-system preview/download/delete control.
--   2. Add strict company- and ownership-scoped RLS policies on storage.objects
--      and public.file_objects for employees, direct managers, approvers & HR.
--   3. Extend public.can_access_storage_object() for `request-attachments` and
--      allow HR preview on staged `company-documents` uploads.
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'request-attachments',
  'request-attachments',
  false,
  15728640,
  ARRAY[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Update authoritative storage access evaluator
CREATE OR REPLACE FUNCTION public.can_access_storage_object(p_bucket_id text, p_object_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_current_emp_id uuid;
  v_current_comp_id uuid;
  v_is_hr boolean;
  v_is_finance boolean;
  v_is_recruiter boolean;
  v_is_ops_approver boolean;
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
  v_current_comp_id := public.current_company_id();
  v_is_hr := public.current_user_has_any_role(ARRAY['super_admin', 'org_admin', 'hr_manager']);
  v_is_finance := public.current_user_has_any_role(ARRAY['super_admin', 'org_admin', 'hr_manager', 'finance_officer', 'auditor']);
  v_is_recruiter := public.current_user_has_any_role(ARRAY['super_admin', 'org_admin', 'hr_manager', 'recruiter']);
  v_is_ops_approver := public.current_user_has_any_role(ARRAY['super_admin', 'org_admin', 'hr_manager', 'finance_officer', 'payroll_officer', 'attendance_officer', 'auditor']);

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
    IF v_is_hr AND (v_file.company_id IS NULL OR v_file.company_id = v_current_comp_id OR public.current_user_has_any_role(ARRAY['super_admin'])) THEN
      RETURN true;
    END IF;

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

  ELSIF p_bucket_id = 'request-attachments' THEN
    -- Enforce tenant boundary unless super_admin
    IF NOT public.current_user_has_any_role(ARRAY['super_admin'])
       AND v_file.company_id IS NOT NULL
       AND v_current_comp_id IS NOT NULL
       AND v_file.company_id <> v_current_comp_id
    THEN
      RETURN false;
    END IF;

    -- HR, Finance, Payroll, Attendance Officers & Auditors within company
    IF v_is_ops_approver THEN
      RETURN true;
    END IF;

    -- Uploader / Owning employee
    IF v_file.uploaded_by = auth.uid()
       OR (v_current_emp_id IS NOT NULL AND v_file.employee_id = v_current_emp_id)
    THEN
      RETURN true;
    END IF;

    -- Direct manager of the owning employee
    IF v_current_emp_id IS NOT NULL AND v_file.employee_id IS NOT NULL THEN
      IF EXISTS (
        SELECT 1 FROM public.employees e
        WHERE e.id = v_file.employee_id AND e.manager_id = v_current_emp_id
      ) THEN
        RETURN true;
      END IF;
    END IF;

    -- Assigned workflow approver on linked request or employee's requests
    IF EXISTS (
      SELECT 1
      FROM public.approval_steps ast
      JOIN public.requests r ON r.id = ast.request_id
      WHERE (
        (v_file.entity_id IS NOT NULL AND r.id::text = v_file.entity_id)
        OR (v_file.employee_id IS NOT NULL AND r.employee_id = v_file.employee_id)
      )
      AND (
        ast.approver_user_id = auth.uid()
        OR (v_current_emp_id IS NOT NULL AND ast.approver_employee_id = v_current_emp_id)
      )
    ) THEN
      RETURN true;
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

    IF v_current_emp_id IS NOT NULL
       AND v_file.employee_id = v_current_emp_id
       AND v_file.entity_type IN ('employee_document', 'employee_qualification', 'employee_certification', 'employee_contract', 'workflow_request')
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

-- Storage bucket policies for `request-attachments`
DROP POLICY IF EXISTS storage_request_attachments_insert ON storage.objects;
CREATE POLICY storage_request_attachments_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'request-attachments'
    AND (
      public.current_user_has_any_role(ARRAY['super_admin', 'org_admin', 'hr_manager', 'finance_officer', 'payroll_officer', 'attendance_officer'])
      OR (
        public.current_employee_id() IS NOT NULL
        AND name LIKE ('requests/' || public.current_employee_id()::text || '/%')
      )
    )
  );

DROP POLICY IF EXISTS storage_request_attachments_select ON storage.objects;
CREATE POLICY storage_request_attachments_select
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'request-attachments'
    AND public.can_access_storage_object('request-attachments', name)
  );

DROP POLICY IF EXISTS storage_request_attachments_update ON storage.objects;
CREATE POLICY storage_request_attachments_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'request-attachments'
    AND (
      public.current_user_has_any_role(ARRAY['super_admin', 'org_admin', 'hr_manager'])
      OR (
        public.current_employee_id() IS NOT NULL
        AND name LIKE ('requests/' || public.current_employee_id()::text || '/%')
      )
    )
  );

DROP POLICY IF EXISTS storage_request_attachments_delete ON storage.objects;
CREATE POLICY storage_request_attachments_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'request-attachments'
    AND (
      public.current_user_has_any_role(ARRAY['super_admin', 'org_admin', 'hr_manager'])
      OR (
        public.current_employee_id() IS NOT NULL
        AND name LIKE ('requests/' || public.current_employee_id()::text || '/%')
      )
    )
  );

-- File metadata policies for workflow approvers & employee self-management of own request attachments
DROP POLICY IF EXISTS file_objects_request_approver_read ON public.file_objects;
CREATE POLICY file_objects_request_approver_read
  ON public.file_objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'request-attachments'
    AND status = 'active'
    AND (
      company_id IS NULL
      OR company_id = public.current_company_id()
      OR public.current_user_has_any_role(ARRAY['super_admin'])
    )
    AND (
      public.current_user_has_any_role(ARRAY['finance_officer', 'payroll_officer', 'attendance_officer', 'auditor'])
      OR EXISTS (
        SELECT 1 FROM public.employees e
        WHERE e.id = file_objects.employee_id
          AND e.manager_id = public.current_employee_id()
      )
      OR EXISTS (
        SELECT 1
        FROM public.approval_steps ast
        JOIN public.requests r ON r.id = ast.request_id
        WHERE (
          (file_objects.entity_id IS NOT NULL AND r.id::text = file_objects.entity_id)
          OR (file_objects.employee_id IS NOT NULL AND r.employee_id = file_objects.employee_id)
        )
        AND (
          ast.approver_user_id = auth.uid()
          OR ast.approver_employee_id = public.current_employee_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS file_objects_self_request_update ON public.file_objects;
CREATE POLICY file_objects_self_request_update
  ON public.file_objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'request-attachments'
    AND uploaded_by = auth.uid()
    AND employee_id = public.current_employee_id()
  )
  WITH CHECK (
    bucket_id = 'request-attachments'
    AND uploaded_by = auth.uid()
    AND employee_id = public.current_employee_id()
  );

DROP POLICY IF EXISTS file_objects_self_request_delete ON public.file_objects;
CREATE POLICY file_objects_self_request_delete
  ON public.file_objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'request-attachments'
    AND uploaded_by = auth.uid()
    AND employee_id = public.current_employee_id()
  );
