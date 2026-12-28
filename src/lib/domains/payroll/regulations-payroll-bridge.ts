/**
 * Live Bridge connecting «تهيئة اللوائح» (BasicDataSetupState) with the Payroll & WPS Engine:
 *   1. Official Saudi GOSI Gradual Contribution Schedule (2024–2028+, Royal Decree M/273)
 *   2. Bank Transfer Commissions (internal vs local SARIE / WPS per Saudi bank & bearer)
 *   3. Earnings & Deductions Regulation coverage (GOSI-taxable, EOSB, Article 93 50% cap, GL)
 */

import type { Employee } from "../../../types";
import {
  resolveEmployeeGosiContribution,
  type BankCommissionRule,
  type BasicDataSetupState,
  type GosiGradualScheduleConfig,
} from "../setup/basic-data-setup-store";

export interface PayrollGosiLiveSummary {
  payrollDateIso: string;
  activeEmployeesCount: number;
  legacySaudiCount: number;
  newSaudiCount: number;
  nonSaudiCount: number;
  cappedAtCeilingCount: number;
  totalEmployeeGosi: number;
  totalEmployerGosi: number;
  totalCombinedGosi: number;
  activeNewTierLabelAr: string;
  activeNewTierEmployeeRate: number;
  activeNewTierEmployerRate: number;
  nextStepDate: string | null;
  nextStepEmployeeRate: number | null;
}

export interface BankCommissionBreakdownRow {
  bankNameAr: string;
  bankCode: string;
  employeesCount: number;
  isInternalTransfer: boolean;
  feePerEmployee: number;
  totalFee: number;
  feeBearer: BankCommissionRule["feeBearer"];
}

export interface PayrollBankCommissionsSummary {
  totalEmployeesCovered: number;
  primaryBankNameAr: string;
  totalCompanyFee: number;
  totalEmployeeFee: number;
  totalCombinedFee: number;
  wpsBatchFeesTotal: number;
  byBank: BankCommissionBreakdownRow[];
}

