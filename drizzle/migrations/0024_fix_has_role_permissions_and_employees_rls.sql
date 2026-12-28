-- ============================================================================
-- Migration: 0024_fix_has_role_permissions_and_employees_rls.sql
-- Purpose:   1. Restore EXECUTE grants on public.is_hr and public.has_role for
--               authenticated & service_role (with hardened search_path).
--            2. Upgrade public.guard_employee_self_update() trigger from
--               SECURITY INVOKER (which failed with "permission denied for
--               function has_role" on every employee UPDATE) to hardened
--               SECURITY DEFINER using private_sec helpers.
--            3. Modernize legacy public.employees "emp_write" RLS policy to
--               strict tenant-scoped private_sec helpers.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private_sec;
REVOKE ALL ON SCHEMA private_sec FROM PUBLIC;
GRANT USAGE ON SCHEMA private_sec TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private_sec.current_user_has_role(_role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = _role
  );
$$;

REVOKE ALL ON FUNCTION private_sec.current_user_has_role(public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.current_user_has_role(public.app_role) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private_sec.current_user_is_hr()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('org_admin', 'hr_manager', 'super_admin')
  );
$$;

REVOKE ALL ON FUNCTION private_sec.current_user_is_hr() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private_sec.current_user_is_hr() TO authenticated, service_role;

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

-- Fix BEFORE UPDATE trigger that previously ran as SECURITY INVOKER and called revoked public.has_role
CREATE OR REPLACE FUNCTION public.guard_employee_self_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL AND current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF auth.uid() IS NOT NULL AND (
    private_sec.current_user_has_role('super_admin'::public.app_role)
    OR private_sec.current_user_is_hr()
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.is_hr(auth.uid())
  ) THEN
    RETURN NEW;
  END IF;
  IF auth.uid() IS NULL OR OLD.user_id IS DISTINCT FROM auth.uid() OR
    (to_jsonb(NEW) - ARRAY['phone', 'personal_email', 'updated_at']) IS DISTINCT FROM
    (to_jsonb(OLD) - ARRAY['phone', 'personal_email', 'updated_at']) THEN
    RAISE EXCEPTION 'Self-service can update only contact information' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_employee_self_update() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guard_employee_self_update() TO authenticated, service_role;

DROP TRIGGER IF EXISTS guard_employee_self_update ON public.employees;
CREATE TRIGGER guard_employee_self_update
  BEFORE UPDATE ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_employee_self_update();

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
