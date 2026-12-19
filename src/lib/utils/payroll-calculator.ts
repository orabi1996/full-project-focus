// ============================================================================
// Payroll Calculation Engine (Standard Saudi Labor Law & International Conventions)
// ============================================================================

import type { PayrollCalculationBasis } from "../../types";

export interface PayrollCalculationInput {
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowances?: number;
  calculationBasis: PayrollCalculationBasis;
  daysInMonth: number; // 28, 29, 30, or 31
  unpaidLeaveDays?: number;
  sickLeaveDays?: number;
  absenceDays?: number;
  lateMinutes?: number;
  earlyDepartureMinutes?: number;
  penaltiesAmount?: number;
  overtimeHours?: number;
  loanInstallment?: number;
  bonus?: number;
  isSaudiNational?: boolean;
  gosiScheme?: "legacy" | "new_1445";
  gosiTrack?: "legacy" | "new_1445";
  payrollDate?: string;
  asOfDate?: string;
}

export interface SaudiGosiRateSchedule {
  track: "legacy" | "new_1445";
  pensionRate: number;
  sanedRate: number;
  hazardsRate: number;
  employeeRate: number;
  employerRate: number;
  wageCeiling: number;
}

export const SAUDI_GOSI_WAGE_CEILING = 45000;
export const SAUDI_GOSI_MIN_WAGE_SAUDI = 1500;
export const SAUDI_GOSI_MIN_WAGE_EXPAT = 400;