export interface PayrollRegulationsCoverageSummary {
  activeEarningsCount: number;
  gosiTaxableEarningsCount: number;
  eosbIncludedEarningsCount: number;
  activeDeductionsCount: number;
  article93CappedDeductionsCount: number;
  glLinkedRegulationsCount: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function normalizeBankName(value: string | null | undefined): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[()]/g, " ")
    .replace(/(^|\s)(مصرف|بنك|البنك|السعودي|bank)(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isSaudiNationalityStr(nationality: string | null | undefined): boolean {
  const n = normalizeBankName(nationality);
  return (
    n.includes("سعودي") ||
    n === "sa" ||
    n === "sau" ||
    n === "ksa" ||
    n.includes("saudi")
  );
}

function isPayrollEligibleEmployee(emp: Employee): boolean {
  const status = String(emp.status || "active").toLowerCase();
  if (["terminated", "resigned", "exited", "inactive", "suspended"].includes(status)) {
    return false;
  }
  if (emp.payrollHold || emp.isSettled) return false;
  return true;
}

/**
 * Evaluates live Saudi GOSI 2024–2028 gradual schedule breakdown across all payroll-eligible employees.
 */
export function evaluatePayrollGosiSummary(
  employees: readonly Employee[],
  gosiConfig: GosiGradualScheduleConfig,
  payrollDateIso: string = new Date().toISOString().slice(0, 10),
): PayrollGosiLiveSummary {
  const eligible = employees.filter(isPayrollEligibleEmployee);

  let legacySaudiCount = 0;
  let newSaudiCount = 0;
  let nonSaudiCount = 0;
  let cappedAtCeilingCount = 0;
  let totalEmployeeGosi = 0;
  let totalEmployerGosi = 0;

  for (const emp of eligible) {
    const isSaudi = isSaudiNationalityStr(emp.nationality);
    const basicSalary = Number(emp.basicSalary || 0);
    const housingAllowance = Number(emp.housingAllowance || 0);

    const res = resolveEmployeeGosiContribution({
      config: gosiConfig,
      isSaudi,
      basicSalary,
      housingAllowance,
      firstRegistrationDate: emp.hireDate || undefined,
      payrollDate: payrollDateIso,
    });

    if (res.cohort === "saudi_legacy") legacySaudiCount += 1;
    else if (res.cohort === "saudi_new_entrant") newSaudiCount += 1;
    else nonSaudiCount += 1;

    if (basicSalary + housingAllowance > (gosiConfig.maxContributoryWage || 45000)) {
      cappedAtCeilingCount += 1;
    }
    totalEmployeeGosi += res.employeeAmount;
    totalEmployerGosi += res.employerAmount;
  }

  // Reference new-cohort probe for current payroll date
  const probe = resolveEmployeeGosiContribution({
    config: gosiConfig,
    isSaudi: true,
    basicSalary: 10000,
    housingAllowance: 0,
    firstRegistrationDate: gosiConfig.newEntrantCutoffDate || "2024-07-03",
    payrollDate: payrollDateIso,
  });

  return {
    payrollDateIso,
    activeEmployeesCount: eligible.length,
    legacySaudiCount,
    newSaudiCount,
    nonSaudiCount,
    cappedAtCeilingCount,
    totalEmployeeGosi: round2(totalEmployeeGosi),
    totalEmployerGosi: round2(totalEmployerGosi),
    totalCombinedGosi: round2(totalEmployeeGosi + totalEmployerGosi),
    activeNewTierLabelAr: probe.matchedStep?.labelAr || "الشريحة الحالية",
    activeNewTierEmployeeRate: probe.employeePct,
    activeNewTierEmployerRate: probe.employerPct,
    nextStepDate: probe.nextScheduledStep?.effectiveFrom ?? null,
    nextStepEmployeeRate: probe.nextScheduledStep
      ? round2(
          probe.nextScheduledStep.employeePensionPct +
            probe.nextScheduledStep.employeeSanedPct,
        )
      : null,
  };
}

/**
 * Evaluates live bank transfer & WPS batch commissions across all payroll-eligible employees
 * using the configured rules from «تهيئة العمولات البنكية».
 */
export function evaluatePayrollBankCommissions(
  employees: readonly Employee[],
  bankCommissions: readonly BankCommissionRule[],
  companyPrimaryBankName?: string | null,
): PayrollBankCommissionsSummary {
  const eligible = employees.filter(isPayrollEligibleEmployee);
  const activeRules = bankCommissions.filter((r) => r.isActive);
  const defaultRule = activeRules[0] ?? bankCommissions[0] ?? null;

  const primaryNorm = normalizeBankName(companyPrimaryBankName || defaultRule?.bankNameAr || "");
  const primaryBankNameAr =
    companyPrimaryBankName?.trim() || defaultRule?.bankNameAr || "مصرف الراجحي";

  const bucketMap = new Map<
    string,
    {
      bankNameAr: string;
      bankCode: string;
      employeesCount: number;
      isInternalTransfer: boolean;
      feePerEmployee: number;
      feeBearer: BankCommissionRule["feeBearer"];
      wpsBatchFee: number;
    }
  >();

  let totalCompanyFee = 0;
  let totalEmployeeFee = 0;

  for (const emp of eligible) {
    const rawBank = emp.bankName?.trim() || primaryBankNameAr;
    const norm = normalizeBankName(rawBank);

    const matchedRule =
      activeRules.find((r) => {
        const ruleNorm = normalizeBankName(r.bankNameAr);
        return (
          ruleNorm === norm ||
          (norm.length >= 3 &&
            ruleNorm.length >= 3 &&
            (ruleNorm.includes(norm) || norm.includes(ruleNorm)))
        );
      }) ?? null;

    const feeRule = matchedRule ?? defaultRule;
    const bankNameAr = matchedRule?.bankNameAr || rawBank || "بنك غير محدد";
    const bankCode = matchedRule?.bankCode || "BNK";
    const isInternal = Boolean(
      primaryNorm &&
        (normalizeBankName(bankNameAr) === primaryNorm ||
          normalizeBankName(bankNameAr).includes(primaryNorm) ||
          primaryNorm.includes(normalizeBankName(bankNameAr))),
    );

    const feePerEmployee = feeRule
      ? isInternal
        ? Number(feeRule.sameBankFee || 0)
        : Number(feeRule.localBankFee || 0)
      : 0;
    const feeBearer: BankCommissionRule["feeBearer"] = feeRule?.feeBearer ?? "company";
    const wpsBatchFee = Number(feeRule?.wpsFileFee || 0);

    if (feeBearer === "company") {
      totalCompanyFee += feePerEmployee;
    } else if (feeBearer === "employee") {
      totalEmployeeFee += feePerEmployee;
    } else {
      totalCompanyFee += feePerEmployee / 2;
      totalEmployeeFee += feePerEmployee / 2;
    }

    const key = `${bankCode}::${bankNameAr}`;
    const existing = bucketMap.get(key);
    if (existing) {
      existing.employeesCount += 1;
    } else {
      bucketMap.set(key, {
        bankNameAr,
        bankCode,
        employeesCount: 1,
        isInternalTransfer: isInternal,
        feePerEmployee,
        feeBearer,
        wpsBatchFee,
      });
    }
  }

  let wpsBatchFeesTotal = 0;
  const byBank: BankCommissionBreakdownRow[] = Array.from(bucketMap.values())
    .map((b) => {
      wpsBatchFeesTotal += b.wpsBatchFee;
      return {
        bankNameAr: b.bankNameAr,
        bankCode: b.bankCode,
        employeesCount: b.employeesCount,
        isInternalTransfer: b.isInternalTransfer,
        feePerEmployee: round2(b.feePerEmployee),
        totalFee: round2(b.feePerEmployee * b.employeesCount),
        feeBearer: b.feeBearer,
      };
    })
    .sort((a, b) => b.employeesCount - a.employeesCount);

  totalCompanyFee += wpsBatchFeesTotal;

  return {
    totalEmployeesCovered: eligible.length,
    primaryBankNameAr,
    totalCompanyFee: round2(totalCompanyFee),
    totalEmployeeFee: round2(totalEmployeeFee),
    totalCombinedFee: round2(totalCompanyFee + totalEmployeeFee),
    wpsBatchFeesTotal: round2(wpsBatchFeesTotal),
    byBank,
  };
}

/**
 * Summarizes live Earnings & Deductions regulation rules configured in «تهيئة اللوائح».
 */
export function evaluatePayrollRegulationsSummary(
  state: BasicDataSetupState,
): PayrollRegulationsCoverageSummary {
  const activeEarnings = (state.earningsRegulations ?? []).filter((e) => e.isActive);
  const activeDeductions = (state.deductionsRegulations ?? []).filter((d) => d.isActive);

  return {
    activeEarningsCount: activeEarnings.length,
    gosiTaxableEarningsCount: activeEarnings.filter((e) => e.isTaxableGosi).length,
    eosbIncludedEarningsCount: activeEarnings.filter((e) => e.includeInEosb).length,
    activeDeductionsCount: activeDeductions.length,
    article93CappedDeductionsCount: activeDeductions.filter((d) => d.subjectToArt93Cap).length,
    glLinkedRegulationsCount:
      activeEarnings.filter((e) => Boolean(e.linkedGlAccountCode)).length +
      activeDeductions.filter((d) => Boolean(d.linkedGlAccountCode)).length,
  };
}
