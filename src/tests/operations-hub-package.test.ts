import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  canAccessModule,
  canManageModule,
  shouldShowInSidebar,
} from "../lib/auth/permissions";
import {
  OPERATIONS_HUB_SCREENS,
  canAccessOperationScreen,
  canManageOperationScreen,
  getAccessibleOperationScreens,
  resolveAuthorizedOperationScreen,
} from "../lib/domains/operations/operations-hub-config";
import { MODULE_ROUTE_MAP, LEGACY_HASH_MAP, getLegacyHashRedirect } from "../lib/router/legacy-hash";

function readSrc(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), "utf8");
}

describe("Unified HR Transactions & Actions (المعاملات والإجراءات) — Architecture & Zero-Trust RBAC", () => {
  it("registers all 6 operational units in exact sequence with clean routing and hash compatibility", () => {
    expect(OPERATIONS_HUB_SCREENS.map((s) => s.id)).toEqual([
      "leaves",
      "permissions",
      "loans",
      "investigations",
      "surveys_circulars",
      "payroll",
    ]);

    expect(OPERATIONS_HUB_SCREENS.filter((s) => s.domain === "admin").map((s) => s.id)).toEqual([
      "leaves",
      "permissions",
      "investigations",
      "surveys_circulars",
    ]);
    expect(OPERATIONS_HUB_SCREENS.filter((s) => s.domain === "finance").map((s) => s.id)).toEqual([
      "loans",
      "payroll",
    ]);

    expect(MODULE_ROUTE_MAP.operations_hub).toBe("/operations-hub");
    expect(MODULE_ROUTE_MAP["operations-hub"]).toBe("/operations-hub");
    expect(LEGACY_HASH_MAP["#operations-hub"]).toBe("/operations-hub");
    expect(getLegacyHashRedirect("#operations-hub")).toBe("/operations-hub");
  });

  it("enforces strict RBAC isolation: blocks employee & line_manager from the executive Operations Hub", () => {
    expect(canAccessModule("employee", "operations_hub")).toBe(false);
    expect(canManageModule("employee", "operations_hub")).toBe(false);
    expect(shouldShowInSidebar("employee", "operations_hub")).toBe(false);
    expect(getAccessibleOperationScreens("employee")).toEqual([]);

    expect(canAccessModule("line_manager", "operations_hub")).toBe(false);
    expect(canManageModule("line_manager", "operations_hub")).toBe(false);
    expect(shouldShowInSidebar("line_manager", "operations_hub")).toBe(false);
    expect(getAccessibleOperationScreens("line_manager")).toEqual([]);

    // URL tampering by employee or line_manager resolves to null screen and flags deniedRequested
    expect(resolveAuthorizedOperationScreen("employee", "payroll")).toEqual({
      screen: null,
      deniedRequested: "payroll",
    });
    expect(resolveAuthorizedOperationScreen("line_manager", "investigations")).toEqual({
      screen: null,
      deniedRequested: "investigations",
    });
  });

  it("enforces zero-trust per-tab access and blocks URL tampering across operational roles", () => {
    // Super Admin & HR Manager get all 6 units with full management authority
    expect(getAccessibleOperationScreens("super_admin").map((s) => s.id)).toHaveLength(6);
    expect(getAccessibleOperationScreens("hr_manager").map((s) => s.id)).toHaveLength(6);
    expect(canManageOperationScreen("hr_manager", "investigations")).toBe(true);
    expect(canManageOperationScreen("hr_manager", "payroll")).toBe(true);

    // Payroll Officer gets leaves, permissions, loans, payroll — NEVER investigations or surveys_circulars
    const payrollScreens = getAccessibleOperationScreens("payroll_officer").map((s) => s.id);
    expect(payrollScreens).toContain("loans");
    expect(payrollScreens).toContain("payroll");
    expect(payrollScreens).not.toContain("investigations");
    expect(payrollScreens).not.toContain("surveys_circulars");

    // Manual URL tampering ?screen=investigations by payroll_officer must be blocked cleanly
    const tampered = resolveAuthorizedOperationScreen("payroll_officer", "investigations");
    expect(tampered.deniedRequested).toBe("investigations");
    expect(tampered.screen).not.toBe("investigations");
    expect(tampered.screen).toBe("leaves");

    // Attendance Officer sees leaves + permissions only — NEVER loans, payroll, or investigations
    const attScreens = getAccessibleOperationScreens("attendance_officer").map((s) => s.id);
    expect(attScreens).toEqual(["leaves", "permissions"]);
    expect(canAccessOperationScreen("attendance_officer", "payroll")).toBe(false);
    expect(canAccessOperationScreen("attendance_officer", "loans")).toBe(false);
    expect(canAccessOperationScreen("attendance_officer", "investigations")).toBe(false);

    // Auditor can view all 6 units strictly read-only (zero manage permissions)
    expect(getAccessibleOperationScreens("auditor")).toHaveLength(6);
    for (const s of OPERATIONS_HUB_SCREENS) {
      expect(canManageOperationScreen("auditor", s.id), `auditor must be read-only on ${s.id}`).toBe(
        false,
      );
    }
    expect(canManageModule("auditor", "operations_hub")).toBe(false);
  });

  it("wraps /operations-hub route in RouteGuard and consolidates all 6 operations in AppSidebar", () => {
    const routeSrc = readSrc("src/routes/_authenticated/operations-hub.tsx");
    const hubSrc = readSrc("src/components/operations/OperationsHubCenter.tsx");
    const circularsSrc = readSrc("src/components/operations/SurveysAndCircularsPanel.tsx");
    const sidebarSrc = readSrc("src/components/layout/AppSidebar.tsx");
    const layoutSrc = readSrc("src/components/layout/AppLayout.tsx");

    expect(routeSrc).toContain('createFileRoute("/_authenticated/operations-hub")');
    expect(routeSrc).toContain('<RouteGuard moduleId="operations_hub"');
    expect(routeSrc).toContain("resolveAuthorizedOperationScreen");

    // Zero-trust gating inside OperationsHubCenter before firing ER or docs queries
    expect(hubSrc).toContain('data-testid="operations-hub-center"');
    expect(hubSrc).toContain('data-testid="operations-rbac-denied-banner"');
    expect(hubSrc).toContain('useErKpis(canSeeInvestigations ? company?.id || "" : "")');
    expect(hubSrc).toContain("useCompanyDocs(canSeeCirculars ? company?.id : undefined)");

    // Unified Circulars & Surveys panel uses private ManagedAttachmentUploader (no raw external URL input)
    expect(circularsSrc).toContain('data-testid="surveys-and-circulars-panel"');
    expect(circularsSrc).toContain('bucket="company-documents"');
    expect(circularsSrc).toContain("createSignedDownloadUrl");
    expect(circularsSrc).toContain("canManageDocuments(currentRole)");

    // AppSidebar organizes all executive modules into clean collapsible domain pillars (collapsed by default)
    expect(sidebarSrc).toContain("الشؤون الإدارية");
    expect(sidebarSrc).toContain("الشؤون المالية والرواتب");
    expect(sidebarSrc).toContain("التهيئة واللوائح وإعدادات النظام");
    expect(sidebarSrc).toContain('testId: "sidebar-pillar-admin"');
    expect(sidebarSrc).toContain('testId: "sidebar-pillar-finance"');
    expect(sidebarSrc).toContain('testId: "sidebar-pillar-setup"');
    expect(sidebarSrc).toContain("const [openMenus, setOpenMenus] = React.useState<Record<string, boolean>>({});");
    expect(sidebarSrc).toContain('route: "/operations-hub?screen=leaves"');
    expect(sidebarSrc).toContain('route: "/operations-hub?screen=permissions"');
    expect(sidebarSrc).toContain('route: "/operations-hub?screen=loans"');
    expect(sidebarSrc).toContain('route: "/operations-hub?screen=investigations"');
    expect(sidebarSrc).toContain('route: "/operations-hub?screen=surveys_circulars"');
    expect(sidebarSrc).toContain('route: "/operations-hub?screen=payroll"');
    expect(hubSrc).toContain('data-testid="operations-domain-filter"');

    // AppLayout supports reactive query-string navigation & passes currentSearch to AppSidebar
    expect(layoutSrc).toContain("currentSearch={searchStr}");
  });

  it("hardens company_documents RLS migration and removes legacy USING(true) read policy", () => {
    const migrationSrc = readSrc(
      "supabase/migrations/20270102140000_harden_company_documents_circulars_rls.sql",
    );
    expect(migrationSrc).toContain("DROP POLICY IF EXISTS company_docs_read ON public.company_documents");
    expect(migrationSrc).toContain("CREATE POLICY company_documents_select");
    expect(migrationSrc).toContain("doc_state = 'published'");
    expect(migrationSrc).toContain("e.company_id IS NOT NULL");
    expect(migrationSrc).toContain("can_access_core_company(company_id)");
    expect(migrationSrc).toContain("CREATE OR REPLACE FUNCTION public.sync_company_document_ack_count()");
    expect(migrationSrc).toContain("SET search_path = public, pg_temp");
  });
});
