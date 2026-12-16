// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SPRINT 4 UNIFIED RBAC CONTRACT & PILOT LAUNCH PACK VERIFICATION SUITE
// src/tests/sprint4-rbac-and-pilot-pack.test.ts
// ============================================================================

import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import {
  moduleAccess,
  REGISTERED_MODULE_IDS,
  canAccessModule,
  canManageModule,
  canManageCountryPacks,
} from "../lib/auth/permissions";
import {
  ALL_SYSTEM_SCREENS,
  AUXILIARY_ADMIN_SCREENS,
  ALL_REGISTERED_SYSTEM_SCREENS,
  INITIAL_ENTERPRISE_GROUPS,
  getSystemScreenById,
  buildDefaultScreenPermissionsForRole,
} from "../lib/auth/rbac-definitions";
import type { UserRole } from "../types";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const PILOT_PACK_DIR = path.join(REPO_ROOT, "docs", "pilot-pack");

const ALL_ROLES: readonly UserRole[] = [
  "super_admin",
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

const PILOT_PACK_FILES = [
  "01-multi-tenant-staging-uat.md",
  "02-pilot-onboarding-playbook.md",
  "03-golden-payroll-cases-7countries.md",
  "04-saas-packaging-and-pricing-spec.md",
  "05-pdpl-compliance-pack.md",
] as const;

function readDoc(fileName: string): string {
  const filePath = path.join(PILOT_PACK_DIR, fileName);
  expect(fs.existsSync(filePath), `Missing pilot pack document: ${fileName}`).toBe(true);
  const content = fs.readFileSync(filePath, "utf-8");
  expect(content.trim().length, `Pilot pack document ${fileName} must not be empty`).toBeGreaterThan(2000);
  return content;
}

// ============================================================================
// 1. UNIFIED RBAC SOURCE OF TRUTH CONTRACT
// ============================================================================

describe("Sprint 4 — Unified RBAC Source of Truth Contract", () => {
  it("ALL_REGISTERED_SYSTEM_SCREENS covers all 32 registered modules (M01–M32) in exact 1-to-1 sync with permissions.ts", () => {
    expect(ALL_SYSTEM_SCREENS).toHaveLength(29);
    expect(AUXILIARY_ADMIN_SCREENS).toHaveLength(3);
    expect(ALL_REGISTERED_SYSTEM_SCREENS).toHaveLength(32);
    expect(REGISTERED_MODULE_IDS).toHaveLength(32);

    // Exact sequential codes M01..M32 without gaps or duplicates
    const codes = ALL_REGISTERED_SYSTEM_SCREENS.map((s) => s.code);
    const expectedCodes = Array.from({ length: 32 }, (_, idx) => `M${String(idx + 1).padStart(2, "0")}`);
    expect(codes).toEqual(expectedCodes);

    // Exact 1-to-1 module ID synchronization with moduleAccess in permissions.ts
    const screenIds = ALL_REGISTERED_SYSTEM_SCREENS.map((s) => s.id).sort();
    const permissionIds = [...REGISTERED_MODULE_IDS].sort();
    expect(screenIds).toEqual(permissionIds);
    expect(Object.keys(moduleAccess).sort()).toEqual(screenIds);

    // Explicitly confirm critical administrative & enterprise modules exist
    const criticalModules = [
      "data_update",
      "setup",
      "probation",
      "ai_copilot",
      "employee_relations",
      "country_packs",
    ] as const;
    for (const modId of criticalModules) {
      expect(getSystemScreenById(modId), `Module ${modId} must be registered`).toBeDefined();
      // Kebab-case lookup normalization must resolve to the same screen config
      const kebab = modId.replace(/_/g, "-");
      expect(getSystemScreenById(kebab)?.id).toBe(modId);
    }

    // Every initial enterprise group defines entries for all 32 registered modules
    for (const group of INITIAL_ENTERPRISE_GROUPS) {
      const missingInGroup = screenIds.filter((id) => !(id in group.screens));
      expect(
        missingInGroup,
        `Permission group ${group.code} is missing screen entries: ${missingInGroup.join(", ")}`
      ).toEqual([]);
    }
  });

  it("enforces consistent country_packs access between canAccessModule (permissions.ts) and INITIAL_ENTERPRISE_GROUPS (rbac-definitions.ts)", () => {
    // Canonical allowed roles in permissions.ts
    const allowedCountryPackRoles: UserRole[] = [
      "super_admin",
      "hr_manager",
      "payroll_officer",
      "finance_officer",
      "auditor",
    ];
    const deniedCountryPackRoles: UserRole[] = [
      "attendance_officer",
      "line_manager",
      "recruiter",
      "performance_lead",
      "employee",
    ];

    for (const role of allowedCountryPackRoles) {
      expect(canAccessModule(role, "country_packs")).toBe(true);
      expect(canAccessModule(role, "country-packs")).toBe(true);
    }
    for (const role of deniedCountryPackRoles) {
      expect(canAccessModule(role, "country_packs")).toBe(false);
      expect(canAccessModule(role, "country-packs")).toBe(false);
      expect(canManageModule(role, "country_packs")).toBe(false);
      expect(canManageCountryPacks(role)).toBe(false);
    }

    // Auditor has view-only access to country_packs (no management/mutation)
    expect(canAccessModule("auditor", "country_packs")).toBe(true);
    expect(canManageModule("auditor", "country_packs")).toBe(false);
    expect(canManageCountryPacks("auditor")).toBe(false);

    // Cross-check every group in INITIAL_ENTERPRISE_GROUPS against its mapped canonical role
    const groupRoleMap: Array<{ groupCode: string; canonicalRole: UserRole }> = [
      { groupCode: "super_admin", canonicalRole: "super_admin" },
      { groupCode: "hr_manager", canonicalRole: "hr_manager" },
      { groupCode: "payroll_finance", canonicalRole: "payroll_officer" },
      { groupCode: "line_managers", canonicalRole: "line_manager" },
      { groupCode: "attendance_operations", canonicalRole: "attendance_officer" },
      { groupCode: "general_employees", canonicalRole: "employee" },
    ];

    for (const { groupCode, canonicalRole } of groupRoleMap) {
      const group = INITIAL_ENTERPRISE_GROUPS.find((g) => g.code === groupCode);
      expect(group, `Expected group ${groupCode} in INITIAL_ENTERPRISE_GROUPS`).toBeDefined();

      const expectedView = canAccessModule(canonicalRole, "country_packs");
      const expectedManage = canManageModule(canonicalRole, "country_packs");
      const cpPerm = group!.screens.country_packs;

      expect(cpPerm.view, `Group ${groupCode} country_packs.view mismatch`).toBe(expectedView);
      expect(cpPerm.create, `Group ${groupCode} country_packs.create mismatch`).toBe(expectedManage);
      expect(cpPerm.edit, `Group ${groupCode} country_packs.edit mismatch`).toBe(expectedManage);
    }
  });

  it("buildDefaultScreenPermissionsForRole agrees 100% with canAccessModule and canManageModule across all 10 roles and 32 modules", () => {
    for (const role of ALL_ROLES) {
      const permMap = buildDefaultScreenPermissionsForRole(role);
      expect(Object.keys(permMap)).toHaveLength(32);

      for (const screen of ALL_REGISTERED_SYSTEM_SCREENS) {
        const expectedView = canAccessModule(role, screen.id);
        const expectedManage = canManageModule(role, screen.id);
        const actual = permMap[screen.id];

        expect(actual, `Missing permission entry for ${role}:${screen.id}`).toBeDefined();
        expect(actual.view, `${role}:${screen.id} view`).toBe(expectedView);
        expect(actual.create, `${role}:${screen.id} create`).toBe(expectedManage);
        expect(actual.edit, `${role}:${screen.id} edit`).toBe(expectedManage);
        expect(actual.delete, `${role}:${screen.id} delete`).toBe(
          expectedManage && role === "super_admin"
        );
        expect(actual.approveExport, `${role}:${screen.id} approveExport`).toBe(
          expectedManage || (expectedView && role === "auditor")
        );

        // Safety invariant: auditor must never receive create/edit/delete permissions on any module
        if (role === "auditor") {
          expect(actual.create).toBe(false);
          expect(actual.edit).toBe(false);
          expect(actual.delete).toBe(false);
        }
      }
    }
  });
});

// ============================================================================
// 2. SPRINT 4 PILOT LAUNCH PACK DELIVERABLES CONTRACT
// ============================================================================

describe("Sprint 4 — Pilot Launch Pack Deliverables Verification (docs/pilot-pack/01..05)", () => {
  it("verifies all 5 Pilot Launch Pack documents exist and are substantial non-empty artifacts", () => {
    for (const fileName of PILOT_PACK_FILES) {
      readDoc(fileName);
    }
  });

  it("01-multi-tenant-staging-uat.md defines all 20 Multi-Tenant UAT scenarios (UAT-MT-01 through UAT-MT-20)", () => {
    const content = readDoc("01-multi-tenant-staging-uat.md");
    for (let i = 1; i <= 20; i++) {
      const id = `UAT-MT-${String(i).padStart(2, "0")}`;
      expect(content, `Missing UAT scenario ${id}`).toContain(id);
    }
  });

  it("02-pilot-onboarding-playbook.md defines the 48-hour white-glove pilot onboarding timeline and checkpoints", () => {
    const content = readDoc("02-pilot-onboarding-playbook.md");
    expect(content).toContain("48");
    expect(content).toContain("White-Glove");
    expect(content).toContain("Checkpoint");
    expect(content).toMatch(/T-24h|00:00|24/);
  });

  it("03-golden-payroll-cases-7countries.md defines all 10 Golden Test Cases (GTC-01 through GTC-10) covering all 7 target countries", () => {
    const content = readDoc("03-golden-payroll-cases-7countries.md");
    for (let i = 1; i <= 10; i++) {
      const id = `GTC-${String(i).padStart(2, "0")}`;
      expect(content, `Missing Golden Payroll Case ${id}`).toContain(id);
    }
    for (const currency of ["SAR", "EGP", "AED", "QAR", "KWD", "BHD", "OMR"]) {
      expect(content, `Golden payroll pack must cover currency ${currency}`).toContain(currency);
    }
  });

  it("04-saas-packaging-and-pricing-spec.md defines 3 commercial SaaS tiers and PlanFeatureFlags schema", () => {
    const content = readDoc("04-saas-packaging-and-pricing-spec.md");
    expect(content).toContain("MadarX Growth");
    expect(content).toContain("MadarX Enterprise");
    expect(content).toContain("Multi-Country & Sovereign AI");
    expect(content).toContain("PlanFeatureFlags");
    expect(content).toContain("ZATCA");
  });

  it("05-pdpl-compliance-pack.md includes SDAIA PDPL core governance artifacts (Privacy Notice, RoPA, DSAR, and DPA)", () => {
    const content = readDoc("05-pdpl-compliance-pack.md");
    expect(content).toContain("PDPL");
    expect(content).toContain("RoPA");
    expect(content).toContain("DSAR");
    expect(content).toContain("DPA");
  });
});
