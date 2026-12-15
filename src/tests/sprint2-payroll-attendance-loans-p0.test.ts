import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { canAccessModule, canManageModule } from "../lib/auth/permissions";
import { COUNTRY_PACK_CATALOG, type CountryCode } from "../lib/domains/country-packs";

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const EXPECTED_COUNTRIES: readonly CountryCode[] = ["SA", "EG", "AE", "QA", "KW", "BH", "OM"];

describe("Sprint 2 P0: 7-Country Payroll Setup (PayrollStatutorySetupPanel)", () => {
  it("exposes all 7 supported countries in COUNTRY_PACK_CATALOG", () => {
    const catalogCodes = Object.keys(COUNTRY_PACK_CATALOG).sort();
    expect(catalogCodes).toEqual([...EXPECTED_COUNTRIES].sort());

    for (const code of EXPECTED_COUNTRIES) {
      const pack = COUNTRY_PACK_CATALOG[code];
      expect(pack).toBeDefined();
      expect(pack.countryCode).toBe(code);
      expect(pack.nameAr.length).toBeGreaterThan(0);
      expect(pack.currencyCode.length).toBe(3);
      expect(pack.ibanPrefix).toBe(code);
    }
  });

  it("renders country filter buttons and catalog cards for all 7 countries (SA, EG, AE, QA, KW, BH, OM)", () => {
    const panel = readSource("src/components/setup/PayrollStatutorySetupPanel.tsx");

    expect(panel).toContain("7 دول معتمدة");
    expect(panel).toContain('{ code: "all", label: "الكل (7)" }');
    expect(panel).toContain("Object.keys(COUNTRY_PACK_CATALOG)");

    for (const code of EXPECTED_COUNTRIES) {
      expect(panel).toContain(`code: "${code}"`);
    }
  });

  it("reads real social insurance fields (employee_rate, employer_rate, max_wage_basis) and never legacy undefined fields", () => {
    const panel = readSource("src/components/setup/PayrollStatutorySetupPanel.tsx");

    expect(panel).toContain("SocialInsuranceProfileRow");
    expect(panel).toContain("p.employee_rate");
    expect(panel).toContain("p.employer_rate");
    expect(panel).toContain("p.max_wage_basis");
    expect(panel).toContain("بدون سقف");

    expect(panel).not.toContain("employee_rate_pct");
    expect(panel).not.toContain("employer_rate_pct");
    expect(panel).not.toContain("wage_ceiling");
  });
});

