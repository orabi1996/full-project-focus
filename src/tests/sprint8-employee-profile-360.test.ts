import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Employee } from "../types";
import {
  computeEmployeeCompensationBreakdown,
  evaluateEmployeeProfileHealth,
  formatArabicTenure,
} from "../lib/domains/employee-profile-health";
import { EmployeeProfileOverviewPanel } from "../components/employees/EmployeeProfileOverviewPanel";

const FULL_PROFILE_PATH = path.resolve(
  process.cwd(),
  "src/components/employees/EmployeeFullProfileView.tsx",
);
const fullProfileSource = fs.readFileSync(FULL_PROFILE_PATH, "utf8");

const FIXED_NOW = new Date("2026-12-16T12:00:00Z");

const COMPLETE_SAUDI_EMPLOYEE: Employee = {
  id: "emp-001",
  companyId: "comp-001",
  employeeNo: "EMP-1042",
  firstNameAr: "أشرف",
  lastNameAr: "عرابي",
  firstNameEn: "Ashraf",
  lastNameEn: "Oraby",
  email: "ashraf@company.sa",
  phone: "+966501234567",
  nationalIdOrIqama: "1098765432",
  nationalIdExpiry: "2028-06-15",
  passportNo: "A9876543",
  passportExpiry: "2029-01-10",
  nationality: "سعودي",
  birthDate: "1992-05-10",
  subsidiaryId: "sub-1",
  subsidiaryName: "شركة المدار للتقنية",
  departmentId: "dept-1",
  departmentName: "تطوير المنتجات",
  jobTitleAr: "مهندس برمجيات أول",
  jobTitleEn: "Senior Software Engineer",
  workLocationId: "loc-1",
  workLocationName: "مقر الرياض الرئيسي",
  hireDate: "2023-08-16",
  contractEndDate: "2027-08-16",
  qiwaContractNo: "QW-2026-998811",
  status: "active",
  completionScore: 100,
  basicSalary: 12000,
  housingAllowance: 3000,
  transportAllowance: 1000,
  otherAllowances: 500,
  totalSalary: 16500,
  paymentMethod: "bank",
  bankName: "مصرف الراجحي",
  iban: "SA0380000000608010167519",
  biometricId: "BIO-1042",
  shortNationalAddress: "RRRD2929",
  yearsOfService: 3,
};

