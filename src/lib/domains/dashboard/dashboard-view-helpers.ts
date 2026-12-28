import type { DailyAttendanceRecord, OrgUnit } from "../../../types";
import type { ComplianceExpiryRadarSummary } from "../compliance/expiry-radar-engine";
import type {
  MultiBranchExecutiveSummary,
  NitaqatBand,
} from "../organization/branch-analytics-engine";
import type { DashboardDocuments } from "./dashboard-types";

// ─── 1. Smart Quick Punch Resolution ─────────────────────────────────────────
export type SmartPunchStatus = "ready_to_check_in" | "ready_to_check_out" | "day_completed";

export interface SmartQuickPunchResolution {
  status: SmartPunchStatus;
  nextPunchType: "in" | "out";
  checkInTime: string | null;
  checkOutTime: string | null;
  labelAr: string;
  labelEn: string;
}

function normalizeTimeString(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === "—" || trimmed === "-") return null;
  // Extract HH:MM when value is ISO timestamp or HH:MM:SS
  const isoMatch = /T(\d{2}:\d{2})/.exec(trimmed);
  if (isoMatch) return isoMatch[1];
  const hmMatch = /^(\d{2}:\d{2})/.exec(trimmed);
  if (hmMatch) return hmMatch[1];
  return trimmed;
}

/**
 * Determines whether the quick attendance action button should trigger Check-In ("in")
 * or Check-Out ("out") based on today's attendance record for the active employee.
 */
export function resolveSmartQuickPunch(params: {
  attendanceRecords: readonly DailyAttendanceRecord[];
  employeeId?: string | null;
  employeeNo?: string | null;
  todayIso: string;
}): SmartQuickPunchResolution {
  const { attendanceRecords, employeeId, employeeNo, todayIso } = params;
  const normalizedToday = todayIso.slice(0, 10);

  const todayRecord = attendanceRecords.find((rec) => {
    const recDate = String(rec.workDate || "").slice(0, 10);
    if (recDate !== normalizedToday) return false;
    if (employeeId && rec.employeeId === employeeId) return true;
    if (employeeNo && rec.employeeNo && rec.employeeNo === employeeNo) return true;
    return false;
  });

  const checkInTime = normalizeTimeString(todayRecord?.actualIn);
  const checkOutTime = normalizeTimeString(todayRecord?.actualOut);

  if (checkInTime && !checkOutTime) {
    return {
      status: "ready_to_check_out",
      nextPunchType: "out",
      checkInTime,
      checkOutTime: null,
      labelAr: `تسجيل انصراف (دخول ${checkInTime})`,
      labelEn: `Check out (in ${checkInTime})`,
    };
  }

  if (checkInTime && checkOutTime) {
    return {
      status: "day_completed",
      nextPunchType: "out",
      checkInTime,
      checkOutTime,
      labelAr: `تحديث الانصراف (${checkInTime} - ${checkOutTime})`,
      labelEn: `Update check-out (${checkInTime} - ${checkOutTime})`,
    };
  }

  return {
    status: "ready_to_check_in",
    nextPunchType: "in",
    checkInTime: null,
    checkOutTime: null,
    labelAr: "تسجيل حضور الآن",
    labelEn: "Check in now",
  };
}

// ─── 2. Workforce Distribution Chart Series (Branches / Cities / Departments) ─
export type WorkforceDistributionMode = "branches" | "cities" | "departments";

export interface WorkforceDistributionDatum {
  name: string;
  fullName: string;
  count: number;
  saudiCount?: number;
  branchCount?: number;
}

function shortenArabicLabel(label: string, maxLen: number = 20): string {
  const cleaned = label
    .replace(/^مدارس الأندلس\s*[-–—]\s*/u, "")
    .replace(/^مجمع\s+/u, "")
    .replace(/^فرع\s+/u, "")
    .replace(/^قطاع\s+/u, "")
    .replace(/^إدارة\s+/u, "")
    .replace(/^الإدارة العامة لـ/u, "")
    .trim();

  if (cleaned.length <= maxLen) return cleaned || label;
  return `${cleaned.slice(0, maxLen - 1)}…`;
}

