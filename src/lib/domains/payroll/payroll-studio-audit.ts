// ============================================================================
// PAYROLL RUN STUDIO — EXECUTIVE 40-BRANCH & COMPLIANCE AUDIT ENGINE
// Pure domain logic (zero React/DOM imports) powering the Full-Screen Payroll
// Run Studio for large multi-branch workforces (e.g., 500 employees / 40 branches).
// ============================================================================

import type {
  Employee,
  LoanRecord,
  WorkLocation,
} from "../../../types";

export interface PayrollStudioBankAccountInput {
  id?: string;
  bankName: string;
  accountName?: string;
  iban: string;
  bankCode?: string | null;
  currency?: string;
  currentBalance?: number;
  isPrimary?: boolean;
}
import {
  createDefaultGosiGradualScheduleConfig,
  resolveEmployeeGosiContribution,
  type BasicDataSetupState,
} from "../setup/basic-data-setup-store";
import {
  evaluatePayrollBankCommissions,
  evaluatePayrollGosiSummary,
  type PayrollBankCommissionsSummary,
  type PayrollGosiLiveSummary,
} from "./regulations-payroll-bridge";
import { evaluateArticle93DeductionCap } from "../../utils/payroll-calculator";

export interface PayrollStudioBranchAuditRow {
  branchId: string;
  branchCode: string;
  branchNameAr: string;
  employeesCount: number;
  saudiCount: number;
  expatCount: number;
  new1445Count: number;
  heldCount: number;
  missingIbanCount: number;
  totalBasic: number;
  totalHousing: number;
  totalTransport: number;
  totalOtherAllowances: number;
  totalAllowances: number;
  totalGross: number;
  totalEmployeeGosi: number;
  totalEmployerGosi: number;
  totalLoanInstallments: number;
  estimatedNet: number;
  article93RiskCount: number;
}

export interface PayrollStudioReadinessCheck {
  id: string;
  labelAr: string;
  status: "ready" | "warning" | "blocking";
  detailAr: string;
}