function newSystemPensionRate(asOfDate: string) {
  const date = new Date(`${asOfDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new Error("Invalid payrollDate");
  if (date >= new Date("2028-07-01T00:00:00Z")) return 0.11;
  if (date >= new Date("2027-07-01T00:00:00Z")) return 0.105;
  if (date >= new Date("2026-07-01T00:00:00Z")) return 0.1;
  if (date >= new Date("2025-07-01T00:00:00Z")) return 0.095;
  return 0.09;
}

/**
 * Resolves Saudi GOSI contribution rates for dual-track contributors:
 * - "legacy" (pre-July 3, 2024): 9.75% employee / 11.75% employer, 45,000 SAR cap
 * - "new_1445" (post-July 3, 2024): progressive step-up (+0.5% pension/year from July 2025 through July 2028+), 45,000 SAR cap
 */
export function resolveSaudiGosiRates(
  gosiTrack: "legacy" | "new_1445" = "legacy",
  asOfDate: string = new Date().toISOString().split("T")[0],
): SaudiGosiRateSchedule {
  const pensionRate = gosiTrack === "new_1445" ? newSystemPensionRate(asOfDate) : 0.09;
  const sanedRate = 0.0075;
  const hazardsRate = 0.02;
  return {
    track: gosiTrack,
    pensionRate,
    sanedRate,
    hazardsRate,
    employeeRate: Number((pensionRate + sanedRate).toFixed(4)),
    employerRate: Number((pensionRate + sanedRate + hazardsRate).toFixed(4)),
    wageCeiling: SAUDI_GOSI_WAGE_CEILING,
  };
}

export interface PayrollCalculationResult {
  dailyRate: number;
  hourlyRate: number;
  grossSalary: number;
  overtimeAmount: number;
  unpaidLeaveDeduction: number;
  sickLeaveDeduction: number;
  absenceDeduction: number;
  lateDeduction: number;
  earlyDepartureDeduction: number;
  penaltiesDeduction: number;
  gosiEmployee: number;
  gosiEmployer: number;
  loanDeduction: number;
  totalEarnings: number;
  totalDeductions: number;
  netSalary: number;
}

/**
 * Calculates accurate payroll line item components
 */
export function calculateEmployeePayroll(input: PayrollCalculationInput): PayrollCalculationResult {
  const {
    basicSalary,
    housingAllowance,
    transportAllowance,
    otherAllowances = 0,
    calculationBasis,
    daysInMonth,
    unpaidLeaveDays = 0,
    sickLeaveDays = 0,
    absenceDays = 0,
    lateMinutes = 0,
    earlyDepartureMinutes = 0,
    penaltiesAmount = 0,
    overtimeHours = 0,
    loanInstallment = 0,
    bonus = 0,
    isSaudiNational = true,
    gosiScheme,
    gosiTrack,
    payrollDate,
    asOfDate,
  } = input;

  const resolvedGosiTrack: "legacy" | "new_1445" = gosiTrack ?? gosiScheme ?? "legacy";
  const resolvedAsOfDate = asOfDate ?? payrollDate ?? new Date().toISOString().split("T")[0];

  if (daysInMonth < 28 || daysInMonth > 31)
    throw new Error("daysInMonth must be between 28 and 31");
  if (
    [
      basicSalary,
      housingAllowance,
      transportAllowance,
      otherAllowances,
      unpaidLeaveDays,
      sickLeaveDays,
      absenceDays,
      lateMinutes,
      earlyDepartureMinutes,
      penaltiesAmount,
      overtimeHours,
      loanInstallment,
      bonus,
    ].some((value) => (value ?? 0) < 0)
  ) {
    throw new Error("Payroll values cannot be negative");
  }

  const totalMonthlyWage = basicSalary + housingAllowance + transportAllowance + otherAllowances;
  const basicPlusHousing = basicSalary + housingAllowance;

  // 1. Daily rate calculation
  const divisor = calculationBasis === "fixed_30_days" ? 30 : daysInMonth;
  const dailyRate = Number((totalMonthlyWage / divisor).toFixed(2));

  // 2. Hourly rate (standard 8 hours / day or 240 hours / month)
  const hourlyRate = Number((totalMonthlyWage / 240).toFixed(2));

  // Saudi Labor Law Article 107: actual hourly wage plus 50% of the basic hourly wage.
  const basicHourlyRate = basicSalary / 240;
  const overtimeAmount = Number(((hourlyRate + basicHourlyRate * 0.5) * overtimeHours).toFixed(2));

  // 4. Absence & Unpaid Leave Deductions
  const unpaidLeaveDeduction = Number((dailyRate * unpaidLeaveDays).toFixed(2));
  const absenceDeduction = Number((dailyRate * absenceDays).toFixed(2));

  // Sick Leave deduction according to Saudi Labor Law Article 117:
  // First 30 days: full pay (0% deduction)
  // Next 60 days (days 31-90): 75% pay (25% deduction)
  // Next 30 days (days 91-120): unpaid (100% deduction)
  // Above 120 days: unpaid (100% deduction)
  let sickLeaveDeduction = 0;
  if (sickLeaveDays > 90) {
    const tier2Days = 60;
    const tier3Days = Math.min(30, sickLeaveDays - 90);
    const beyondDays = Math.max(0, sickLeaveDays - 120);
    sickLeaveDeduction = Number(
      ((tier2Days * 0.25 + tier3Days * 1.0 + beyondDays * 1.0) * dailyRate).toFixed(2),
    );
  } else if (sickLeaveDays > 30) {
    const tier2Days = sickLeaveDays - 30;
    sickLeaveDeduction = Number((tier2Days * 0.25 * dailyRate).toFixed(2));
  }

  // Late & Early departure deduction (per minute based on standard wage rate)
  const minuteRate = hourlyRate / 60;
  const lateDeduction = Number((minuteRate * lateMinutes).toFixed(2));
  const earlyDepartureDeduction = Number((minuteRate * earlyDepartureMinutes).toFixed(2));
  const penaltiesDeduction = Number(penaltiesAmount.toFixed(2));

  // 5. GOSI / Social Insurance calculation (Saudi standard)
  // Statutory contributory wage bounds on (Basic + Housing):
  // - Minimum contributory wage: 1,500 SAR (Saudi national) / 400 SAR (Non-Saudi) when Basic + Housing > 0
  // - Maximum statutory ceiling: 45,000 SAR
  const gosiMinWage = isSaudiNational ? SAUDI_GOSI_MIN_WAGE_SAUDI : SAUDI_GOSI_MIN_WAGE_EXPAT;
  const gosiSubjectAmount =
    basicPlusHousing > 0
      ? Math.min(Math.max(basicPlusHousing, gosiMinWage), SAUDI_GOSI_WAGE_CEILING)
      : 0;
  let gosiEmployee = 0;
  let gosiEmployer = 0;

  if (isSaudiNational) {
    const pensionRate = resolvedGosiTrack === "new_1445" ? newSystemPensionRate(resolvedAsOfDate) : 0.09;
    // Employee: pension + 0.75% SANED. Employer: pension + 0.75% SANED + 2% hazards.
    gosiEmployee = Number((gosiSubjectAmount * (pensionRate + 0.0075)).toFixed(2));
    gosiEmployer = Number((gosiSubjectAmount * (pensionRate + 0.0075 + 0.02)).toFixed(2));
  } else {
    // Non-Saudi: 2% occupational hazards borne by employer
    gosiEmployee = 0;
    gosiEmployer = Number((gosiSubjectAmount * 0.02).toFixed(2));
  }

  // 6. Totals
  const totalEarnings = Number((totalMonthlyWage + overtimeAmount + bonus).toFixed(2));
  const totalDeductions = Number(
    (
      unpaidLeaveDeduction +
      sickLeaveDeduction +
      absenceDeduction +
      lateDeduction +
      earlyDepartureDeduction +
      penaltiesDeduction +
      gosiEmployee +
      loanInstallment
    ).toFixed(2),
  );

  const netSalary = Math.max(0, Number((totalEarnings - totalDeductions).toFixed(2)));

  return {
    dailyRate,
    hourlyRate,
    grossSalary: totalMonthlyWage,
    overtimeAmount,
    unpaidLeaveDeduction,
    sickLeaveDeduction,
    absenceDeduction,
    lateDeduction,
    earlyDepartureDeduction,
    penaltiesDeduction,
    gosiEmployee,
    gosiEmployer,
    loanDeduction: loanInstallment,
    totalEarnings,
    totalDeductions,
    netSalary,
  };
}

// ============================================================================
// Saudi Labor Law Article 93 — 50% Maximum Statutory Deduction Cap
// ============================================================================

export interface Article93DeductionCheckResult {
  grossSalary: number;
  totalDeductions: number;
  maxAllowedDeduction: number;
  deductionRatioPercent: number;
  exceedsStatutoryCap: boolean;
  severity: "OK" | "BLOCK";
  ruleCode: "SA_LABOR_LAW_ARTICLE_93";
  messageAr: string;
}

/**
 * Evaluates compliance with Saudi Labor Law Article 93:
 * Total deductions from an employee's wage must not exceed 50% of gross wage due
 * unless authorized by a judicial order or statutory exception.
 */
export function evaluateArticle93DeductionCap(
  grossSalary: number,
  totalDeductions: number,
): Article93DeductionCheckResult {
  const safeGross =
    Number.isFinite(grossSalary) && grossSalary > 0 ? Number(grossSalary.toFixed(2)) : 0;
  const safeDeductions =
    Number.isFinite(totalDeductions) && totalDeductions > 0
      ? Number(totalDeductions.toFixed(2))
      : 0;
  const maxAllowedDeduction = Number((safeGross * 0.5).toFixed(2));
  const deductionRatioPercent =
    safeGross > 0
      ? Number(((safeDeductions / safeGross) * 100).toFixed(2))
      : safeDeductions > 0
        ? 100
        : 0;
  const exceedsStatutoryCap =
    safeGross > 0 ? safeDeductions > maxAllowedDeduction + 0.0001 : safeDeductions > 0;

  return {
    grossSalary: safeGross,
    totalDeductions: safeDeductions,
    maxAllowedDeduction,
    deductionRatioPercent,
    exceedsStatutoryCap,
    severity: exceedsStatutoryCap ? "BLOCK" : "OK",
    ruleCode: "SA_LABOR_LAW_ARTICLE_93",
    messageAr: exceedsStatutoryCap
      ? `مخالفة المادة 93 من نظام العمل السعودي: إجمالي الاستقطاعات (${safeDeductions.toFixed(2)}) يمثل ${deductionRatioPercent}% من الأجر الإجمالي ويتجاوز السقف النظامي البالغ 50% (${maxAllowedDeduction.toFixed(2)}).`
      : "نسبة الاستقطاعات متوافقة مع المادة 93 من نظام العمل السعودي (لا تتجاوز 50% من الأجر الإجمالي).",
  };
}

// ============================================================================
// Monthly Payroll Variance Engine
// ============================================================================

export interface PayrollVarianceDetailItem {
  employeeId: string;
  employeeNo?: string;
  employeeName?: string;
  netSalary: number;
  grossSalary?: number;
}

export interface PayrollVarianceEmployeeSwing {
  employeeId: string;
  employeeNo: string;
  employeeName: string;
  previousNet: number;
  currentNet: number;
  deltaAmount: number;
  deltaPercent: number;
  changeType: "increase" | "decrease" | "new_hire" | "exited";
}

export interface PayrollVarianceReport {
  currentTotalNet: number;
  previousTotalNet: number;
  totalNetDelta: number;
  totalNetDeltaPercent: number | null;
  currentHeadcount: number;
  previousHeadcount: number;
  headcountDelta: number;
  swingThresholdPercent: number;
  flaggedEmployees: PayrollVarianceEmployeeSwing[];
}

/**
 * Pure variance comparator between current and previous monthly payroll details.
 * Computes net delta, delta %, headcount delta, and flags employees with >= 10% net salary swing.
 */
export function computePayrollVariance(
  currentDetails: PayrollVarianceDetailItem[],
  previousDetails: PayrollVarianceDetailItem[],
  swingThresholdPercent: number = 10,
): PayrollVarianceReport {
  const safeNum = (v: number | undefined | null) =>
    typeof v === "number" && Number.isFinite(v) ? v : 0;
  const round2 = (v: number) => Number((Number.isFinite(v) ? v : 0).toFixed(2));
  const safeThreshold =
    Number.isFinite(swingThresholdPercent) && swingThresholdPercent >= 0
      ? swingThresholdPercent
      : 10;

  const currentMap = new Map<string, PayrollVarianceDetailItem>();
  for (const item of currentDetails ?? []) {
    if (!item?.employeeId) continue;
    currentMap.set(item.employeeId, item);
  }

  const previousMap = new Map<string, PayrollVarianceDetailItem>();
  for (const item of previousDetails ?? []) {
    if (!item?.employeeId) continue;
    previousMap.set(item.employeeId, item);
  }

  const currentTotalNet = round2(
    Array.from(currentMap.values()).reduce((sum, item) => sum + safeNum(item.netSalary), 0),
  );
  const previousTotalNet = round2(
    Array.from(previousMap.values()).reduce((sum, item) => sum + safeNum(item.netSalary), 0),
  );
  const totalNetDelta = round2(currentTotalNet - previousTotalNet);
  const totalNetDeltaPercent =
    previousTotalNet > 0
      ? round2((totalNetDelta / previousTotalNet) * 100)
      : currentTotalNet === 0
        ? 0
        : null;

  const currentHeadcount = currentMap.size;
  const previousHeadcount = previousMap.size;
  const headcountDelta = currentHeadcount - previousHeadcount;

  const flaggedEmployees: PayrollVarianceEmployeeSwing[] = [];
  const allEmployeeIds = new Set<string>([...currentMap.keys(), ...previousMap.keys()]);

  for (const employeeId of allEmployeeIds) {
    const cur = currentMap.get(employeeId);
    const prev = previousMap.get(employeeId);
    const currentNet = round2(safeNum(cur?.netSalary));
    const previousNet = round2(safeNum(prev?.netSalary));
    const deltaAmount = round2(currentNet - previousNet);

    if (cur && !prev) {
      if (currentNet > 0) {
        flaggedEmployees.push({
          employeeId,
          employeeNo: cur.employeeNo || "",
          employeeName: cur.employeeName || employeeId,
          previousNet: 0,
          currentNet,
          deltaAmount,
          deltaPercent: 100,
          changeType: "new_hire",
        });
      }
      continue;
    }

    if (!cur && prev) {
      if (previousNet > 0) {
        flaggedEmployees.push({
          employeeId,
          employeeNo: prev.employeeNo || "",
          employeeName: prev.employeeName || employeeId,
          previousNet,
          currentNet: 0,
          deltaAmount,
          deltaPercent: -100,
          changeType: "exited",
        });
      }
      continue;
    }

    if (previousNet > 0) {
      const deltaPercent = round2((deltaAmount / previousNet) * 100);
      if (Math.abs(deltaPercent) >= safeThreshold) {
        flaggedEmployees.push({
          employeeId,
          employeeNo: cur?.employeeNo || prev?.employeeNo || "",
          employeeName: cur?.employeeName || prev?.employeeName || employeeId,
          previousNet,
          currentNet,
          deltaAmount,
          deltaPercent,
          changeType: deltaAmount >= 0 ? "increase" : "decrease",
        });
      }
    } else if (currentNet > 0) {
      flaggedEmployees.push({
        employeeId,
        employeeNo: cur?.employeeNo || prev?.employeeNo || "",
        employeeName: cur?.employeeName || prev?.employeeName || employeeId,
        previousNet: 0,
        currentNet,
        deltaAmount,
        deltaPercent: 100,
        changeType: "increase",
      });
    }
  }

  flaggedEmployees.sort((a, b) => Math.abs(b.deltaPercent) - Math.abs(a.deltaPercent));

  return {
    currentTotalNet,
    previousTotalNet,
    totalNetDelta,
    totalNetDeltaPercent,
    currentHeadcount,
    previousHeadcount,
    headcountDelta,
    swingThresholdPercent: safeThreshold,
    flaggedEmployees,
  };
}
