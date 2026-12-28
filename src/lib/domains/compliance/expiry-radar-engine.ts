/**
 * Focus HRMS — Compliance Expiry Radar Engine (90 / 60 / 30 Days & Expired)
 *
 * Pure, deterministic, side-effect-free domain engine that scans:
 *   1. All active employees (`Employee[]`) for:
 *      - National ID / Iqama expiry (`nationalIdExpiry`)
 *      - Passport expiry (`passportExpiry`)
 *      - Probation end date (`probationEndDate`)
 *      - Contract end date (`contractEndDate` on Employee, customFields, or metadata)
 *   2. Branch & establishment official licenses/documents (`BasicDataSetupState.branchDocuments`):
 *      - Commercial Registration (CR), ZATCA VAT, GOSI, Qiwa/Nitaqat, Baladiya, etc.
 *   3. Company-level documents (`CompanyDocument[]`) when an `expiryDate` is present.
 *
 * Classifies each alert strictly into:
 *   - "expired"      (< 0 days remaining)
 *   - "critical_30d" (0..30 days remaining)
 *   - "warning_60d"  (31..60 days remaining)
 *   - "upcoming_90d" (61..90 days remaining)
 */

import type { CompanyDocument, Employee, WorkLocation } from "../../../types";
import type {
  BasicDataSetupState,
  CompanyBranchDocCategory,
  CompanyBranchDocumentRecord,
} from "../setup/basic-data-setup-store";
import { normalizeHrSearch } from "../../utils/hr-screen-guards";

export type ExpiryAlertSeverity =
  | "expired"
  | "critical_30d"
  | "warning_60d"
  | "upcoming_90d";

export type ExpiryAlertSourceType = "employee" | "branch_doc" | "company_doc";

export type ExpiryAlertCategory =
  | "iqama_id"
  | "passport"
  | "probation"
  | "contract"
  | "branch_license";

export type ExpiryTimeWindowFilter =
  | "all"
  | "expired"
  | "critical_30d"
  | "warning_60d"
  | "upcoming_90d"
  | "30d"
  | "60d"
  | "90d";

export interface ComplianceExpiryAlertItem {
  id: string;
  sourceType: ExpiryAlertSourceType;
  category: ExpiryAlertCategory;
  categoryLabelAr: string;
  ownerNameAr: string;
  ownerSubLabel: string;
  branchId: string;
  branchNameAr: string;
  documentNumber: string;
  expiryDate: string; // YYYY-MM-DD
  daysRemaining: number;
  severity: ExpiryAlertSeverity;
  documentTitleAr?: string;
  issuerAuthority?: string;
  sourceEntityId?: string;
}

export interface BranchExpiryStats {
  branchId: string;
  branchNameAr: string;
  total: number;
  expiredCount: number;
  critical30Count: number;
  warning60Count: number;
  upcoming90Count: number;
}

export interface ComplianceExpiryRadarSummary {
  referenceDate: string; // YYYY-MM-DD
  expiredCount: number;
  critical30Count: number;
  warning60Count: number;
  upcoming90Count: number;
  totalAlerts: number;
  byCategory: Record<ExpiryAlertCategory, number>;
  byBranch: Record<string, number>;
  branchBreakdown: BranchExpiryStats[];
  items: ComplianceExpiryAlertItem[];
}

export interface ComplianceExpiryRadarInput {
  employees: readonly Employee[];
  workLocations?: readonly WorkLocation[];
  branchDocuments?: readonly CompanyBranchDocumentRecord[];
  basicDataSetupState?: Pick<BasicDataSetupState, "branchDocuments"> | null;
  companyDocs?: readonly CompanyDocument[];
  companyNameAr?: string;
  /** Reference date in YYYY-MM-DD (defaults to current UTC date) */
  referenceDateIso?: string;
  /** Maximum look-ahead horizon in days (defaults to 90) */
  maxWindowDays?: number;
}

export interface ComplianceExpiryFilterOptions {
  window?: ExpiryTimeWindowFilter;
  category?: ExpiryAlertCategory | "all";
  branchId?: string | "all";
  search?: string;
}

export const EXPIRY_CATEGORY_LABELS_AR: Record<ExpiryAlertCategory, string> = {
  iqama_id: "الهوية الوطنية / الإقامة",
  passport: "جواز السفر",
  probation: "فترة التجربة",
  contract: "عقد العمل",
  branch_license: "وثائق وتراخيص الفروع والمنشأة",
};

