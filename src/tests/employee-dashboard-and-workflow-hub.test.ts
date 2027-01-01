import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  canAccessModule,
  shouldShowInSidebar,
  EMPLOYEE_UNIFIED_IN_WORKFLOW_MODULES,
} from "../lib/auth/permissions";
import {
  CANONICAL_REQUEST_CATALOG,
  REQUEST_SERVICE_GROUPS,
  getRequestCatalogItem,
} from "../lib/domains/workflow/request-catalog";
import { requestProblem } from "../components/workflow/workflow-form";

function readSource(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), "utf8");
}

describe("Employee Personal Dashboard Isolation & Unified Workflow Hub", () => {
  it("routes employee role in DashboardView strictly to EmployeePersonalDashboard without executive widgets", () => {
    const dashSrc = readSource("src/components/dashboard/DashboardView.tsx");
    const empDashSrc = readSource("src/components/dashboard/EmployeePersonalDashboard.tsx");
    const radarSrc = readSource("src/components/dashboard/HrProactiveAlertsRadar.tsx");

    // DashboardView dispatches employee role BEFORE ExecutiveDashboardView mounts
    expect(dashSrc).toContain('if (currentRole === "employee")');
    expect(dashSrc).toContain("<EmployeePersonalDashboard onNavigate={onNavigate} />");

    // HrProactiveAlertsRadar also defends against employee role
    expect(radarSrc).toContain('if (currentRole === "employee")');

    // EmployeePersonalDashboard must NEVER expose org-wide executive HR metrics
    expect(empDashSrc).toContain('data-testid="employee-personal-dashboard"');
    expect(empDashSrc).toContain('data-testid="employee-personal-kpis"');
    expect(empDashSrc).not.toContain("إجمالي الموظفين");
    expect(empDashSrc).not.toContain("نسبة التوطين");
    expect(empDashSrc).not.toContain("نطاقات");
    expect(empDashSrc).not.toContain("ExecutiveComplianceOverviewCard");
    expect(empDashSrc).not.toContain("HrProactiveAlertsRadar");
    expect(empDashSrc).not.toContain("مسير الرواتب (WPS)");
    expect(empDashSrc).not.toContain("حالة الربط والمنصات الحكومية");

    // EmployeePersonalDashboard links directly into unified /workflows hubs
    expect(empDashSrc).toContain("/workflows?tab=leaves");
    expect(empDashSrc).toContain("/workflows?tab=loans");
    expect(empDashSrc).toContain("/workflows?requestType=dependents_request");
    expect(empDashSrc).toContain("/workflows?requestType=aid_allowance");
  });

  it("unifies leaves, loans, and expenses inside /workflows in the employee sidebar while preserving HR/admin access", () => {
    expect(EMPLOYEE_UNIFIED_IN_WORKFLOW_MODULES.has("leaves")).toBe(true);
    expect(EMPLOYEE_UNIFIED_IN_WORKFLOW_MODULES.has("loans")).toBe(true);
    expect(EMPLOYEE_UNIFIED_IN_WORKFLOW_MODULES.has("expenses")).toBe(true);

    // Employee sidebar hides standalone leaves/loans/expenses because they live inside /workflows
    expect(shouldShowInSidebar("employee", "leaves")).toBe(false);
    expect(shouldShowInSidebar("employee", "loans")).toBe(false);
    expect(shouldShowInSidebar("employee", "expenses")).toBe(false);
    expect(shouldShowInSidebar("employee", "workflow")).toBe(true);
    expect(shouldShowInSidebar("employee", "dashboard")).toBe(true);
    expect(shouldShowInSidebar("employee", "attendance")).toBe(true);
    expect(shouldShowInSidebar("employee", "ess")).toBe(true);

    // HR, Super Admin, and Payroll keep full standalone operational sidebar access
    expect(shouldShowInSidebar("super_admin", "leaves")).toBe(true);
    expect(shouldShowInSidebar("super_admin", "loans")).toBe(true);
    expect(shouldShowInSidebar("hr_manager", "leaves")).toBe(true);
    expect(shouldShowInSidebar("hr_manager", "loans")).toBe(true);
    expect(shouldShowInSidebar("payroll_officer", "loans")).toBe(true);

    // Direct route access remains non-breaking for deep links
    expect(canAccessModule("employee", "leaves")).toBe(true);
    expect(canAccessModule("employee", "loans")).toBe(true);

    // AppSidebar and CommandPalette enforce shouldShowInSidebar & employee directory privacy
    const sidebarSrc = readSource("src/components/layout/AppSidebar.tsx");
    const cmdSrc = readSource("src/components/layout/CommandPalette.tsx");
    expect(sidebarSrc).toContain("shouldShowInSidebar(currentRole, item.id)");
    expect(cmdSrc).toContain("shouldShowInSidebar(currentRole, item.id)");
    expect(cmdSrc).toContain('canAccessModule(currentRole, "employees")');
  });

  it("organizes all 14 service request types into 4 categorized groups inside WorkflowView with embedded leaves & loans", () => {
    expect(REQUEST_SERVICE_GROUPS).toHaveLength(4);
    expect(CANONICAL_REQUEST_CATALOG.length).toBeGreaterThanOrEqual(14);

    const requiredCodes = [
      "leave",
      "loan_advance",
      "dependents_request",
      "aid_allowance",
      "expense_claim",
      "salary_certificate",
      "document_request",
      "attendance_correction",
      "permission_request",
      "overtime",
      "shift_swap",
      "asset_request",
      "general",
      "resignation",
    ] as const;

    for (const code of requiredCodes) {
      const item = getRequestCatalogItem(code);
      expect(item.code).toBe(code);
      expect(item.active).toBe(true);
      expect(item.nameAr.length).toBeGreaterThan(2);
    }

    // Legacy baseline DB enum names normalize seamlessly
    expect(getRequestCatalogItem("advance").code).toBe("loan_advance");
    expect(getRequestCatalogItem("attendance_fix").code).toBe("attendance_correction");
    expect(getRequestCatalogItem("expense").code).toBe("expense_claim");

    const wfSrc = readSource("src/components/workflow/WorkflowView.tsx");
    expect(wfSrc).toContain('data-testid="workflow-service-catalog-panel"');
    expect(wfSrc).toContain('data-testid="workflow-tab-catalog"');
    expect(wfSrc).toContain('data-testid="workflow-tab-leaves"');
    expect(wfSrc).toContain('data-testid="workflow-tab-loans"');
    expect(wfSrc).toContain("<WorkflowEmbeddedLeavesPanel />");
    expect(wfSrc).toContain("<WorkflowEmbeddedLoansPanel />");
  });

  it("validates new request categories accurately via requestProblem", () => {
    expect(requestProblem("aid_allowance", "", "", "", "")).toBe("أدخل مبلغًا أكبر من صفر");
    expect(requestProblem("aid_allowance", "", "", 1500, "")).toBe("");
    expect(requestProblem("permission_request", "", "", "", "")).toBe("حدّد تاريخ الطلب");
    expect(requestProblem("permission_request", "2027-01-10", "", "", 2)).toBe("");
    expect(requestProblem("dependents_request", "", "", "", "")).toBe("");
    expect(requestProblem("general", "", "", "", "")).toBe("");
  });
});
