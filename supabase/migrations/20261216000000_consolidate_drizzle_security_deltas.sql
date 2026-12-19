-- ==============================================================================
-- MadarX Enterprise HRMS — Consolidated Drizzle Security Deltas & Biometric Hash
-- Migration: 20261216000000_consolidate_drizzle_security_deltas.sql
--
-- Purpose:
--   1. Add SHA-256 `device_token_hash` column & index on `public.biometric_devices`
--      so terminal authentication migrates off plaintext `device_token` cleanly.
--   2. Consolidate key security invariants tracked in `docs/MIGRATION_SOURCE_REGISTER.md`
--      (from `drizzle/migrations/0007..0014`) into the canonical `supabase/migrations/`
--      track in an idempotent, guarded form safe for both fresh and existing DBs:
--      - `private_sec.current_user_is_org_member()` (Drizzle 0010 / AGENTS.md)
--      - Block direct client `file_access_audit` inserts on `public.audit_events` (Drizzle 0014)
--      - Harden `public.log_file_download_access(uuid, text)` (Drizzle 0013)
--      - Harden `public.finalize_file_replacement(uuid, uuid)` (Drizzle 0009)
--      - Enforce org-membership / protected-role restrictive guards on reference tables (Drizzle 0010)
--      - Bind `storage.objects` app bucket policies to HR or uploader ownership (Drizzle 0007/0008)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Biometric Device SHA-256 Token Hash Column & Lookup Index
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.biometric_devices') IS NOT NULL THEN
    ALTER TABLE public.biometric_devices
      ADD COLUMN IF NOT EXISTS device_token_hash text;

    COMMENT ON COLUMN public.biometric_devices.device_token_hash IS
      'Lowercase SHA-256 hex digest of the biometric terminal API token (preferred over legacy plaintext device_token).';

    CREATE INDEX IF NOT EXISTS idx_biometric_devices_token_hash
      ON public.biometric_devices (device_token_hash)
      WHERE device_token_hash IS NOT NULL;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. Private Security Helper: Organization Membership Predicate (Drizzle 0010)
--    Signup-created employee rows without a company_id do NOT establish membership.
-- ------------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private_sec;
REVOKE ALL ON SCHEMA private_sec FROM PUBLIC;
GRANT USAGE ON SCHEMA private_sec TO authenticated, service_role;

DO $$
BEGIN
  IF to_regclass('public.employees') IS NOT NULL THEN
    CREATE OR REPLACE FUNCTION private_sec.current_user_is_org_member()
    RETURNS boolean
    LANGUAGE sql
    STABLE
    SECURITY DEFINER
    SET search_path = public, pg_temp
    AS $fn$
      SELECT EXISTS (
        SELECT 1
        FROM public.employees e
        WHERE e.user_id = auth.uid()
          AND e.company_id IS NOT NULL
      );
    $fn$;

    REVOKE ALL ON FUNCTION private_sec.current_user_is_org_member() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION private_sec.current_user_is_org_member() TO authenticated, service_role;

    IF to_regprocedure('private_sec.current_user_is_hr()') IS NOT NULL
       AND to_regprocedure('public.can_access_core_company(uuid)') IS NOT NULL THEN
      CREATE OR REPLACE FUNCTION private_sec.hr_can_access_company(p_company_id uuid)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $fn$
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
      $fn$;

      REVOKE ALL ON FUNCTION private_sec.hr_can_access_company(uuid) FROM PUBLIC, anon;
      GRANT EXECUTE ON FUNCTION private_sec.hr_can_access_company(uuid) TO authenticated, service_role;
    END IF;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 3. Block Direct Client `file_access_audit` Inserts in `public.audit_events`
