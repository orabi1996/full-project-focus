import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  HR_CARTOON_AVATARS,
  getDefaultHrCartoonAvatar,
} from "../lib/utils/hr-cartoon-avatars";
import {
  HAS_ROLE_DB_REPAIR_SQL,
  getSupabaseSqlEditorUrl,
  isHasRolePermissionError,
} from "../lib/data/db-has-role-repair";

describe("HR Static Motion-Graphics Character Avatars & `has_role` Live DB Repair Contracts", () => {
  it("provides 10 local static motion-graphics HR avatars (5 male, 5 female) backed by real files in public/avatars with zero external URLs", () => {
    expect(HR_CARTOON_AVATARS).toHaveLength(10);
    const males = HR_CARTOON_AVATARS.filter((a) => a.category === "male");
    const females = HR_CARTOON_AVATARS.filter((a) => a.category === "female");
    expect(males).toHaveLength(5);
    expect(females).toHaveLength(5);

    const ids = new Set(HR_CARTOON_AVATARS.map((a) => a.id));
    expect(ids.size).toBe(10);

    for (const avatar of HR_CARTOON_AVATARS) {
      expect(avatar.dataUrl.startsWith("/avatars/hr-")).toBe(true);
      expect(avatar.dataUrl.endsWith(".jpg")).toBe(true);
      expect(avatar.dataUrl).not.toContain("unsplash.com");
      expect(avatar.dataUrl).not.toContain("http://");
      expect(avatar.dataUrl).not.toContain("https://");

      const diskPath = resolve(process.cwd(), "public", avatar.dataUrl.replace(/^\//, ""));
      expect(existsSync(diskPath), `Missing avatar asset ${diskPath}`).toBe(true);
      const sizeBytes = statSync(diskPath).size;
      expect(sizeBytes).toBeGreaterThan(5_000);
      expect(sizeBytes).toBeLessThan(80_000);
    }
  });

  it("deterministically resolves gender-appropriate default motion-graphics avatars without external dependencies", () => {
    const maleAvatar = getDefaultHrCartoonAvatar("male", "emp-1001");
    const femaleAvatar = getDefaultHrCartoonAvatar("female", "emp-2002");
    const arabicFemaleAvatar = getDefaultHrCartoonAvatar("أنثى", "emp-2002");

    expect(maleAvatar.startsWith("/avatars/hr-")).toBe(true);
    expect(femaleAvatar.startsWith("/avatars/hr-")).toBe(true);
    expect(arabicFemaleAvatar).toBe(femaleAvatar);
    expect(HR_CARTOON_AVATARS.some((a) => a.category === "male" && a.dataUrl === maleAvatar)).toBe(true);
    expect(HR_CARTOON_AVATARS.some((a) => a.category === "female" && a.dataUrl === femaleAvatar)).toBe(true);
  });

  it("detects has_role / is_hr permission errors and derives the exact Supabase SQL Editor URL", () => {
    expect(isHasRolePermissionError(new Error("permission denied for function has_role"))).toBe(true);
    expect(isHasRolePermissionError("ERROR: permission denied for function is_hr")).toBe(true);
    expect(isHasRolePermissionError("duplicate key value violates unique constraint")).toBe(false);

    expect(getSupabaseSqlEditorUrl("https://rzsybirgoxwrxsnnowvx.supabase.co")).toBe(
      "https://supabase.com/dashboard/project/rzsybirgoxwrxsnnowvx/sql/new",
    );
    expect(getSupabaseSqlEditorUrl("http://localhost:54321")).toBeNull();
  });

  it("ensures SQL repair script and migrations are self-contained and upgrade guard_employee_self_update to SECURITY DEFINER", () => {
    const supabaseMig = readFileSync(
      resolve(process.cwd(), "supabase/migrations/20261228194500_fix_has_role_and_guard_employee_update.sql"),
      "utf8",
    );
    const drizzleMig = readFileSync(
      resolve(process.cwd(), "drizzle/migrations/0024_fix_has_role_permissions_and_employees_rls.sql"),
      "utf8",
    );

    for (const sql of [HAS_ROLE_DB_REPAIR_SQL, supabaseMig, drizzleMig]) {
      expect(sql).toContain("CREATE OR REPLACE FUNCTION private_sec.current_user_has_role(");
      expect(sql).toContain("CREATE OR REPLACE FUNCTION private_sec.current_user_is_hr()");
      expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;");
      expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.is_hr(uuid) TO authenticated, service_role;");
      expect(sql).toContain("CREATE OR REPLACE FUNCTION public.guard_employee_self_update()");
      expect(sql).toContain("SECURITY DEFINER");
      expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
    }
    expect(HAS_ROLE_DB_REPAIR_SQL).toContain("avatar_url");
    expect(supabaseMig).toContain("avatar_url");
  });

  it("removes Unsplash stock portraits from EmployeeFullProfileView, AppHeader, and CommandPalette and wires the 1-click SQL repair banner", () => {
    const profileSrc = readFileSync(
      resolve(process.cwd(), "src/components/employees/EmployeeFullProfileView.tsx"),
      "utf8",
    );
    const headerSrc = readFileSync(
      resolve(process.cwd(), "src/components/layout/AppHeader.tsx"),
      "utf8",
    );
    const paletteSrc = readFileSync(
      resolve(process.cwd(), "src/components/layout/CommandPalette.tsx"),
      "utf8",
    );
    const employeesDomainSrc = readFileSync(
      resolve(process.cwd(), "src/lib/domains/employees/index.ts"),
      "utf8",
    );

    expect(profileSrc).not.toContain("images.unsplash.com");
    expect(headerSrc).not.toContain("images.unsplash.com");
    expect(paletteSrc).not.toContain("images.unsplash.com");

    expect(profileSrc).toContain('data-testid="cartoon-avatar-gallery"');
    expect(profileSrc).toContain("HR_CARTOON_AVATARS");
    expect(profileSrc).toContain("avatarStoragePath: null");
    expect(profileSrc).toContain('data-testid="has-role-db-repair-banner"');
    expect(profileSrc).toContain('data-testid="copy-has-role-sql-btn"');

    expect(employeesDomainSrc).toContain("isHasRolePermissionError");
    expect(employeesDomainSrc).toContain("emitHasRoleRepairRequired");
  });
});
