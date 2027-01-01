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

describe("Employee Personal Dashboard Isolation, RBAC Hardening & Calm 2x2 Workflow Hub", () => {
  it("routes employee role in DashboardView strictly to EmployeePersonalDashboard without executive widgets", () => {
    const dashSrc = readSource("src/components/dashboard/DashboardView.tsx");
    const empDashSrc = readSource("src/components/dashboard/EmployeePersonalDashboard.tsx");
    const radarSrc = readSource("src/components/dashboard/HrProactiveAlertsRadar.tsx");

    expect(dashSrc).toContain('if (currentRole === "employee")');
    expect(dashSrc).toContain("<EmployeePersonalDashboard onNavigate={onNavigate} />");
    expect(radarSrc).toContain('if (!canManageModule(currentRole, "employees"))');

    expect(empDashSrc).toContain('data-testid="employee-personal-dashboard"');
    expect(empDashSrc).toContain('data-testid="employee-personal-kpis"');
    expect(empDashSrc).not.toContain("إجمالي الموظفين");
    expect(empDashSrc).not.toContain("نسبة التوطين");
    expect(empDashSrc).not.toContain("نطاقات");
    expect(empDashSrc).not.toContain("ExecutiveComplianceOverviewCard");
    expect(empDashSrc).not.toContain("HrProactiveAlertsRadar");
    expect(empDashSrc).not.toContain("مسير الرواتب (WPS)");
    expect(empDashSrc).not.toContain("حالة الربط والمنصات الحكومية");

    expect(empDashSrc).toContain("/workflows?tab=leaves");
    expect(empDashSrc).toContain("/workflows?tab=loans");
    expect(empDashSrc).toContain("/workflows?requestType=dependents_request");
    expect(empDashSrc).toContain("/workflows?requestType=aid_allowance");
  });

  it("blocks confidential HR/admin modules from employees and keeps a clean 5-item employee sidebar", () => {
    const blockedForEmployee = [
      "compensation",
      "movements",
      "talent",
      "assets",
      "employee_relations",
      "performance",
      "learning",
      "engagement",
      "payroll",
      "employees",
      "rbac",
      "organization",
      "audit",
      "ats",
      "setup",
      "regulations_setup",
      "basic_data_setup",
      "data_update",
      "onboarding",
      "probation",
    ];
    for (const mod of blockedForEmployee) {
      expect(canAccessModule("employee", mod), `employee must not access ${mod}`).toBe(false);
      expect(shouldShowInSidebar("employee", mod), `employee sidebar must hide ${mod}`).toBe(false);
    }

    // Unified workflow modules + executive AI copilot hidden from employee outer sidebar
    expect(EMPLOYEE_UNIFIED_IN_WORKFLOW_MODULES.has("leaves")).toBe(true);
    expect(EMPLOYEE_UNIFIED_IN_WORKFLOW_MODULES.has("loans")).toBe(true);
    expect(EMPLOYEE_UNIFIED_IN_WORKFLOW_MODULES.has("expenses")).toBe(true);
    expect(shouldShowInSidebar("employee", "leaves")).toBe(false);
    expect(shouldShowInSidebar("employee", "loans")).toBe(false);
    expect(shouldShowInSidebar("employee", "expenses")).toBe(false);
    expect(shouldShowInSidebar("employee", "ai_copilot")).toBe(false);

    // Exactly the 5 clean personal employee sidebar items remain visible
    for (const allowed of ["dashboard", "workflow", "ess", "attendance", "documents"]) {
      expect(shouldShowInSidebar("employee", allowed), `employee sidebar must show ${allowed}`).toBe(true);
    }

    // HR, Super Admin, and Payroll keep full standalone operational sidebar access
    expect(shouldShowInSidebar("super_admin", "leaves")).toBe(true);
    expect(shouldShowInSidebar("super_admin", "loans")).toBe(true);
    expect(shouldShowInSidebar("hr_manager", "leaves")).toBe(true);
    expect(shouldShowInSidebar("hr_manager", "loans")).toBe(true);
    expect(shouldShowInSidebar("payroll_officer", "loans")).toBe(true);

    // Direct route access remains non-breaking for deep links (redirects to /workflows for employee)
    expect(canAccessModule("employee", "leaves")).toBe(true);
    expect(canAccessModule("employee", "loans")).toBe(true);

    // AppSidebar, CommandPalette & AppLayout enforce RBAC cleanly
    const sidebarSrc = readSource("src/components/layout/AppSidebar.tsx");
    const cmdSrc = readSource("src/components/layout/CommandPalette.tsx");
    const layoutSrc = readSource("src/components/layout/AppLayout.tsx");
    expect(sidebarSrc).toContain("shouldShowInSidebar(currentRole, item.id)");
    expect(sidebarSrc).toContain("employeeNavGroups");
    expect(cmdSrc).toContain("shouldShowInSidebar(currentRole, item.id)");
    expect(cmdSrc).toContain('canAccessModule(currentRole, "employees")');
    expect(layoutSrc).toContain('canAccessModule(currentRole, "employees")');
  });

  it("removes payroll/admin buttons & org data leaks from Attendance, Documents, and AI Copilot for employees", () => {
    const attSrc = readSource("src/components/attendance/AttendanceView.tsx");
    const attSyncSrc = readSource("src/components/attendance/AttendancePayrollSyncCard.tsx");
    const docSrc = readSource("src/components/documents/DocumentVaultView.tsx");
    const aiSrc = readSource("src/components/ai/AICopilotView.tsx");
    const aiEmpSrc = readSource("src/components/ai/EmployeeAiSummaryPanel.tsx");

    // Attendance hides payroll close pipeline, payroll sync card, and admin tabs from employees
    expect(attSrc).toContain("const isEmployeeSelfMode = currentRole === \"employee\"");
    expect(attSrc).toContain('canAccessModule(currentRole, "payroll")');
    expect(attSyncSrc).toContain('if (currentRole === "employee")');
    expect(attSyncSrc).toContain('canAccessModule(currentRole, "payroll")');

    // Documents blocks company docs, fees KPIs, employee list dropdown, and admin tabs
    expect(docSrc).toContain("!doc.isCompanyDoc");
    expect(docSrc).toContain('doc.visibilityScope !== "hr_only"');

    // AI Copilot & EmployeeAiSummaryPanel block HR executive queries for employees
    expect(aiSrc).toContain('data-testid="ai-copilot-employee-restricted"');
    expect(aiEmpSrc).toContain('canAccessModule(app.currentRole, "employees")');
  });

  it("organizes all 14 service request types into a calm 2x2 hub inside WorkflowView with embedded leaves & loans", () => {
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

    expect(getRequestCatalogItem("advance").code).toBe("loan_advance");
    expect(getRequestCatalogItem("attendance_fix").code).toBe("attendance_correction");
    expect(getRequestCatalogItem("expense").code).toBe("expense_claim");

    const wfSrc = readSource("src/components/workflow/WorkflowView.tsx");
    expect(wfSrc).toContain('data-testid="workflow-service-catalog-panel"');
    expect(wfSrc).toContain('data-testid="workflow-tab-catalog"');
    expect(wfSrc).toContain('data-testid={`workflow-group-card-${group.id}`}');
    expect(wfSrc).toContain('data-testid="workflow-back-to-catalog-btn"');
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
