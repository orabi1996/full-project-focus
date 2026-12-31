// ============================================================================
// SAUDI LABOR LAW LEAVE BALANCE INITIALIZATION ENGINE
// Pure domain logic (zero React/DOM imports) mirroring PostgreSQL RPC
// `public.initialize_company_leave_balances`.
//
// Rules implemented:
// - Exclusive Annual Leave Tier per active employee (never double/triple counted):
//   * Ajeer contracts: 0 annual days (excluded)
//   * Art. 8 Acquired Right: contractAnnualLeaveDays >= 30 preserved
//   * Al-Andalus Educational Policy (optional, default ON): 30d (SA_ANNUAL_EDU)
//   * Art. 109 Senior Tier: >= 5 continuous service years -> 30d (SA_ANNUAL_30)
//   * Art. 109 Base Tier: < 5 continuous service years -> 21d (SA_ANNUAL)
// - Optional Pro-Rata for hires joining within the target calendar year
// - Statutory Special Leaves filtered by legal eligibility:
//   * SA_SICK (120d — Art. 117), SA_MARRIAGE (5d — Art. 113),
//     SA_BEREAVEMENT (5d — Art. 113), SA_SIBLING_BEREAVEMENT (3d — 2025),
//     SA_UNPAID (30d — Art. 116) -> all active employees
//   * SA_MATERNITY (84d — Art. 151) -> female employees only
//   * SA_PATERNITY (3d — Art. 113) -> male employees only
//   * SA_HAJJ (15d — Art. 114) -> >= 2 continuous years service & Muslim/unset
// ============================================================================

import type { EmployeeLeaveBalance } from "../../../types";

export interface LeaveBalanceInitOptions {
  year: number;
  includeStatutory?: boolean;
  educational30Policy?: boolean;
  prorateNewHires?: boolean;
  overwriteUnmodified?: boolean;
}

export interface LeaveBalanceInitEmployeeInput {
  id: string;
  employeeNo?: string;
  fullName?: string;
  hireDate?: string | null;
  gender?: string | null;
  jobTitle?: string | null;
  departmentCode?: string | null;
  departmentName?: string | null;
  status?: string | null;
  contractDurationType?: string | null;
  contractAnnualLeaveDays?: number | null;
  religion?: string | null;
}

export type ResolvedAnnualLeaveTier =
  | "SA_ANNUAL_EDU"
  | "SA_ANNUAL_30"
  | "SA_ANNUAL"
  | "AJEER_EXCLUDED";

export interface StatutoryLeaveGrant {
  code:
    | "SA_SICK"
    | "SA_MARRIAGE"
    | "SA_BEREAVEMENT"
    | "SA_SIBLING_BEREAVEMENT"
    | "SA_MATERNITY"
    | "SA_PATERNITY"
    | "SA_HAJJ"
    | "SA_UNPAID";
  days: number;
  legalBasisAr: string;
}

export interface EmployeeEntitlementPlan {
  employeeId: string;
  serviceYears: number;
  annualTier: ResolvedAnnualLeaveTier;
  annualEntitlementDays: number;
  annualOpeningDays: number;
  isProrated: boolean;
  legalReasonAr: string;
  statutoryGrants: StatutoryLeaveGrant[];
}

export interface CompanyLeaveInitPreview {
  year: number;
  totalActiveEmployees: number;
  annual21Count: number;
  annual30Art109Count: number;
  annual30EduCount: number;
  ajeerExcludedCount: number;
  proratedCount: number;
  maternityEligibleCount: number;
  paternityEligibleCount: number;
  hajjEligibleCount: number;
  totalBalanceRowsToCreate: number;
  totalAnnualDaysToOpen: number;
  plans: EmployeeEntitlementPlan[];
}

export interface InitializeCompanyLeaveBalancesResult {
  ok: boolean;
  success: boolean;
  year: number;
  employees_processed: number;
  balances_created: number;
  balances_updated: number;
  balances_skipped: number;
  total_days_opened: number;
  tier_breakdown: {
    annual_21_count: number;
    annual_30_art109_count: number;
    annual_30_edu_count: number;
    ajeer_excluded_count: number;
    prorated_count: number;
    maternity_count: number;
    paternity_count: number;
    hajj_eligible_count: number;
    statutory_rows_created: number;
  };
  message: string;
}

