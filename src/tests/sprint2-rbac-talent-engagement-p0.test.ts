// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SPRINT 2 P0 SECURITY & CONTRACT REGRESSION SUITE
// - RBAC Read-Only Enforcement for Non-Managers (auditor)
// - Talent & Engagement Identity & Tenant Scope Security
// - Market Launch Specs & P0-4 Migration Source Register Contract
// src/tests/sprint2-rbac-talent-engagement-p0.test.ts
// ============================================================================

import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import {
  canAccessModule,
  canManageModule,
  canManageTalent,
  canManageEngagement,
} from "../lib/auth/permissions";
import type { UserRole } from "../types";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

const RBAC_DIR = path.join(REPO_ROOT, "src", "components", "rbac");
const TALENT_DIR = path.join(REPO_ROOT, "src", "components", "talent");
const ENGAGEMENT_DIR = path.join(REPO_ROOT, "src", "components", "engagement");
const MARKET_LAUNCH_DIR = path.join(REPO_ROOT, "docs", "market-launch");
const MIGRATION_REGISTER_PATH = path.join(REPO_ROOT, "docs", "MIGRATION_SOURCE_REGISTER.md");
const DRIZZLE_MIGRATIONS_DIR = path.join(REPO_ROOT, "drizzle", "migrations");
const SUPABASE_MIGRATIONS_DIR = path.join(REPO_ROOT, "supabase", "migrations");

const EXPECTED_MARKET_LAUNCH_SPECS = [
  "01-ksa-qiwa-nitaqat-gap-spec.md",
  "02-ess-attendance-mobile-launch-spec.md",
  "03-payroll-mudad-gosi-launch-spec.md",
  "04-talent-ai-screening-launch-spec.md",
  "05-go-to-market-readiness-scorecard.md",
] as const;

function readSource(filePath: string): string {
  expect(fs.existsSync(filePath), `Expected file to exist: ${filePath}`).toBe(true);
  return fs.readFileSync(filePath, "utf-8");
}

function listCodeFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listCodeFiles(fullPath));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

// ============================================================================
// 1. P0 SECURITY: RBAC READ-ONLY ENFORCEMENT FOR NON-MANAGERS (AUDITOR)
// ============================================================================

