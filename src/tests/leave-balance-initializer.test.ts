import { describe, expect, it } from "vitest";
import {
  buildCompanyLeaveInitPreview,
  computeEmployeeLeaveEntitlementPlan,
  findPrimaryAnnualLeaveBalance,
  isAnnualLeaveBalanceRow,
  isEducationalStaffRole,
  type LeaveBalanceInitEmployeeInput,
} from "../lib/domains/leaves/leave-balance-initializer";
import type { EmployeeLeaveBalance } from "../types";

describe("Saudi Labor Law Leave Balance Initialization Engine", () => {
  it("grants 21 days (SA_ANNUAL) under Art. 109 for non-educational staff with < 5 continuous years", () => {
    const plan = computeEmployeeLeaveEntitlementPlan(
      {
        id: "emp-hr",
        hireDate: "2023-03-01",
        gender: "female",
        jobTitle: "مدير الموارد البشرية",
        departmentCode: "HR",
        status: "active",
      },
      { year: 2026, educational30Policy: true, prorateNewHires: true, includeStatutory: true },
    );

    expect(plan.annualTier).toBe("SA_ANNUAL");
    expect(plan.annualEntitlementDays).toBe(21);
    expect(plan.annualOpeningDays).toBe(21);
    expect(plan.isProrated).toBe(false);
    expect(plan.statutoryGrants.map((g) => g.code)).toContain("SA_MATERNITY");
    expect(plan.statutoryGrants.map((g) => g.code)).not.toContain("SA_PATERNITY");
    expect(plan.statutoryGrants.map((g) => g.code)).toContain("SA_HAJJ"); // > 2 yrs by Dec 31, 2026
  });

  it("auto-upgrades to 30 days (SA_ANNUAL_30) under Art. 109 for >= 5 continuous service years", () => {
    const plan = computeEmployeeLeaveEntitlementPlan(
      {
        id: "emp-exec",
        hireDate: "2020-07-26",
        gender: "male",
        jobTitle: "المدير العام / مسؤول النظام",
        departmentCode: "EXEC",
        status: "active",
      },
      { year: 2026, educational30Policy: true, prorateNewHires: true, includeStatutory: true },
    );

    expect(plan.annualTier).toBe("SA_ANNUAL_30");
    expect(plan.annualEntitlementDays).toBe(30);
    expect(plan.annualOpeningDays).toBe(30);
    expect(plan.statutoryGrants.map((g) => g.code)).toContain("SA_PATERNITY");
    expect(plan.statutoryGrants.map((g) => g.code)).not.toContain("SA_MATERNITY");
    expect(plan.statutoryGrants.map((g) => g.code)).toContain("SA_HAJJ");
  });

  it("grants 30 days (SA_ANNUAL_EDU) for Al-Andalus teachers/academic staff when educational30Policy is ON, and falls back to Art. 109 when OFF", () => {
    const teacher: LeaveBalanceInitEmployeeInput = {
      id: "emp-teacher",
      hireDate: "2025-01-10",
      gender: "female",
      jobTitle: "معلمة رياضيات",
      departmentCode: "ACAD",
      status: "active",
    };

    expect(isEducationalStaffRole(teacher.jobTitle, teacher.departmentCode)).toBe(true);

    const eduPlan = computeEmployeeLeaveEntitlementPlan(teacher, {
      year: 2026,
      educational30Policy: true,
      includeStatutory: true,
    });
    expect(eduPlan.annualTier).toBe("SA_ANNUAL_EDU");
    expect(eduPlan.annualEntitlementDays).toBe(30);
    // Hired 2025-01-10 -> < 2 years on 2026-12-31, so NOT yet eligible for Hajj in 2026
    expect(eduPlan.statutoryGrants.map((g) => g.code)).not.toContain("SA_HAJJ");

    const pureLawPlan = computeEmployeeLeaveEntitlementPlan(teacher, {
      year: 2026,
      educational30Policy: false,
      includeStatutory: true,
    });
    expect(pureLawPlan.annualTier).toBe("SA_ANNUAL");
    expect(pureLawPlan.annualEntitlementDays).toBe(21);
  });

  it("preserves contractual acquired 30-day right (Art. 8) even if < 5 years service", () => {
    const plan = computeEmployeeLeaveEntitlementPlan(
      {
        id: "emp-contract30",
        hireDate: "2024-06-01",
        gender: "male",
        jobTitle: "محاسب مالي",
        departmentCode: "FIN",
        contractAnnualLeaveDays: 30,
        status: "active",
      },
      { year: 2026, educational30Policy: false, includeStatutory: false },
    );

    expect(plan.annualTier).toBe("SA_ANNUAL_30");
    expect(plan.annualEntitlementDays).toBe(30);
    expect(plan.statutoryGrants).toHaveLength(0);
  });

  it("excludes Ajeer contractors from annual leave balance", () => {
    const plan = computeEmployeeLeaveEntitlementPlan(
      {
        id: "emp-ajeer",
        hireDate: "2025-01-01",
        gender: "male",
        jobTitle: "سائق حافلة مدرسية",
        contractDurationType: "ajeer",
        status: "active",
      },
      { year: 2026, includeStatutory: false },
    );

    expect(plan.annualTier).toBe("AJEER_EXCLUDED");
    expect(plan.annualEntitlementDays).toBe(0);
    expect(plan.annualOpeningDays).toBe(0);
  });

  it("prorates mid-year hires accurately when prorateNewHires is true", () => {
    const plan = computeEmployeeLeaveEntitlementPlan(
      {
        id: "emp-mid2026",
        hireDate: "2026-06-05",
        gender: "male",
        jobTitle: "مدير قطاع / إدارة",
        departmentCode: "FIN",
        status: "active",
      },
      { year: 2026, educational30Policy: true, prorateNewHires: true, includeStatutory: false },
    );

    expect(plan.annualTier).toBe("SA_ANNUAL");
    expect(plan.annualEntitlementDays).toBe(21);
    expect(plan.isProrated).toBe(true);
    // 2026-06-05 to 2026-12-31 inclusive = 210 days -> 21 * (210/365) = 12.08
    expect(plan.annualOpeningDays).toBe(12.08);

    // Same employee in 2027 gets full 21 days without proration
    const plan2027 = computeEmployeeLeaveEntitlementPlan(
      {
        id: "emp-mid2026",
        hireDate: "2026-06-05",
        gender: "male",
        jobTitle: "مدير قطاع / إدارة",
        departmentCode: "FIN",
        status: "active",
      },
      { year: 2027, educational30Policy: true, prorateNewHires: true, includeStatutory: false },
    );
    expect(plan2027.isProrated).toBe(false);
    expect(plan2027.annualOpeningDays).toBe(21);
  });

  it("excludes explicitly non-Muslim staff from SA_HAJJ while keeping other statutory leaves", () => {
    const plan = computeEmployeeLeaveEntitlementPlan(
      {
        id: "emp-nonmuslim",
        hireDate: "2020-01-01",
        gender: "male",
        jobTitle: "مهندس شبكات",
        religion: "مسيحي",
        status: "active",
      },
      { year: 2026, includeStatutory: true },
    );

    expect(plan.statutoryGrants.map((g) => g.code)).not.toContain("SA_HAJJ");
    expect(plan.statutoryGrants.map((g) => g.code)).toContain("SA_SICK");
  });

  it("computes accurate company preview counts across mixed workforce", () => {
    const employees: LeaveBalanceInitEmployeeInput[] = [
      { id: "1", hireDate: "2020-01-01", gender: "male", jobTitle: "المدير العام", departmentCode: "EXEC", status: "active" },
      { id: "2", hireDate: "2024-02-01", gender: "female", jobTitle: "معلمة علوم", departmentCode: "ACAD", status: "active" },
      { id: "3", hireDate: "2026-07-01", gender: "male", jobTitle: "محاسب", departmentCode: "FIN", status: "active" },
      { id: "4", hireDate: "2022-01-01", gender: "female", jobTitle: "منسقة", status: "terminated" }, // excluded
    ];

    const preview = buildCompanyLeaveInitPreview(employees, {
      year: 2026,
      includeStatutory: true,
      educational30Policy: true,
      prorateNewHires: true,
    });

    expect(preview.totalActiveEmployees).toBe(3);
    expect(preview.annual30Art109Count).toBe(1);
    expect(preview.annual30EduCount).toBe(1);
    expect(preview.annual21Count).toBe(1);
    expect(preview.proratedCount).toBe(1);
    expect(preview.maternityEligibleCount).toBe(1);
    expect(preview.paternityEligibleCount).toBe(2);
    expect(preview.hajjEligibleCount).toBe(2);
  });

  it("selects primary annual leave balance cleanly instead of picking first statutory row", () => {
    const balances: EmployeeLeaveBalance[] = [
      {
        leaveTypeId: "id-bereave",
        leaveTypeCode: "SA_BEREAVEMENT",
        leaveTypeNameAr: "إجازة وفاة",
        leaveTypeNameEn: "Bereavement",
        color: "#475569",
        annualEntitlement: 5,
        accruedDays: 5,
        usedDays: 0,
        reservedDays: 0,
        carriedOverDays: 0,
        availableBalance: 5,
        year: 2026,
      },
      {
        leaveTypeId: "id-unpaid",
        leaveTypeCode: "SA_UNPAID",
        leaveTypeNameAr: "إجازة بدون أجر",
        leaveTypeNameEn: "Unpaid Leave",
        color: "#F59E0B",
        annualEntitlement: 30,
        accruedDays: 30,
        usedDays: 0,
        reservedDays: 0,
        carriedOverDays: 0,
        availableBalance: 30,
        year: 2026,
      },
      {
        leaveTypeId: "id-annual",
        leaveTypeCode: "SA_ANNUAL",
        leaveTypeNameAr: "إجازة سنوية — أقل من 5 سنوات خدمة (المادة 109)",
        leaveTypeNameEn: "Annual Leave",
        color: "#0EA5E9",
        annualEntitlement: 21,
        accruedDays: 21,
        usedDays: 0,
        reservedDays: 0,
        carriedOverDays: 0,
        availableBalance: 21,
        year: 2026,
      },
    ];

    expect(isAnnualLeaveBalanceRow(balances[0])).toBe(false);
    expect(isAnnualLeaveBalanceRow(balances[1])).toBe(false);
    expect(isAnnualLeaveBalanceRow(balances[2])).toBe(true);

    const primary = findPrimaryAnnualLeaveBalance(balances, 2026);
    expect(primary?.leaveTypeCode).toBe("SA_ANNUAL");
    expect(primary?.availableBalance).toBe(21);
  });
});
