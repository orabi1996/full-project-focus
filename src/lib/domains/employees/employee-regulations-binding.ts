// ============================================================================
// UNIFIED EMPLOYEE ↔ SYSTEM REGULATIONS BINDING ENGINE
// Connects an Employee 360° profile live to all operational regulations:
//   1. Deductions Regulation + GOSI Gradual Schedule (2024–2028) & Art. 93 Cap
//   2. Earnings / Allowances Regulation (calc types + GOSI/EOSB/Leave flags)
//   3. Bank Commissions Setup (WPS / local / same-bank fees & bearer impact)
//   4. Onboarding & Probation Regulation (90/180d Art. 53 + checklist)
//   5. Assets & Documents Regulation (categories + expiry alert windows)
//   6. Loans Setup (policy eligibility + branch loan budget utilization)
//   7. Expenses Regulation & Approval Chains (limits + resolved approvers)
// ============================================================================

import type {
  ApprovalChain,
  Employee,
  ExpenseCategory,
  LoanRecord,
  WorkLocation,
} from "../../../types";
import {
  BANK_FEE_BEARER_LABELS_AR,
  computeBranchLoanBudgetSummary,
  computeEarningPreviewAmount,
  evaluateEmployeeLoanAgainstPolicy,
  resolveEmployeeGosiContribution,
  type BankCommissionRule,
  type BasicDataSetupState,
  type BranchLoanBudgetSummaryRow,
  type DeductionRegulationItem,
  type EarningRegulationItem,
  type GosiContributionResolution,
  type LoanApprovalStageRule,
  type LoanPolicyRule,
} from "../setup/basic-data-setup-store";
import { isSaudiNationality } from "./completion";

export const DEFAULT_ASSET_CATEGORIES_AR = [
  "حاسب محمول (Laptop)",
  "هاتف عمل / شريحة اتصال",
  "جهاز لوحي (Tablet)",
  "بطاقة دخول / موقف",
  "مركبة / عهدة تشغيلية",
  "معدات تعليمية / تقنية",
  "أثاث أو مفاتيح مكتب",
  "عهدة أخرى",
] as const;

export const DEFAULT_ONBOARDING_TASKS_AR: readonly { id: string; titleAr: string }[] = [
  { id: "ob_1", titleAr: "توثيق عقد العمل الموحد في منصة قوى (Qiwa)" },
  { id: "ob_2", titleAr: "تسجيل الاشتراك في التأمينات الاجتماعية (GOSI) والتأمين الطبي" },
  { id: "ob_3", titleAr: "تفعيل البريد المؤسسي وربط رقم البصمة وجدول الدوام" },
  { id: "ob_4", titleAr: "تسليم العهد والأجهزة التعريفية وسياسات مدارس الأندلس" },
  { id: "ob_5", titleAr: "تقييم منتصف فترة التجربة واعتماد الصلاحية النهائية (م53)" },
];

export function computeDeductionPreviewAmount(
  item: Pick<DeductionRegulationItem, "calcType" | "defaultValue">,
  basicSalary: number,
  grossSalary: number,
): number {
  const val = Number(item.defaultValue) || 0;
  const basic = Math.max(0, Number(basicSalary) || 0);
  const gross = Math.max(basic, Number(grossSalary) || 0);
  switch (item.calcType) {
    case "percent_of_basic":
      return Math.round((basic * val) / 100);
    case "percent_of_gross":
      return Math.round((gross * val) / 100);
    case "per_day":
      return Math.round((gross / 30) * val);
    case "per_hour":
      return Math.round((gross / 240) * val);
    default:
      return Math.round(val);
  }
}

export interface EmployeeBankCommissionResolution {
  matchedRule: BankCommissionRule | null;
  bankNameAr: string;
  wpsFileFee: number;
  sameBankFee: number;
  localBankFee: number;
  feeBearer: BankCommissionRule["feeBearer"];
  feeBearerLabelAr: string;
  employeeFeeDeduction: number;
  companyFeeCost: number;
  isBankPayment: boolean;
}

