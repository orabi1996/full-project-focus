-- ============================================================================
-- Migration: 0024_fix_has_role_permissions_and_employees_rls.sql
-- Purpose:   Restore EXECUTE grants on public.is_hr and public.has_role for
--            authenticated & service_role, and modernize legacy public.employees
--            write policy to tenant-scoped private_sec helpers so employee
--            updates never fail with "permission denied for function has_role".
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private_sec;
REVOKE ALL ON SCHEMA private_sec FROM PUBLIC;
GRANT USAGE ON SCHEMA private_sec TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_hr(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role IN ('org_admin', 'hr_manager', 'super_admin')
  );
$$;

REVOKE ALL ON FUNCTION public.is_hr(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_hr(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  );
$$;

REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

-- Modernize legacy emp_write policy on public.employees with strict company scoping
DROP POLICY IF EXISTS "emp_write" ON public.employees;
CREATE POLICY "emp_write"
  ON public.employees
  FOR ALL
  TO authenticated
  USING (
    public.can_access_core_company(company_id)
    AND (
      private_sec.current_user_is_hr()
      OR private_sec.current_user_has_role('super_admin'::public.app_role)
    )
  )
  WITH CHECK (
    public.can_access_core_company(company_id)
    AND (
      private_sec.current_user_is_hr()
      OR private_sec.current_user_has_role('super_admin'::public.app_role)
    )
  );

NOTIFY pgrst, 'reload schema';
