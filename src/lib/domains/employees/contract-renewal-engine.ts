// ============================================================================
// SMART 2-IN-1 CONTRACT AUTO-RENEWAL & SAUDI LABOR LAW LEAVE POLICY ENGINE
// - Scans active + historical contracts to compute cumulative service years,
//   renewal count, next contract dates, and inherited terms.
// - Links contract annual leave strictly to the live System Leave Regulation
//   (`leave_types`) & Saudi Labor Law Article 109 (21 days < 5 yrs, 30 days >= 5 yrs),
//   Article 8 (acquired rights protection), and Article 55 (Saudi auto-indefinite).
// ============================================================================

import type {
  ContractType,
  Employee,
  EmployeeContractRecord,
  LeaveTypePolicy,
} from "../../../types";

export const SAUDI_ARTICLE_109_THRESHOLD_YEARS = 5;
export const SAUDI_ARTICLE_109_BASE_DAYS = 21;
export const SAUDI_ARTICLE_109_SENIOR_DAYS = 30;
export const SAUDI_ARTICLE_55_MAX_RENEWALS = 3;
export const SAUDI_ARTICLE_55_MAX_YEARS = 4;

export interface ContractLeavePolicyOption {
  id: string;
  code: string;
  labelAr: string;
  shortLabelAr: string;
  daysPerYear: number;
  minServiceYears: number;
  laborLawArticle: string;
  source: "system_regulation" | "labor_law_tier" | "ajeer_statutory";
  isRecommended: boolean;
  leaveTypeId?: string;
}

export interface ContractRenewalScanResult {
  hasExistingContract: boolean;
  previousContractsCount: number;
  completedRenewalsCount: number;
  nextRenewalNumber: number;
  earliestStartDate: string;
  totalServiceYears: number;
  projectedServiceYearsAtEndOfNewContract: number;
  reachesFiveYearsOnDate: string | null;
  lastContractDurationMonths: number;
  suggestedStartDate: string;
  suggestedEndDate: string;
  suggestedDurationType: NonNullable<Employee["contractDurationType"]>;
  suggestedContractType: ContractType;
  previousLeaveDays: number | null;
  previousLeavePolicyName: string | null;
  previousLeavePolicyId: string | null;
  recommendedLeavePolicy: ContractLeavePolicyOption;
  leaveUpgradedTo30ByLaw: boolean;
  preservedAcquiredRight: boolean;
  article55TriggersIndefinite: boolean;
  article55NoticeAr: string | null;
  inheritedTerms: {
    weeklyWorkDays: number;
    weeklyRestDays: number;
    standardWorkHoursCount: number;
    workHoursStandard: "daily" | "weekly";
    clauses: string;
    autoRenew: boolean;
  };
  scanFindingsAr: string[];
  availableLeavePolicies: ContractLeavePolicyOption[];
}

