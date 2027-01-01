import React, { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowUpLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Database,
  FileClock,
  Hourglass,
  PauseCircle,
  Radar,
  ShieldCheck,
} from "lucide-react";
import type { Employee } from "../../types";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

// ============================================================================
// Proactive HR Compliance & Payroll Alerts Radar
// Pure deterministic calculation + compact executive Focus HRMS RTL widget.
// ============================================================================

export type HrAlertCategoryId =
  | "identity_expiry"
  | "contract_expiry"
  | "probation_ending"
  | "payroll_hold";

export type HrAlertSeverity = "ok" | "warning" | "critical";

export type HrAlertTargetRoute = "/employees" | "/payroll" | "/data-update";

export interface HrProactiveAlertItem {
  employeeId: string;
  employeeNo: string;
  employeeName: string;
  departmentName?: string;
  category: HrAlertCategoryId;
  severity: Exclude<HrAlertSeverity, "ok">;
  targetDate?: string;
  daysRemaining: number | null;
  isOverdue: boolean;
  detailLabelAr: string;
}

export interface HrProactiveAlertCategorySummary {
  id: HrAlertCategoryId;
  titleAr: string;
  shortTitleAr: string;
  windowLabelAr: string;
  severity: HrAlertSeverity;
  count: number;
  overdueCount: number;
  targetRoute: HrAlertTargetRoute;
  actionLabelAr: string;
  items: HrProactiveAlertItem[];
}

export interface HrProactiveAlertsResult {
  categories: HrProactiveAlertCategorySummary[];
  byCategory: Record<HrAlertCategoryId, HrProactiveAlertCategorySummary>;
  totalAlerts: number;
  criticalCount: number;
  warningCount: number;
  hasAlerts: boolean;
  computedAt: string;
}

const MS_PER_DAY = 86_400_000;
const IDENTITY_WINDOW_DAYS = 60;
const IDENTITY_CRITICAL_DAYS = 14;
const CONTRACT_WINDOW_DAYS = 60;
const CONTRACT_CRITICAL_DAYS = 14;
const PROBATION_WINDOW_DAYS = 30;
const PROBATION_CRITICAL_DAYS = 7;

function parseIsoDate(value: unknown): Date | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function computeDaysUntil(targetDate: Date, now: Date): number {
  const startOfNow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const startOfTarget = Date.UTC(
    targetDate.getUTCFullYear(),
    targetDate.getUTCMonth(),
    targetDate.getUTCDate(),
  );
  return Math.round((startOfTarget - startOfNow) / MS_PER_DAY);
}

function resolveEmployeeDisplayName(employee: Employee): string {
  const arName = `${employee.firstNameAr ?? ""} ${employee.lastNameAr ?? ""}`.trim();
  if (arName) return arName;
  const fullName = employee.fullName?.trim();
  if (fullName) return fullName;
  const enName = `${employee.firstNameEn ?? ""} ${employee.lastNameEn ?? ""}`.trim();
  if (enName) return enName;
  return employee.employeeNo?.trim() || "موظف غير مسمى";
}