export function resolveEmployeeBankCommissionBinding(params: {
  employee: Partial<Employee>;
  bankCommissions: BankCommissionRule[];
}): EmployeeBankCommissionResolution {
  const { employee, bankCommissions } = params;
  const isBankPayment = (employee.paymentMethod || "bank") === "bank";
  const activeRules = (bankCommissions ?? []).filter((r) => r.isActive);
  const rawBank = (employee.bankName || "").trim().toLowerCase();

  const matchedRule =
    activeRules.find((r) => {
      const ruleName = r.bankNameAr.trim().toLowerCase();
      const ruleCode = r.bankCode.trim().toLowerCase();
      if (!rawBank) return false;
      return (
        ruleName === rawBank ||
        ruleName.includes(rawBank) ||
        rawBank.includes(ruleName) ||
        ruleCode === rawBank
      );
    }) ?? null;

  if (!isBankPayment || !matchedRule) {
    return {
      matchedRule,
      bankNameAr: employee.bankName || matchedRule?.bankNameAr || "غير مسجل",
      wpsFileFee: matchedRule?.wpsFileFee ?? 0,
      sameBankFee: matchedRule?.sameBankFee ?? 0,
      localBankFee: matchedRule?.localBankFee ?? 0,
      feeBearer: matchedRule?.feeBearer ?? "company",
      feeBearerLabelAr: matchedRule
        ? BANK_FEE_BEARER_LABELS_AR[matchedRule.feeBearer]
        : "غير مرتبط بلائحة عمولات",
      employeeFeeDeduction: 0,
      companyFeeCost: 0,
      isBankPayment,
    };
  }

  // Monthly salary transfer fee (use wpsFileFee if > 0 else sameBankFee / localBankFee)
  const effectiveMonthlyTransferFee =
    matchedRule.wpsFileFee > 0
      ? matchedRule.wpsFileFee
      : matchedRule.sameBankFee > 0
        ? matchedRule.sameBankFee
        : matchedRule.localBankFee;

  let employeeFeeDeduction = 0;
  let companyFeeCost = effectiveMonthlyTransferFee;

  if (employee.bankCommissionStatus === "deducted" || matchedRule.feeBearer === "employee") {
    employeeFeeDeduction = effectiveMonthlyTransferFee;
    companyFeeCost = 0;
  } else if (matchedRule.feeBearer === "split_50_50") {
    employeeFeeDeduction = Math.round((effectiveMonthlyTransferFee / 2) * 100) / 100;
    companyFeeCost = Math.round((effectiveMonthlyTransferFee - employeeFeeDeduction) * 100) / 100;
  }

  return {
    matchedRule,
    bankNameAr: matchedRule.bankNameAr,
    wpsFileFee: matchedRule.wpsFileFee,
    sameBankFee: matchedRule.sameBankFee,
    localBankFee: matchedRule.localBankFee,
    feeBearer: matchedRule.feeBearer,
    feeBearerLabelAr: BANK_FEE_BEARER_LABELS_AR[matchedRule.feeBearer],
    employeeFeeDeduction,
    companyFeeCost,
    isBankPayment,
  };
}

export interface EmployeeFinancialRegulationSummary {
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  customAllowancesTotal: number;
  grossSalary: number;
  customDeductionsTotal: number;
  art93DeductionsTotal: number;
  art93CapLimit: number; // 50% statutory cap (Art. 93)
  art93StandardAlertLimit: number; // 10% standard deduction warning
  exceedsArt93Cap: boolean;
  exceedsArt93Alert: boolean;
  gosi: GosiContributionResolution;
  bankCommission: EmployeeBankCommissionResolution;
  netTransferredSalary: number;
}

