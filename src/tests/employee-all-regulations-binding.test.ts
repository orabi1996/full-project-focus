import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildAllowanceFromRegulation,
  buildDeductionFromRegulation,
  computeEmployeeFinancialRegulationSummary,
  computeEmployeeLoanRegulationSummary,
  computeEmployeeProbationBinding,
  resolveEmployeeApprovalPaths,
  resolveEmployeeBankCommissionBinding,
} from "../lib/domains/employees/employee-regulations-binding";
import { createDefaultBasicDataSetupState } from "../lib/domains/setup/basic-data-setup-store";
import type { ApprovalChain, Employee } from "../types";

const SETUP = createDefaultBasicDataSetupState("مدارس الأندلس", "4030000001");

describe("Employee ↔ Financial Regulations Binding (GOSI 2024–2028, Earnings, Deductions, Bank Commissions)", () => {
  it("calculates live GOSI 2024–2028 gradual rate for new Saudi entrant vs legacy Saudi vs non-Saudi", () => {
    const newSaudi = computeEmployeeFinancialRegulationSummary({
      employee: {
        nationality: "سعودي",
        hireDate: "2025-01-15",
        basicSalary: 10000,
        housingAllowance: 2500,
      },
      setupState: SETUP,
      payrollDate: "2026-12-31", // Step 3 (July 2026): 10.75% emp / 12.75% employer
    });

    expect(newSaudi.gosi.cohort).toBe("saudi_new_entrant");
    expect(newSaudi.gosi.employeePct).toBe(10.75);
    expect(newSaudi.gosi.employerPct).toBe(12.75);
    expect(newSaudi.gosi.contributoryWage).toBe(12500);
    expect(newSaudi.gosi.employeeAmount).toBe(1343.75);
    expect(newSaudi.gosi.nextScheduledStep?.effectiveFrom).toBe("2027-07-01");

    const legacySaudi = computeEmployeeFinancialRegulationSummary({
      employee: {
        nationality: "سعودي",
        hireDate: "2022-05-01",
        basicSalary: 10000,
        housingAllowance: 2500,
      },
      setupState: SETUP,
      payrollDate: "2026-12-31",
    });

    expect(legacySaudi.gosi.cohort).toBe("saudi_legacy");
    expect(legacySaudi.gosi.employeePct).toBe(9.75);
    expect(legacySaudi.gosi.employerPct).toBe(11.75);

    const expat = computeEmployeeFinancialRegulationSummary({
      employee: {
        nationality: "مصري",
        hireDate: "2025-01-15",
        basicSalary: 8000,
        housingAllowance: 2000,
      },
      setupState: SETUP,
      payrollDate: "2026-12-31",
    });

    expect(expat.gosi.cohort).toBe("non_saudi");
    expect(expat.gosi.employeePct).toBe(0);
    expect(expat.gosi.employerPct).toBe(2);
    expect(expat.gosi.employerAmount).toBe(200);
  });

  it("builds allowances and deductions directly from Earnings & Deductions regulations and enforces Art. 93 cap flags", () => {
    const earningReg = SETUP.earningsRegulations[0];
    const builtAlw = buildAllowanceFromRegulation(earningReg, 10000);
    expect(builtAlw.regulationId).toBe(earningReg.id);
    expect(builtAlw.name).toBe(earningReg.nameAr);

    const dedReg = SETUP.deductionsRegulations[0];
    const builtDed = buildDeductionFromRegulation(dedReg, 10000, 13000);
    expect(builtDed.regulationId).toBe(dedReg.id);

    const summary = computeEmployeeFinancialRegulationSummary({
      employee: {
        nationality: "مصري",
        basicSalary: 10000,
        housingAllowance: 0,
        customDeductions: [
          { id: "d-1", name: "خصم كبير", amount: 5500, subjectToArt93Cap: true },
        ],
      },
      setupState: SETUP,
    });

    expect(summary.exceedsArt93Cap).toBe(true);
    expect(summary.exceedsArt93Alert).toBe(true);
  });

  it("binds employee bank to Bank Commissions Setup and deducts employee share when applicable", () => {
    const firstBank = SETUP.bankCommissions[0];
    const res = resolveEmployeeBankCommissionBinding({
      employee: {
        paymentMethod: "bank",
        bankName: firstBank.bankNameAr,
        bankCommissionStatus: "deducted",
      },
      bankCommissions: SETUP.bankCommissions,
    });

    expect(res.matchedRule?.id).toBe(firstBank.id);
    expect(res.employeeFeeDeduction).toBeGreaterThanOrEqual(0);
  });
});

