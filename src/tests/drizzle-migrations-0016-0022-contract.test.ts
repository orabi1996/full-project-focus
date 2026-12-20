import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const DRIZZLE_DIR = resolve(ROOT, "drizzle/migrations");
const SUPABASE_DIR = resolve(ROOT, "supabase/migrations");
const JOURNAL_PATH = resolve(DRIZZLE_DIR, "meta/_journal.json");
const REGISTER_DOC_PATH = resolve(ROOT, "docs/MIGRATION_SOURCE_REGISTER.md");

const EXPECTED_MIGRATIONS_0016_0022: ReadonlyArray<{ idx: number; tag: string }> = [
  { idx: 16, tag: "0016_restore_setup_shift_and_leave_rpcs" },
  { idx: 17, tag: "0017_employee_directory_status_and_payroll_hold" },
  { idx: 18, tag: "0018_bulk_excel_import_modules" },
  { idx: 19, tag: "0019_restore_attendance_and_leave_setup_rpcs" },
  { idx: 20, tag: "0020_restore_leave_accrual_carryover_rpcs" },
  { idx: 21, tag: "0021_harden_tenant_security_and_pdpl" },
  { idx: 22, tag: "0022_restore_core_operational_tables_and_rpcs" },
];

const CORE_0022_TABLES = [
  "cost_centers",
  "job_positions",
  "employee_profile_change_requests",
  "attendance_periods",
  "attendance_exceptions",
  "roster_periods",
  "roster_assignments",
  "shift_swap_requests",
  "roster_templates",
  "rotation_patterns",
  "company_payroll_configs",
  "payroll_run_employees",
  "loan_installments",
  "employee_separations",
  "clearance_items",
] as const;

const CORE_0022_KEY_RPCS = [
  "get_authenticated_employee_context",
  "submit_workflow_request",
  "close_attendance_period",
  "create_roster_period",
  "approve_payroll_run_atomic",
  "publish_company_document_atomic",
  "create_asset_atomic",
] as const;