export function computeEmployeeFinancialRegulationSummary(params: {
  employee: Partial<Employee>;
  setupState: BasicDataSetupState;
  payrollDate?: string;
}): EmployeeFinancialRegulationSummary {
  const { employee, setupState, payrollDate } = params;

  const basicSalary = Math.max(0, Number(employee.basicSalary ?? 0));
  const housingAllowance = Math.max(0, Number(employee.housingAllowance ?? 0));
  const transportAllowance = Math.max(0, Number(employee.transportAllowance ?? 0));
  const customAllowances = employee.customAllowances ?? [];
  const customAllowancesTotal = customAllowances.reduce(
    (sum, item) => sum + Math.max(0, Number(item?.amount || 0)),
    0,
  );
  const otherAllowances = Math.max(
    Math.max(0, Number(employee.otherAllowances ?? 0)),
    customAllowancesTotal,
  );
  const grossSalary = basicSalary + housingAllowance + transportAllowance + otherAllowances;

  const customDeductions = employee.customDeductions ?? [];
  const customDeductionsTotal = customDeductions.reduce(
    (sum, item) => sum + Math.max(0, Number(item?.amount || 0)),
    0,
  );
  const art93DeductionsTotal = customDeductions.reduce((sum, item) => {
    const isSubject = item.subjectToArt93Cap !== false;
    return isSubject ? sum + Math.max(0, Number(item?.amount || 0)) : sum;
  }, 0);

  // Additional GOSI-taxable allowances from custom allowances (if any marked isTaxableGosi)
  const extraGosiAllowances = customAllowances.reduce((sum, item) => {
    if (item.isTaxableGosi) return sum + Math.max(0, Number(item?.amount || 0));
    return sum;
  }, 0);

  const gosi = resolveEmployeeGosiContribution({
    config: setupState.gosiSchedule,
    isSaudi: isSaudiNationality(employee.nationality),
    firstRegistrationDate: employee.gosiRegistrationDate || employee.hireDate,
    forceCohort: employee.gosiCohortOverride,
    payrollDate,
    basicSalary,
    housingAllowance: housingAllowance + extraGosiAllowances,
  });

  const bankCommission = resolveEmployeeBankCommissionBinding({
    employee,
    bankCommissions: setupState.bankCommissions ?? [],
  });

  const art93CapLimit = Math.round(grossSalary * 0.5);
  const art93StandardAlertLimit = Math.round(grossSalary * 0.1);
  const netTransferredSalary = Math.max(
    0,
    Math.round(
      (grossSalary - gosi.employeeAmount - customDeductionsTotal - bankCommission.employeeFeeDeduction) *
        100,
    ) / 100,
  );

  return {
    basicSalary,
    housingAllowance,
    transportAllowance,
    customAllowancesTotal,
    grossSalary,
    customDeductionsTotal,
    art93DeductionsTotal,
    art93CapLimit,
    art93StandardAlertLimit,
    exceedsArt93Cap: grossSalary > 0 && art93DeductionsTotal > art93CapLimit,
    exceedsArt93Alert: grossSalary > 0 && art93DeductionsTotal > art93StandardAlertLimit,
    gosi,
    bankCommission,
    netTransferredSalary,
  };
}

export interface EmployeeProbationBinding {
  probationDays: number;
  defaultRegulationDays: number;
  maxStatutoryDays: number; // 180 days (Saudi Labor Law Art. 53)
  startDate: string;
  endDate: string | null;
  daysElapsed: number;
  daysRemaining: number;
  progressPercent: number;
  status: "waived" | "active" | "ending_soon" | "completed" | "passed" | "extended";
  statusLabelAr: string;
  canExtendTo180: boolean;
  checklist: { id: string; titleAr: string; completed: boolean; completedAt?: string }[];
  checklistCompletedCount: number;
}