export const EXPIRY_SOURCE_TYPE_LABELS_AR: Record<ExpiryAlertSourceType, string> = {
  employee: "ملف موظف",
  branch_doc: "ترخيص فرع",
  company_doc: "وثيقة منشأة",
};

export const EXPIRY_SEVERITY_LABELS_AR: Record<ExpiryAlertSeverity, string> = {
  expired: "منتهي بالفعل",
  critical_30d: "حرج ≤ 30 يوماً",
  warning_60d: "تحذير ≤ 60 يوماً",
  upcoming_90d: "قريب ≤ 90 يوماً",
};

const BRANCH_DOC_CATEGORY_LABELS_AR: Record<CompanyBranchDocCategory, string> = {
  cr: "السجل التجاري (CR)",
  zatca_vat: "شهادة ضريبة القيمة المضافة (ZATCA)",
  gosi: "شهادة التأمينات الاجتماعية (GOSI)",
  qiwa_nitaqat: "شهادة نطاقات / قوى",
  baladiya: "رخصة البلدية (بلدي)",
  civil_defense: "شهادة الدفاع المدني",
  chamber: "اشتراك الغرفة التجارية",
  lease_contract: "عقد إيجار المقر / الفرع",
  national_address: "شهادة العنوان الوطني",
  other: "مستند رسمي آخر",
};

const COMPANY_DOC_CATEGORY_LABELS_AR: Record<CompanyDocument["category"], string> = {
  policy: "سياسة مؤسسية",
  regulation: "لائحة تنظيمية",
  handbook: "دليل إرشادي",
  form: "نموذج معتمد",
  announcement: "تعميم إداري",
};

const CATEGORY_SORT_PRIORITY: Record<ExpiryAlertCategory, number> = {
  iqama_id: 1,
  branch_license: 2,
  passport: 3,
  contract: 4,
  probation: 5,
};

const INACTIVE_EMPLOYEE_STATUSES = new Set([
  "terminated",
  "resigned",
  "exited",
  "inactive",
  "archived",
]);

const MS_PER_DAY = 86_400_000;

type EmployeeWithMetadata = Employee & {
  metadata?: Record<string, unknown> | null;
};

/**
 * Validates and normalizes an ISO-8601 date prefix (`YYYY-MM-DD`) strictly in UTC.
 * Rejects impossible calendar dates such as `2026-02-31`.
 */
export function normalizeIsoDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(utc.getTime()) ||
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return null;
  }

  return `${match[1]}-${match[2]}-${match[3]}`;
}

/**
 * Computes exact whole calendar days remaining (`expiryDate - referenceDate`) in UTC.
 * Negative values indicate days elapsed since expiry.
 */
export function computeDaysRemaining(
  expiryDateIso: string,
  referenceDateIso: string,
): number | null {
  const expNorm = normalizeIsoDate(expiryDateIso);
  const refNorm = normalizeIsoDate(referenceDateIso);
  if (!expNorm || !refNorm) return null;

  const expUtc = Date.parse(`${expNorm}T00:00:00Z`);
  const refUtc = Date.parse(`${refNorm}T00:00:00Z`);
  return Math.round((expUtc - refUtc) / MS_PER_DAY);
}

/**
 * Classifies days remaining into the 4 compliance radar severity bands:
 *   - `< 0`     => `"expired"`
 *   - `0..30`   => `"critical_30d"`
 *   - `31..60`  => `"warning_60d"`
 *   - `61..90`  => `"upcoming_90d"`
 *   - `> 90`    => `null` (outside radar horizon)
 */
export function classifyExpirySeverity(
  daysRemaining: number,
  maxWindowDays: number = 90,
): ExpiryAlertSeverity | null {
  if (!Number.isFinite(daysRemaining)) return null;
  if (daysRemaining > maxWindowDays) return null;
  if (daysRemaining < 0) return "expired";
  if (daysRemaining <= 30) return "critical_30d";
  if (daysRemaining <= 60) return "warning_60d";
  if (daysRemaining <= 90) return "upcoming_90d";
  return null;
}

/**
 * Formats days remaining into idiomatic Arabic for UI & Excel reports.
 */