function stripSqlComments(sql: string): string {
  // Remove block comments (/* ... */) and single-line comments (-- ...)
  const withoutBlockComments = sql.replace(/\/\*[\s\S]*?\*\//g, "");
  return withoutBlockComments
    .split(/\r?\n/)
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");
}

function readMigrationSql(tag: string): string {
  return readFileSync(resolve(DRIZZLE_DIR, `${tag}.sql`), "utf8");
}

describe("Drizzle Migrations 0016–0022 Contract & Security Hardening", () => {
  it("verifies EVERY migration 0016–0022 exists on disk and is registered in meta/_journal.json with exact idx and tag", () => {
    const journal = JSON.parse(readFileSync(JOURNAL_PATH, "utf8")) as {
      entries: Array<{ idx: number; tag: string }>;
    };

    expect(Array.isArray(journal.entries)).toBe(true);
    expect(journal.entries).toHaveLength(24);

    for (const expected of EXPECTED_MIGRATIONS_0016_0022) {
      const filePath = resolve(DRIZZLE_DIR, `${expected.tag}.sql`);
      expect(existsSync(filePath), `Missing migration SQL on disk: ${expected.tag}.sql`).toBe(true);

      const entry = journal.entries.find((e) => e.idx === expected.idx);
      expect(entry, `Missing journal entry for idx=${expected.idx}`).toBeDefined();
      expect(entry?.tag).toBe(expected.tag);
    }

    // Confirm every single journal entry 0000–0023 maps to a real .sql file on disk
    const diskSqlFiles = readdirSync(DRIZZLE_DIR).filter((name) => name.endsWith(".sql"));
    expect(diskSqlFiles).toHaveLength(24);
    for (const entry of journal.entries) {
      expect(diskSqlFiles).toContain(`${entry.tag}.sql`);
    }
  });

  it("verifies ZERO USING (true) or WITH CHECK (true) policies across all 0016–0022 after stripping SQL comments", () => {
    for (const { tag } of EXPECTED_MIGRATIONS_0016_0022) {
      const stripped = stripSqlComments(readMigrationSql(tag));

      expect(
        stripped,
        `${tag}.sql must NEVER define an open USING (true) RLS policy`,
      ).not.toMatch(/USING\s*\(\s*true\s*\)/i);

      expect(
        stripped,
        `${tag}.sql must NEVER define an open WITH CHECK (true) RLS policy`,
      ).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    }
  });

  it("verifies every 0016–0022 file defining SECURITY DEFINER enforces SET search_path = public, pg_temp and explicit REVOKE/GRANT", () => {
    for (const { tag } of EXPECTED_MIGRATIONS_0016_0022) {
      const stripped = stripSqlComments(readMigrationSql(tag));
      const secDefMatches = stripped.match(/\bSECURITY\s+DEFINER\b/gi) ?? [];

      if (secDefMatches.length === 0) {
        continue;
      }

      const searchPathMatches =
        stripped.match(/\bSET\s+search_path\s*=\s*public\s*,\s*pg_temp\b/gi) ?? [];
      const revokeMatches =
        stripped.match(
          /\bREVOKE\s+ALL\s+ON\s+FUNCTION\s+[^\r\n;]+\s+FROM\s+PUBLIC\s*,\s*anon\s*;/gi,
        ) ?? [];
      const grantMatches =
        stripped.match(
          /\bGRANT\s+EXECUTE\s+ON\s+FUNCTION\s+[^\r\n;]+\s+TO\s+authenticated\b/gi,
        ) ?? [];

      expect(
        searchPathMatches.length,
        `${tag}.sql has ${secDefMatches.length} SECURITY DEFINER function(s) but only ${searchPathMatches.length} SET search_path = public, pg_temp clause(s)`,
      ).toBeGreaterThanOrEqual(secDefMatches.length);

      expect(
        revokeMatches.length,
        `${tag}.sql has ${secDefMatches.length} SECURITY DEFINER function(s) but only ${revokeMatches.length} REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon statement(s)`,
      ).toBeGreaterThanOrEqual(secDefMatches.length);

      expect(
        grantMatches.length,
        `${tag}.sql has ${secDefMatches.length} SECURITY DEFINER function(s) but only ${grantMatches.length} GRANT EXECUTE ON FUNCTION ... TO authenticated statement(s)`,
      ).toBeGreaterThanOrEqual(secDefMatches.length);

      // Verify every individual SECURITY DEFINER function header sets search_path before AS $$
      const fnHeaders =
        stripped.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION[\s\S]*?AS\s+\$/gi) ?? [];
      for (const header of fnHeaders) {
        if (/\bSECURITY\s+DEFINER\b/i.test(header)) {
          expect(
            header,
            `SECURITY DEFINER function in ${tag}.sql missing SET search_path = public, pg_temp`,
          ).toMatch(/\bSET\s+search_path\s*=\s*public\s*,\s*pg_temp\b/i);
        }
      }
    }
  });

  it("verifies EVERY migration 0016–0022 ends with NOTIFY pgrst, 'reload schema';", () => {
    for (const { tag } of EXPECTED_MIGRATIONS_0016_0022) {
      const stripped = stripSqlComments(readMigrationSql(tag)).trim();

      expect(
        stripped,
        `${tag}.sql must end with NOTIFY pgrst, 'reload schema';`,
      ).toMatch(/NOTIFY\s+pgrst\s*,\s*'reload schema'\s*;(?:\s*COMMIT\s*;)?\s*$/i);
    }
  });

  it("verifies migration 0022 defines all 15 core operational tables with RLS and all 7 key RPCs with explicit REVOKE/GRANT", () => {
    const stripped = stripSqlComments(
      readMigrationSql("0022_restore_core_operational_tables_and_rpcs"),
    );

    for (const table of CORE_0022_TABLES) {
      expect(
        stripped,
        `0022 must define table public.${table}`,
      ).toMatch(new RegExp(`CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+public\\.${table}\\b`, "i"));

      expect(
        stripped,
        `0022 must enable RLS on public.${table}`,
      ).toMatch(new RegExp(`ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY\\s*;`, "i"));
    }

    for (const rpc of CORE_0022_KEY_RPCS) {
      expect(
        stripped,
        `0022 must define RPC public.${rpc}`,
      ).toMatch(new RegExp(`CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${rpc}\\s*\\(`, "i"));

      expect(
        stripped,
        `0022 must REVOKE public.${rpc} FROM PUBLIC, anon`,
      ).toMatch(
        new RegExp(
          `REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${rpc}\\s*\\([^\\r\\n;]*\\)\\s+FROM\\s+PUBLIC\\s*,\\s*anon\\s*;`,
          "i",
        ),
      );

      expect(
        stripped,
        `0022 must GRANT EXECUTE on public.${rpc} TO authenticated`,
      ).toMatch(
        new RegExp(
          `GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${rpc}\\s*\\([^\\r\\n;]*\\)\\s+TO\\s+authenticated\\b`,
          "i",
        ),
      );
    }
  });

  it("verifies docs/MIGRATION_SOURCE_REGISTER.md accurately documents 24 Drizzle migrations (0000–0023) and 114 total SQL files", () => {
    const registerDoc = readFileSync(REGISTER_DOC_PATH, "utf8");
    const drizzleSqlFiles = readdirSync(DRIZZLE_DIR).filter((name) => name.endsWith(".sql"));
    const supabaseSqlFiles = readdirSync(SUPABASE_DIR).filter((name) => name.endsWith(".sql"));

    expect(drizzleSqlFiles).toHaveLength(24);
    expect(supabaseSqlFiles).toHaveLength(90);
    expect(drizzleSqlFiles.length + supabaseSqlFiles.length).toBe(114);

    expect(registerDoc).toContain("114 ملف SQL");
    expect(registerDoc).toContain("| **`drizzle/migrations/`** | **24**");
    expect(registerDoc).toContain("| **الإجمالي** | **114** |");
    expect(registerDoc).toMatch(/`0000`\s*→\s*`0023`/);
    expect(registerDoc).toContain("`drizzle/migrations/` (24 ملف SQL)");

    for (const { tag } of EXPECTED_MIGRATIONS_0016_0022) {
      expect(
        registerDoc,
        `MIGRATION_SOURCE_REGISTER.md must list ${tag}.sql`,
      ).toContain(`\`${tag}.sql\``);
    }
  });
});
