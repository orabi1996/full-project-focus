/**
 * Executive Multi-Branch Analytics Engine (designed for 40+ branches such as Al-Andalus Schools).
 * Computes live per-branch headcount, Saudization/Nitaqat band, payroll cost, GOSI 2024–2028
 * cohort split, headcount-limit utilization, annual loan budget utilization, and 90-day doc expiry.
 */

import type { Employee, LoanRecord, WorkLocation } from "../../../types";
import {
  computeBranchLoanBudgetSummary,
  resolveEmployeeGosiContribution,
  type BasicDataSetupState,
} from "../setup/basic-data-setup-store";

export type NitaqatBand = "platinum" | "high_green" | "mid_green" | "low_green" | "red";

export interface BranchExecutiveMetricsRow {
  branchId: string;
  code: string;
  nameAr: string;
  city: string;
  headcount: number;
  saudiCount: number;
  expatCount: number;
  saudizationPct: number;
  nitaqatBand: NitaqatBand;
  monthlyBasicTotal: number;
  monthlyAllowancesTotal: number;
  monthlyGrossTotal: number;
  estimatedGosiEmployee: number;
  estimatedGosiEmployer: number;
  newGosiCohortCount: number;
  plannedHeadcountLimit: number | null;
  headcountVariance: number | null;
  loanBudgetAllocated: number;
  loanBudgetUsed: number;
  loanBudgetUtilizationPct: number;
  expiringDocs90Days: number;
}