export function computeEmployeeProbationBinding(params: {
  employee: Partial<Employee>;
  setupState: BasicDataSetupState;
  referenceDate?: Date;
}): EmployeeProbationBinding {
  const { employee, setupState, referenceDate = new Date() } = params;
  const defaultRegulationDays = Math.max(0, Number(setupState.general?.defaultProbationDays ?? 90));
  const maxStatutoryDays = 180;
  const rawDays =
    employee.probationDays !== undefined && employee.probationDays !== null
      ? Number(employee.probationDays)
      : defaultRegulationDays;
  const probationDays = Math.min(maxStatutoryDays, Math.max(0, rawDays));
  const startDate = (employee.joiningDate || employee.hireDate || referenceDate.toISOString().slice(0, 10)).slice(0, 10);

  const checklist =
    employee.onboardingChecklist && employee.onboardingChecklist.length > 0
      ? employee.onboardingChecklist
      : DEFAULT_ONBOARDING_TASKS_AR.map((t) => ({
          id: t.id,
          titleAr: t.titleAr,
          completed: false,
        }));
  const checklistCompletedCount = checklist.filter((c) => c.completed).length;

  if (probationDays === 0 || employee.probationStatus === "waived") {
    return {
      probationDays: 0,
      defaultRegulationDays,
      maxStatutoryDays,
      startDate,
      endDate: null,
      daysElapsed: 0,
      daysRemaining: 0,
      progressPercent: 100,
      status: "waived",
      statusLabelAr: "معفى من فترة التجربة",
      canExtendTo180: false,
      checklist,
      checklistCompletedCount,
    };
  }

  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endObj = employee.probationEndDate
    ? new Date(`${employee.probationEndDate.slice(0, 10)}T00:00:00Z`)
    : new Date((Number.isFinite(startMs) ? startMs : referenceDate.getTime()) + probationDays * 86400000);
  const endDate = endObj.toISOString().slice(0, 10);

  const refDayMs = Date.parse(`${referenceDate.toISOString().slice(0, 10)}T00:00:00Z`);
  const daysElapsed = Math.max(
    0,
    Math.floor((refDayMs - (Number.isFinite(startMs) ? startMs : refDayMs)) / 86400000),
  );
  const daysRemaining = Math.ceil((endObj.getTime() - refDayMs) / 86400000);
  const progressPercent = Math.min(100, Math.max(0, Math.round((daysElapsed / Math.max(1, probationDays)) * 100)));

  let status: EmployeeProbationBinding["status"] = "active";
  let statusLabelAr = "قيد فترة التجربة";

  if (employee.probationStatus === "passed") {
    status = "passed";
    statusLabelAr = "اجتاز فترة التجربة بنجاح ✓";
  } else if (daysRemaining <= 0) {
    status = "completed";
    statusLabelAr = "أكمل المدة — بانتظار الاعتماد";
  } else if (employee.probationStatus === "extended" || probationDays > 90) {
    status = "extended";
    statusLabelAr = `فترة تجربة ممددة (${probationDays} يوماً — م53)`;
  } else if (daysRemaining <= 15) {
    status = "ending_soon";
    statusLabelAr = `تنتهي خلال ${daysRemaining} يوماً`;
  }

  return {
    probationDays,
    defaultRegulationDays,
    maxStatutoryDays,
    startDate,
    endDate,
    daysElapsed,
    daysRemaining: Math.max(0, daysRemaining),
    progressPercent,
    status,
    statusLabelAr,
    canExtendTo180: probationDays > 0 && probationDays < maxStatutoryDays && status !== "passed",
    checklist,
    checklistCompletedCount,
  };
}

export interface EmployeeLoanPolicyEligibilityItem {
  policy: LoanPolicyRule;
  isEligible: boolean;
  maxAllowedAmount: number;
  maxInstallments: number;
  blockers: string[];
  warnings: string[];
}

export interface EmployeeLoanRegulationSummary {
  activeLoansCount: number;
  activeLoansRemainingBalance: number;
  activeMonthlyInstallments: number;
  policyItems: EmployeeLoanPolicyEligibilityItem[];
  branchBudgetSummary: BranchLoanBudgetSummaryRow | null;
  loanApprovalStages: LoanApprovalStageRule[];
}