export function buildWorkforceDistributionSeries(params: {
  mode: WorkforceDistributionMode;
  branchAnalytics: MultiBranchExecutiveSummary;
  orgUnits: readonly OrgUnit[];
  language: "ar" | "en";
  maxBranches?: number;
}): WorkforceDistributionDatum[] {
  const { mode, branchAnalytics, orgUnits, language, maxBranches = 10 } = params;

  if (mode === "branches") {
    return [...branchAnalytics.rows]
      .filter((row) => row.headcount > 0 && row.branchId !== "__unassigned__")
      .sort((a, b) => b.headcount - a.headcount || a.nameAr.localeCompare(b.nameAr, "ar"))
      .slice(0, maxBranches)
      .map((row) => ({
        name: shortenArabicLabel(row.nameAr, 18),
        fullName: `${row.nameAr}${row.city ? ` (${row.city})` : ""}`,
        count: row.headcount,
        saudiCount: row.saudiCount,
      }));
  }

  if (mode === "cities") {
    return [...branchAnalytics.cities]
      .filter((c) => c.headcount > 0)
      .sort((a, b) => b.headcount - a.headcount || b.branchCount - a.branchCount)
      .map((c) => ({
        name: c.city,
        fullName: `${c.city} (${c.branchCount} فرع)`,
        count: c.headcount,
        branchCount: c.branchCount,
      }));
  }

  return orgUnits
    .filter((u) => (u.employeeCount ?? 0) > 0)
    .sort((a, b) => (b.employeeCount ?? 0) - (a.employeeCount ?? 0))
    .slice(0, maxBranches)
    .map((unit) => ({
      name:
        language === "ar"
          ? shortenArabicLabel(unit.nameAr, 18)
          : shortenArabicLabel(unit.nameEn || unit.nameAr, 18),
      fullName: language === "ar" ? unit.nameAr : unit.nameEn || unit.nameAr,
      count: unit.employeeCount,
    }));
}

// ─── 3. Estimated Nitaqat 2026 Tier Helper ───────────────────────────────────
export interface EstimatedNitaqatTier {
  band: NitaqatBand;
  labelAr: string;
  labelEn: string;
  badgeClass: string;
}

export function resolveEstimatedNitaqatTier(weightedRatePct: number): EstimatedNitaqatTier {
  if (weightedRatePct >= 50) {
    return {
      band: "platinum",
      labelAr: "بلاتيني تقديري",
      labelEn: "Estimated Platinum",
      badgeClass:
        "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
    };
  }
  if (weightedRatePct >= 35) {
    return {
      band: "high_green",
      labelAr: "أخضر مرتفع",
      labelEn: "High Green",
      badgeClass:
        "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    };
  }
  if (weightedRatePct >= 25) {
    return {
      band: "mid_green",
      labelAr: "أخضر متوسط",
      labelEn: "Mid Green",
      badgeClass:
        "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300",
    };
  }
  if (weightedRatePct >= 15) {
    return {
      band: "low_green",
      labelAr: "أخضر منخفض",
      labelEn: "Low Green",
      badgeClass:
        "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    };
  }
  return {
    band: "red",
    labelAr: "نطاق أحمر",
    labelEn: "Red Band",
    badgeClass:
      "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  };
}

// ─── 4. Unified 90/60/30-Day Document Compliance Metrics ─────────────────────
export interface UnifiedDashboardDocumentAlerts {
  available: boolean;
  reasonUnavailable?: string;
  expired: number;
  critical30: number;
  warning60: number;
  upcoming90: number;
  total90d: number;
  urgentTotal: number;
}

/**
 * Unifies server-side `documents` analytics with the authoritative 90/60/30-day
 * client compliance radar (`computeComplianceExpiryRadar`) while strictly respecting
 * server RBAC (`serverDocuments.available === false`).
 */
export function mergeDashboardDocumentAlerts(params: {
  serverDocuments?: DashboardDocuments;
  expiryRadar: ComplianceExpiryRadarSummary;
}): UnifiedDashboardDocumentAlerts {
  const { serverDocuments, expiryRadar } = params;

  if (serverDocuments && serverDocuments.available === false) {
    return {
      available: false,
      reasonUnavailable: serverDocuments.reasonUnavailable,
      expired: 0,
      critical30: 0,
      warning60: 0,
      upcoming90: 0,
      total90d: 0,
      urgentTotal: 0,
    };
  }

  const serverExpired = serverDocuments?.available ? serverDocuments.expired : 0;
  const serverWithin30 = serverDocuments?.available
    ? serverDocuments.within7d + serverDocuments.within30d
    : 0;
  const serverWithin60 = serverDocuments?.available ? serverDocuments.within60d : 0;

  const expired = Math.max(expiryRadar.expiredCount, serverExpired);
  const critical30 = Math.max(expiryRadar.critical30Count, serverWithin30);
  const warning60 = Math.max(expiryRadar.warning60Count, serverWithin60);
  const upcoming90 = expiryRadar.upcoming90Count;
  const total90d = expired + critical30 + warning60 + upcoming90;
  const urgentTotal = expired + critical30;

  return {
    available: true,
    expired,
    critical30,
    warning60,
    upcoming90,
    total90d,
    urgentTotal,
  };
}