const EDUCATIONAL_ROLE_REGEX =
  /(معلم|معلمة|مدرس|مدرسة|مشرف تربوي|مشرفة تربوية|قائد مدرسة|قائدة مدرسة|مدير مدرسة|مديرة مدرسة|وكيل|وكيلة|teacher|principal|academic supervisor)/i;

const ACTIVE_STATUSES = new Set(["active", "probation", "on_leave"]);

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function parseIsoUtc(raw?: string | null): Date | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const d = new Date(`${trimmed}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isFemale(gender?: string | null): boolean {
  const g = (gender ?? "").trim().toLowerCase();
  return g === "female" || g === "f" || g === "أنثى" || g === "انثى";
}

function isMale(gender?: string | null): boolean {
  const g = (gender ?? "").trim().toLowerCase();
  return g === "male" || g === "m" || g === "ذكر";
}

function isExplicitlyNonMuslim(religion?: string | null): boolean {
  const r = (religion ?? "").trim().toLowerCase();
  if (!r) return false;
  if (r.includes("مسلم") || r.includes("إسلام") || r.includes("اسلام") || r.includes("islam") || r.includes("muslim")) {
    return false;
  }
  return (
    r.includes("مسيح") ||
    r.includes("نصران") ||
    r.includes("christian") ||
    r.includes("hindu") ||
    r.includes("هندوس") ||
    r.includes("buddh") ||
    r.includes("غير مسلم") ||
    r.includes("non-muslim") ||
    r.includes("other")
  );
}

/**
 * Matches academic & school leadership roles eligible for the 30-day
 * Al-Andalus Educational Annual Leave policy (`SA_ANNUAL_EDU`).
 */
export function isEducationalStaffRole(
  jobTitle?: string | null,
  departmentCode?: string | null,
  departmentName?: string | null,
): boolean {
  const deptUpper = (departmentCode ?? "").trim().toUpperCase();
  if (deptUpper === "ACAD") return true;
  if (departmentName && /(التعليمية|الأكاديمية|الاكاديمية|academic)/i.test(departmentName)) {
    return true;
  }
  return Boolean(jobTitle && EDUCATIONAL_ROLE_REGEX.test(jobTitle));
}

function computeCompletedYears(hireDate: Date, refDate: Date): number {
  const diffMs = refDate.getTime() - hireDate.getTime();
  if (diffMs <= 0) return 0;
  return round2(diffMs / (1000 * 60 * 60 * 24 * 365.25));
}

function hasReachedAnniversaryYears(hireDate: Date, refDate: Date, years: number): boolean {
  const anniversary = new Date(
    Date.UTC(hireDate.getUTCFullYear() + years, hireDate.getUTCMonth(), hireDate.getUTCDate()),
  );
  return refDate.getTime() >= anniversary.getTime();
}

/**
 * Computes the exact Saudi Labor Law leave entitlement plan for a single employee
 * in `options.year`.
 */
export function computeEmployeeLeaveEntitlementPlan(
  emp: LeaveBalanceInitEmployeeInput,
  options: LeaveBalanceInitOptions,
): EmployeeEntitlementPlan {
  const year = options.year;
  const includeStatutory = options.includeStatutory !== false;
  const educational30Policy = options.educational30Policy !== false;
  const prorateNewHires = options.prorateNewHires !== false;

  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year, 11, 31));
  const hireDate = parseIsoUtc(emp.hireDate);
  const serviceYears = hireDate ? computeCompletedYears(hireDate, yearEnd) : 0;
  const reached5Years = hireDate ? hasReachedAnniversaryYears(hireDate, yearEnd, 5) : false;
  const reached2Years = hireDate ? hasReachedAnniversaryYears(hireDate, yearEnd, 2) : false;

  const isAjeer = (emp.contractDurationType ?? "").trim().toLowerCase() === "ajeer";
  const isEdu =
    educational30Policy &&
    isEducationalStaffRole(emp.jobTitle, emp.departmentCode, emp.departmentName);
  const hasAcquired30 =
    typeof emp.contractAnnualLeaveDays === "number" && emp.contractAnnualLeaveDays >= 30;

  let annualTier: ResolvedAnnualLeaveTier;
  let annualEntitlementDays: number;
  let legalReasonAr: string;

  if (isAjeer) {
    annualTier = "AJEER_EXCLUDED";
    annualEntitlementDays = 0;
    legalReasonAr = "عقد أجير — مستثنى من الإجازة السنوية";
  } else if (isEdu) {
    annualTier = "SA_ANNUAL_EDU";
    annualEntitlementDays = 30;
    legalReasonAr = "الكادر التعليمي والقيادي — 30 يوماً (لائحة مدارس الأندلس)";
  } else if (reached5Years) {
    annualTier = "SA_ANNUAL_30";
    annualEntitlementDays = 30;
    legalReasonAr = "المادة (109) — أتم 5 سنوات خدمة متصلة فأكثر (30 يوماً)";
  } else if (hasAcquired30) {
    annualTier = "SA_ANNUAL_30";
    annualEntitlementDays = 30;
    legalReasonAr = "المادة (8) — حق مكتسب تعاقدي (30 يوماً)";
  } else {
    annualTier = "SA_ANNUAL";
    annualEntitlementDays = 21;
    legalReasonAr = "المادة (109) — أقل من 5 سنوات خدمة متصلة (21 يوماً)";
  }

  let annualOpeningDays = annualEntitlementDays;
  let isProrated = false;

  if (
    annualEntitlementDays > 0 &&
    prorateNewHires &&
    hireDate &&
    hireDate.getTime() > yearStart.getTime() &&
    hireDate.getTime() <= yearEnd.getTime()
  ) {
    const msPerDay = 86_400_000;
    const daysInYear = Math.round((yearEnd.getTime() - yearStart.getTime()) / msPerDay) + 1;
    const activeDays = Math.round((yearEnd.getTime() - hireDate.getTime()) / msPerDay) + 1;
    annualOpeningDays = round2((annualEntitlementDays * activeDays) / daysInYear);
    isProrated = true;
  } else if (hireDate && hireDate.getTime() > yearEnd.getTime()) {
    annualOpeningDays = 0;
    isProrated = true;
  }

  const statutoryGrants: StatutoryLeaveGrant[] = [];
  if (includeStatutory) {
    statutoryGrants.push(
      { code: "SA_SICK", days: 120, legalBasisAr: "المادة (117) — مرضية (30 بأجر كامل + 60 بثلاثة أرباع + 30 بدون أجر)" },
      { code: "SA_MARRIAGE", days: 5, legalBasisAr: "المادة (113) — إجازة زواج بأجر كامل" },
      { code: "SA_BEREAVEMENT", days: 5, legalBasisAr: "المادة (113) — إجازة وفاة (أصول/فروع/زوج)" },
      { code: "SA_SIBLING_BEREAVEMENT", days: 3, legalBasisAr: "تعديلات نظام العمل 2025 — وفاة أخ أو أخت" },
      { code: "SA_UNPAID", days: 30, legalBasisAr: "المادة (116) — إجازة بدون أجر بموافقة صاحب العمل" },
    );

    if (isFemale(emp.gender)) {
      statutoryGrants.push({
        code: "SA_MATERNITY",
        days: 84,
        legalBasisAr: "المادة (151) المعدّلة — إجازة وضع 12 أسبوعاً للموظفات",
      });
    } else if (isMale(emp.gender)) {
      statutoryGrants.push({
        code: "SA_PATERNITY",
        days: 3,
        legalBasisAr: "المادة (113) — إجازة أبوة (مولود جديد) للموظفين الذكور",
      });
    }

    if (reached2Years && !isExplicitlyNonMuslim(emp.religion)) {
      statutoryGrants.push({
        code: "SA_HAJJ",
        days: 15,
        legalBasisAr: "المادة (114) — إجازة حج (لمن أتم سنتين خدمة متصلة فأكثر)",
      });
    }
  }

  return {
    employeeId: emp.id,
    serviceYears,
    annualTier,
    annualEntitlementDays,
    annualOpeningDays,
    isProrated,
    legalReasonAr,
    statutoryGrants,
  };
}

/**
 * Computes a complete preview of leave balance initialization for a company's
 * active workforce prior to committing to Supabase.
 */
export function buildCompanyLeaveInitPreview(
  employees: LeaveBalanceInitEmployeeInput[],
  options: LeaveBalanceInitOptions,
): CompanyLeaveInitPreview {
  const activeEmployees = employees.filter((e) =>
    !e.status ? true : ACTIVE_STATUSES.has(e.status.toLowerCase()),
  );

  let annual21Count = 0;
  let annual30Art109Count = 0;
  let annual30EduCount = 0;
  let ajeerExcludedCount = 0;
  let proratedCount = 0;
  let maternityEligibleCount = 0;
  let paternityEligibleCount = 0;
  let hajjEligibleCount = 0;
  let totalBalanceRowsToCreate = 0;
  let totalAnnualDaysToOpen = 0;

  const plans: EmployeeEntitlementPlan[] = [];

  for (const emp of activeEmployees) {
    const plan = computeEmployeeLeaveEntitlementPlan(emp, options);
    plans.push(plan);

    if (plan.annualTier === "SA_ANNUAL") {
      annual21Count += 1;
      totalBalanceRowsToCreate += 1;
    } else if (plan.annualTier === "SA_ANNUAL_30") {
      annual30Art109Count += 1;
      totalBalanceRowsToCreate += 1;
    } else if (plan.annualTier === "SA_ANNUAL_EDU") {
      annual30EduCount += 1;
      totalBalanceRowsToCreate += 1;
    } else {
      ajeerExcludedCount += 1;
    }

    if (plan.isProrated) proratedCount += 1;
    totalAnnualDaysToOpen = round2(totalAnnualDaysToOpen + plan.annualOpeningDays);

    totalBalanceRowsToCreate += plan.statutoryGrants.length;
    for (const g of plan.statutoryGrants) {
      if (g.code === "SA_MATERNITY") maternityEligibleCount += 1;
      if (g.code === "SA_PATERNITY") paternityEligibleCount += 1;
      if (g.code === "SA_HAJJ") hajjEligibleCount += 1;
    }
  }

  return {
    year: options.year,
    totalActiveEmployees: activeEmployees.length,
    annual21Count,
    annual30Art109Count,
    annual30EduCount,
    ajeerExcludedCount,
    proratedCount,
    maternityEligibleCount,
    paternityEligibleCount,
    hajjEligibleCount,
    totalBalanceRowsToCreate,
    totalAnnualDaysToOpen,
    plans,
  };
}

/**
 * Returns true if a balance row represents a paid Annual Leave tier.
 */
export function isAnnualLeaveBalanceRow(
  bal?: Partial<
    Pick<
      EmployeeLeaveBalance,
      "leaveTypeId" | "leaveTypeCode" | "leaveTypeNameAr" | "leaveTypeNameEn"
    >
  > | null,
): boolean {
  if (!bal) return false;
  const code = (bal.leaveTypeCode ?? "").toUpperCase();
  const id = (bal.leaveTypeId ?? "").toLowerCase();
  const nameAr = bal.leaveTypeNameAr ?? "";
  const nameEn = (bal.leaveTypeNameEn ?? "").toLowerCase();

  if (code.includes("UNPAID") || nameAr.includes("بدون أجر") || nameAr.includes("بدون راتب")) {
    return false;
  }

  return (
    code.startsWith("SA_ANNUAL") ||
    code.includes("ANNUAL") ||
    id === "lt-annual" ||
    nameAr.includes("سنوية") ||
    nameAr.includes("السنوية") ||
    nameEn.includes("annual")
  );
}

/**
 * Selects the employee's primary Annual Leave balance for the target year
 * (falling back to the latest year's annual balance, then first available row).
 */
export function findPrimaryAnnualLeaveBalance(
  balances: EmployeeLeaveBalance[],
  targetYear?: number,
): EmployeeLeaveBalance | undefined {
  if (!Array.isArray(balances) || balances.length === 0) return undefined;

  const yearMatched =
    typeof targetYear === "number"
      ? balances.filter((b) => b.year === targetYear || b.year === undefined)
      : balances;
  const pool = yearMatched.length > 0 ? yearMatched : balances;

  const annualRows = pool.filter(isAnnualLeaveBalanceRow);
  if (annualRows.length > 0) {
    // Prefer the row with highest annual entitlement / active accrued days
    return [...annualRows].sort(
      (a, b) =>
        (b.year ?? 0) - (a.year ?? 0) ||
        (b.accruedDays ?? 0) - (a.accruedDays ?? 0) ||
        (b.annualEntitlement ?? 0) - (a.annualEntitlement ?? 0),
    )[0];
  }

  return pool[0];
}