export function computeEmployeeLoanRegulationSummary(params: {
  employee: Partial<Employee>;
  setupState: BasicDataSetupState;
  loans: LoanRecord[];
  employees: Employee[];
  referenceDate?: Date;
}): EmployeeLoanRegulationSummary {
  const { employee, setupState, loans, employees, referenceDate = new Date() } = params;
  const activePolicies = (setupState.loanPolicies ?? []).filter((p) => p.isActive);
  const empLoans = (loans ?? []).filter(
    (l) =>
      l.employeeId === employee.id &&
      l.status !== "completed" &&
      l.status !== "cancelled",
  );
  const activeLoansCount = empLoans.length;
  const activeLoansRemainingBalance = empLoans.reduce(
    (s, l) => s + Math.max(0, Number(l.remainingBalance ?? l.principalAmount ?? 0)),
    0,
  );
  const activeMonthlyInstallments = empLoans.reduce(
    (s, l) => s + Math.max(0, Number(l.monthlyInstallment ?? 0)),
    0,
  );

  const policyItems: EmployeeLoanPolicyEligibilityItem[] = activePolicies.map((policy) => {
    const evalRes = evaluateEmployeeLoanAgainstPolicy({
      policy,
      employeeBasicSalary: Number(employee.basicSalary ?? 0),
      employeeGrossSalary: Number(employee.totalSalary ?? employee.basicSalary ?? 0),
      hireDate: employee.hireDate,
      activeLoansCount,
      requestedAmount: 0,
      requestedInstallments: 1,
      employeeId: employee.id,
      guarantorEmployeeId: policy.requireGuarantor ? "placeholder-guarantor" : undefined,
      referenceDate,
    });
    return {
      policy,
      isEligible: evalRes.isEligible,
      maxAllowedAmount: evalRes.maxAllowedAmount,
      maxInstallments: evalRes.maxInstallments,
      blockers: evalRes.blockers,
      warnings: evalRes.warnings,
    };
  });

  const currentYear = referenceDate.getFullYear();
  const allBudgets = setupState.branchLoanBudgets ?? [];
  const yearBudgets = allBudgets.filter((b) => b.fiscalYear === currentYear);
  const branchSummaries = computeBranchLoanBudgetSummary(
    yearBudgets.length > 0 ? yearBudgets : allBudgets,
    loans ?? [],
    employees ?? [],
  );

  const branchBudgetSummary =
    branchSummaries.find(
      (b) =>
        b.budget.branchId === employee.workLocationId ||
        (employee.workLocationName &&
          b.budget.branchNameAr.trim() === employee.workLocationName.trim()),
    ) ??
    branchSummaries.find((b) => b.budget.branchId === "all_branches") ??
    null;

  const loanApprovalStages = [...(setupState.loanApprovalStages ?? [])]
    .filter((s) => s.isActive)
    .sort((a, b) => a.order - b.order);

  return {
    activeLoansCount,
    activeLoansRemainingBalance,
    activeMonthlyInstallments,
    policyItems,
    branchBudgetSummary,
    loanApprovalStages,
  };
}

export interface ResolvedEmployeeApprovalPath {
  requestType: string;
  requestTypeLabelAr: string;
  chainNameAr: string;
  steps: { order: number; labelAr: string; roleLabelAr: string; slaHours?: number }[];
}

const REQUEST_TYPE_LABELS_AR: Record<string, string> = {
  leave: "طلبات الإجازات",
  loan_advance: "طلبات السلف المالية",
  expense_claim: "مطالبات المصروفات والانتداب",
  attendance_correction: "تصحيح البصمة والحضور",
  overtime: "العمل الإضافي",
  salary_certificate: "خطابات وتعريف الراتب",
};

const APPROVER_ROLE_LABELS_AR: Record<string, string> = {
  direct_manager: "المدير المباشر",
  line_manager: "المدير المباشر",
  department_head: "رئيس القسم",
  hr_manager: "مدير الموارد البشرية",
  finance_officer: "المدير المالي / الحسابات",
  payroll_officer: "مسؤول الرواتب",
  org_admin: "مدير المنشأة",
  super_admin: "المدير العام",
};