describe("Sprint 8 — Employee 360° Profile Health, Overview Panel & Redesign Integration", () => {
  describe("1. evaluateEmployeeProfileHealth & formatArabicTenure", () => {
    it("scores a fully complete, compliant Saudi employee at 100% with zero critical or warning alerts", () => {
      const report = evaluateEmployeeProfileHealth(COMPLETE_SAUDI_EMPLOYEE, FIXED_NOW);

      expect(report.score).toBe(100);
      expect(report.completedChecks).toBe(report.totalChecks);
      expect(report.missingFields).toHaveLength(0);
      expect(report.criticalAlertsCount).toBe(0);
      expect(report.warningAlertsCount).toBe(0);
      expect(report.alerts).toHaveLength(6);
      expect(report.alerts.every((a) => a.severity === "ok")).toBe(true);
      expect(report.tenureLabelAr).toBe("3 سنوات و4 أشهر");
    });

    it("detects expired ID, invalid IBAN, missing Qiwa contract, missing biometric, and probation countdown accurately", () => {
      const riskyEmp: Partial<Employee> = {
        ...COMPLETE_SAUDI_EMPLOYEE,
        firstNameEn: "",
        nationalIdExpiry: "2026-11-01", // expired 45 days ago
        passportExpiry: "2027-02-01", // expiring in < 90 days
        qiwaContractNo: "",
        iban: "SA0000000000000000000000", // fails Mod-97
        biometricId: "",
        status: "probation",
        probationDays: 90,
        probationEndDate: "2026-12-26", // 10 days left
      };

      const report = evaluateEmployeeProfileHealth(riskyEmp, FIXED_NOW);

      expect(report.score).toBeLessThan(80);
      expect(report.missingFields.map((f) => f.key)).toEqual(
        expect.arrayContaining(["fullNameEn", "qiwaContractNo", "iban"]),
      );
      expect(report.missingByTab.identity).toBe(1);
      expect(report.missingByTab.job).toBe(1);
      expect(report.missingByTab.compensation).toBe(1);

      const idAlert = report.alerts.find((a) => a.id === "national_id_expiry");
      const passportAlert = report.alerts.find((a) => a.id === "passport_expiry");
      const ibanAlert = report.alerts.find((a) => a.id === "iban_wps");
      const bioAlert = report.alerts.find((a) => a.id === "biometric_link");
      const probationAlert = report.alerts.find((a) => a.id === "probation_status");

      expect(idAlert?.severity).toBe("critical");
      expect(ibanAlert?.severity).toBe("critical");
      expect(passportAlert?.severity).toBe("warning");
      expect(bioAlert?.severity).toBe("warning");
      expect(probationAlert?.severity).toBe("warning");
      expect(probationAlert?.daysRemaining).toBe(10);
      expect(report.criticalAlertsCount).toBe(2);
    });

    it("handles cash payment employees without failing completeness while surfacing a WPS advisory warning", () => {
      const cashEmp: Partial<Employee> = {
        ...COMPLETE_SAUDI_EMPLOYEE,
        paymentMethod: "cash",
        iban: "",
      };

      const report = evaluateEmployeeProfileHealth(cashEmp, FIXED_NOW);

      expect(report.score).toBe(100);
      const ibanAlert = report.alerts.find((a) => a.id === "iban_wps");
      expect(ibanAlert?.severity).toBe("warning");
      expect(ibanAlert?.detailAr).toContain("نقدية");
    });

    it("formats Arabic tenure cleanly across edge durations", () => {
      expect(formatArabicTenure("2026-12-01", FIXED_NOW)).toBe("أقل من شهر");
      expect(formatArabicTenure("2026-05-16", FIXED_NOW)).toBe("7 أشهر");
      expect(formatArabicTenure("2025-12-16", FIXED_NOW)).toBe("سنة");
      expect(formatArabicTenure("2024-12-16", FIXED_NOW)).toBe("سنتان");
      expect(formatArabicTenure("", FIXED_NOW, 4)).toBe("4 سنوات");
      expect(formatArabicTenure("", FIXED_NOW)).toBe("غير محدد");
    });
  });

  describe("2. computeEmployeeCompensationBreakdown (KSA 2026 GOSI Contributory Wage)", () => {
    it("computes KSA GOSI on basic + housing for Saudi employee and calculates net pay accurately", () => {
      const breakdown = computeEmployeeCompensationBreakdown(COMPLETE_SAUDI_EMPLOYEE);

      expect(breakdown.basic).toBe(12000);
      expect(breakdown.housing).toBe(3000);
      expect(breakdown.transport).toBe(1000);
      expect(breakdown.other).toBe(500);
      expect(breakdown.total).toBe(16500);
      expect(breakdown.gosiContributoryWage).toBe(15000);
      expect(breakdown.gosiEmployeeMonthly).toBe(Math.round(15000 * 0.0975));
      expect(breakdown.gosiEmployerMonthly).toBe(Math.round(15000 * 0.1175));
      expect(breakdown.estimatedNetMonthly).toBe(16500 - Math.round(15000 * 0.0975));
    });

    it("caps GOSI contributory wage at 45,000 SAR for high earners", () => {
      const execBreakdown = computeEmployeeCompensationBreakdown({
        ...COMPLETE_SAUDI_EMPLOYEE,
        basicSalary: 40000,
        housingAllowance: 10000,
        transportAllowance: 2000,
        otherAllowances: 0,
      });

      expect(execBreakdown.gosiContributoryWage).toBe(45000);
      expect(execBreakdown.gosiEmployeeMonthly).toBe(Math.round(45000 * 0.0975));
      expect(execBreakdown.gosiEmployerMonthly).toBe(Math.round(45000 * 0.1175));
    });

    it("applies 0% employee GOSI and 2% employer occupational hazards for non-Saudi employees", () => {
      const expatBreakdown = computeEmployeeCompensationBreakdown({
        ...COMPLETE_SAUDI_EMPLOYEE,
        nationality: "مصري",
        basicSalary: 8000,
        housingAllowance: 2000,
        transportAllowance: 500,
        otherAllowances: 0,
      });

      expect(expatBreakdown.gosiContributoryWage).toBe(10000);
      expect(expatBreakdown.gosiEmployeeMonthly).toBe(0);
      expect(expatBreakdown.gosiEmployerMonthly).toBe(200);
      expect(expatBreakdown.estimatedNetMonthly).toBe(10500);
    });
  });

  describe("3. EmployeeProfileOverviewPanel SSR Rendering & RBAC Enforcement", () => {
    it("renders compliance radar, complete state, and compensation card when canViewPayroll is true", () => {
      const health = evaluateEmployeeProfileHealth(COMPLETE_SAUDI_EMPLOYEE, FIXED_NOW);
      const html = renderToStaticMarkup(
        React.createElement(EmployeeProfileOverviewPanel, {
          employee: COMPLETE_SAUDI_EMPLOYEE,
          health,
          canViewPayroll: true,
          canEdit: true,
          onJumpToTab: () => {},
        }),
      );

      expect(html).toContain('data-testid="employee-profile-overview-panel"');
      expect(html).toContain('data-testid="employee-compliance-radar"');
      expect(html).toContain('data-testid="employee-missing-fields-list"');
      expect(html).toContain('data-testid="employee-compensation-summary"');
      expect(html).toContain('data-testid="employee-career-activity-summary"');
      expect(html).toContain("ملف الموظف مكتمل 100% ومطابق للأنظمة");
      expect(html).toContain("16,500");
    });

    it("strictly hides salary & GOSI breakdown when canViewPayroll is false", () => {
      const health = evaluateEmployeeProfileHealth(
        { ...COMPLETE_SAUDI_EMPLOYEE, qiwaContractNo: "" },
        FIXED_NOW,
      );
      const html = renderToStaticMarkup(
        React.createElement(EmployeeProfileOverviewPanel, {
          employee: COMPLETE_SAUDI_EMPLOYEE,
          health,
          canViewPayroll: false,
          canEdit: false,
          onJumpToTab: () => {},
        }),
      );

      expect(html).toContain('data-testid="employee-profile-overview-panel"');
      expect(html).not.toContain('data-testid="employee-compensation-summary"');
      expect(html).not.toContain("16,500");
      expect(html).toContain("رقم عقد قوى الموثق");
    });
  });

  describe("4. EmployeeFullProfileView.tsx Full Redesign & Security Contract", () => {
    it("wires Executive Hero, Quick-Contact Copy Bar, Controlled 8-Tab Bar, Overview 360°, and Sticky Edit Bar", () => {
      expect(fullProfileSource).toContain("evaluateEmployeeProfileHealth");
      expect(fullProfileSource).toContain("<EmployeeProfileOverviewPanel");
      expect(fullProfileSource).toContain('data-testid="employee-profile-hero-card"');
      expect(fullProfileSource).toContain('data-testid="employee-quick-contact-bar"');
      expect(fullProfileSource).toContain('data-testid="hero-compliance-summary-pill"');
      expect(fullProfileSource).toContain('data-testid="employee-live-completion-score"');
      expect(fullProfileSource).toContain('data-testid="employee-profile-tabs-list"');
      expect(fullProfileSource).toContain('data-testid="employee-profile-sticky-edit-bar"');
      expect(fullProfileSource).toContain("نظرة شاملة 360°");
    });

    it("updates GOSI save logic to use KSA 2026 contributory wage (basic + housing capped at 45,000) and preserves all 8 tabs", () => {
      expect(fullProfileSource).toContain("Math.min(45000, basic + housing)");
      for (const tabValue of [
        'value="overview"',
        'value="identity"',
        'value="job"',
        'value="compensation"',
        'value="education"',
        'value="assets"',
        'value="documents"',
        'value="activity"',
      ]) {
        expect(fullProfileSource).toContain(tabValue);
      }
    });
  });
});
