import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildContractLeavePolicyCatalog,
  getSupportingStatutoryLeaves,
  scanEmployeeContractsForRenewal,
} from "../lib/domains/employees/contract-renewal-engine";
import type { Employee, LeaveTypePolicy } from "../types";

const SAUDI_LEAVE_REGULATION: LeaveTypePolicy[] = [
  {
    id: "lt-annual-21",
    code: "SA_ANNUAL",
    nameAr: "إجازة سنوية — أقل من 5 سنوات خدمة (المادة 109)",
    nameEn: "Annual Leave (<5 yrs)",
    color: "#0EA5E9",
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    maxDaysPerYear: 21,
    allowHalfDay: false,
    allowNegativeBalance: false,
    accrualMethod: "monthly_accrual",
    requiresAttachment: false,
    carryoverLimitDays: 30,
    status: "active",
  },
  {
    id: "lt-annual-30",
    code: "SA_ANNUAL_30",
    nameAr: "إجازة سنوية — 5 سنوات خدمة متصلة فأكثر (المادة 109)",
    nameEn: "Annual Leave (5+ yrs)",
    color: "#0284C7",
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    maxDaysPerYear: 30,
    allowHalfDay: false,
    allowNegativeBalance: false,
    accrualMethod: "monthly_accrual",
    requiresAttachment: false,
    carryoverLimitDays: 30,
    status: "active",
  },
  {
    id: "lt-annual-edu",
    code: "SA_ANNUAL_EDU",
    nameAr: "إجازة سنوية — الكادر التعليمي والقيادي (30 يوماً)",
    nameEn: "Academic Annual Leave",
    color: "#0369A1",
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    maxDaysPerYear: 30,
    allowHalfDay: false,
    allowNegativeBalance: false,
    accrualMethod: "monthly_accrual",
    requiresAttachment: false,
    carryoverLimitDays: 30,
    status: "active",
  },
  {
    id: "lt-sick",
    code: "SA_SICK",
    nameAr: "إجازة مرضية",
    nameEn: "Sick Leave",
    color: "#EF4444",
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    maxDaysPerYear: 120,
    allowHalfDay: false,
    allowNegativeBalance: false,
    accrualMethod: "yearly_frontloaded",
    requiresAttachment: true,
    carryoverLimitDays: 0,
    status: "active",
  },
  {
    id: "lt-hajj",
    code: "SA_HAJJ",
    nameAr: "إجازة حج",
    nameEn: "Hajj Leave",
    color: "#10B981",
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    maxDaysPerYear: 15,
    allowHalfDay: false,
    allowNegativeBalance: false,
    accrualMethod: "yearly_frontloaded",
    requiresAttachment: true,
    carryoverLimitDays: 0,
    status: "active",
  },
];

describe("Contract Leave Policy Catalog (System Regulation Linked)", () => {
  it("builds dropdown options from live leaveTypes without duplicates and recommends 21d for <5 years", () => {
    const options = buildContractLeavePolicyCatalog({
      leaveTypes: SAUDI_LEAVE_REGULATION,
      contractDurationType: "fixed_term",
      totalServiceYears: 2.5,
    });

    expect(options.length).toBe(3);
    expect(options[0].code).toBe("SA_ANNUAL");
    expect(options[0].daysPerYear).toBe(21);
    expect(options[0].isRecommended).toBe(true);
    expect(options.some((o) => o.code === "SA_ANNUAL_30" && o.daysPerYear === 30)).toBe(true);
    expect(options.some((o) => o.code === "SA_ANNUAL_EDU" && o.daysPerYear === 30)).toBe(true);
  });

  it("recommends 30-day Article 109 policy when continuous service >= 5 years", () => {
    const options = buildContractLeavePolicyCatalog({
      leaveTypes: SAUDI_LEAVE_REGULATION,
      contractDurationType: "fixed_term",
      totalServiceYears: 5.1,
    });

    expect(options[0].code).toBe("SA_ANNUAL_30");
    expect(options[0].daysPerYear).toBe(30);
    expect(options[0].isRecommended).toBe(true);
  });

  it("locks leave policy to 0 days for Ajeer contracts", () => {
    const options = buildContractLeavePolicyCatalog({
      leaveTypes: SAUDI_LEAVE_REGULATION,
      contractDurationType: "ajeer",
      totalServiceYears: 7,
    });

    expect(options).toHaveLength(1);
    expect(options[0].daysPerYear).toBe(0);
    expect(options[0].code).toBe("AJEER_ZERO");
  });

  it("extracts non-annual statutory supporting leaves from the regulation", () => {
    const supporting = getSupportingStatutoryLeaves(SAUDI_LEAVE_REGULATION);
    expect(supporting.map((s) => s.code)).toEqual(["SA_SICK", "SA_HAJJ"]);
  });
});

