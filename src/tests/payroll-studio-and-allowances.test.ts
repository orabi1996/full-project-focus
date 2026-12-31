import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { employeePeriodSalary, payrollPeriod } from "../lib/business/payroll-period";
import {
  buildPayrollStudioExecutiveAudit,
  type PayrollStudioBankAccountInput,
} from "../lib/domains/payroll/payroll-studio-audit";
import { createDefaultBasicDataSetupState } from "../lib/domains/setup/basic-data-setup-store";
import { PayrollStudioAuditPanel } from "../components/payroll/PayrollStudioAuditPanel";
import type { Employee, LoanRecord, WorkLocation } from "../types";

describe("Payroll Studio, Allowance Integrity Fallback & 40-Branch Audit", () => {
  it("preserves housing, transport, and other allowances in employeePeriodSalary when salary_profiles is empty", () => {
    const period = payrollPeriod({ year: 2026, month: 12 });
    const salary = employeePeriodSalary(
      period,
      {
        hire_date: "2023-01-01",
        basic_salary: 10000,
        housing_allowance: 2500,
        transport_allowance: 1000,
        other_allowances: 500,
      },
      [],
      "fixed_30_days",
    );

    expect(salary).not.toBeNull();
    expect(salary!.earned).toEqual([10000, 2500, 1000, 500]);
    expect(salary!.nominal).toEqual([10000, 2500, 1000, 500]);
  });

  it("computes multi-branch financial totals, GOSI 2024-2028 gradual cohorts, bank fees, and 100% readiness", () => {
    const setupState = createDefaultBasicDataSetupState("مدارس الأندلس", "4030184920");
    const workLocations: WorkLocation[] = [
      {
        id: "br-1",
        companyId: "comp-1",
        code: "AND-BR-01",
        nameAr: "مجمع الأندلس — الرياض",
        nameEn: "Al-Andalus Riyadh",
        locationType: "branch",
        address: "طريق الملك فهد، الرياض",
        radiusMeters: 200,
        city: "الرياض",
        country: "السعودية",
        isRemote: false,
        status: "active",
      } as WorkLocation,
      {
        id: "br-2",
        companyId: "comp-1",
        code: "AND-BR-02",
        nameAr: "مجمع الأندلس — جدة",
        nameEn: "Al-Andalus Jeddah",
        locationType: "branch",
        address: "شارع التحلية، جدة",
        radiusMeters: 200,
        city: "جدة",
        country: "السعودية",
        isRemote: false,
        status: "active",
      } as WorkLocation,
    ];

    const bankAccounts: PayrollStudioBankAccountInput[] = [
      {
        id: "ba-1",
        bankName: "مصرف الراجحي",
        accountName: "حساب الرواتب الرئيسي",
        iban: "SA4780000014829100010001",
        bankCode: "RJHI",
        currency: "SAR",
        currentBalance: 18500000,
        isPrimary: true,
      },
    ];

    const employees: Employee[] = [
      {
        id: "e-legacy",
        employeeNo: "AND-1001",
        firstNameAr: "خالد",
        lastNameAr: "المهيري",
        fullName: "خالد المهيري",
        nationality: "السعودية",
        hireDate: "2020-07-26",
        status: "active",
        workLocationId: "br-1",
        basicSalary: 10000,
        housingAllowance: 2500,
        transportAllowance: 1000,
        otherAllowances: 0,
        totalSalary: 13500,
        bankName: "مصرف الراجحي",
        iban: "SA0380000000608010167519",
      } as Employee,
      {
        id: "e-new1445",
        employeeNo: "AND-1005",
        firstNameAr: "محمد",
        lastNameAr: "الغامدي",
        fullName: "محمد الغامدي",
        nationality: "السعودية",
        hireDate: "2025-03-18",
        status: "active",
        workLocationId: "br-2",
        basicSalary: 8000,
        housingAllowance: 2000,
        transportAllowance: 800,
        otherAllowances: 200,
        totalSalary: 11000,
        bankName: "مصرف الإنماء",
        iban: "SA3605100001153885758900",
      } as Employee,
      {
        id: "e-expat",
        employeeNo: "AND-1010",
        firstNameAr: "أحمد",
        lastNameAr: "حسن",
        fullName: "أحمد حسن",
        nationality: "مصر",
        hireDate: "2022-01-10",
        status: "active",
        workLocationId: "br-2",
        basicSalary: 6000,
        housingAllowance: 1500,
        transportAllowance: 500,
        otherAllowances: 0,
        totalSalary: 8000,
        bankName: "بنك البلاد",
        iban: "SA4815100002566345471841",
      } as Employee,
    ];

    const loans: LoanRecord[] = [
      {
        id: "ln-1",
        employeeId: "e-new1445",
        employeeName: "محمد الغامدي",
        principalAmount: 6000,
        monthlyInstallment: 500,
        remainingBalance: 3000,
        status: "active",
      } as LoanRecord,
    ];

    const audit = buildPayrollStudioExecutiveAudit({
      selectedEmployees: employees,
      workLocations,
      loans,
      bankAccounts,
      setupState,
      payrollDateIso: "2026-12-31",
    });

    expect(audit.activePayableCount).toBe(3);
    expect(audit.branchesCoveredCount).toBe(2);
    expect(audit.totalBasic).toBe(24000);
    expect(audit.totalAllowances).toBe(8500);
    expect(audit.totalGross).toBe(32500);
    expect(audit.totalLoanInstallments).toBe(500);
    expect(audit.missingIbanCount).toBe(0);
    expect(audit.article93RiskCount).toBe(0);
    expect(audit.readinessScorePct).toBe(100);
    expect(audit.gosiSummary.legacySaudiCount).toBe(1);
    expect(audit.gosiSummary.newSaudiCount).toBe(1);
    expect(audit.gosiSummary.nonSaudiCount).toBe(1);

    const html = renderToStaticMarkup(
      React.createElement(PayrollStudioAuditPanel, { audit, currency: "SAR" }),
    );
    expect(html).toContain('data-testid="payroll-studio-audit-panel"');
    expect(html).toContain("مجمع الأندلس — الرياض");
    expect(html).toContain("مجمع الأندلس — جدة");
    expect(html).toContain("جاهزية المسير: 100%");
  });

  it("PayrollView mounts full-screen Payroll Run Studio, quick-run trigger, and 25-row employee pagination", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/components/payroll/PayrollView.tsx"),
      "utf8",
    );
    expect(source).toContain('data-testid="payroll-run-studio-dialog"');
    expect(source).toContain('data-testid="payroll-quick-run-btn"');
    expect(source).toContain("RUN_STUDIO_PAGE_SIZE = 25");
    expect(source).toContain("<PayrollStudioAuditPanel");
  });
});
