import { describe, expect, it } from "vitest";
import {
  COUNTRY_LABOR_LAW_BLUEPRINTS,
  LABOR_LAW_PILLARS,
  auditSystemAgainstLaborLaw,
  buildLaborLawCompliantSetupState,
  computeMissingStatutoryLeaves,
} from "../lib/domains/setup/labor-law-auto-setup";
import { createDefaultBasicDataSetupState } from "../lib/domains/setup/basic-data-setup-store";
import type { CompanyProfile, LeaveTypePolicy, ShiftDefinition } from "../types";

const baseCompany: CompanyProfile = {
  id: "comp-andalus",
  legalNameAr: "مدارس الأندلس",
  legalNameEn: "Al-Andalus Schools",
  code: "AL-ANDALUS",
  entityType: "limited_liability",
  taxNumber: "300000000000003",
  crNumber: "4030123456",
  country: "المملكة العربية السعودية",
  currency: "SAR",
  timezone: "Asia/Riyadh",
  headquartersAddress: "جدة",
  fiscalYearStartMonth: 1,
};

describe("1-Click Multi-Country & Saudi Labor Law (MHRSD) Auto-Setup Engine", () => {
  it("provides authoritative blueprints for all 7 supported countries with Saudi Labor Law as primary", () => {
    const codes = Object.keys(COUNTRY_LABOR_LAW_BLUEPRINTS);
    expect(codes).toEqual(expect.arrayContaining(["SA", "EG", "AE", "QA", "OM", "BH", "KW"]));
    expect(COUNTRY_LABOR_LAW_BLUEPRINTS.SA.standardDailyHours).toBe(8);
    expect(COUNTRY_LABOR_LAW_BLUEPRINTS.SA.overtimeMultiplierPct).toBe(150);
    expect(COUNTRY_LABOR_LAW_BLUEPRINTS.SA.maxProbationDays).toBe(180);
    expect(COUNTRY_LABOR_LAW_BLUEPRINTS.SA.maxDeductionCapPct).toBe(50);
    expect(COUNTRY_LABOR_LAW_BLUEPRINTS.SA.statutoryLeaves).toHaveLength(9);
  });

  it("prevents leave type duplication by normalized Arabic name and code", () => {
    const existingLeaves: LeaveTypePolicy[] = [
      {
        id: "lt-1",
        code: "ANNUAL",
        nameAr: "اجازة سنوية",
        nameEn: "Annual Leave",
        color: "#0ea5e9",
        maxDaysPerYear: 21,
        isPaid: true,
        deductFromWorkingDaysOnly: false,
        allowHalfDay: false,
        allowNegativeBalance: false,
        requiresAttachment: false,
        accrualMethod: "monthly_accrual",
        carryoverLimitDays: 30,
        carryoverExpiryMonths: 12,
        status: "active",
      },
      {
        id: "lt-2",
        code: "SA_SICK",
        nameAr: "إجازة مرضية",
        nameEn: "Sick",
        color: "#ef4444",
        maxDaysPerYear: 120,
        isPaid: true,
        deductFromWorkingDaysOnly: false,
        allowHalfDay: false,
        allowNegativeBalance: false,
        requiresAttachment: true,
        accrualMethod: "yearly_frontloaded",
        carryoverLimitDays: 0,
        carryoverExpiryMonths: 0,
        status: "active",
      },
    ];

    const missing = computeMissingStatutoryLeaves("SA", existingLeaves);
    expect(missing).toHaveLength(7);
    expect(missing.some((m) => m.code === "SA_ANNUAL")).toBe(false);
    expect(missing.some((m) => m.code === "SA_SICK")).toBe(false);
    expect(missing.some((m) => m.code === "SA_MATERNITY")).toBe(true);
  });

  it("upgrades system state to 100% Saudi Labor Law compliance without duplicating existing records", () => {
    const initial = createDefaultBasicDataSetupState("مدارس الأندلس");
    // Deliberately make several pillars non-compliant first
    initial.general.standardDailyHours = 9;
    initial.general.defaultProbationDays = 30;
    initial.gosiSchedule.enabled = false;
    initial.bankCommissions[0].feeBearer = "employee";

    const beforeAudit = auditSystemAgainstLaborLaw({
      countryCode: "SA",
      company: baseCompany,
      leaveTypes: [],
      shifts: [],
      basicDataSetupState: initial,
    });
    expect(beforeAudit.scorePercent).toBeLessThan(60);
    expect(beforeAudit.missingLeaveTypes).toHaveLength(9);
    expect(beforeAudit.needsDefaultShift).toBe(true);

    const upgraded = buildLaborLawCompliantSetupState(
      initial,
      "SA",
      LABOR_LAW_PILLARS.map((p) => p.id),
    );

    // Ensure zero duplication on earnings/deductions/bank commissions
    expect(new Set(upgraded.earningsRegulations.map((e) => e.code)).size).toBe(
      upgraded.earningsRegulations.length,
    );
    expect(new Set(upgraded.deductionsRegulations.map((d) => d.code)).size).toBe(
      upgraded.deductionsRegulations.length,
    );
    expect(upgraded.bankCommissions.every((b) => b.feeBearer === "company")).toBe(true);
    expect(upgraded.gosiSchedule.enabled).toBe(true);

    const appliedLeaves: LeaveTypePolicy[] = COUNTRY_LABOR_LAW_BLUEPRINTS.SA.statutoryLeaves.map(
      (l, i) => ({
        ...l,
        id: `sa-lt-${i}`,
        code: l.code || `SA_${i}`,
        nameEn: l.nameEn || l.nameAr,
        color: l.color || "#0ea5e9",
        status: "active",
      }),
    );
    const appliedShifts: ShiftDefinition[] = [
      { ...COUNTRY_LABOR_LAW_BLUEPRINTS.SA.defaultShift, id: "sa-shift-1" },
    ];

    const afterAudit = auditSystemAgainstLaborLaw({
      countryCode: "SA",
      company: baseCompany,
      leaveTypes: appliedLeaves,
      shifts: appliedShifts,
      basicDataSetupState: upgraded,
    });
    expect(afterAudit.scorePercent).toBe(100);
    expect(afterAudit.compliantCount).toBe(8);
    expect(afterAudit.missingLeaveTypes).toHaveLength(0);
    expect(afterAudit.needsDefaultShift).toBe(false);
  });
});