describe("Sprint 2 P0 — RBAC Read-Only Enforcement for Non-Managers (auditor)", () => {
  it("permission matrix allows auditor read access to rbac but restricts rbac management exclusively to super_admin", () => {
    expect(canAccessModule("auditor", "rbac")).toBe(true);
    expect(canManageModule("auditor", "rbac")).toBe(false);
    expect(canManageModule("super_admin", "rbac")).toBe(true);

    const nonRbacManagers: UserRole[] = [
      "hr_manager",
      "payroll_officer",
      "attendance_officer",
      "line_manager",
      "recruiter",
      "finance_officer",
      "performance_lead",
      "employee",
      "auditor",
    ];
    for (const role of nonRbacManagers) {
      expect(
        canManageModule(role, "rbac"),
        `Role "${role}" must NOT have manage access to rbac`
      ).toBe(false);
    }
  });

  it("RbacView.tsx computes canManage via canManageModule('rbac'), displays read-only badge, and passes readOnly={!canManage} to panels", () => {
    const source = readSource(path.join(RBAC_DIR, "RbacView.tsx"));

    expect(source).toContain('canManageModule(currentRole, "rbac")');
    expect(source).toContain("!canManage");
    expect(source).toContain("وضع القراءة والمراجعة فقط");
    expect(source).toContain("<GroupPermissionsPanel readOnly={!canManage} />");
    expect(source).toContain("<UserPermissionsPanel readOnly={!canManage} />");
    // Management shortcut button to setup users must be gated by canManage
    expect(source).toMatch(/\{canManage\s*&&\s*\([\s\S]*?\/setup\?tab=users/);
  });

  it("GroupPermissionsPanel.tsx enforces defense-in-depth isReadOnly across all mutation handlers, controls, modals, and ScreenPermissionRow", () => {
    const source = readSource(path.join(RBAC_DIR, "GroupPermissionsPanel.tsx"));

    // Prop and defense-in-depth guard
    expect(source).toContain("readOnly?: boolean");
    expect(source).toContain('Boolean(readOnly) || !canManageModule(currentRole, "rbac")');

    // Early return guards inside every write handler
    const requiredHandlers = [
      "handleUpdateScreenPermission",
      "handleToggleDomain",
      "handleSetAllFullAccess",
      "handleSetAllReadOnly",
      "handleClearAllPermissions",
      "handleDeleteGroup",
    ];
    for (const handler of requiredHandlers) {
      const handlerRegex = new RegExp(
        `const\\s+${handler}\\s*=\\s*\\([^)]*\\)\\s*=>\\s*\\{\\s*if\\s*\\(\\s*isReadOnly`
      );
      expect(
        source,
        `${handler} in GroupPermissionsPanel.tsx must immediately guard against isReadOnly`
      ).toMatch(handlerRegex);
    }

    // UI controls disabled or hidden in readOnly mode
    expect(source).toContain("disabled={isReadOnly}");
    expect(source).toContain("readOnly={isReadOnly}");
    expect(source).toMatch(/\{!isReadOnly\s*&&\s*\([\s\S]*?<CreateGroupModal/);
    expect(source).toMatch(/\{!isReadOnly\s*&&\s*\([\s\S]*?<ManageGroupMembersModal/);
    expect(source).toContain("قراءة فقط");
  });

  it("UserPermissionsPanel.tsx enforces defense-in-depth isReadOnly across group toggles, overrides, save bar, and ScreenPermissionRow", () => {
    const source = readSource(path.join(RBAC_DIR, "UserPermissionsPanel.tsx"));

    // Prop and defense-in-depth guard
    expect(source).toContain("readOnly?: boolean");
    expect(source).toContain('Boolean(readOnly) || !canManageModule(currentRole, "rbac")');

    // Early return guards inside every write handler
    const requiredHandlers = [
      "handleToggleGroup",
      "handleUpdateUserScreen",
      "handleResetOverrides",
    ];
    for (const handler of requiredHandlers) {
      const handlerRegex = new RegExp(
        `const\\s+${handler}\\s*=\\s*\\([^)]*\\)\\s*=>\\s*\\{\\s*if\\s*\\(\\s*isReadOnly`
      );
      expect(
        source,
        `${handler} in UserPermissionsPanel.tsx must immediately guard against isReadOnly`
      ).toMatch(handlerRegex);
    }

    // Group toggle containers & checkboxes locked when readOnly
    expect(source).toContain("aria-disabled={isReadOnly}");
    expect(source).toContain("onClick={isReadOnly ? undefined :");
    expect(source).toContain("disabled={isReadOnly}");
    expect(source).toContain("readOnly={isReadOnly}");
    expect(source).toContain("!isReadOnly && hasAnyOverrides");
    expect(source).toContain("قراءة فقط");
  });

  it("ScreenPermissionRow.tsx blocks all permission mutations and disables all 6 toggle controls when readOnly is true", () => {
    const source = readSource(path.join(RBAC_DIR, "ScreenPermissionRow.tsx"));

    expect(source).toContain("readOnly?: boolean");

    // Early return guards on all 4 mutation callbacks
    const requiredHandlers = [
      "handleToggleMaster",
      "handleToggleAction",
      "handleSetFull",
      "handleSetReadOnly",
    ];
    for (const handler of requiredHandlers) {
      const handlerRegex = new RegExp(
        `const\\s+${handler}\\s*=\\s*\\([^)]*\\)\\s*=>\\s*\\{\\s*if\\s*\\(\\s*readOnly\\s*\\)\\s*return;`
      );
      expect(
        source,
        `${handler} in ScreenPermissionRow.tsx must immediately return when readOnly is true`
      ).toMatch(handlerRegex);
    }

    // Master toggle + 5 granular action chips (view, create, edit, delete, approveExport) = 6 disabled={readOnly} buttons
    const disabledCount = (source.match(/disabled=\{readOnly\}/g) ?? []).length;
    expect(disabledCount).toBeGreaterThanOrEqual(6);

    // Row quick-preset buttons ("كامل" / "قراءة") hidden when readOnly
    expect(source).toMatch(/\{!readOnly\s*&&\s*\([\s\S]*?handleSetFull[\s\S]*?handleSetReadOnly/);
  });
});

// ============================================================================
// 2. P0 SECURITY: TALENT & ENGAGEMENT IDENTITY & TENANT ISOLATION
// ============================================================================

describe("Sprint 2 P0 — Talent & Engagement Identity & Tenant Scope Security", () => {
  it("contains zero occurrences of employees[0], empData[0], or arbitrary .from('companies').select('id').limit(1) across src/components/talent/", () => {
    const files = listCodeFiles(TALENT_DIR);
    expect(files.length).toBeGreaterThanOrEqual(5);

    const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
      { label: "employees[0]", regex: /\bemployees\s*\[\s*0\s*\]/ },
      { label: "empData[0]", regex: /\bempData\s*\[\s*0\s*\]/ },
      {
        label: '.from("companies").select("id").limit(1)',
        regex: /\.from\(\s*["']companies["']\s*\)\s*\.select\(\s*["']id["']\s*\)\s*\.limit\(\s*1\s*\)/,
      },
    ];

    for (const filePath of files) {
      const source = readSource(filePath);
      const rel = path.relative(REPO_ROOT, filePath);
      for (const { label, regex } of forbiddenPatterns) {
        expect(source, `Forbidden pattern ${label} found in ${rel}`).not.toMatch(regex);
      }
    }
  });

  it("contains zero occurrences of employees[0], empData[0], or arbitrary .from('companies').select('id').limit(1) across src/components/engagement/", () => {
    const files = listCodeFiles(ENGAGEMENT_DIR);
    expect(files.length).toBeGreaterThanOrEqual(5);

    const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
      { label: "employees[0]", regex: /\bemployees\s*\[\s*0\s*\]/ },
      { label: "empData[0]", regex: /\bempData\s*\[\s*0\s*\]/ },
      {
        label: '.from("companies").select("id").limit(1)',
        regex: /\.from\(\s*["']companies["']\s*\)\s*\.select\(\s*["']id["']\s*\)\s*\.limit\(\s*1\s*\)/,
      },
    ];

    for (const filePath of files) {
      const source = readSource(filePath);
      const rel = path.relative(REPO_ROOT, filePath);
      for (const { label, regex } of forbiddenPatterns) {
        expect(source, `Forbidden pattern ${label} found in ${rel}`).not.toMatch(regex);
      }
    }
  });

  it("binds TalentView, EngagementView, and actor-scoped modals to AppContext company?.id and currentUser?.id with tenant-scoped queries", () => {
    const talentView = readSource(path.join(TALENT_DIR, "TalentView.tsx"));
    expect(talentView).toContain("useApp()");
    expect(talentView).toContain("propCompanyId || company?.id");
    expect(talentView).toContain("currentUser?.id");
    expect(talentView).toContain('.eq("company_id", companyId)');
    expect(talentView).toContain('canManageModule(currentRole, "talent")');

    const engagementView = readSource(path.join(ENGAGEMENT_DIR, "EngagementView.tsx"));
    expect(engagementView).toContain("useApp()");
    expect(engagementView).toContain("propCompanyId || company?.id");
    expect(engagementView).toContain("currentUser?.id");
    expect(engagementView).toContain('.eq("company_id", companyId)');
    expect(engagementView).toContain('canManageModule(currentRole, "engagement")');

    // Interactive modals must bind actor identity from currentUser?.id rather than defaulting to arbitrary employees
    const actorBoundModals = [
      path.join(TALENT_DIR, "InternalApplicationModal.tsx"),
      path.join(ENGAGEMENT_DIR, "SendRecognitionModal.tsx"),
      path.join(ENGAGEMENT_DIR, "TakeSurveyModal.tsx"),
      path.join(ENGAGEMENT_DIR, "NominateCampaignModal.tsx"),
    ];
    for (const modalPath of actorBoundModals) {
      const modalSrc = readSource(modalPath);
      expect(modalSrc, `${path.basename(modalPath)} must consume useApp()`).toContain("useApp()");
      expect(modalSrc, `${path.basename(modalPath)} must resolve company?.id`).toContain("company?.id");
      expect(modalSrc, `${path.basename(modalPath)} must resolve currentUser?.id`).toContain("currentUser?.id");
    }

    // Verify auditor and employee cannot manage talent or engagement
    expect(canManageTalent("auditor")).toBe(false);
    expect(canManageTalent("employee")).toBe(false);
    expect(canManageEngagement("auditor")).toBe(false);
    expect(canManageEngagement("employee")).toBe(false);
  });
});

// ============================================================================
// 3. SPRINT 2 MARKET LAUNCH SPECS & P0-4 MIGRATION SOURCE REGISTER
// ============================================================================

describe("Sprint 2 Deliverables — Market Launch Specs & P0-4 Migration Source Register", () => {
  it("verifies all 5 Sprint 2 Market Launch specs (01..05-*.md) exist and are substantial non-empty documents", () => {
    for (const fileName of EXPECTED_MARKET_LAUNCH_SPECS) {
      const filePath = path.join(MARKET_LAUNCH_DIR, fileName);
      const content = readSource(filePath);
      expect(content.trim().length, `${fileName} must be non-empty`).toBeGreaterThan(1000);
    }
  });

  it("verifies docs/MIGRATION_SOURCE_REGISTER.md exists, is non-empty, and accurately registers both migration tracks", () => {
    const registerContent = readSource(MIGRATION_REGISTER_PATH);
    expect(registerContent.trim().length).toBeGreaterThan(2000);

    // Must document both migration directories & exact live SQL counts
    const drizzleSqlFiles = fs
      .readdirSync(DRIZZLE_MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const supabaseSqlFiles = fs
      .readdirSync(SUPABASE_MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    expect(drizzleSqlFiles.length).toBeGreaterThanOrEqual(15);
    expect(supabaseSqlFiles.length).toBeGreaterThanOrEqual(89);

    expect(registerContent).toContain("drizzle/migrations/");
    expect(registerContent).toContain("supabase/migrations/");
    expect(registerContent).toContain(String(drizzleSqlFiles.length));
    expect(registerContent).toContain(String(supabaseSqlFiles.length));

    // Must list the earliest and latest migration in both tracks
    expect(registerContent).toContain(drizzleSqlFiles[0]);
    expect(registerContent).toContain(drizzleSqlFiles[drizzleSqlFiles.length - 1]);
    expect(registerContent).toContain(supabaseSqlFiles[0]);
    expect(registerContent).toContain(supabaseSqlFiles[supabaseSqlFiles.length - 1]);

    // Must cover P0-4 required sections: overlapping concerns, single source of truth, and fresh/staging verification
    expect(registerContent).toContain("P0-4");
    expect(registerContent).toContain("Single Source of Truth");
    expect(registerContent).toContain("SECURITY DEFINER");
    expect(registerContent).toContain("supabase db reset");
  });
});
