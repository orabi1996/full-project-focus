-- ============================================================================
-- SECURITY HARDENING: COMPANY DOCUMENTS & OFFICIAL CIRCULARS (التعاميم الإدارية)
-- 1. Drop overly permissive legacy `company_docs_read` (USING true) policy so
--    company_documents enforces strict company membership, role, and visibility
--    scope (all / department / subsidiary / hr_only) + published state.
-- 2. Scope HR write policy to company membership via can_access_core_company().
-- 3. Add tamper-proof server-side trigger to keep `acknowledged_count` in sync
--    with `document_acknowledgements`.
-- ============================================================================

DROP POLICY IF EXISTS company_docs_read ON public.company_documents;
DROP POLICY IF EXISTS company_documents_select ON public.company_documents;
DROP POLICY IF EXISTS company_docs_hr_write ON public.company_documents;

CREATE POLICY company_documents_select
  ON public.company_documents
  FOR SELECT
  TO authenticated
  USING (
    public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR (
      (
        private_sec.current_user_is_hr()
        OR public.has_role((SELECT auth.uid()), 'auditor'::public.app_role)
      )
      AND public.can_access_core_company(company_id)
    )
    OR (
      status = 'active'
      AND doc_state = 'published'
      AND public.can_access_core_company(company_id)
      AND EXISTS (
        SELECT 1
        FROM public.employees e
        WHERE e.user_id = (SELECT auth.uid())
          AND e.company_id IS NOT NULL
          AND e.company_id = company_documents.company_id
          AND (
            company_documents.visibility_scope = 'all'
            OR (
              company_documents.visibility_scope = 'department'
              AND company_documents.department_id = e.department_id
            )
            OR (
              company_documents.visibility_scope = 'subsidiary'
              AND company_documents.subsidiary_id = e.subsidiary_id
            )
          )
      )
    )
  );

CREATE POLICY company_docs_hr_write
  ON public.company_documents
  FOR ALL
  TO authenticated
  USING (
    public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR (
      private_sec.current_user_is_hr()
      AND public.can_access_core_company(company_id)
    )
  )
  WITH CHECK (
    public.has_role((SELECT auth.uid()), 'super_admin'::public.app_role)
    OR (
      private_sec.current_user_is_hr()
      AND public.can_access_core_company(company_id)
    )
  );

-- Authoritative server-side counter synchronization for circular acknowledgements
CREATE OR REPLACE FUNCTION public.sync_company_document_ack_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_doc_id uuid;
BEGIN
  v_doc_id := COALESCE(NEW.document_id, OLD.document_id);
  IF v_doc_id IS NOT NULL THEN
    UPDATE public.company_documents cd
    SET acknowledged_count = (
      SELECT count(*)::integer
      FROM public.document_acknowledgements da
      WHERE da.document_id = v_doc_id
    )
    WHERE cd.id = v_doc_id;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_company_document_ack_count ON public.document_acknowledgements;
CREATE TRIGGER trg_sync_company_document_ack_count
  AFTER INSERT OR DELETE ON public.document_acknowledgements
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_company_document_ack_count();