describe("Smart 2-in-1 Contract Auto-Renewal Scanner", () => {
  it("scans old contracts, chains exact next-day dates, and auto-upgrades annual leave from 21 to 30 days after 5 continuous years (Article 109)", () => {
    const employee: Partial<Employee> = {
      id: "emp-5yr",
      nationality: "مصري",
      hireDate: "2021-10-01",
      contractStartDate: "2026-01-01",
      contractEndDate: "2026-12-31",
      contractDurationType: "fixed_term",
      contractAnnualLeaveDays: 21,
      annualLeavePolicy: "إجازة سنوية — أقل من 5 سنوات (21 يوماً)",
      weeklyWorkDays: 5,
      weeklyRestDays: 2,
      standardWorkHoursCount: 8,
      contractAutoRenew: true,
      contractHistory: [
        {
          id: "c-2025",
          startDate: "2025-01-01",
          endDate: "2025-12-31",
          annualLeaveDays: 21,
          status: "renewed",
        },
        {
          id: "c-2024",
          startDate: "2024-01-01",
          endDate: "2024-12-31",
          annualLeaveDays: 21,
          status: "renewed",
        },
      ],
    };

    const scan = scanEmployeeContractsForRenewal({
      employee,
      leaveTypes: SAUDI_LEAVE_REGULATION,
      referenceDate: new Date("2026-12-31T00:00:00Z"),
    });

    expect(scan.hasExistingContract).toBe(true);
    expect(scan.previousContractsCount).toBe(3);
    expect(scan.nextRenewalNumber).toBe(3);
    expect(scan.earliestStartDate).toBe("2021-10-01");
    expect(scan.totalServiceYears).toBeGreaterThanOrEqual(5);
    expect(scan.suggestedStartDate).toBe("2027-01-01");
    expect(scan.suggestedEndDate).toBe("2027-12-31");
    expect(scan.recommendedLeavePolicy.daysPerYear).toBe(30);
    expect(scan.leaveUpgradedTo30ByLaw).toBe(true);
    expect(scan.article55TriggersIndefinite).toBe(false); // Expat remains fixed-term
  });

  it("triggers Saudi Labor Law Article 55 auto-indefinite recommendation for Saudi employee reaching 3rd renewal or 4 years", () => {
    const saudiEmp: Partial<Employee> = {
      id: "emp-sa-art55",
      nationality: "سعودي",
      hireDate: "2023-01-01",
      contractStartDate: "2026-01-01",
      contractEndDate: "2026-12-31",
      contractDurationType: "fixed_term",
      contractAnnualLeaveDays: 21,
      contractHistory: [
        { id: "c-2", startDate: "2025-01-01", endDate: "2025-12-31", annualLeaveDays: 21, status: "renewed" },
        { id: "c-1", startDate: "2024-01-01", endDate: "2024-12-31", annualLeaveDays: 21, status: "renewed" },
      ],
    };

    const scan = scanEmployeeContractsForRenewal({
      employee: saudiEmp,
      leaveTypes: SAUDI_LEAVE_REGULATION,
      referenceDate: new Date("2026-12-31T00:00:00Z"),
    });

    expect(scan.article55TriggersIndefinite).toBe(true);
    expect(scan.suggestedDurationType).toBe("indefinite");
    expect(scan.suggestedEndDate).toBe("");
    expect(scan.article55NoticeAr).toContain("المادة (55)");
  });

  it("preserves acquired 30-day leave right under Article 8 when employee < 5 years already had 30 days", () => {
    const empWith30: Partial<Employee> = {
      id: "emp-acquired-30",
      nationality: "سعودي",
      hireDate: "2025-01-01",
      contractStartDate: "2026-01-01",
      contractEndDate: "2026-12-31",
      contractDurationType: "fixed_term",
      contractAnnualLeaveDays: 30,
      annualLeavePolicy: "إجازة سنوية — الكادر التعليمي والقيادي (30 يوماً)",
    };

    const scan = scanEmployeeContractsForRenewal({
      employee: empWith30,
      leaveTypes: SAUDI_LEAVE_REGULATION,
      referenceDate: new Date("2026-12-31T00:00:00Z"),
    });

    expect(scan.totalServiceYears).toBeLessThan(5);
    expect(scan.recommendedLeavePolicy.daysPerYear).toBe(30);
    expect(scan.preservedAcquiredRight).toBe(true);
    expect(scan.leaveUpgradedTo30ByLaw).toBe(false);
  });
});

describe("2-in-1 Smart Renewal & Leave Regulation Dropdown UI Contracts", () => {
  it("removes manual annual leave number input and exposes 2-in-1 smart renewal controls in EmployeeFullProfileView", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/employees/EmployeeFullProfileView.tsx"),
      "utf8",
    );
    expect(src).toContain('data-testid="contract-mode-auto-renewal"');
    expect(src).toContain('data-testid="contract-mode-new"');
    expect(src).toContain('data-testid="smart-contract-scan-panel"');
    expect(src).toContain('data-testid="contract-modal-leave-policy-select"');
    expect(src).toContain('data-testid="contract-edit-leave-policy-select"');
    expect(src).toContain('data-testid="contract-modal-auto-renew-toggle"');
  });

  it("wires EmployeesView new-hire wizard leave selector to buildContractLeavePolicyCatalog", () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/employees/EmployeesView.tsx"),
      "utf8",
    );
    expect(src).toContain('data-testid="wizard-annual-leave-policy-select"');
    expect(src).toContain("buildContractLeavePolicyCatalog");
  });
});