export interface MultiBranchExecutiveSummary {
  totalBranches: number;
  activeBranchesWithStaff: number;
  totalEmployees: number;
  totalSaudi: number;
  overallSaudizationPct: number;
  totalMonthlyGross: number;
  totalEmployerGosi: number;
  totalEmployeeGosi: number;
  totalNewGosiCohort: number;
  totalExpiringDocs90Days: number;
  cities: Array<{ city: string; branchCount: number; headcount: number }>;
  rows: BranchExecutiveMetricsRow[];
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function isSaudi(nationality: string | null | undefined): boolean {
  const s = String(nationality ?? "").trim().toLowerCase();
  return s.includes("سعودي") || s === "sa" || s === "sau" || s === "ksa" || s.includes("saudi");
}

function resolveNitaqatBand(saudizationPct: number): NitaqatBand {
  if (saudizationPct >= 50) return "platinum";
  if (saudizationPct >= 35) return "high_green";
  if (saudizationPct >= 25) return "mid_green";
  if (saudizationPct >= 15) return "low_green";
  return "red";
}

const KNOWN_SAUDI_CITIES = [
  "جدة",
  "مكة المكرمة",
  "الطائف",
  "الرياض",
  "أبها",
  "خميس مشيط",
  "نجران",
  "سكاكا",
  "الجوف",
  "الدمام",
  "الخبر",
  "المدينة المنورة",
  "القصيم",
  "جازان",
  "تبوك",
  "حائل",
] as const;

function extractCity(loc: WorkLocation): string {
  if (loc.city?.trim()) return loc.city.trim();
  const text = `${loc.nameAr || ""} ${loc.address || ""}`;
  for (const city of KNOWN_SAUDI_CITIES) {
    if (text.includes(city)) return city === "سكاكا" ? "الجوف" : city;
  }
  return "أخرى";
}

function isDateWithinDays(dateIso: string | null | undefined, refDate: Date, maxDays: number): boolean {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}/.test(dateIso)) return false;
  const target = new Date(`${dateIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return false;
  const diffDays = Math.floor((target - refDate.getTime()) / 86_400_000);
  return diffDays <= maxDays;
}

export function computeMultiBranchExecutiveAnalytics(params: {
  workLocations: readonly WorkLocation[];
  employees: readonly Employee[];
  loans: readonly LoanRecord[];
  basicDataSetupState: BasicDataSetupState;
  referenceDateIso?: string;
}): MultiBranchExecutiveSummary {
  const { workLocations, employees, loans, basicDataSetupState } = params;
  const refIso = params.referenceDateIso || new Date().toISOString().slice(0, 10);
  const refDate = new Date(`${refIso}T00:00:00Z`);
  const currentYear = refDate.getUTCFullYear();

  const activeEmployees = employees.filter(
    (e) => !["terminated", "resigned", "exited", "inactive"].includes(String(e.status || "active").toLowerCase()),
  );

  // Index branch headcount limits
  const limitByBranchId = new Map<string, number>();
  for (const lim of basicDataSetupState.branchLimits ?? []) {
    if (lim.branchId) {
      limitByBranchId.set(lim.branchId, Number(lim.plannedHeadcount || 0));
    }
  }

  // Index branch loan budgets for current year
  const loanBudgetSummaries = computeBranchLoanBudgetSummary(
    (basicDataSetupState.branchLoanBudgets ?? []).filter((b) => b.fiscalYear === currentYear),
    [...loans],
    activeEmployees,
  );
  const loanBudgetByBranchId = new Map(
    loanBudgetSummaries.map((s) => [s.budget.branchId, s]),
  );

  // Group employees by workLocationId
  const empsByBranch = new Map<string, Employee[]>();
  const unassignedEmps: Employee[] = [];
  const validLocIds = new Set(workLocations.map((l) => l.id));

  for (const emp of activeEmployees) {
    if (emp.workLocationId && validLocIds.has(emp.workLocationId)) {
      const bucket = empsByBranch.get(emp.workLocationId) ?? [];
      bucket.push(emp);
      empsByBranch.set(emp.workLocationId, bucket);
    } else {
      unassignedEmps.push(emp);
    }
  }

  const branchEntries: Array<{
    id: string;
    code: string;
    nameAr: string;
    city: string;
    list: Employee[];
  }> = workLocations.map((loc) => ({
    id: loc.id,
    code: loc.code || "BR",
    nameAr: loc.nameAr,
    city: extractCity(loc),
    list: empsByBranch.get(loc.id) ?? [],
  }));

  if (unassignedEmps.length > 0) {
    branchEntries.push({
      id: "__unassigned__",
      code: "UNASSIGNED",
      nameAr: "موظفون غير مرتبطين بفرع محدد",
      city: "غير مصنّف",
      list: unassignedEmps,
    });
  }

  const rows: BranchExecutiveMetricsRow[] = [];
  const cityAgg = new Map<string, { branchCount: number; headcount: number }>();

  let totalSaudi = 0;
  let totalMonthlyGross = 0;
  let totalEmployerGosi = 0;
  let totalEmployeeGosi = 0;
  let totalNewGosiCohort = 0;
  let totalExpiringDocs90Days = 0;

  for (const entry of branchEntries) {
    const headcount = entry.list.length;
    let saudiCount = 0;
    let monthlyBasicTotal = 0;
    let monthlyAllowancesTotal = 0;
    let monthlyGrossTotal = 0;
    let estimatedGosiEmployee = 0;
    let estimatedGosiEmployer = 0;
    let newGosiCohortCount = 0;
    let expiringDocs90Days = 0;

    for (const emp of entry.list) {
      const empIsSaudi = isSaudi(emp.nationality);
      if (empIsSaudi) saudiCount += 1;

      const basic = Number(emp.basicSalary || 0);
      const housing = Number(emp.housingAllowance || 0);
      const transport = Number(emp.transportAllowance || 0);
      const other = Number(emp.otherAllowances || 0);
      const allowances = housing + transport + other;
      const gross = Number(emp.totalSalary || 0) > 0 ? Number(emp.totalSalary) : basic + allowances;

      monthlyBasicTotal += basic;
      monthlyAllowancesTotal += allowances;
      monthlyGrossTotal += gross;

      const gosi = resolveEmployeeGosiContribution({
        config: basicDataSetupState.gosiSchedule,
        isSaudi: empIsSaudi,
        basicSalary: basic,
        housingAllowance: housing,
        firstRegistrationDate: emp.hireDate || undefined,
        payrollDate: refIso,
      });
      estimatedGosiEmployee += gosi.employeeAmount;
      estimatedGosiEmployer += gosi.employerAmount;
      if (gosi.cohort === "saudi_new_entrant") newGosiCohortCount += 1;

      if (
        isDateWithinDays(emp.nationalIdExpiry, refDate, 90) ||
        isDateWithinDays(emp.passportExpiry, refDate, 90)
      ) {
        expiringDocs90Days += 1;
      }
    }

    const expatCount = headcount - saudiCount;
    const saudizationPct = headcount > 0 ? round2((saudiCount / headcount) * 100) : 0;
    const plannedLimit = limitByBranchId.has(entry.id) ? limitByBranchId.get(entry.id)! : null;
    const headcountVariance = plannedLimit !== null ? plannedLimit - headcount : null;

    const loanBudget = loanBudgetByBranchId.get(entry.id);
    const loanBudgetAllocated = loanBudget?.budget.allocatedBudget ?? 0;
    const loanBudgetUsed = loanBudget?.usedAmount ?? 0;
    const loanBudgetUtilizationPct = loanBudget?.utilizationPercent ?? 0;

    totalSaudi += saudiCount;
    totalMonthlyGross += monthlyGrossTotal;
    totalEmployerGosi += estimatedGosiEmployer;
    totalEmployeeGosi += estimatedGosiEmployee;
    totalNewGosiCohort += newGosiCohortCount;
    totalExpiringDocs90Days += expiringDocs90Days;

    if (entry.id !== "__unassigned__") {
      const prev = cityAgg.get(entry.city) ?? { branchCount: 0, headcount: 0 };
      prev.branchCount += 1;
      prev.headcount += headcount;
      cityAgg.set(entry.city, prev);
    }

    rows.push({
      branchId: entry.id,
      code: entry.code,
      nameAr: entry.nameAr,
      city: entry.city,
      headcount,
      saudiCount,
      expatCount,
      saudizationPct,
      nitaqatBand: resolveNitaqatBand(saudizationPct),
      monthlyBasicTotal: round2(monthlyBasicTotal),
      monthlyAllowancesTotal: round2(monthlyAllowancesTotal),
      monthlyGrossTotal: round2(monthlyGrossTotal),
      estimatedGosiEmployee: round2(estimatedGosiEmployee),
      estimatedGosiEmployer: round2(estimatedGosiEmployer),
      newGosiCohortCount,
      plannedHeadcountLimit: plannedLimit,
      headcountVariance,
      loanBudgetAllocated: round2(loanBudgetAllocated),
      loanBudgetUsed: round2(loanBudgetUsed),
      loanBudgetUtilizationPct: round2(loanBudgetUtilizationPct),
      expiringDocs90Days,
    });
  }

  const totalEmployees = activeEmployees.length;
  const cities = Array.from(cityAgg.entries())
    .map(([city, stats]) => ({ city, ...stats }))
    .sort((a, b) => b.branchCount - a.branchCount);

  return {
    totalBranches: workLocations.length,
    activeBranchesWithStaff: rows.filter((r) => r.branchId !== "__unassigned__" && r.headcount > 0).length,
    totalEmployees,
    totalSaudi,
    overallSaudizationPct: totalEmployees > 0 ? round2((totalSaudi / totalEmployees) * 100) : 0,
    totalMonthlyGross: round2(totalMonthlyGross),
    totalEmployerGosi: round2(totalEmployerGosi),
    totalEmployeeGosi: round2(totalEmployeeGosi),
    totalNewGosiCohort,
    totalExpiringDocs90Days,
    cities,
    rows,
  };
}
