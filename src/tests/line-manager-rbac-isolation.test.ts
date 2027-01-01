import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  canAccessModule,
  canAccessSetup,
  canManageModule,
  canViewDirectReportProfile,
  shouldShowInSidebar,
  MANAGER_HIDDEN_FROM_SIDEBAR_MODULES,
} from "../lib/auth/permissions";

function readSrc(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), "utf8");
}

describe("Line Manager (line_manager) RBAC & PDPL Isolation Contract", () => {
  it("keeps core manager permissions intact while hiding executive/admin/noisy modules from sidebar", () => {
    expect(canAccessModule("line_manager", "dashboard")).toBe(true);
    expect(canAccessModule("line_manager", "workflow")).toBe(true);
    expect(canAccessModule("line_manager", "leaves")).toBe(true);
    expect(canAccessModule("line_manager", "attendance")).toBe(true);
    expect(canAccessModule("line_manager", "performance")).toBe(true);
    expect(canAccessModule("line_manager", "onboarding")).toBe(true);
    expect(canAccessModule("line_manager", "ess")).toBe(true);
    expect(canAccessModule("line_manager", "documents")).toBe(true);

    // Strictly denied financial/admin/setup modules
    expect(canAccessModule("line_manager", "payroll")).toBe(false);
    expect(canAccessModule("line_manager", "compensation")).toBe(false);
    expect(canAccessModule("line_manager", "employee_relations")).toBe(false);
    expect(canAccessModule("line_manager", "audit")).toBe(false);
    expect(canAccessModule("line_manager", "rbac")).toBe(false);
    expect(canAccessSetup("line_manager")).toBe(false);
    expect(canManageModule("line_manager", "attendance")).toBe(false);
    expect(canManageModule("line_manager", "probation")).toBe(true);

    // Clean sidebar filtering for line_manager
    for (const hidden of MANAGER_HIDDEN_FROM_SIDEBAR_MODULES) {
      expect(shouldShowInSidebar("line_manager", hidden)).toBe(false);
    }
    expect(shouldShowInSidebar("line_manager", "dashboard")).toBe(true);
    expect(shouldShowInSidebar("line_manager", "workflow")).toBe(true);
    expect(shouldShowInSidebar("line_manager", "attendance")).toBe(true);
    expect(shouldShowInSidebar("line_manager", "leaves")).toBe(true);
    expect(shouldShowInSidebar("line_manager", "performance")).toBe(true);
    expect(shouldShowInSidebar("line_manager", "onboarding")).toBe(true);
    expect(shouldShowInSidebar("line_manager", "ess")).toBe(true);
    expect(shouldShowInSidebar("line_manager", "documents")).toBe(true);

    // Direct report profile check helper
    expect(canViewDirectReportProfile("line_manager", "mgr-1", "mgr-1")).toBe(true);
    expect(canViewDirectReportProfile("line_manager", "mgr-2", "mgr-1")).toBe(false);
    expect(canViewDirectReportProfile("employee", "mgr-1", "mgr-1")).toBe(false);
  });

  it("dispatches line_manager to dedicated ManagerTeamDashboard and blocks HrProactiveAlertsRadar", () => {
    const dashboard = readSrc("src/components/dashboard/DashboardView.tsx");
    expect(dashboard).toContain('if (currentRole === "line_manager")');
    expect(dashboard).toContain("<ManagerTeamDashboard");

    const mgrDash = readSrc("src/components/dashboard/ManagerTeamDashboard.tsx");
    expect(mgrDash).toContain('data-testid="manager-team-dashboard"');
    expect(mgrDash).toContain("e.managerId === currentUser.id");
    expect(mgrDash).not.toContain("totalMonthlyGross");
    expect(mgrDash).not.toContain("auditLogs");

    const radar = readSrc("src/components/dashboard/HrProactiveAlertsRadar.tsx");
    expect(radar).toContain('if (!canManageModule(currentRole, "employees"))');
  });

  it("blocks executive AI Copilot, payroll totals, loans, and IBAN leaks for line_manager", () => {
    const aiView = readSrc("src/components/ai/AICopilotView.tsx");
    expect(aiView).toContain('app.currentRole === "employee" || app.currentRole === "line_manager"');

    const aiRepo = readSrc("src/lib/data/ai-repository.ts");
    expect(aiRepo).toContain('intent: "payroll_denied_pdpl"');
    expect(aiRepo).toContain('intent: "loans_denied_pdpl"');
    expect(aiRepo).toContain("canViewPayrollDetails");
  });

  it("isolates DocumentVault, ComplianceExpiryRadar, EmployeeFullProfile, Workflow chains & CommandPalette", () => {
    const vault = readSrc("src/components/documents/DocumentVaultView.tsx");
    expect(vault).toContain("isEmployeeSelfMode");

    const complianceRadar = readSrc("src/components/documents/ComplianceExpiryRadarPanel.tsx");
    expect(complianceRadar).toContain("workLocations: canViewOrganizationWide ? workLocations : []");
    expect(complianceRadar).toContain("companyDocs: canViewOrganizationWide ? companyDocs : []");

    const profile = readSrc("src/components/employees/EmployeeFullProfileView.tsx");
    expect(profile).toContain("const canViewFinancials = canViewPayroll || isOwnProfile;");
    expect(profile).toContain("{canViewFinancials && (");

    const profileRoute = readSrc("src/routes/_authenticated/employees/$employeeId.tsx");
    expect(profileRoute).toContain("canViewDirectReportProfile");

    const workflow = readSrc("src/components/workflow/WorkflowView.tsx");
    expect(workflow).toContain("const canManageChains = canAccessSetup(currentRole);");
    expect(workflow).toContain("const showGovernanceTabs = canManageChains;");

    const loansRoute = readSrc("src/routes/_authenticated/loans.tsx");
    expect(loansRoute).toContain('currentRole === "employee" || currentRole === "line_manager"');

    const palette = readSrc("src/components/layout/CommandPalette.tsx");
    expect(palette).toContain("canSeeSalaryPreview");
    expect(palette).toContain("emp.managerId === currentUser.id");

    const sidebar = readSrc("src/components/layout/AppSidebar.tsx");
    expect(sidebar).toContain("managerNavGroups");
    expect(sidebar).toContain('id: "my_team"');

    const employeesIndexRoute = readSrc("src/routes/_authenticated/employees/index.tsx");
    expect(employeesIndexRoute).toContain('if (currentRole === "line_manager")');
    expect(employeesIndexRoute).toContain("<ManagerTeamDirectoryView />");

    const teamDir = readSrc("src/components/employees/ManagerTeamDirectoryView.tsx");
    expect(teamDir).toContain('data-testid="manager-team-directory-view"');
    expect(teamDir).toContain('data-testid="manager-team-advanced-filters"');
    expect(teamDir).toContain('data-testid="manager-team-filter-job-title"');
    expect(teamDir).toContain('data-testid="manager-team-filter-contract-type"');
    expect(teamDir).toContain('data-testid="manager-team-filter-nationality"');
    expect(teamDir).toContain('to: "/employees/$employeeId"');
    expect(teamDir).toContain("e.managerId === currentUser.id");
    expect(teamDir).not.toContain("totalSalary");
    expect(teamDir).not.toContain("iban");

    const authLayout = readSrc("src/routes/_authenticated.tsx");
    expect(authLayout).toContain("registerEmployeeProfileNavigator");

    const appCtx = readSrc("src/lib/context/AppContext.tsx");
    expect(appCtx).toContain("registeredEmployeeProfileNavigator(id)");

    const ess = readSrc("src/components/ess/EssMobileView.tsx");
    expect(ess).not.toContain("teamMemberIdSet.size === 0 || teamMemberIdSet.has(c.employeeId)");
  });

  it("scopes Attendance, Leaves, Onboarding, Performance & Shifts properly for line_manager", () => {
    const attendance = readSrc("src/components/attendance/AttendanceView.tsx");
    expect(attendance).toContain("isManagerTeamMode");
    expect(attendance).toContain("managerAllowedEmployeeIds");

    const syncPanel = readSrc("src/components/leaves/LeaveBalanceSyncPanel.tsx");
    expect(syncPanel).toContain('!canManageModule(currentRole, "leaves")');

    const onboarding = readSrc("src/components/onboarding/OnboardingView.tsx");
    expect(onboarding).toContain('const canManageProbation = canManageModule(currentRole, "probation");');
    expect(onboarding).toContain("isManagerTeamOnly");

    const perf = readSrc("src/components/performance/PerformanceView.tsx");
    expect(perf).toContain("isManagerTeamScope");

    const shifts = readSrc("src/components/shifts/ShiftsView.tsx");
    expect(shifts).toContain('(canManage || currentRole === "auditor")');
  });
});