export function formatExpiryDaysRemainingAr(daysRemaining: number): string {
  if (daysRemaining < 0) {
    const overdue = Math.abs(daysRemaining);
    if (overdue === 1) return "منتهٍ منذ يوم واحد";
    if (overdue === 2) return "منتهٍ منذ يومين";
    if (overdue <= 10) return `منتهٍ منذ ${overdue} أيام`;
    return `منتهٍ منذ ${overdue} يوماً`;
  }
  if (daysRemaining === 0) return "ينتهي اليوم";
  if (daysRemaining === 1) return "متبقي يوم واحد";
  if (daysRemaining === 2) return "متبقي يومان";
  if (daysRemaining <= 10) return `متبقي ${daysRemaining} أيام`;
  return `متبقي ${daysRemaining} يوماً`;
}

function isActiveEmployee(emp: Employee | null | undefined): emp is Employee {
  if (!emp || typeof emp !== "object") return false;
  const status = String(emp.status || "active").trim().toLowerCase();
  return !INACTIVE_EMPLOYEE_STATUSES.has(status);
}

function isSaudiNationality(nationality: string | null | undefined): boolean {
  const s = String(nationality ?? "").trim().toLowerCase();
  if (!s) return false;
  return (
    s.includes("سعودي") ||
    s === "sa" ||
    s === "sau" ||
    s === "ksa" ||
    s.includes("saudi")
  );
}

function resolveEmployeeDisplayName(emp: Employee): string {
  const arName = `${emp.firstNameAr ?? ""} ${emp.lastNameAr ?? ""}`.trim();
  if (arName) return arName;
  const fullName = emp.fullName?.trim();
  if (fullName) return fullName;
  const enName = `${emp.firstNameEn ?? ""} ${emp.lastNameEn ?? ""}`.trim();
  if (enName) return enName;
  return emp.employeeNo?.trim() || "موظف";
}

function resolveEmployeeSubLabel(emp: Employee): string {
  const parts = [
    emp.employeeNo?.trim(),
    emp.jobTitleAr?.trim() || emp.departmentName?.trim(),
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" • ") : "ملف موظف";
}

function readEmployeeStringField(
  emp: Employee,
  camelKey: string,
  snakeKey?: string,
): string | null {
  const rec = emp as unknown as Record<string, unknown>;
  const direct = rec[camelKey];
  if (typeof direct === "string" && direct.trim()) return direct.trim();

  const meta = (emp as EmployeeWithMetadata).metadata;
  if (meta && typeof meta === "object") {
    const fromMetaCamel = meta[camelKey];
    if (typeof fromMetaCamel === "string" && fromMetaCamel.trim()) {
      return fromMetaCamel.trim();
    }
    if (snakeKey) {
      const fromMetaSnake = meta[snakeKey];
      if (typeof fromMetaSnake === "string" && fromMetaSnake.trim()) {
        return fromMetaSnake.trim();
      }
    }
  }

  const custom = emp.customFields;
  if (custom && typeof custom === "object") {
    const fromCustomCamel = custom[camelKey];
    if (typeof fromCustomCamel === "string" && fromCustomCamel.trim()) {
      return fromCustomCamel.trim();
    }
    if (snakeKey) {
      const fromCustomSnake = custom[snakeKey];
      if (typeof fromCustomSnake === "string" && fromCustomSnake.trim()) {
        return fromCustomSnake.trim();
      }
    }
  }

  return null;
}

function resolveIqamaOrIdLabelAr(emp: Employee): string {
  if (emp.identityType === "national_id") return "الهوية الوطنية";
  if (emp.identityType === "iqama") return "الإقامة (هوية مقيم)";
  if (emp.identityType === "border_number") return "رقم الحدود";
  if (emp.nationality?.trim()) {
    return isSaudiNationality(emp.nationality) ? "الهوية الوطنية" : "الإقامة (هوية مقيم)";
  }
  return EXPIRY_CATEGORY_LABELS_AR.iqama_id;
}

function collectBranchDocuments(
  input: ComplianceExpiryRadarInput,
): CompanyBranchDocumentRecord[] {
  const merged: CompanyBranchDocumentRecord[] = [];
  const seenIds = new Set<string>();

  const sources = [
    ...(input.branchDocuments ?? []),
    ...(input.basicDataSetupState?.branchDocuments ?? []),
  ];

  for (const doc of sources) {
    if (!doc || typeof doc !== "object") continue;
    const key = doc.id || `${doc.branchId}:${doc.category}:${doc.documentNumber}:${doc.expiryDate}`;
    if (seenIds.has(key)) continue;
    seenIds.add(key);
    merged.push(doc);
  }

  return merged;
}