--    (Drizzle 0014: file access audit rows must be written only via SECURITY DEFINER RPC)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.audit_events') IS NOT NULL THEN
    ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

    ALTER TABLE public.audit_events
      ADD COLUMN IF NOT EXISTS actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

    DROP POLICY IF EXISTS audit_events_insert ON public.audit_events;
    CREATE POLICY audit_events_insert ON public.audit_events
      FOR INSERT
      TO authenticated
      WITH CHECK (
        actor_id = auth.uid()
        AND (actor_user_id IS NULL OR actor_user_id = auth.uid())
        AND COALESCE(entity_type, '') NOT IN ('file_object', 'file_objects', 'file')
        AND COALESCE(action, '') NOT LIKE 'file\_%'
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 4. Harden `public.log_file_download_access(uuid, text)` (Drizzle 0013 / 0021)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.file_objects') IS NOT NULL
     AND to_regclass('public.audit_events') IS NOT NULL
     AND to_regclass('public.employees') IS NOT NULL
     AND to_regprocedure('private_sec.current_user_is_hr()') IS NOT NULL
     AND to_regprocedure('private_sec.hr_can_access_company(uuid)') IS NOT NULL
     AND to_regprocedure('public.can_access_core_company(uuid)') IS NOT NULL THEN

    CREATE OR REPLACE FUNCTION public.log_file_download_access(
      p_file_id uuid,
      p_access_type text
    )
    RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, pg_temp
    AS $fn$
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
              private_sec.hr_can_access_company(COALESCE(f.company_id, e.company_id))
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
    $fn$;

    REVOKE ALL ON FUNCTION public.log_file_download_access(uuid, text) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.log_file_download_access(uuid, text) TO authenticated, service_role;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 5. Harden `public.finalize_file_replacement(uuid, uuid)` (Drizzle 0009 / 0015 / 0021)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.file_objects') IS NOT NULL
     AND to_regclass('public.employees') IS NOT NULL
     AND to_regprocedure('private_sec.current_user_is_hr()') IS NOT NULL
     AND to_regprocedure('private_sec.hr_can_access_company(uuid)') IS NOT NULL
     AND to_regprocedure('public.can_access_core_company(uuid)') IS NOT NULL THEN

    CREATE OR REPLACE FUNCTION public.finalize_file_replacement(
      p_previous_file_id uuid,
      p_new_file_id uuid
    )
    RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public, pg_temp
    AS $fn$
    DECLARE
      v_uid uuid := auth.uid();
      v_is_service boolean := (auth.role() = 'service_role');
      v_company_id uuid;
    BEGIN
      IF NOT v_is_service AND v_uid IS NULL THEN
        RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
      END IF;

      IF NOT v_is_service
         AND NOT public.has_role(v_uid, 'super_admin'::public.app_role)
         AND NOT private_sec.current_user_is_hr()
         AND EXISTS (
           SELECT 1
           FROM public.file_objects
           WHERE id IN (p_previous_file_id, p_new_file_id)
             AND COALESCE(uploaded_by, created_by) IS DISTINCT FROM v_uid
         ) THEN
        RAISE EXCEPTION 'غير مصرح باستبدال هذا الملف' USING ERRCODE = '42501';
      END IF;

      IF NOT v_is_service
         AND NOT public.has_role(v_uid, 'super_admin'::public.app_role)
         AND private_sec.current_user_is_hr() THEN
        FOR v_company_id IN
          SELECT COALESCE(f.company_id, e.company_id)
          FROM public.file_objects f
          LEFT JOIN public.employees e ON e.id = f.employee_id
          WHERE f.id IN (p_previous_file_id, p_new_file_id)
            AND COALESCE(f.uploaded_by, f.created_by) IS DISTINCT FROM v_uid
        LOOP
          IF NOT (
            private_sec.hr_can_access_company(v_company_id)
            AND public.can_access_core_company(v_company_id)
          ) THEN
            RAISE EXCEPTION 'غير مصرح باستبدال ملف خارج منشأتك' USING ERRCODE = '42501';
          END IF;
        END LOOP;
      END IF;

      UPDATE public.file_objects
      SET status = 'archived', archived_at = now()
      WHERE id = p_previous_file_id;

      UPDATE public.file_objects
      SET status = 'active'
      WHERE id = p_new_file_id;

      RETURN jsonb_build_object('ok', true);
    END;
    $fn$;

    REVOKE ALL ON FUNCTION public.finalize_file_replacement(uuid, uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.finalize_file_replacement(uuid, uuid) TO authenticated, service_role;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 6. Reference-Data Read Guards (Drizzle 0010 & AGENTS.md invariant)
--    Restrictive policies intersect existing permissive policies without granting access,
--    ensuring sign-in alone never grants read access to organization reference data.
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('private_sec.current_user_is_hr()') IS NOT NULL
     AND to_regprocedure('private_sec.current_user_has_role(text)') IS NOT NULL
     AND to_regprocedure('private_sec.current_user_is_org_member()') IS NOT NULL THEN

    IF to_regclass('public.reference_lists') IS NOT NULL THEN
      DROP POLICY IF EXISTS guard_org_member_read ON public.reference_lists;
      CREATE POLICY guard_org_member_read ON public.reference_lists
        AS RESTRICTIVE FOR SELECT TO authenticated
        USING (
          private_sec.current_user_is_hr()
          OR private_sec.current_user_has_role('super_admin')
          OR private_sec.current_user_is_org_member()
        );
    END IF;

    IF to_regclass('public.expense_categories') IS NOT NULL THEN
      DROP POLICY IF EXISTS guard_org_member_read ON public.expense_categories;
      CREATE POLICY guard_org_member_read ON public.expense_categories
        AS RESTRICTIVE FOR SELECT TO authenticated
        USING (
          private_sec.current_user_is_hr()
          OR private_sec.current_user_has_role('super_admin')
          OR private_sec.current_user_is_org_member()
        );
    END IF;

    IF to_regclass('public.approval_chains') IS NOT NULL THEN
      DROP POLICY IF EXISTS guard_org_member_read ON public.approval_chains;
      CREATE POLICY guard_org_member_read ON public.approval_chains
        AS RESTRICTIVE FOR SELECT TO authenticated
        USING (
          private_sec.current_user_is_hr()
          OR private_sec.current_user_has_role('super_admin')
          OR private_sec.current_user_is_org_member()
        );
    END IF;

    IF to_regclass('public.org_settings') IS NOT NULL THEN
      DROP POLICY IF EXISTS guard_org_settings_read ON public.org_settings;
      CREATE POLICY guard_org_settings_read ON public.org_settings
        AS RESTRICTIVE FOR SELECT TO authenticated
        USING (
          private_sec.current_user_is_hr()
          OR private_sec.current_user_has_role('super_admin')
        );
    END IF;

    IF to_regclass('public.job_openings') IS NOT NULL THEN
      DROP POLICY IF EXISTS guard_job_openings_read ON public.job_openings;
      CREATE POLICY guard_job_openings_read ON public.job_openings
        AS RESTRICTIVE FOR SELECT TO authenticated
        USING (
          private_sec.current_user_is_hr()
          OR private_sec.current_user_has_role('super_admin')
          OR private_sec.current_user_has_role('recruiter')
          OR private_sec.current_user_has_role('auditor')
        );
    END IF;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 7. Storage Bucket Ownership Binding (Drizzle 0007 / 0008)
--    Applied only when Supabase `storage.objects` with `owner_id` exists.
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL
     AND to_regprocedure('private_sec.current_user_is_hr()') IS NOT NULL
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
        AND (private_sec.current_user_is_hr() OR owner_id = (SELECT auth.uid())::text)
      );

    DROP POLICY IF EXISTS "app_buckets_insert" ON storage.objects;
    CREATE POLICY "app_buckets_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id IN ('employee-avatars', 'employee-documents', 'company-documents', 'leave-attachments')
        AND (
          private_sec.current_user_is_hr()
          OR (bucket_id <> 'company-documents' AND owner_id = (SELECT auth.uid())::text)
        )
      );
  END IF;
END $$;

COMMIT;