function parseIsoDate(raw?: string | null): Date | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const d = new Date(`${trimmed}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDaysUtc(d: Date, days: number): Date {
  const next = new Date(d.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function addMonthsUtc(d: Date, months: number): Date {
  const next = new Date(d.getTime());
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

function diffYearsPrecise(start: Date, end: Date): number {
  const ms = end.getTime() - start.getTime();
  if (ms <= 0) return 0;
  return Math.round((ms / (1000 * 60 * 60 * 24 * 365.25)) * 10) / 10;
}

function inferDurationMonths(start?: string | null, end?: string | null): number {
  const s = parseIsoDate(start);
  const e = parseIsoDate(end);
  if (!s || !e || e <= s) return 12;
  const approxMonths = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24 * 30.4375));
  if (approxMonths <= 3) return 3;
  if (approxMonths <= 6) return 6;
  if (approxMonths <= 12) return 12;
  if (approxMonths <= 18) return 18;
  if (approxMonths <= 24) return 24;
  return Math.min(60, Math.max(12, approxMonths));
}

function isSaudiNationality(nationality?: string | null): boolean {
  if (!nationality) return false;
  const normalized = nationality.trim().toLowerCase();
  return (
    normalized.includes("سعودي") ||
    normalized.includes("سعودية") ||
    normalized === "sa" ||
    normalized.includes("saudi")
  );
}

function isAnnualLeaveType(lt: LeaveTypePolicy): boolean {
  const code = (lt.code || "").toUpperCase();
  const nameAr = (lt.nameAr || "").trim();
  const nameEn = (lt.nameEn || "").toLowerCase();
  if (code.includes("UNPAID") || nameAr.includes("بدون أجر") || nameAr.includes("بدون راتب")) {
    return false;
  }
  return (
    code.includes("ANNUAL") ||
    code.includes("VACATION") ||
    nameAr.includes("سنوية") ||
    nameAr.includes("السنوية") ||
    nameEn.includes("annual")
  );
}

/**
 * Builds the live dropdown list of Annual Leave Policies linked to the system's
 * Leave Regulation (`leave_types`) and Saudi Labor Law Article 109 service tiers.
 */
export function buildContractLeavePolicyCatalog(params: {
  leaveTypes?: LeaveTypePolicy[] | null;
  contractDurationType?: Employee["contractDurationType"];
  totalServiceYears?: number;
}): ContractLeavePolicyOption[] {
  const { leaveTypes = [], contractDurationType, totalServiceYears = 0 } = params;

  if (contractDurationType === "ajeer") {
    return [
      {
        id: "AJEER_ZERO",
        code: "AJEER_ZERO",
        labelAr: "نظام أجير — 0 يوم (لا يمنح إجازة سنوية بموجب اللائحة)",
        shortLabelAr: "نظام أجير (بدون إجازة سنوية)",
        daysPerYear: 0,
        minServiceYears: 0,
        laborLawArticle: "لائحة نظام أجير",
        source: "ajeer_statutory",
        isRecommended: true,
      },
    ];
  }

  const eligibleFor30 = totalServiceYears >= SAUDI_ARTICLE_109_THRESHOLD_YEARS;
  const options: ContractLeavePolicyOption[] = [];
  const seenKeys = new Set<string>();

  const activeLeaveTypes = (leaveTypes ?? []).filter(
    (lt) => lt && lt.isPaid !== false && lt.status !== "inactive",
  );
  const annualTypes = activeLeaveTypes.filter(isAnnualLeaveType);

  // 1. Ingest live system annual leave types from «لائحة الإجازات» (public.leave_types)
  for (const lt of annualTypes) {
    const codeUpper = (lt.code || "").toUpperCase();
    const days = Number(lt.maxDaysPerYear || 21);
    const isSeniorTier =
      codeUpper === "SA_ANNUAL_30" ||
      (days >= 30 && (lt.nameAr.includes("5 سنوات") || lt.nameAr.includes("خمس سنوات")));
    const isBaseTier = codeUpper === "SA_ANNUAL" || codeUpper === "SA_ANNUAL_21";

    const minYears = isSeniorTier ? 5 : 0;
    const article = isSeniorTier
      ? "المادة 109 — بعد 5 سنوات خدمة متصلة"
      : isBaseTier
        ? "المادة 109 — أقل من 5 سنوات خدمة"
        : "لائحة الإجازات بالمنشأة";

    const isRecommended = isSeniorTier ? eligibleFor30 : isBaseTier ? !eligibleFor30 : false;
    const key = `${codeUpper || lt.id}:${days}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    options.push({
      id: lt.id,
      code: codeUpper || lt.id,
      labelAr: `${lt.nameAr} — ${days} يوماً سنوياً (${article})`,
      shortLabelAr: `${lt.nameAr} (${days} يوماً)`,
      daysPerYear: days,
      minServiceYears: minYears,
      laborLawArticle: article,
      source: "system_regulation",
      isRecommended,
      leaveTypeId: lt.id,
    });
  }

  // 2. Guarantee both mandatory Saudi Labor Law Article 109 tiers are always available
  const has21Base = options.some((o) => o.daysPerYear === SAUDI_ARTICLE_109_BASE_DAYS);
  if (!has21Base) {
    options.unshift({
      id: "SA_ANNUAL_21_LAW",
      code: "SA_ANNUAL",
      labelAr: "لائحة نظام العمل — أقل من 5 سنوات خدمة (21 يوماً سنوياً — المادة 109)",
      shortLabelAr: "لائحة العمل القياسية (21 يوماً — م109)",
      daysPerYear: SAUDI_ARTICLE_109_BASE_DAYS,
      minServiceYears: 0,
      laborLawArticle: "المادة 109 — أقل من 5 سنوات خدمة",
      source: "labor_law_tier",
      isRecommended: !eligibleFor30,
    });
  }

  const has30Senior = options.some(
    (o) => o.daysPerYear === SAUDI_ARTICLE_109_SENIOR_DAYS && o.minServiceYears >= 5,
  );
  if (!has30Senior) {
    options.push({
      id: "SA_ANNUAL_30_LAW",
      code: "SA_ANNUAL_30",
      labelAr: "لائحة نظام العمل — 5 سنوات خدمة متصلة فأكثر (30 يوماً سنوياً — المادة 109)",
      shortLabelAr: "لائحة العمل المتقدمة (30 يوماً — م109)",
      daysPerYear: SAUDI_ARTICLE_109_SENIOR_DAYS,
      minServiceYears: 5,
      laborLawArticle: "المادة 109 — بعد 5 سنوات خدمة متصلة",
      source: "labor_law_tier",
      isRecommended: eligibleFor30,
    });
  }

  // Sort recommended policy first, then ascending days
  return options.sort((a, b) => {
    if (a.isRecommended !== b.isRecommended) return a.isRecommended ? -1 : 1;
    return a.daysPerYear - b.daysPerYear;
  });
}