/**
 * Computes the complete Compliance Expiry Radar summary across active employees,
 * branch/establishment official documents, and company documents.
 */
export function computeComplianceExpiryRadar(
  input: ComplianceExpiryRadarInput,
): ComplianceExpiryRadarSummary {
  const referenceDate =
    normalizeIsoDate(input.referenceDateIso) ?? new Date().toISOString().slice(0, 10);
  const maxWindowDays =
    typeof input.maxWindowDays === "number" && Number.isFinite(input.maxWindowDays)
      ? Math.min(90, Math.max(0, Math.floor(input.maxWindowDays)))
      : 90;

  const workLocationMap = new Map<string, WorkLocation>();
  for (const loc of input.workLocations ?? []) {
    if (loc?.id) {
      workLocationMap.set(loc.id, loc);
    }
  }

  const hqBranchNameAr = input.companyNameAr?.trim()
    ? `المقر الرئيسي — ${input.companyNameAr.trim()}`
    : "المقر الرئيسي للمنشأة";

  const items: ComplianceExpiryAlertItem[] = [];

  const pushIfAlert = (
    rawExpiryDate: string | null | undefined,
    buildItem: (expiryDate: string, daysRemaining: number, severity: ExpiryAlertSeverity) => ComplianceExpiryAlertItem,
  ) => {
    const expiryDate = normalizeIsoDate(rawExpiryDate);
    if (!expiryDate) return;
    const daysRemaining = computeDaysRemaining(expiryDate, referenceDate);
    if (daysRemaining === null) return;
    const severity = classifyExpirySeverity(daysRemaining, maxWindowDays);
    if (!severity) return;
    items.push(buildItem(expiryDate, daysRemaining, severity));
  };

  // 1. Scan all active employees
  const safeEmployees: readonly Employee[] = Array.isArray(input.employees)
    ? input.employees
    : [];
  for (const emp of safeEmployees) {
    if (!isActiveEmployee(emp)) continue;

    const ownerNameAr = resolveEmployeeDisplayName(emp);
    const ownerSubLabel = resolveEmployeeSubLabel(emp);

    const rawBranchId = emp.workLocationId?.trim() || "";
    const matchedLocation = rawBranchId ? workLocationMap.get(rawBranchId) : undefined;
    const branchId = rawBranchId || "unassigned";
    const branchNameAr =
      matchedLocation?.nameAr?.trim() ||
      emp.workLocationName?.trim() ||
      "غير مرتبط بفرع";

    // 1a. National ID / Iqama expiry
    const nationalIdExpiry = readEmployeeStringField(
      emp,
      "nationalIdExpiry",
      "national_id_expiry",
    );
    pushIfAlert(nationalIdExpiry, (expiryDate, daysRemaining, severity) => ({
      id: `emp:${emp.id}:iqama_id`,
      sourceType: "employee",
      category: "iqama_id",
      categoryLabelAr: resolveIqamaOrIdLabelAr(emp),
      ownerNameAr,
      ownerSubLabel,
      branchId,
      branchNameAr,
      documentNumber: emp.nationalIdOrIqama?.trim() || "—",
      expiryDate,
      daysRemaining,
      severity,
      sourceEntityId: emp.id,
    }));

    // 1b. Passport expiry
    const passportExpiry = readEmployeeStringField(
      emp,
      "passportExpiry",
      "passport_expiry",
    );
    pushIfAlert(passportExpiry, (expiryDate, daysRemaining, severity) => ({
      id: `emp:${emp.id}:passport`,
      sourceType: "employee",
      category: "passport",
      categoryLabelAr: EXPIRY_CATEGORY_LABELS_AR.passport,
      ownerNameAr,
      ownerSubLabel,
      branchId,
      branchNameAr,
      documentNumber:
        readEmployeeStringField(emp, "passportNo", "passport_no") || "—",
      expiryDate,
      daysRemaining,
      severity,
      sourceEntityId: emp.id,
    }));

    // 1c. Probation end date
    const probationEndDate = readEmployeeStringField(
      emp,
      "probationEndDate",
      "probation_end_date",
    );
    pushIfAlert(probationEndDate, (expiryDate, daysRemaining, severity) => ({
      id: `emp:${emp.id}:probation`,
      sourceType: "employee",
      category: "probation",
      categoryLabelAr: EXPIRY_CATEGORY_LABELS_AR.probation,
      ownerNameAr,
      ownerSubLabel,
      branchId,
      branchNameAr,
      documentNumber: emp.employeeNo?.trim() || "—",
      expiryDate,
      daysRemaining,
      severity,
      sourceEntityId: emp.id,
    }));

    // 1d. Contract end date (Employee.contractEndDate or metadata/customFields)
    const contractEndDate = readEmployeeStringField(
      emp,
      "contractEndDate",
      "contract_end_date",
    );
    pushIfAlert(contractEndDate, (expiryDate, daysRemaining, severity) => ({
      id: `emp:${emp.id}:contract`,
      sourceType: "employee",
      category: "contract",
      categoryLabelAr: EXPIRY_CATEGORY_LABELS_AR.contract,
      ownerNameAr,
      ownerSubLabel,
      branchId,
      branchNameAr,
      documentNumber:
        readEmployeeStringField(emp, "qiwaContractNo", "qiwa_contract_no") ||
        readEmployeeStringField(emp, "contractNumber", "contract_number") ||
        emp.employeeNo?.trim() ||
        "—",
      expiryDate,
      daysRemaining,
      severity,
      sourceEntityId: emp.id,
    }));
  }

  // 2. Scan branch & establishment documents from BasicDataSetupState.branchDocuments
  const branchDocs = collectBranchDocuments(input);
  for (const doc of branchDocs) {
    const rawBranchId = doc.branchId?.trim() || "company_hq";
    const matchedLocation =
      rawBranchId !== "company_hq" ? workLocationMap.get(rawBranchId) : undefined;
    const branchNameAr =
      rawBranchId === "company_hq"
        ? doc.branchNameAr?.trim() || hqBranchNameAr
        : matchedLocation?.nameAr?.trim() || doc.branchNameAr?.trim() || "فرع المنشأة";

    const docCategoryLabel =
      BRANCH_DOC_CATEGORY_LABELS_AR[doc.category] || "وثيقة / ترخيص فرع";

    pushIfAlert(doc.expiryDate, (expiryDate, daysRemaining, severity) => ({
      id: `branch_doc:${doc.id}`,
      sourceType: "branch_doc",
      category: "branch_license",
      categoryLabelAr: docCategoryLabel,
      ownerNameAr: doc.titleAr?.trim() || docCategoryLabel,
      ownerSubLabel: doc.issuerAuthority?.trim() || branchNameAr,
      branchId: rawBranchId,
      branchNameAr,
      documentNumber: doc.documentNumber?.trim() || "—",
      expiryDate,
      daysRemaining,
      severity,
      documentTitleAr: doc.titleAr?.trim() || docCategoryLabel,
      issuerAuthority: doc.issuerAuthority?.trim() || undefined,
      sourceEntityId: doc.id,
    }));
  }

  // 3. Scan company documents (`CompanyDocument[]`)
  const safeCompanyDocs: readonly CompanyDocument[] = Array.isArray(input.companyDocs)
    ? input.companyDocs
    : [];
  for (const doc of safeCompanyDocs) {
    if (!doc || typeof doc !== "object") continue;
    if (doc.status === "archived" || doc.status === "inactive") continue;

    const categoryLabel =
      COMPANY_DOC_CATEGORY_LABELS_AR[doc.category] || "وثيقة مؤسسية";

    pushIfAlert(doc.expiryDate, (expiryDate, daysRemaining, severity) => ({
      id: `company_doc:${doc.id}`,
      sourceType: "company_doc",
      category: "branch_license",
      categoryLabelAr: categoryLabel,
      ownerNameAr: doc.titleAr?.trim() || doc.titleEn?.trim() || "وثيقة منشأة",
      ownerSubLabel: input.companyNameAr?.trim() || "وثيقة مؤسسية معتمدة",
      branchId: "company_hq",
      branchNameAr: hqBranchNameAr,
      documentNumber: doc.version?.trim() || "—",
      expiryDate,
      daysRemaining,
      severity,
      documentTitleAr: doc.titleAr?.trim() || doc.titleEn?.trim(),
      sourceEntityId: doc.id,
    }));
  }

  // Sort strictly by urgency (most overdue / fewest days remaining first)
  items.sort((a, b) => {
    if (a.daysRemaining !== b.daysRemaining) {
      return a.daysRemaining - b.daysRemaining;
    }
    const prioDiff = CATEGORY_SORT_PRIORITY[a.category] - CATEGORY_SORT_PRIORITY[b.category];
    if (prioDiff !== 0) return prioDiff;
    const nameDiff = a.ownerNameAr.localeCompare(b.ownerNameAr, "ar");
    if (nameDiff !== 0) return nameDiff;
    return a.id.localeCompare(b.id);
  });

  // Aggregate summary counters
  let expiredCount = 0;
  let critical30Count = 0;
  let warning60Count = 0;
  let upcoming90Count = 0;

  const byCategory: Record<ExpiryAlertCategory, number> = {
    iqama_id: 0,
    passport: 0,
    probation: 0,
    contract: 0,
    branch_license: 0,
  };

  const byBranch: Record<string, number> = {};
  const branchStatsMap = new Map<string, BranchExpiryStats>();

  for (const item of items) {
    if (item.severity === "expired") expiredCount += 1;
    else if (item.severity === "critical_30d") critical30Count += 1;
    else if (item.severity === "warning_60d") warning60Count += 1;
    else if (item.severity === "upcoming_90d") upcoming90Count += 1;

    byCategory[item.category] += 1;
    byBranch[item.branchId] = (byBranch[item.branchId] ?? 0) + 1;

    const existing = branchStatsMap.get(item.branchId) ?? {
      branchId: item.branchId,
      branchNameAr: item.branchNameAr,
      total: 0,
      expiredCount: 0,
      critical30Count: 0,
      warning60Count: 0,
      upcoming90Count: 0,
    };
    existing.total += 1;
    if (item.severity === "expired") existing.expiredCount += 1;
    else if (item.severity === "critical_30d") existing.critical30Count += 1;
    else if (item.severity === "warning_60d") existing.warning60Count += 1;
    else if (item.severity === "upcoming_90d") existing.upcoming90Count += 1;
    branchStatsMap.set(item.branchId, existing);
  }

  const branchBreakdown = Array.from(branchStatsMap.values()).sort(
    (a, b) => b.total - a.total || a.branchNameAr.localeCompare(b.branchNameAr, "ar"),
  );

  return {
    referenceDate,
    expiredCount,
    critical30Count,
    warning60Count,
    upcoming90Count,
    totalAlerts: items.length,
    byCategory,
    byBranch,
    branchBreakdown,
    items,
  };
}