describe("Employee ↔ Probation, Loans & Approval Chains Binding", () => {
  it("computes probation progress, 180-day extension eligibility (Art. 53), and onboarding checklist", () => {
    const prob = computeEmployeeProbationBinding({
      employee: {
        hireDate: "2026-11-01",
        probationDays: 90,
      },
      setupState: SETUP,
      referenceDate: new Date("2026-12-31T00:00:00Z"),
    });

    expect(prob.probationDays).toBe(90);
    expect(prob.canExtendTo180).toBe(true);
    expect(prob.daysRemaining).toBeGreaterThan(0);
    expect(prob.checklist.length).toBeGreaterThanOrEqual(5);
  });

  it("evaluates employee eligibility across active loan policies and resolves approval paths", () => {
    const emp = {
      id: "emp-1",
      basicSalary: 12000,
      totalSalary: 15000,
      hireDate: "2024-01-01",
      departmentId: "dept-1",
      managerName: "فيصل الشمري",
    } as Employee;

    const loanSummary = computeEmployeeLoanRegulationSummary({
      employee: emp,
      setupState: SETUP,
      loans: [],
      employees: [emp],
      referenceDate: new Date("2026-12-31T00:00:00Z"),
    });

    expect(loanSummary.policyItems.length).toBeGreaterThan(0);
    expect(loanSummary.policyItems.some((p) => p.isEligible)).toBe(true);

    const chains: ApprovalChain[] = [
      {
        id: "ch-leave",
        requestType: "leave",
        nameAr: "مسار الإجازات المعتمد",
        nameEn: "Leave Chain",
        scopeType: "all_employees",
        steps: [
          {
            sequence: 1,
            resolverType: "direct_manager",
            stepNameAr: "اعتماد المدير المباشر",
            stepNameEn: "Direct Manager",
          },
          {
            sequence: 2,
            resolverType: "hr_manager",
            stepNameAr: "اعتماد الموارد البشرية",
            stepNameEn: "HR Manager",
          },
        ],
        isDefault: true,
        status: "active",
      },
    ];

    const paths = resolveEmployeeApprovalPaths({
      employee: emp,
      approvalChains: chains,
      loanApprovalStages: loanSummary.loanApprovalStages,
    });

    expect(paths.some((p) => p.requestType === "leave" && p.steps[0].roleLabelAr.includes("فيصل الشمري"))).toBe(true);
    expect(paths.some((p) => p.requestType === "loan_advance")).toBe(true);
  });
});

describe("Employee 360° Full Regulation Panels UI Contracts", () => {
  it("mounts all 7 regulation bindings in EmployeeFullProfileView and its modular panels", () => {
    const profileSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/employees/EmployeeFullProfileView.tsx"),
      "utf8",
    );
    expect(profileSrc).toContain("EmployeeFinancialRegulationsPanel");
    expect(profileSrc).toContain("EmployeeProbationRegulationCard");
    expect(profileSrc).toContain("EmployeeLoansExpensesApprovalsPanel");
    expect(profileSrc).toContain('data-testid="employee-assets-regulation-card"');
    expect(profileSrc).toContain('data-testid="add-assigned-asset-btn"');
    expect(profileSrc).toContain("docExpiryAlertDays");

    const finSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/employees/EmployeeFinancialRegulationsPanel.tsx"),
      "utf8",
    );
    expect(finSrc).toContain('data-testid="employee-gosi-gradient-card"');
    expect(finSrc).toContain('data-testid="employee-bank-commission-regulation-card"');
    expect(finSrc).toContain('data-testid="employee-earnings-regulation-card"');
    expect(finSrc).toContain('data-testid="employee-deductions-regulation-card"');
  });
});
