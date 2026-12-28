/**
 * Focus HRMS — Live Database `has_role` Trigger Permission Diagnostic & 1-Click SQL Repair Helper
 *
 * Root Cause:
 *   Migration `20260914120832` revoked EXECUTE on `public.has_role` & `public.is_hr` from `authenticated`,
 *   while migration `20261110020000` installed `public.guard_employee_self_update()` as SECURITY INVOKER
 *   calling `public.has_role(...)` on BEFORE UPDATE OF `public.employees`.
 *   Until migration `0024_fix_has_role_permissions_and_employees_rls.sql` (and
 *   `20261228194500_fix_has_role_and_guard_employee_update.sql`) is applied to the live Supabase DB,
 *   any UPDATE on `public.employees` throws `42501: permission denied for function has_role`.
 */

export const HAS_ROLE_DB_REPAIR_SQL = `-- إصلاح نهائي لخطأ: permission denied for function has_role
-- نفّذ هذا السكربت مرة واحدة فقط داخل Supabase Dashboard -> SQL Editor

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
    (to_jsonb(NEW) - ARRAY['phone', 'personal_email', 'avatar_url', 'avatar_storage_path', 'updated_at']) IS DISTINCT FROM
    (to_jsonb(OLD) - ARRAY['phone', 'personal_email', 'avatar_url', 'avatar_storage_path', 'updated_at']) THEN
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

NOTIFY pgrst, 'reload schema';`;

export function isHasRolePermissionError(errorOrMessage: unknown): boolean {
  const msg =
    errorOrMessage instanceof Error
      ? errorOrMessage.message
      : typeof errorOrMessage === "string"
        ? errorOrMessage
        : "";
  const lower = msg.toLowerCase();
  return (
    lower.includes("permission denied for function has_role") ||
    lower.includes("permission denied for function is_hr")
  );
}

export function getSupabaseSqlEditorUrl(supabaseUrl?: string | null): string | null {
  const raw =
    supabaseUrl ||
    (typeof import.meta !== "undefined"
      ? (import.meta.env?.["VITE_SUPABASE_URL"] as string | undefined)
      : undefined) ||
    "";
  const match = /^https:\/\/([a-z0-9-]+)\.supabase\.co/i.exec(raw.trim());
  if (!match) return null;
  return `https://supabase.com/dashboard/project/${match[1]}/sql/new`;
}

const DB_HAS_ROLE_EVENT = "focus-hrms:has-role-repair-required";

export function emitHasRoleRepairRequired(errorMessage: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<string>(DB_HAS_ROLE_EVENT, { detail: errorMessage }),
  );
}

export function subscribeHasRoleRepairRequired(
  listener: (errorMessage: string) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<string>).detail || "permission denied for function has_role";
    listener(detail);
  };
  window.addEventListener(DB_HAS_ROLE_EVENT, handler);
  return () => window.removeEventListener(DB_HAS_ROLE_EVENT, handler);
}