function formatDaysRemainingAr(daysRemaining: number): string {
  if (daysRemaining < 0) {
    const overdue = Math.abs(daysRemaining);
    if (overdue === 1) return "منتهٍ منذ يوم";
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

function sortByUrgency(a: HrProactiveAlertItem, b: HrProactiveAlertItem): number {
  const aDays = a.daysRemaining ?? Number.POSITIVE_INFINITY;
  const bDays = b.daysRemaining ?? Number.POSITIVE_INFINITY;
  if (aDays !== bDays) return aDays - bDays;
  return a.employeeNo.localeCompare(b.employeeNo);
}

function resolveCategorySeverity(
  items: HrProactiveAlertItem[],
  forceCriticalWhenNonEmpty = false,
): HrAlertSeverity {
  if (items.length === 0) return "ok";
  if (forceCriticalWhenNonEmpty) return "critical";
  if (items.some((item) => item.severity === "critical")) return "critical";
  return "warning";
}

/**
 * Pure helper that computes proactive HR compliance & payroll alerts across
 * 4 high-priority categories (identity expiry, contract expiry, probation end,
 * and active payroll holds). Excludes terminated employees.
 */
export function computeHrProactiveAlerts(
  employees: Employee[],
  now: Date = new Date(),
): HrProactiveAlertsResult {
  const identityItems: HrProactiveAlertItem[] = [];
  const contractItems: HrProactiveAlertItem[] = [];
  const probationItems: HrProactiveAlertItem[] = [];
  const payrollHoldItems: HrProactiveAlertItem[] = [];

  const safeEmployees = Array.isArray(employees) ? employees : [];

  for (const emp of safeEmployees) {
    if (!emp || emp.status === "terminated") continue;

    const employeeName = resolveEmployeeDisplayName(emp);
    const employeeNo = emp.employeeNo?.trim() || "—";
    const departmentName = emp.departmentName?.trim() || undefined;

    // 1. Identity / Iqama expiry (within 60 days or overdue)
    const idExpiryDate = parseIsoDate(emp.nationalIdExpiry);
    if (idExpiryDate) {
      const daysRemaining = computeDaysUntil(idExpiryDate, now);
      if (daysRemaining <= IDENTITY_WINDOW_DAYS) {
        const isOverdue = daysRemaining < 0;
        identityItems.push({
          employeeId: emp.id,
          employeeNo,
          employeeName,
          departmentName,
          category: "identity_expiry",
          severity: daysRemaining <= IDENTITY_CRITICAL_DAYS ? "critical" : "warning",
          targetDate: emp.nationalIdExpiry,
          daysRemaining,
          isOverdue,
          detailLabelAr: formatDaysRemainingAr(daysRemaining),
        });
      }
    }

    // 2. Contract expiry (within 60 days or overdue)
    const contractEndDate = parseIsoDate(emp.contractEndDate);
    if (contractEndDate) {
      const daysRemaining = computeDaysUntil(contractEndDate, now);
      if (daysRemaining <= CONTRACT_WINDOW_DAYS) {
        const isOverdue = daysRemaining < 0;
        contractItems.push({
          employeeId: emp.id,
          employeeNo,
          employeeName,
          departmentName,
          category: "contract_expiry",
          severity: daysRemaining <= CONTRACT_CRITICAL_DAYS ? "critical" : "warning",
          targetDate: emp.contractEndDate,
          daysRemaining,
          isOverdue,
          detailLabelAr: formatDaysRemainingAr(daysRemaining),
        });
      }
    }

    // 3. Probation period ending (within 30 days; include overdue if still in probation status)
    const probationEndDate = parseIsoDate(emp.probationEndDate);
    if (probationEndDate) {
      const daysRemaining = computeDaysUntil(probationEndDate, now);
      const isInProbationWindow =
        emp.status === "probation"
          ? daysRemaining <= PROBATION_WINDOW_DAYS
          : daysRemaining >= 0 && daysRemaining <= PROBATION_WINDOW_DAYS;

      if (isInProbationWindow) {
        const isOverdue = daysRemaining < 0;
        probationItems.push({
          employeeId: emp.id,
          employeeNo,
          employeeName,
          departmentName,
          category: "probation_ending",
          severity: daysRemaining <= PROBATION_CRITICAL_DAYS ? "critical" : "warning",
          targetDate: emp.probationEndDate,
          daysRemaining,
          isOverdue,
          detailLabelAr: formatDaysRemainingAr(daysRemaining),
        });
      }
    }

    // 4. Employees placed on payroll hold
    if (emp.payrollHold === true) {
      const holdReason = emp.payrollHoldReason?.trim() || "إيقاف مؤقت عن المسير";
      payrollHoldItems.push({
        employeeId: emp.id,
        employeeNo,
        employeeName,
        departmentName,
        category: "payroll_hold",
        severity: "critical",
        daysRemaining: null,
        isOverdue: false,
        detailLabelAr: holdReason,
      });
    }
  }

  identityItems.sort(sortByUrgency);
  contractItems.sort(sortByUrgency);
  probationItems.sort(sortByUrgency);
  payrollHoldItems.sort(sortByUrgency);

  const identityCategory: HrProactiveAlertCategorySummary = {
    id: "identity_expiry",
    titleAr: "انتهاء الهويات والإقامات",
    shortTitleAr: "الهويات والإقامات",
    windowLabelAr: "خلال 60 يوماً أو منتهية",
    severity: resolveCategorySeverity(identityItems),
    count: identityItems.length,
    overdueCount: identityItems.filter((i) => i.isOverdue).length,
    targetRoute: "/data-update",
    actionLabelAr: "تحديث البيانات",
    items: identityItems,
  };

  const contractCategory: HrProactiveAlertCategorySummary = {
    id: "contract_expiry",
    titleAr: "انتهاء العقود خلال 60 يوماً",
    shortTitleAr: "انتهاء العقود",
    windowLabelAr: "خلال 60 يوماً أو منتهية",
    severity: resolveCategorySeverity(contractItems),
    count: contractItems.length,
    overdueCount: contractItems.filter((i) => i.isOverdue).length,
    targetRoute: "/employees",
    actionLabelAr: "ملفات الموظفين",
    items: contractItems,
  };

  const probationCategory: HrProactiveAlertCategorySummary = {
    id: "probation_ending",
    titleAr: "انتهاء فترة التجربة خلال 30 يوماً",
    shortTitleAr: "فترة التجربة",
    windowLabelAr: "خلال 30 يوماً أو متأخرة",
    severity: resolveCategorySeverity(probationItems),
    count: probationItems.length,
    overdueCount: probationItems.filter((i) => i.isOverdue).length,
    targetRoute: "/employees",
    actionLabelAr: "متابعة التثبيت",
    items: probationItems,
  };

  const payrollHoldCategory: HrProactiveAlertCategorySummary = {
    id: "payroll_hold",
    titleAr: "موظفون موقوفون من المسير",
    shortTitleAr: "إيقاف المسير",
    windowLabelAr: "حالات إيقاف صرف نشطة",
    severity: resolveCategorySeverity(payrollHoldItems, true),
    count: payrollHoldItems.length,
    overdueCount: 0,
    targetRoute: "/payroll",
    actionLabelAr: "مسير الرواتب",
    items: payrollHoldItems,
  };

  const categories: HrProactiveAlertCategorySummary[] = [
    identityCategory,
    contractCategory,
    probationCategory,
    payrollHoldCategory,
  ];

  const allItems = [...identityItems, ...contractItems, ...probationItems, ...payrollHoldItems];
  const criticalCount = allItems.filter((item) => item.severity === "critical").length;
  const warningCount = allItems.filter((item) => item.severity === "warning").length;
  const totalAlerts = allItems.length;

  return {
    categories,
    byCategory: {
      identity_expiry: identityCategory,
      contract_expiry: contractCategory,
      probation_ending: probationCategory,
      payroll_hold: payrollHoldCategory,
    },
    totalAlerts,
    criticalCount,
    warningCount,
    hasAlerts: totalAlerts > 0,
    computedAt: now.toISOString(),
  };
}

// ─── Visual Theme Tokens per Category ────────────────────────────────────────
interface CategoryVisualConfig {
  icon: React.ComponentType<{ className?: string }>;
  cardBorderActive: string;
  cardBorderCritical: string;
  iconBgActive: string;
  iconBgCritical: string;
  countTextActive: string;
  countTextCritical: string;
  pillClass: string;
  pillCriticalClass: string;
}

const CATEGORY_VISUALS: Record<HrAlertCategoryId, CategoryVisualConfig> = {
  identity_expiry: {
    icon: CreditCard,
    cardBorderActive: "border-amber-300/70 dark:border-amber-800/60 hover:border-amber-400",
    cardBorderCritical: "border-rose-300/80 dark:border-rose-800/70 hover:border-rose-400",
    iconBgActive: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    iconBgCritical: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
    countTextActive: "text-amber-700 dark:text-amber-400",
    countTextCritical: "text-rose-700 dark:text-rose-400",
    pillClass: "bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
    pillCriticalClass: "bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60",
  },
  contract_expiry: {
    icon: FileClock,
    cardBorderActive: "border-indigo-300/70 dark:border-indigo-800/60 hover:border-indigo-400",
    cardBorderCritical: "border-amber-400/80 dark:border-amber-700/70 hover:border-amber-500",
    iconBgActive: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    iconBgCritical: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
    countTextActive: "text-indigo-700 dark:text-indigo-400",
    countTextCritical: "text-amber-700 dark:text-amber-400",
    pillClass: "bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800/60",
    pillCriticalClass: "bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
  },
  probation_ending: {
    icon: Hourglass,
    cardBorderActive: "border-sky-300/70 dark:border-sky-800/60 hover:border-sky-400",
    cardBorderCritical: "border-amber-400/80 dark:border-amber-700/70 hover:border-amber-500",
    iconBgActive: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    iconBgCritical: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
    countTextActive: "text-sky-700 dark:text-sky-400",
    countTextCritical: "text-amber-700 dark:text-amber-400",
    pillClass: "bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/60",
    pillCriticalClass: "bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
  },
  payroll_hold: {
    icon: PauseCircle,
    cardBorderActive: "border-rose-300/80 dark:border-rose-800/70 hover:border-rose-400",
    cardBorderCritical: "border-rose-300/80 dark:border-rose-800/70 hover:border-rose-400",
    iconBgActive: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
    iconBgCritical: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
    countTextActive: "text-rose-700 dark:text-rose-400",
    countTextCritical: "text-rose-700 dark:text-rose-400",
    pillClass: "bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60",
    pillCriticalClass: "bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60",
  },
};

function renderSeverityBadge(category: HrProactiveAlertCategorySummary): React.ReactNode {
  if (category.severity === "ok") {
    return (
      <Badge
        variant="outline"
        className="h-5 rounded-full border-emerald-200 bg-emerald-50 px-1.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
      >
        سليم ✓
      </Badge>
    );
  }
  if (category.severity === "critical") {
    return (
      <Badge
        variant="destructive"
        className="h-5 rounded-full px-1.5 text-[10px] font-bold"
      >
        {category.overdueCount > 0 ? `متأخر (${category.overdueCount})` : "عاجل"}
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="h-5 rounded-full border-amber-300 bg-amber-50 px-1.5 text-[10px] font-bold text-amber-700 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300"
    >
      متابعة
    </Badge>
  );
}

export interface HrProactiveAlertsRadarProps {
  employees: Employee[];
}

export const HrProactiveAlertsRadar: React.FC<HrProactiveAlertsRadarProps> = ({
  employees,
}) => {
  const navigate = useNavigate();
  const { currentRole } = useApp();

  const radar = useMemo(() => computeHrProactiveAlerts(employees), [employees]);
  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
  const isExpanded = manualExpanded !== null ? manualExpanded : radar.hasAlerts;

  if (!canManageModule(currentRole, "employees")) {
    return null;
  }

  const handleNavigate = (to: HrAlertTargetRoute) => {
    void navigate({ to });
  };

  return (
    <section
      dir="rtl"
      data-testid="hr-proactive-alerts-radar"
      aria-labelledby="hr-proactive-alerts-radar-heading"
      className="rounded-2xl border border-border/80 bg-card p-3.5 shadow-2xs"
    >
      {/* Compact Executive Header */}
      <div className={`${isExpanded ? "mb-3" : ""} flex flex-wrap items-center justify-between gap-2`}>
        <div className="flex items-center gap-2">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              radar.criticalCount > 0
                ? "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                : radar.hasAlerts
                  ? "bg-amber-500/12 text-amber-600 dark:text-amber-400"
                  : "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {radar.hasAlerts ? (
              <Radar className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2
                id="hr-proactive-alerts-radar-heading"
                className="text-sm font-bold text-foreground"
              >
                رادار التنبيهات الاستباقية
              </h2>
              {radar.hasAlerts ? (
                <Badge
                  variant="outline"
                  className={`h-5 rounded-full px-2 text-[10px] font-bold tabular-nums ${
                    radar.criticalCount > 0
                      ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
                      : "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300"
                  }`}
                >
                  <AlertTriangle className="me-1 h-3 w-3" aria-hidden="true" />
                  {radar.totalAlerts} تنبيه نشط
                  {radar.criticalCount > 0 ? ` • ${radar.criticalCount} حرج` : ""}
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="h-5 rounded-full border-emerald-300 bg-emerald-50 px-2 text-[10px] font-bold text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                >
                  <CheckCircle2 className="me-1 h-3 w-3" aria-hidden="true" />
                  جميع المؤشرات الاستباقية سليمة ✓
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              رصد فوري لامتثال الهويات والعقود وفترة التجربة وإيقافات المسير
            </p>
          </div>
        </div>

        {/* 1-Click Executive Quick Navigation + Collapse Toggle */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              void navigate({
                to: "/documents" as never,
                search: { tab: "radar" } as never,
              })
            }
            className="h-7 gap-1 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer"
          >
            <Radar className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            رادار الانتهاء
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleNavigate("/data-update")}
            className="h-7 gap-1 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer"
          >
            <Database className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            تحديث البيانات
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="hr-proactive-alerts-toggle"
            aria-expanded={isExpanded}
            onClick={() => setManualExpanded(!isExpanded)}
            className="h-7 gap-1 rounded-lg px-2.5 text-[11px] font-bold text-muted-foreground hover:text-foreground cursor-pointer"
          >
            {isExpanded ? (
              <>
                طيّ التفاصيل
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            ) : (
              <>
                عرض المؤشرات (4)
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </Button>
        </div>
      </div>

      {/* 4-Card Radar Grid (auto-collapsed to sleek bar when all clear) */}
      {isExpanded && (
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {radar.categories.map((category) => {
          const visual = CATEGORY_VISUALS[category.id];
          const Icon = visual.icon;
          const isCritical = category.severity === "critical";
          const hasItems = category.count > 0;
          const previewItems = category.items.slice(0, 3);
          const remainingCount = Math.max(0, category.count - previewItems.length);

          const cardBorderClass = !hasItems
            ? "border-border/70 bg-muted/20 hover:border-emerald-300/70"
            : isCritical
              ? `${visual.cardBorderCritical} bg-card`
              : `${visual.cardBorderActive} bg-card`;

          const iconContainerClass = !hasItems
            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            : isCritical
              ? visual.iconBgCritical
              : visual.iconBgActive;

          const countClass = !hasItems
            ? "text-emerald-700 dark:text-emerald-400"
            : isCritical
              ? visual.countTextCritical
              : visual.countTextActive;

          return (
            <div
              key={category.id}
              className={`flex flex-col justify-between rounded-xl border p-3 transition-colors ${cardBorderClass}`}
            >
              <div>
                {/* Card Top Row */}
                <div className="flex items-start justify-between gap-2">
                  <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconContainerClass}`}>
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                  {renderSeverityBadge(category)}
                </div>

                {/* Title & Live Count */}
                <div className="mt-2">
                  <p className="line-clamp-1 text-xs font-bold text-foreground" title={category.titleAr}>
                    {category.titleAr}
                  </p>
                  <div className="mt-1 flex items-baseline justify-between gap-1.5">
                    <span className={`text-2xl font-black leading-none tabular-nums ${countClass}`}>
                      {category.count}
                    </span>
                    <span className="truncate text-[10px] text-muted-foreground">
                      {category.windowLabelAr}
                    </span>
                  </div>
                </div>

                {/* Top 3 Actionable Preview Items */}
                {hasItems ? (
                  <ul className="mt-2.5 space-y-1 border-t border-border/60 pt-2">
                    {previewItems.map((item) => (
                      <li
                        key={`${category.id}-${item.employeeId}`}
                        className="flex items-center justify-between gap-1.5 text-[11px]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-foreground" title={item.employeeName}>
                            {item.employeeName}
                          </p>
                          <p className="truncate font-mono text-[9.5px] text-muted-foreground">
                            {item.employeeNo}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold ${
                            item.severity === "critical"
                              ? visual.pillCriticalClass
                              : visual.pillClass
                          }`}
                          title={item.detailLabelAr}
                        >
                          <span className="inline-block max-w-[92px] truncate align-bottom">
                            {item.detailLabelAr}
                          </span>
                        </span>
                      </li>
                    ))}
                    {remainingCount > 0 && (
                      <li className="pt-0.5 text-[10px] font-semibold text-muted-foreground">
                        +{remainingCount} حالات إضافية
                      </li>
                    )}
                  </ul>
                ) : (
                  <div className="mt-2.5 flex items-center gap-1.5 border-t border-border/50 pt-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">لا توجد تنبيهات مستحقة</span>
                  </div>
                )}
              </div>

              {/* 1-Click Card Navigation CTA */}
              <div className="mt-2.5 pt-1.5">
                <button
                  type="button"
                  onClick={() => handleNavigate(category.targetRoute)}
                  className="flex w-full items-center justify-between rounded-lg border border-border/70 bg-muted/40 px-2 py-1 text-[11px] font-bold text-foreground transition-colors hover:bg-muted cursor-pointer"
                >
                  <span className="truncate">{category.actionLabelAr}</span>
                  <ArrowUpLeft className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      )}
    </section>
  );
};

export default HrProactiveAlertsRadar;