export interface PayrollStudioExecutiveAudit {
  payrollDateIso: string;
  selectedCount: number;
  activePayableCount: number;
  heldCount: number;
  branchesCoveredCount: number;
  totalBasic: number;
  totalHousing: number;
  totalTransport: number;
  totalOtherAllowances: number;
  totalAllowances: number;
  totalGross: number;
  totalLoanInstallments: number;
  estimatedNetBeforeVariables: number;
  missingIbanCount: number;
  article93RiskCount: number;
  gosiSummary: PayrollGosiLiveSummary;
  bankCommissionsSummary: PayrollBankCommissionsSummary;
  branchRows: PayrollStudioBranchAuditRow[];
  readinessChecks: PayrollStudioReadinessCheck[];
  readinessScorePct: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function isSaudiNat(nat?: string | null): boolean {
  const n = String(nat ?? "").trim().toLowerCase();
  return n === "sa" || n === "sau" || n.includes("سعود") || n.includes("saudi");
}

function hasValidLengthIban(iban?: string | null): boolean {
  const clean = String(iban ?? "").replace(/\s+/g, "").toUpperCase();
  return clean.length >= 15 && /^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(clean);
}

/**
 * Evaluates a full 40-branch financial, GOSI 2024–2028, bank commission,
 * loan installment, and readiness audit across the selected payroll cohort.
 */
export function buildPayrollStudioExecutiveAudit(params: {
  selectedEmployees: readonly Employee[];
  workLocations: readonly WorkLocation[];
  loans: readonly LoanRecord[];
  bankAccounts: readonly PayrollStudioBankAccountInput[];
  setupState: BasicDataSetupState;
  payrollDateIso: string;
  schemeOverrides?: Record<string, string>;
}): PayrollStudioExecutiveAudit {
  const {
    selectedEmployees,
    workLocations,
    loans,
    bankAccounts,
    setupState,
    payrollDateIso,
    schemeOverrides = {},
  } = params;

  const branchLookup = new Map<string, WorkLocation>();
  for (const loc of workLocations) {
    branchLookup.set(loc.id, loc);
  }

  // Active loan monthly installments map per employee
  const loanByEmployee = new Map<string, number>();
  for (const loan of loans) {
    if (loan.status !== "active") continue;
    const installment = Math.min(
      Number(loan.monthlyInstallment || 0),
      Number(loan.remainingBalance || 0),
    );
    if (installment > 0 && loan.employeeId) {
      loanByEmployee.set(
        loan.employeeId,
        round2((loanByEmployee.get(loan.employeeId) ?? 0) + installment),
      );
    }
  }

  const primaryBank = bankAccounts.find((b) => b.isPrimary) ?? bankAccounts[0] ?? null;

  const payableEmployees = selectedEmployees.filter(
    (e) => !e.payrollHold && !e.isSettled && e.status !== "terminated",
  );
  const heldCount = selectedEmployees.filter((e) => Boolean(e.payrollHold)).length;

  const gosiConfig = setupState.gosiSchedule ?? createDefaultGosiGradualScheduleConfig();

  const gosiSummary = evaluatePayrollGosiSummary(
    payableEmployees,
    gosiConfig,
    payrollDateIso,
  );
  const bankCommissionsSummary = evaluatePayrollBankCommissions(
    payableEmployees,
    setupState.bankCommissions,
    primaryBank?.bankName,
  );

  const branchMap = new Map<string, PayrollStudioBranchAuditRow>();

  let totalBasic = 0;
  let totalHousing = 0;
  let totalTransport = 0;
  let totalOtherAllowances = 0;
  let totalGross = 0;
  let totalLoanInstallments = 0;
  let estimatedNetBeforeVariables = 0;
  let missingIbanCount = 0;
  let article93RiskCount = 0;

  for (const emp of selectedEmployees) {
    const isHeld = Boolean(emp.payrollHold);
    const rawBranchId =
      emp.workLocationId ||
      (emp as unknown as { locationId?: string }).locationId ||
      "unassigned";
    const loc = branchLookup.get(rawBranchId);
    const branchId = loc?.id || rawBranchId;
    const branchNameAr = loc?.nameAr || "المقر الرئيسي / غير محدد";
    const branchCode = loc?.code || "HQ";

    let row = branchMap.get(branchId);
    if (!row) {
      row = {
        branchId,
        branchCode,
        branchNameAr,
        employeesCount: 0,
        saudiCount: 0,
        expatCount: 0,
        new1445Count: 0,
        heldCount: 0,
        missingIbanCount: 0,
        totalBasic: 0,
        totalHousing: 0,
        totalTransport: 0,
        totalOtherAllowances: 0,
        totalAllowances: 0,
        totalGross: 0,
        totalEmployeeGosi: 0,
        totalEmployerGosi: 0,
        totalLoanInstallments: 0,
        estimatedNet: 0,
        article93RiskCount: 0,
      };
      branchMap.set(branchId, row);
    }

    row.employeesCount += 1;
    const saudi = isSaudiNat(emp.nationality);
    if (saudi) row.saudiCount += 1;
    else row.expatCount += 1;

    if (isHeld) {
      row.heldCount += 1;
      continue;
    }

    const iban = emp.iban || (emp as unknown as { bankIban?: string }).bankIban || "";
    if (!hasValidLengthIban(iban)) {
      row.missingIbanCount += 1;
      missingIbanCount += 1;
    }

    const basic = Number(emp.basicSalary || 0);
    const housing = Number(emp.housingAllowance || 0);
    const transport = Number(emp.transportAllowance || 0);
    const other = Number(emp.otherAllowances || 0);
    const allowances = round2(housing + transport + other);
    const gross = round2(basic + allowances);

    const overrideScheme = schemeOverrides[emp.id];
    const effectiveFirstReg =
      overrideScheme === "legacy"
        ? "2020-01-01"
        : overrideScheme === "new_1445"
          ? gosiConfig.newEntrantCutoffDate || "2024-07-03"
          : emp.hireDate || undefined;

    const gosi = resolveEmployeeGosiContribution({
      config: gosiConfig,
      isSaudi: saudi,
      basicSalary: basic,
      housingAllowance: housing,
      firstRegistrationDate: effectiveFirstReg,
      payrollDate: payrollDateIso,
    });

    if (gosi.cohort === "saudi_new_entrant") {
      row.new1445Count += 1;
    }

    const loanDed = loanByEmployee.get(emp.id) ?? 0;
    const empDeductions = round2(gosi.employeeAmount + loanDed);
    const estNet = round2(Math.max(0, gross - empDeductions));

    const art93 = evaluateArticle93DeductionCap(gross, empDeductions);
    if (art93.exceedsStatutoryCap) {
      row.article93RiskCount += 1;
      article93RiskCount += 1;
    }

    row.totalBasic = round2(row.totalBasic + basic);
    row.totalHousing = round2(row.totalHousing + housing);
    row.totalTransport = round2(row.totalTransport + transport);
    row.totalOtherAllowances = round2(row.totalOtherAllowances + other);
    row.totalAllowances = round2(row.totalAllowances + allowances);
    row.totalGross = round2(row.totalGross + gross);
    row.totalEmployeeGosi = round2(row.totalEmployeeGosi + gosi.employeeAmount);
    row.totalEmployerGosi = round2(row.totalEmployerGosi + gosi.employerAmount);
    row.totalLoanInstallments = round2(row.totalLoanInstallments + loanDed);
    row.estimatedNet = round2(row.estimatedNet + estNet);

    totalBasic = round2(totalBasic + basic);
    totalHousing = round2(totalHousing + housing);
    totalTransport = round2(totalTransport + transport);
    totalOtherAllowances = round2(totalOtherAllowances + other);
    totalGross = round2(totalGross + gross);
    totalLoanInstallments = round2(totalLoanInstallments + loanDed);
    estimatedNetBeforeVariables = round2(estimatedNetBeforeVariables + estNet);
  }

  const branchRows = Array.from(branchMap.values()).sort(
    (a, b) => b.totalGross - a.totalGross || a.branchCode.localeCompare(b.branchCode),
  );

  const readinessChecks: PayrollStudioReadinessCheck[] = [
    {
      id: "iban_coverage",
      labelAr: "اكتمال الحسابات البنكية (IBAN) لملف حماية الأجور WPS",
      status: missingIbanCount === 0 ? "ready" : "warning",
      detailAr:
        missingIbanCount === 0
          ? `100% مكتمل (${payableEmployees.length}/${payableEmployees.length} موظف بآيبان سعودي صالح)`
          : `يوجد ${missingIbanCount} موظفاً بحاجة لاستكمال رقم الآيبان قبل تصدير WPS`,
    },
    {
      id: "company_bank",
      labelAr: "الحساب البنكي الرئيسي للمنشأة (WPS)",
      status: primaryBank ? "ready" : "warning",
      detailAr: primaryBank
        ? `${primaryBank.bankName} — ${primaryBank.iban.slice(0, 8)}••••${primaryBank.iban.slice(-4)}`
        : "لا يوجد حساب بنكي رئيسي مُعرّف للمنشأة بعد",
    },
    {
      id: "allowances_integrity",
      labelAr: "تغطية البدلات والاستحقاقات في المسير",
      status: totalGross > 0 ? "ready" : "blocking",
      detailAr: `الأساسي ${totalBasic.toLocaleString("en-US")} + البدلات ${round2(totalHousing + totalTransport + totalOtherAllowances).toLocaleString("en-US")} = ${totalGross.toLocaleString("en-US")} SAR`,
    },
    {
      id: "gosi_gradual",
      labelAr: "تدرّج التأمينات الاجتماعية (2024–2028)",
      status: "ready",
      detailAr: `${gosiSummary.legacySaudiCount} قديم (9.75%) • ${gosiSummary.newSaudiCount} متدرج 1445هـ (${gosiSummary.activeNewTierEmployeeRate}%) • ${gosiSummary.nonSaudiCount} مقيم (2% أخطار)`,
    },
    {
      id: "article_93",
      labelAr: "فحص سقف الاستقطاعات النظامي (المادة 93 — 50%)",
      status: article93RiskCount === 0 ? "ready" : "blocking",
      detailAr:
        article93RiskCount === 0
          ? "سليم 100% — جميع الموظفين ضمن السقف النظامي للاستقطاعات"
          : `تنبيه: ${article93RiskCount} موظفاً تتجاوز استقطاعاتهم 50% من الأجر الإجمالي`,
    },
  ];

  const readyCount = readinessChecks.filter((c) => c.status === "ready").length;
  const readinessScorePct = Math.round((readyCount / readinessChecks.length) * 100);

  return {
    payrollDateIso,
    selectedCount: selectedEmployees.length,
    activePayableCount: payableEmployees.length,
    heldCount,
    branchesCoveredCount: branchRows.length,
    totalBasic,
    totalHousing,
    totalTransport,
    totalOtherAllowances,
    totalAllowances: round2(totalHousing + totalTransport + totalOtherAllowances),
    totalGross,
    totalLoanInstallments,
    estimatedNetBeforeVariables,
    missingIbanCount,
    article93RiskCount,
    gosiSummary,
    bankCommissionsSummary,
    branchRows,
    readinessChecks,
    readinessScorePct,
  };
}