/**
 * Returns non-annual statutory leaves configured in «لائحة الإجازات» so the HR
 * officer sees the full statutory leave package attached to the contract.
 */
export function getSupportingStatutoryLeaves(leaveTypes?: LeaveTypePolicy[] | null): Array<{
  code: string;
  nameAr: string;
  days: number;
  isPaid: boolean;
}> {
  return (leaveTypes ?? [])
    .filter((lt) => lt && !isAnnualLeaveType(lt))
    .map((lt) => ({
      code: lt.code,
      nameAr: lt.nameAr,
      days: Number(lt.maxDaysPerYear || 0),
      isPaid: lt.isPaid !== false,
    }));
}

/**
 * Scans an employee's current contract, archived contract history, and hire date
 * to pre-populate a smart 2-in-1 Auto-Renewal with Saudi Labor Law Articles 8, 55, and 109.
 */
export function scanEmployeeContractsForRenewal(params: {
  employee: Partial<Employee>;
  leaveTypes?: LeaveTypePolicy[] | null;
  referenceDate?: Date;
}): ContractRenewalScanResult {
  const { employee, leaveTypes = [], referenceDate } = params;
  const now = referenceDate ?? new Date();
  const todayIso = formatIsoDate(now);

  const history: EmployeeContractRecord[] = Array.isArray(employee.contractHistory)
    ? employee.contractHistory
    : [];

  const hasCurrentContract = Boolean(
    employee.contractStartDate || employee.contractEndDate || employee.qiwaContractNo,
  );
  const hasExistingContract = hasCurrentContract || history.length > 0;
  const previousContractsCount = (hasCurrentContract ? 1 : 0) + history.length;
  const completedRenewalsCount = history.length;
  const nextRenewalNumber = completedRenewalsCount + 1;

  // Determine earliest continuous service start date across hireDate, joiningDate, current & historical contracts
  const candidateStartDates: Date[] = [];
  for (const raw of [
    employee.hireDate,
    employee.joiningDate,
    employee.contractStartDate,
    ...history.map((h) => h.startDate),
  ]) {
    const parsed = parseIsoDate(raw);
    if (parsed) candidateStartDates.push(parsed);
  }
  candidateStartDates.sort((a, b) => a.getTime() - b.getTime());
  const earliestStart = candidateStartDates[0] ?? now;
  const earliestStartDate = formatIsoDate(earliestStart);

  // Infer duration of the most recent contract (default 12 months)
  const latestEndDate =
    parseIsoDate(employee.contractEndDate) ??
    parseIsoDate(history[0]?.endDate) ??
    null;
  const latestStartDate =
    parseIsoDate(employee.contractStartDate) ??
    parseIsoDate(history[0]?.startDate) ??
    earliestStart;

  const lastContractDurationMonths = inferDurationMonths(
    latestStartDate ? formatIsoDate(latestStartDate) : null,
    latestEndDate ? formatIsoDate(latestEndDate) : null,
  );

  // Suggested start date: day right after current contract ends (if available), otherwise today
  const suggestedStartObj = latestEndDate ? addDaysUtc(latestEndDate, 1) : now;
  const suggestedStartDate = formatIsoDate(suggestedStartObj);

  const baseDurationType: NonNullable<Employee["contractDurationType"]> =
    employee.contractDurationType || history[0]?.contractDurationType || "fixed_term";

  const suggestedEndObj = addDaysUtc(addMonthsUtc(suggestedStartObj, lastContractDurationMonths), -1);

  // Service years as of suggested renewal start date (or today if later)
  const serviceEvalDate =
    suggestedStartObj.getTime() > now.getTime() ? suggestedStartObj : now;
  const totalServiceYears = diffYearsPrecise(earliestStart, serviceEvalDate);
  const projectedServiceYearsAtEndOfNewContract = diffYearsPrecise(earliestStart, suggestedEndObj);

  const fiveYearAnniversary = addMonthsUtc(earliestStart, SAUDI_ARTICLE_109_THRESHOLD_YEARS * 12);
  const reachesFiveYearsOnDate =
    totalServiceYears < SAUDI_ARTICLE_109_THRESHOLD_YEARS
      ? formatIsoDate(fiveYearAnniversary)
      : null;

  // Saudi Labor Law Article 55 check (Saudi employee: 3 renewals or 4 continuous years -> indefinite)
  const isSaudi = isSaudiNationality(employee.nationality);
  const article55TriggersIndefinite =
    isSaudi &&
    baseDurationType === "fixed_term" &&
    (nextRenewalNumber >= SAUDI_ARTICLE_55_MAX_RENEWALS ||
      totalServiceYears >= SAUDI_ARTICLE_55_MAX_YEARS ||
      projectedServiceYearsAtEndOfNewContract >= SAUDI_ARTICLE_55_MAX_YEARS);

  const suggestedDurationType: NonNullable<Employee["contractDurationType"]> =
    article55TriggersIndefinite ? "indefinite" : baseDurationType;
  const suggestedEndDate =
    suggestedDurationType === "indefinite" ? "" : formatIsoDate(suggestedEndObj);

  const article55NoticeAr = article55TriggersIndefinite
    ? `تنبيه المادة (55) من نظام العمل: الموظف السعودي بلغ ${nextRenewalNumber} تجديدات أو ${Math.max(totalServiceYears, projectedServiceYearsAtEndOfNewContract)} سنوات خدمة متصلة — يُوصى بتحويل العقد تلقائياً إلى «غير محدد المدة».`
    : null;

  // Previous contract leave entitlement scan
  const previousLeaveDays =
    typeof employee.contractAnnualLeaveDays === "number"
      ? employee.contractAnnualLeaveDays
      : typeof history[0]?.annualLeaveDays === "number"
        ? history[0].annualLeaveDays
        : null;
  const previousLeavePolicyName =
    employee.annualLeavePolicy || history[0]?.annualLeavePolicy || null;
  const previousLeavePolicyId =
    employee.annualLeavePolicyId || null;

  // Build catalog from live system Leave Regulation (`leave_types`)
  const availableLeavePolicies = buildContractLeavePolicyCatalog({
    leaveTypes,
    contractDurationType: suggestedDurationType,
    totalServiceYears,
  });

  // Determine recommended leave policy (Article 109 + Article 8 Acquired Rights Protection)
  const senior30Policy = availableLeavePolicies.find(
    (p) => p.daysPerYear >= SAUDI_ARTICLE_109_SENIOR_DAYS && p.minServiceYears >= 5,
  ) ?? availableLeavePolicies.find((p) => p.daysPerYear >= SAUDI_ARTICLE_109_SENIOR_DAYS);
  const base21Policy =
    availableLeavePolicies.find((p) => p.daysPerYear === SAUDI_ARTICLE_109_BASE_DAYS) ??
    availableLeavePolicies[0];

  let recommendedLeavePolicy = availableLeavePolicies[0];
  let leaveUpgradedTo30ByLaw = false;
  let preservedAcquiredRight = false;

  if (suggestedDurationType === "ajeer") {
    recommendedLeavePolicy = availableLeavePolicies[0];
  } else if (totalServiceYears >= SAUDI_ARTICLE_109_THRESHOLD_YEARS && senior30Policy) {
    recommendedLeavePolicy = senior30Policy;
    if (previousLeaveDays !== null && previousLeaveDays < SAUDI_ARTICLE_109_SENIOR_DAYS) {
      leaveUpgradedTo30ByLaw = true;
    }
  } else if (previousLeaveDays !== null && previousLeaveDays >= SAUDI_ARTICLE_109_SENIOR_DAYS) {
    // Saudi Labor Law Article 8: cannot reduce an employee's already-agreed contractual annual leave
    const matchingExisting =
      availableLeavePolicies.find(
        (p) =>
          (previousLeavePolicyId && p.id === previousLeavePolicyId) ||
          p.daysPerYear === previousLeaveDays,
      ) ?? senior30Policy;
    if (matchingExisting) {
      recommendedLeavePolicy = matchingExisting;
      preservedAcquiredRight = true;
    }
  } else if (base21Policy) {
    recommendedLeavePolicy = base21Policy;
  }

  // Build human-readable Arabic scan findings
  const scanFindingsAr: string[] = [];
  if (hasExistingContract) {
    scanFindingsAr.push(
      `تم فحص ${previousContractsCount} عقد (${completedRenewalsCount} تجديد سابق) — إجمالي الخدمة المتصلة منذ ${earliestStartDate}: ${totalServiceYears} سنة.`,
    );
  } else {
    scanFindingsAr.push(
      `لا توجد عقود سابقة مؤرشفة — تم احتساب بداية الخدمة من ${earliestStartDate} (${totalServiceYears} سنة).`,
    );
  }

  if (previousLeaveDays !== null) {
    scanFindingsAr.push(
      `إجازة العقد السابق: ${previousLeaveDays} يوماً${previousLeavePolicyName ? ` (${previousLeavePolicyName})` : ""}.`,
    );
  }

  if (leaveUpgradedTo30ByLaw) {
    scanFindingsAr.push(
      `ترقية تلقائية وفق المادة (109) من نظام العمل: تجاوز الموظف 5 سنوات خدمة متصلة، لذا تم رفع الاستحقاق تلقائياً من ${previousLeaveDays} يوماً إلى ${recommendedLeavePolicy.daysPerYear} يوماً سنوياً.`,
    );
  } else if (preservedAcquiredRight) {
    scanFindingsAr.push(
      `حماية الحق المكتسب (المادة 8): تم الإبقاء على رصيد ${recommendedLeavePolicy.daysPerYear} يوماً سنوياً من العقد السابق رغم أن الخدمة أقل من 5 سنوات.`,
    );
  } else if (
    suggestedDurationType !== "ajeer" &&
    totalServiceYears < SAUDI_ARTICLE_109_THRESHOLD_YEARS &&
    reachesFiveYearsOnDate
  ) {
    if (projectedServiceYearsAtEndOfNewContract >= SAUDI_ARTICLE_109_THRESHOLD_YEARS) {
      scanFindingsAr.push(
        `تنبيه ترقية قادمة (المادة 109): سيُتم الموظف 5 سنوات خدمة متصلة في ${reachesFiveYearsOnDate} (خلال مدة العقد الجديد) ويستحق عندها الترقية إلى 30 يوماً سنوياً.`,
      );
    } else {
      scanFindingsAr.push(
        `الاستحقاق النظامي الحالي: ${recommendedLeavePolicy.daysPerYear} يوماً (أقل من 5 سنوات خدمة — موعد بلوغ 30 يوماً: ${reachesFiveYearsOnDate}).`,
      );
    }
  }

  if (article55NoticeAr) {
    scanFindingsAr.push(article55NoticeAr);
  }

  const inheritedWorkDays = Number(employee.weeklyWorkDays ?? history[0]?.weeklyWorkDays ?? 5);
  const inheritedRestDays = Number(
    employee.weeklyRestDays ?? history[0]?.weeklyRestDays ?? Math.max(1, 7 - inheritedWorkDays),
  );

  return {
    hasExistingContract,
    previousContractsCount,
    completedRenewalsCount,
    nextRenewalNumber,
    earliestStartDate,
    totalServiceYears,
    projectedServiceYearsAtEndOfNewContract,
    reachesFiveYearsOnDate,
    lastContractDurationMonths,
    suggestedStartDate: suggestedStartDate || todayIso,
    suggestedEndDate,
    suggestedDurationType,
    suggestedContractType: (employee.contractType || history[0]?.contractType || "full_time") as ContractType,
    previousLeaveDays,
    previousLeavePolicyName,
    previousLeavePolicyId,
    recommendedLeavePolicy,
    leaveUpgradedTo30ByLaw,
    preservedAcquiredRight,
    article55TriggersIndefinite,
    article55NoticeAr,
    inheritedTerms: {
      weeklyWorkDays: inheritedWorkDays,
      weeklyRestDays: inheritedRestDays,
      standardWorkHoursCount: Number(
        employee.standardWorkHoursCount ?? history[0]?.standardWorkHoursCount ?? 8,
      ),
      workHoursStandard: employee.workHoursStandard || history[0]?.workHoursStandard || "daily",
      clauses: employee.qiwaContractClauses || history[0]?.clauses || "",
      autoRenew: employee.contractAutoRenew ?? true,
    },
    scanFindingsAr,
    availableLeavePolicies,
  };
}