export function resolveEmployeeApprovalPaths(params: {
  employee: Partial<Employee>;
  approvalChains: ApprovalChain[];
  loanApprovalStages: LoanApprovalStageRule[];
}): ResolvedEmployeeApprovalPath[] {
  const { employee, approvalChains, loanApprovalStages } = params;
  const activeChains = (approvalChains ?? []).filter((c) => c.status === "active");

  const matchedByType = new Map<string, ApprovalChain>();
  for (const chain of activeChains) {
    const matchesEmployee =
      chain.scopeType === "all_employees" ||
      (chain.scopeType === "specific_employees" &&
        Boolean(employee.id && chain.scopeValues?.includes(employee.id))) ||
      (chain.scopeType === "department" &&
        Boolean(
          employee.departmentId &&
            (chain.departmentId === employee.departmentId ||
              chain.scopeValues?.includes(employee.departmentId)),
        )) ||
      (chain.scopeType === "subsidiary" &&
        Boolean(employee.subsidiaryId && chain.scopeValues?.includes(employee.subsidiaryId)));

    if (!matchesEmployee) continue;

    const existing = matchedByType.get(chain.requestType);
    // Prefer specific scope over general all_employees
    if (
      !existing ||
      (existing.scopeType === "all_employees" && chain.scopeType !== "all_employees") ||
      (chain.priority ?? 0) > (existing.priority ?? 0)
    ) {
      matchedByType.set(chain.requestType, chain);
    }
  }

  const paths: ResolvedEmployeeApprovalPath[] = [];

  for (const [reqType, chain] of matchedByType.entries()) {
    const steps = [...(chain.steps ?? [])]
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
      .map((s, idx) => {
        const isMgr = s.resolverType === "direct_manager";
        const roleLabel = isMgr
          ? employee.managerName
            ? `المدير المباشر (${employee.managerName})`
            : s.stepNameAr || "المدير المباشر"
          : s.stepNameAr ||
            APPROVER_ROLE_LABELS_AR[s.resolverValue || s.resolverType || ""] ||
            s.resolverType ||
            "معتمد النظام";
        return {
          order: s.sequence ?? idx + 1,
          labelAr: s.stepNameAr || `المرحلة ${s.sequence ?? idx + 1}`,
          roleLabelAr: roleLabel,
        };
      });

    paths.push({
      requestType: reqType,
      requestTypeLabelAr: REQUEST_TYPE_LABELS_AR[reqType] || reqType,
      chainNameAr: chain.nameAr,
      steps,
    });
  }

  // Always include Loan Approval Stages from «تهيئة السلف» if configured
  const activeLoanStages = [...(loanApprovalStages ?? [])]
    .filter((s) => s.isActive)
    .sort((a, b) => a.order - b.order);

  if (activeLoanStages.length > 0 && !matchedByType.has("loan_advance")) {
    paths.push({
      requestType: "loan_advance",
      requestTypeLabelAr: "طلبات السلف المالية",
      chainNameAr: "سلسلة اعتماد السلف (تهيئة السلف)",
      steps: activeLoanStages.map((st, idx) => ({
        order: st.order || idx + 1,
        labelAr: st.nameAr,
        roleLabelAr:
          st.assignedUsers && st.assignedUsers.length > 0
            ? st.assignedUsers.map((u) => u.nameAr).join("، ")
            : st.nameAr,
        slaHours: st.slaHours,
      })),
    });
  }

  // Ensure standard Leave & Expense paths always display gracefully even if no custom chains exist yet
  if (paths.length === 0) {
    paths.push({
      requestType: "leave",
      requestTypeLabelAr: "طلبات الإجازات",
      chainNameAr: "المسار الافتراضي المعتمد",
      steps: [
        {
          order: 1,
          labelAr: "المرحلة 1",
          roleLabelAr: employee.managerName
            ? `المدير المباشر (${employee.managerName})`
            : "المدير المباشر",
          slaHours: 24,
        },
        {
          order: 2,
          labelAr: "المرحلة 2",
          roleLabelAr: "مدير الموارد البشرية",
          slaHours: 48,
        },
      ],
    });
  }

  return paths;
}

export function buildAllowanceFromRegulation(
  reg: EarningRegulationItem,
  basicSalary: number,
) {
  return {
    id: `alw-${reg.id}-${Date.now()}`,
    name: reg.nameAr,
    amount: computeEarningPreviewAmount(reg, basicSalary),
    regulationId: reg.id,
    code: reg.code,
    calcType: reg.calcType,
    value: reg.defaultValue,
    isTaxableGosi: reg.isTaxableGosi,
    includeInEosb: reg.includeInEosb,
    includeInLeavePay: reg.includeInLeavePay,
  };
}

export function buildDeductionFromRegulation(
  reg: DeductionRegulationItem,
  basicSalary: number,
  grossSalary: number,
) {
  return {
    id: `ded-${reg.id}-${Date.now()}`,
    name: reg.nameAr,
    amount: computeDeductionPreviewAmount(reg, basicSalary, grossSalary),
    regulationId: reg.id,
    code: reg.code,
    category: reg.category,
    calcType: reg.calcType,
    value: reg.defaultValue,
    subjectToArt93Cap: reg.subjectToArt93Cap,
  };
}

export function getExpenseCategoriesSummary(categories: ExpenseCategory[]) {
  return (categories ?? []).map((cat) => ({
    id: cat.id,
    nameAr: cat.nameAr,
    maxLimitWarning: Number(cat.maxLimitWarning || 0),
    maxLimitBlock: Number(cat.maxLimitBlock || 0),
    requiresReceipt: Boolean(cat.requiresReceipt),
  }));
}

export function getBranchLabelForLocation(
  employee: Partial<Employee>,
  workLocations: WorkLocation[],
): string {
  const matched = workLocations.find((l) => l.id === employee.workLocationId);
  return matched?.nameAr || employee.workLocationName || "المقر الرئيسي";
}