describe("Sprint 2 P0: Attendance RBAC & Biometric / Reconciliation Gating (AttendanceView)", () => {
  it("grants attendance management to attendance_officer, hr_manager, and super_admin while denying employee, line_manager, and auditor", () => {
    expect(canManageModule("attendance_officer", "attendance")).toBe(true);
    expect(canManageModule("hr_manager", "attendance")).toBe(true);
    expect(canManageModule("super_admin", "attendance")).toBe(true);

    expect(canManageModule("employee", "attendance")).toBe(false);
    expect(canManageModule("line_manager", "attendance")).toBe(false);
    expect(canManageModule("auditor", "attendance")).toBe(false);
    expect(canManageModule("payroll_officer", "attendance")).toBe(false);
    expect(canManageModule("finance_officer", "attendance")).toBe(false);

    // Employees and attendance officers can both access the screen itself
    expect(canAccessModule("attendance_officer", "attendance")).toBe(true);
    expect(canAccessModule("employee", "attendance")).toBe(true);
  });

  it("computes canManageAttendance via canManageModule(currentRole, 'attendance') without hardcoded legacy roles", () => {
    const attendance = readSource("src/components/attendance/AttendanceView.tsx");

    expect(attendance).toContain('import { canManageModule } from "../../lib/auth/permissions"');
    expect(attendance).toContain(
      'const canManageAttendance = canManageModule(currentRole, "attendance")',
    );
    expect(attendance).not.toContain("department_manager");
    expect(attendance).not.toContain("operations_manager");
  });

  it("gates biometric devices/terminal and monthly attendance processing behind canManageAttendance", () => {
    const attendance = readSource("src/components/attendance/AttendanceView.tsx");

    // Biometric tab trigger gated
    expect(attendance).toMatch(
      /\{canManageAttendance\s*&&\s*\(\s*<TabsTrigger\s+value="biometric"/s,
    );
    // Biometric tab content gated with fallback message
    expect(attendance).toMatch(
      /<TabsContent\s+value="biometric"[^>]*>\s*\{canManageAttendance\s*\?\s*\(\s*<>\s*<BiometricDevicesPanel\s*\/>\s*<BiometricTerminalPanel\s*\/>/s,
    );
    expect(attendance).toContain(
      "صلاحية إدارة أجهزة البصمة واعتماد التسوية مقتصرة على مشرفي الحضور والموارد البشرية.",
    );

    // Monthly processing / reconciliation button and handler gated
    expect(attendance).toContain("if (!canManageAttendance || isProcessingAttendance) return;");
    expect(attendance).toMatch(
      /\{canManageAttendance\s*&&\s*\(\s*<Button[\s\S]*?onClick=\{handleProcessAttendance\}[\s\S]*?معالجة البصمات الشهرية/s,
    );

    // Sub-panels receive canManageAttendance
    expect(attendance).toContain("<AttendanceExceptionsPanel canManage={canManageAttendance} />");
    expect(attendance).toContain("<AttendancePeriodsPanel canManage={canManageAttendance} />");
    expect(attendance).toContain("<AttendancePoliciesPanel canManage={canManageAttendance} />");

    // Approval & overtime management handlers guarded
    expect(attendance).toMatch(/handleCreateOvertime[\s\S]*?if\s*\(!canManageAttendance\)\s*return;/);
    expect(attendance).toMatch(
      /handleApproveCorrection[\s\S]*?if\s*\(!canManageAttendance \|\| activeActionId\)\s*return;/,
    );
    expect(attendance).toMatch(
      /handleRejectCorrection[\s\S]*?if\s*\(!canManageAttendance \|\| activeActionId\)\s*return;/,
    );
    expect(attendance).toMatch(
      /handleApproveOvertime[\s\S]*?if\s*\(!canManageAttendance \|\| activeActionId\)\s*return;/,
    );
    expect(attendance).toMatch(
      /handleRejectOvertime[\s\S]*?if\s*\(!canManageAttendance \|\| activeActionId\)\s*return;/,
    );
  });
});

describe("Sprint 2 P0: Employee Self-Only Loan Scoping (PayrollView)", () => {
  it("locks loan requests to currentUser.id when currentRole === 'employee'", () => {
    const payroll = readSource("src/components/payroll/PayrollView.tsx");

    // Flag definition & state initialization
    expect(payroll).toContain('const isSelfOnlyLoanRequester = currentRole === "employee"');
    expect(payroll).toMatch(
      /const\s+\[loanEmpId,\s*setLoanEmpId\]\s*=\s*useState\(\s*currentRole\s*===\s*"employee"\s*\?\s*currentUser\?\.id\s*\|\|\s*""/,
    );

    // Effect keeps loanEmpId locked to currentUser?.id for employee role
    expect(payroll).toMatch(
      /if\s*\(isSelfOnlyLoanRequester\)\s*\{\s*setLoanEmpId\(currentUser\?\.id\s*\|\|\s*""\);/s,
    );

    // Submission handler derives authoritative targetEmployeeId from currentUser?.id
    expect(payroll).toContain(
      'const targetEmployeeId = isSelfOnlyLoanRequester ? currentUser?.id || "" : loanEmpId;',
    );
    expect(payroll).toContain("employeeId: targetEmployeeId");

    // Auditors remain blocked from requesting loans
    expect(payroll).toContain('const canRequestLoan = currentRole !== "auditor"');
  });

  it("disables employee selector and hides other employees in the loan dialog for employee role", () => {
    const payroll = readSource("src/components/payroll/PayrollView.tsx");

    expect(payroll).toContain(
      'value={isSelfOnlyLoanRequester ? currentUser?.id || "" : loanEmpId}',
    );
    expect(payroll).toContain("if (!isSelfOnlyLoanRequester) setLoanEmpId(e.target.value);");
    expect(payroll).toContain("disabled={isSelfOnlyLoanRequester}");
    expect(payroll).toMatch(
      /\{isSelfOnlyLoanRequester\s*\?\s*\(\s*currentUser\?\.id\s*\?\s*\(\s*<option value=\{currentUser\.id\}>/s,
    );
    expect(payroll).toContain("يتم تقديم طلب السلفة باسم حسابك الوظيفي المسجل فقط.");
  });
});