/**
 * Pure filter helper for interactive UI filtering (time window, category, branch, search query).
 */
export function filterComplianceExpiryItems(
  items: readonly ComplianceExpiryAlertItem[],
  filters: ComplianceExpiryFilterOptions,
): ComplianceExpiryAlertItem[] {
  const windowFilter = filters.window ?? "all";
  const categoryFilter = filters.category ?? "all";
  const branchFilter = filters.branchId ?? "all";
  const searchTerm = normalizeHrSearch(filters.search);

  return items.filter((item) => {
    if (windowFilter !== "all") {
      if (windowFilter === "expired" && item.severity !== "expired") return false;
      if (
        (windowFilter === "30d" || windowFilter === "critical_30d") &&
        item.severity !== "critical_30d"
      ) {
        return false;
      }
      if (
        (windowFilter === "60d" || windowFilter === "warning_60d") &&
        item.severity !== "warning_60d"
      ) {
        return false;
      }
      if (
        (windowFilter === "90d" || windowFilter === "upcoming_90d") &&
        item.severity !== "upcoming_90d"
      ) {
        return false;
      }
    }

    if (categoryFilter !== "all" && item.category !== categoryFilter) {
      return false;
    }

    if (branchFilter !== "all" && item.branchId !== branchFilter) {
      return false;
    }

    if (searchTerm) {
      const searchable = [
        item.ownerNameAr,
        item.ownerSubLabel,
        item.categoryLabelAr,
        item.branchNameAr,
        item.documentNumber,
        item.expiryDate,
        item.documentTitleAr,
        item.issuerAuthority,
      ];
      if (!searchable.some((field) => normalizeHrSearch(field).includes(searchTerm))) {
        return false;
      }
    }

    return true;
  });
}
