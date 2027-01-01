import React, { useMemo } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileText,
  GitCommit,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type { Employee, EmployeeLeaveBalance, RequestCategory, ServiceRequest } from "../../types";
import type {
  EmployeeAssignmentHistory,
  EmployeeMovement,
  MovementStatus,
  MovementType,
} from "../../lib/domains/movements";
import { isSaudiNationality } from "../../lib/domains/employees/completion";
import {
  computeEmployeeCompensationBreakdown,
  type EmployeeCompensationBreakdown,
} from "../../lib/domains/employee-profile-health";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

// ============================================================================
// Types — Structurally aligned 100% with EmployeeProfileHealthReport
// ============================================================================

export type OverviewJumpTabKey =
  | "overview"
  | "identity"
  | "job"
  | "compensation"
  | "education"
  | "assets"
  | "documents"
  | "activity";

export type OverviewTargetTabKey = Exclude<OverviewJumpTabKey, "overview">;

export type ProfileHealthSeverity = "critical" | "warning" | "ok";

export interface ProfileHealthMissingField {
  key: string;
  labelAr: string;
  targetTab: OverviewTargetTabKey;
}

export interface ProfileHealthAlert {
  id: string;
  titleAr: string;
  detailAr: string;
  severity: ProfileHealthSeverity;
  targetTab: OverviewTargetTabKey;
  daysRemaining?: number | null;
}

export interface EmployeeProfileHealthSummary {
  score: number;
  completedChecks: number;
  totalChecks: number;
  missingFields: ProfileHealthMissingField[];
  alerts: ProfileHealthAlert[];
  criticalAlertsCount: number;
  warningAlertsCount: number;
  tenureLabelAr: string;
}

export type { EmployeeCompensationBreakdown };

export interface EmployeeProfileOverviewPanelProps {
  employee: Employee;
  health: EmployeeProfileHealthSummary;
  empMovements?: EmployeeMovement[];
  empAssignments?: EmployeeAssignmentHistory[];
  recentRequests?: ServiceRequest[];
  leaveBalance?: EmployeeLeaveBalance | null;
  canViewPayroll: boolean;
  canEdit: boolean;
  onJumpToTab: (tab: OverviewTargetTabKey, startEdit?: boolean) => void;
}

// ============================================================================
// Arabic Display Maps & Formatters
// ============================================================================

const TAB_LABELS_AR: Record<OverviewTargetTabKey, string> = {
  identity: "الهوية والعنوان",
  job: "الوظيفة والعقد",
  compensation: "الأجور والتأمينات",
  education: "المؤهلات والشهادات",
  assets: "العهد والأصول",
  documents: "الخزينة الرقمية",
  activity: "الإجازات والطلبات",
};

const MOVEMENT_TYPE_AR: Record<MovementType, string> = {
  promotion: "ترقية وظيفية",
  demotion: "تخفيض درجة",
  transfer: "نقل وظيفي",
  department_change: "تغيير الإدارة",
  business_unit_change: "تغيير وحدة الأعمال",
  legal_entity_change: "نقل بين الكيانات",
  job_change: "تغيير المسمى الوظيفي",
  position_change: "تغيير المنصب",
  grade_change: "تعديل الدرجة",
  manager_change: "تغيير المدير المباشر",
  location_change: "تغيير موقع العمل",
  cost_center_change: "تغيير مركز التكلفة",
  employment_type_change: "تعديل نوع التوظيف",
  contract_change: "تعديل العقد",
  compensation_change: "تعديل الحزمة المالية",
  temporary_assignment: "تكليف مؤقت",
  secondment: "إعارة",
  acting_assignment: "تعيين بالإنابة",
  return_from_assignment: "عودة من تكليف",
  status_change: "تغيير الحالة الوظيفية",
};

const MOVEMENT_STATUS_AR: Record<MovementStatus, string> = {
  draft: "مسودة",
  submitted: "مقدمة",
  under_review: "قيد المراجعة",
  approved: "معتمدة",
  scheduled: "مجدولة",
  effective: "سارية",
  rejected: "مرفوضة",
  returned: "معادة",
  cancelled: "ملغاة",
  failed: "متعثرة",
};

const REQUEST_TYPE_AR: Record<RequestCategory, string> = {
  leave: "طلب إجازة",
  attendance_correction: "تعديل حضور",
  permission_request: "طلب استئذان / عمل عن بُعد",
  overtime: "عمل إضافي",
  expense_claim: "مطالبة مصروفات",
  loan_advance: "سلفة أو قرض",
  aid_allowance: "طلب إعانة أو بدل",
  dependents_request: "طلب مرافقين وتأشيرات",
  salary_certificate: "تعريف بالراتب",
  document_request: "طلب وثيقة رسمية",
  resignation: "استقالة",
  asset_request: "طلب عهدة",
  shift_swap: "تبديل وردية",
  general: "طلب عام",
};

function formatSar(value: number): string {
  return `${Math.round(value).toLocaleString("en-US")} ر.س`;
}

function formatDaysRemainingAr(days: number): string {
  if (days < 0) return `منتهي منذ ${Math.abs(days)} يوم`;
  if (days === 0) return "ينتهي اليوم";
  return `متبقي ${days} يوم`;
}

function getRequestStatusMeta(status: ServiceRequest["status"]): {
  labelAr: string;
  className: string;
} {
  if (status === "approved" || status === "completed") {
    return {
      labelAr: status === "completed" ? "مكتمل" : "معتمد",
      className: "bg-emerald-500/10 text-emerald-700 border-emerald-200 dark:text-emerald-300",
    };
  }
  if (status === "rejected" || status === "cancelled" || status === "withdrawn") {
    return {
      labelAr: status === "rejected" ? "مرفوض" : "ملغى",
      className: "bg-rose-500/10 text-rose-700 border-rose-200 dark:text-rose-300",
    };
  }
  return {
    labelAr: "قيد المراجعة",
    className: "bg-amber-500/10 text-amber-700 border-amber-200 dark:text-amber-300",
  };
}

function getRequestTitleAr(req: ServiceRequest): string {
  const payload = req.payload ?? {};
  const leaveName = payload.leaveTypeNameAr;
  if (typeof leaveName === "string" && leaveName.trim()) return leaveName.trim();
  const categoryName = payload.categoryNameAr;
  if (typeof categoryName === "string" && categoryName.trim()) return categoryName.trim();
  const reason = payload.reason;
  if (typeof reason === "string" && reason.trim()) return reason.trim();
  return REQUEST_TYPE_AR[req.type] ?? "طلب موظف";
}

function getSeverityStyles(severity: ProfileHealthSeverity): {
  cardClass: string;
  badgeClass: string;
  badgeLabel: string;
  icon: React.ReactNode;
} {
  if (severity === "critical") {
    return {
      cardClass:
        "border-rose-300/80 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/20",
      badgeClass:
        "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-300/70",
      badgeLabel: "حرج",
      icon: <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />,
    };
  }
  if (severity === "warning") {
    return {
      cardClass:
        "border-amber-300/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/20",
      badgeClass:
        "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-300/70",
      badgeLabel: "تنبيه",
      icon: <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />,
    };
  }
  return {
    cardClass:
      "border-emerald-300/70 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/15",
    badgeClass:
      "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-300/70",
    badgeLabel: "سليم",
    icon: <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />,
  };
}

// ============================================================================
// Component: EmployeeProfileOverviewPanel
// ============================================================================

export const EmployeeProfileOverviewPanel: React.FC<EmployeeProfileOverviewPanelProps> = ({
  employee,
  health,
  empMovements = [],
  empAssignments = [],
  recentRequests = [],
  leaveBalance = null,
  canViewPayroll,
  canEdit,
  onJumpToTab,
}) => {
  const compensation = useMemo(
    () => (canViewPayroll ? computeEmployeeCompensationBreakdown(employee) : null),
    [canViewPayroll, employee],
  );

  const isSaudi = isSaudiNationality(employee.nationality);
  const clampedScore = Math.min(100, Math.max(0, Math.round(health.score)));

  const topMovements = empMovements.slice(0, 3);
  const topAssignments = empAssignments.slice(0, 2);
  const topRequests = recentRequests.slice(0, 3);

  const scoreBarColor =
    clampedScore >= 90
      ? "bg-emerald-500"
      : clampedScore >= 65
        ? "bg-primary"
        : "bg-rose-500";

  return (
    <div
      dir="rtl"
      data-testid="employee-profile-overview-panel"
      className="grid grid-cols-1 xl:grid-cols-12 gap-5 pt-4"
    >
      {/* ====================================================================
          Card 1: رادار الامتثال وصلاحية الوثائق (7 cols)
          ==================================================================== */}
      <section
        data-testid="employee-compliance-radar"
        className="xl:col-span-7 rounded-3xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5">
            {health.criticalAlertsCount > 0 ? (
              <div className="h-9 w-9 rounded-2xl bg-rose-500/10 text-rose-600 flex items-center justify-center shrink-0">
                <ShieldAlert className="h-5 w-5" />
              </div>
            ) : (
              <div className="h-9 w-9 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="h-5 w-5" />
              </div>
            )}
            <div>
              <h3 className="font-black text-sm text-foreground">
                رادار الامتثال وصلاحية الوثائق
              </h3>
              <p className="text-[11px] text-muted-foreground font-medium">
                فحص فوري للوثائق النظامية، العقد الموحد، والالتزامات التنظيمية
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {health.tenureLabelAr && (
              <Badge
                variant="secondary"
                className="rounded-full text-[10px] font-bold px-2.5 py-0.5"
              >
                مدة الخدمة: {health.tenureLabelAr}
              </Badge>
            )}
            {health.criticalAlertsCount > 0 && (
              <Badge
                variant="outline"
                className="rounded-full text-[10px] font-bold px-2.5 py-0.5 bg-rose-500/15 text-rose-700 border-rose-300"
              >
                {health.criticalAlertsCount} حرج
              </Badge>
            )}
            {health.warningAlertsCount > 0 && (
              <Badge
                variant="outline"
                className="rounded-full text-[10px] font-bold px-2.5 py-0.5 bg-amber-500/15 text-amber-800 border-amber-300"
              >
                {health.warningAlertsCount} تنبيه
              </Badge>
            )}
            {health.criticalAlertsCount === 0 && health.warningAlertsCount === 0 && (
              <Badge
                variant="outline"
                className="rounded-full text-[10px] font-bold px-2.5 py-0.5 bg-emerald-500/15 text-emerald-700 border-emerald-300"
              >
                امتثال كامل
              </Badge>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {health.alerts.map((alert) => {
            const styles = getSeverityStyles(alert.severity);
            const isActionableIssue = alert.severity !== "ok";
            return (
              <div
                key={alert.id}
                className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition-colors ${styles.cardClass}`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {styles.icon}
                      <span className="font-bold text-xs text-foreground truncate">
                        {alert.titleAr}
                      </span>
                    </div>
                    <Badge
                      variant="outline"
                      className={`rounded-full text-[10px] font-bold px-2 py-0 shrink-0 ${styles.badgeClass}`}
                    >
                      {styles.badgeLabel}
                    </Badge>
                  </div>

                  <p className="text-[11px] text-muted-foreground leading-relaxed font-medium">
                    {alert.detailAr}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                  <span className="text-[10px] font-mono text-muted-foreground">
                    {typeof alert.daysRemaining === "number"
                      ? formatDaysRemainingAr(alert.daysRemaining)
                      : TAB_LABELS_AR[alert.targetTab]}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant={isActionableIssue ? "outline" : "ghost"}
                    onClick={() => onJumpToTab(alert.targetTab, isActionableIssue && canEdit)}
                    className={`h-7 rounded-full text-[11px] font-bold px-2.5 gap-1 ${
                      alert.severity === "critical"
                        ? "border-rose-300 bg-background/90 text-rose-700 hover:bg-rose-500/10"
                        : alert.severity === "warning"
                          ? "border-amber-300 bg-background/90 text-amber-800 hover:bg-amber-500/10"
                          : "text-emerald-700 hover:bg-emerald-500/10"
                    }`}
                  >
                    {isActionableIssue ? "معالجة الآن" : "عرض"}
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ====================================================================
          Card 2: قائمة استكمال الملف 360° (5 cols)
          ==================================================================== */}
      <section
        data-testid="employee-missing-fields-list"
        className="xl:col-span-5 rounded-3xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <ClipboardCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-black text-sm text-foreground">
                قائمة استكمال الملف 360°
              </h3>
              <p className="text-[11px] text-muted-foreground font-medium">
                {health.completedChecks} / {health.totalChecks} بنود مكتملة
              </p>
            </div>
          </div>
          <span className="font-mono font-black text-base text-foreground tabular-nums">
            {clampedScore}%
          </span>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${scoreBarColor}`}
              style={{ width: `${clampedScore}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-muted-foreground font-medium">
            <span>جاهزية السجل الوظيفي</span>
            <span className="font-mono font-bold text-foreground tabular-nums">
              {health.completedChecks} / {health.totalChecks} ({clampedScore}%)
            </span>
          </div>
        </div>

        {/* Missing Fields or 100% Complete State */}
        {health.missingFields.length === 0 ? (
          <div className="flex-1 rounded-2xl border border-emerald-300/70 bg-emerald-50/70 dark:bg-emerald-950/20 p-5 flex flex-col items-center justify-center text-center gap-2">
            <div className="h-11 w-11 rounded-full bg-emerald-500/15 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="text-xs font-black text-emerald-800 dark:text-emerald-300">
              ملف الموظف مكتمل 100% ومطابق للأنظمة
            </p>
            <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 font-medium">
              جميع الحقول الأساسية والنظامية مسجلة ومحدثة
            </p>
          </div>
        ) : (
          <div className="space-y-2 flex-1 overflow-y-auto max-h-[320px] pl-0.5">
            {health.missingFields.map((field) => (
              <div
                key={field.key}
                className="rounded-2xl border border-border/70 bg-muted/25 hover:bg-muted/45 px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <span className="text-xs font-bold text-foreground block truncate">
                    {field.labelAr}
                  </span>
                  <span className="text-[10px] font-semibold text-muted-foreground block">
                    القسم: {TAB_LABELS_AR[field.targetTab]}
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onJumpToTab(field.targetTab, canEdit)}
                  className="h-7 rounded-full text-[11px] font-bold px-3 gap-1 shrink-0 border-primary/30 text-primary hover:bg-primary/10"
                >
                  استكمال
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ====================================================================
          Card 3: ملخص الحزمة المالية والتأمينات (6 cols — ONLY if canViewPayroll)
          ==================================================================== */}
      {canViewPayroll && compensation && (
        <section
          data-testid="employee-compensation-summary"
          className="xl:col-span-6 rounded-3xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs flex flex-col gap-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-black text-sm text-foreground">
                  ملخص الحزمة المالية والتأمينات
                </h3>
                <p className="text-[11px] text-muted-foreground font-medium">
                  {isSaudi
                    ? "تأمينات سعودي: 9.75% موظف • 11.75% منشأة"
                    : "تأمينات غير سعودي: 0% موظف • 2% أخطار مهنية"}
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onJumpToTab("compensation", false)}
              className="h-8 rounded-full text-xs font-bold gap-1.5 px-3 border-primary/30 text-primary hover:bg-primary/10"
            >
              <CreditCard className="h-3.5 w-3.5" />
              إدارة الأجور والبنك
            </Button>
          </div>

          {/* Stacked Proportional Visual Bar */}
          <div className="space-y-2">
            {compensation.total > 0 ? (
              <div
                className="h-3.5 w-full rounded-full bg-muted overflow-hidden flex"
                role="img"
                aria-label="توزيع مكونات الراتب الشهري"
              >
                {compensation.basic > 0 && (
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${(compensation.basic / compensation.total) * 100}%` }}
                    title={`الأساسي: ${compensation.basicPct}%`}
                  />
                )}
                {compensation.housing > 0 && (
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${(compensation.housing / compensation.total) * 100}%` }}
                    title={`بدل السكن: ${compensation.housingPct}%`}
                  />
                )}
                {compensation.transport > 0 && (
                  <div
                    className="h-full bg-sky-500 transition-all"
                    style={{ width: `${(compensation.transport / compensation.total) * 100}%` }}
                    title={`بدل النقل: ${compensation.transportPct}%`}
                  />
                )}
                {compensation.other > 0 && (
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${(compensation.other / compensation.total) * 100}%` }}
                    title={`بدلات أخرى: ${compensation.otherPct}%`}
                  />
                )}
              </div>
            ) : (
              <div className="h-3.5 w-full rounded-full bg-muted/70 flex items-center justify-center">
                <span className="text-[10px] text-muted-foreground font-semibold">
                  لم يتم تسجيل مكونات الراتب
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                الأساسي ({compensation.basicPct}%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                بدل السكن ({compensation.housingPct}%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                بدل النقل ({compensation.transportPct}%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                بدلات أخرى ({compensation.otherPct}%)
              </span>
            </div>
          </div>

          {/* 4 Salary Component Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded-2xl border border-border/60 bg-muted/20 p-3 space-y-0.5">
              <span className="text-[10px] font-bold text-muted-foreground block">الأساسي</span>
              <span className="font-mono font-black text-foreground tabular-nums block">
                {formatSar(compensation.basic)}
              </span>
            </div>
            <div className="rounded-2xl border border-border/60 bg-muted/20 p-3 space-y-0.5">
              <span className="text-[10px] font-bold text-muted-foreground block">بدل السكن</span>
              <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums block">
                {formatSar(compensation.housing)}
              </span>
            </div>
            <div className="rounded-2xl border border-border/60 bg-muted/20 p-3 space-y-0.5">
              <span className="text-[10px] font-bold text-muted-foreground block">بدل النقل</span>
              <span className="font-mono font-black text-sky-700 dark:text-sky-400 tabular-nums block">
                {formatSar(compensation.transport)}
              </span>
            </div>
            <div className="rounded-2xl border border-border/60 bg-muted/20 p-3 space-y-0.5">
              <span className="text-[10px] font-bold text-muted-foreground block">بدلات أخرى</span>
              <span className="font-mono font-black text-amber-700 dark:text-amber-400 tabular-nums block">
                {formatSar(compensation.other)}
              </span>
            </div>
          </div>

          {/* GOSI & Net Executive Summary */}
          <div className="grid grid-cols-2 gap-2.5 text-xs pt-1">
            <div className="rounded-2xl border border-border/60 bg-muted/25 p-3 space-y-0.5">
              <span className="text-[10px] font-bold text-muted-foreground block">
                الإجمالي الشهري
              </span>
              <span className="font-mono font-black text-sm text-foreground tabular-nums block">
                {formatSar(compensation.total)}
              </span>
            </div>

            <div className="rounded-2xl border border-emerald-300/60 bg-emerald-500/5 p-3 space-y-0.5">
              <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                <Shield className="h-3 w-3 shrink-0" />
                الوعاء التأميني GOSI
              </span>
              <span className="font-mono font-black text-sm text-foreground tabular-nums block">
                {formatSar(compensation.gosiContributoryWage)}
              </span>
              <span className="text-[10px] text-muted-foreground block">
                الأساسي + السكن (بحد أقصى 45,000 ر.س)
              </span>
            </div>

            <div className="rounded-2xl border border-rose-300/60 bg-rose-500/5 p-3 space-y-0.5">
              <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 block">
                استقطاع الموظف (GOSI)
              </span>
              <span className="font-mono font-black text-sm text-rose-700 dark:text-rose-400 tabular-nums block">
                {compensation.gosiEmployeeMonthly > 0
                  ? `-${formatSar(compensation.gosiEmployeeMonthly)}`
                  : formatSar(0)}
              </span>
              <span className="text-[10px] text-muted-foreground block font-mono">
                مساهمة المنشأة: +{formatSar(compensation.gosiEmployerMonthly)}
              </span>
            </div>

            <div className="rounded-2xl border border-primary/35 bg-primary/5 p-3 space-y-0.5">
              <span className="text-[10px] font-bold text-primary block">
                صافي الراتب التقديري
              </span>
              <span className="font-mono font-black text-base text-primary tabular-nums block">
                {formatSar(compensation.estimatedNetMonthly)}
              </span>
              <span className="text-[10px] text-muted-foreground block">
                قبل الاستقطاعات الإضافية
              </span>
            </div>
          </div>
        </section>
      )}

      {/* ====================================================================
          Card 4: ملخص المسار الوظيفي والطلبات الأخيرة (6 cols, or 12 when !canViewPayroll)
          ==================================================================== */}
      <section
        data-testid="employee-career-activity-summary"
        className={`${canViewPayroll ? "xl:col-span-6" : "xl:col-span-12"} rounded-3xl border border-border/80 bg-card p-5 sm:p-6 shadow-xs flex flex-col gap-4`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-2xl bg-purple-500/10 text-purple-600 flex items-center justify-center shrink-0">
              <GitCommit className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-black text-sm text-foreground">
                ملخص المسار الوظيفي والطلبات الأخيرة
              </h3>
              <p className="text-[11px] text-muted-foreground font-medium">
                أحدث التنقلات الوظيفية، التعيينات، وحركة الطلبات والإجازات
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onJumpToTab("job", false)}
              className="h-7 rounded-full text-[11px] font-bold px-2.5 gap-1"
            >
              <Briefcase className="h-3 w-3 text-primary" />
              الوظيفة والعقد
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onJumpToTab("documents", false)}
              className="h-7 rounded-full text-[11px] font-bold px-2.5 gap-1"
            >
              <FileText className="h-3 w-3 text-emerald-600" />
              الخزينة الرقمية
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onJumpToTab("activity", false)}
              className="h-7 rounded-full text-[11px] font-bold px-2.5 gap-1"
            >
              <Clock className="h-3 w-3 text-amber-600" />
              الإجازات والطلبات
            </Button>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 ${canViewPayroll ? "gap-4" : "lg:grid-cols-2 gap-5"} flex-1`}
        >
          {/* Career Movements & Assignments Snapshot */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-purple-600" />
                التنقلات والتعيينات الأخيرة
              </h4>
              <span className="text-[10px] font-mono text-muted-foreground">
                {empMovements.length} حركة • {empAssignments.length} تعيين
              </span>
            </div>

            {topMovements.length === 0 && topAssignments.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 p-4 text-center text-xs text-muted-foreground font-medium">
                لا توجد تنقلات وظيفية أو تعيينات تاريخية مسجلة حالياً
              </div>
            ) : (
              <div className="space-y-2">
                {topMovements.map((mov) => (
                  <div
                    key={mov.id}
                    className="rounded-2xl border border-border/60 bg-muted/20 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge
                          variant="secondary"
                          className="rounded-full text-[10px] font-bold px-2 py-0"
                        >
                          {MOVEMENT_TYPE_AR[mov.movementType] ?? mov.movementType}
                        </Badge>
                        <span className="font-bold text-foreground truncate">
                          {mov.reason || mov.movementNumber}
                        </span>
                      </div>
                      <span className="text-[10px] text-muted-foreground font-mono block">
                        {mov.movementNumber} • سريان: {mov.effectiveDate}
                      </span>
                    </div>
                    <Badge
                      variant="outline"
                      className="rounded-full text-[10px] font-bold px-2 py-0.5 shrink-0"
                    >
                      {MOVEMENT_STATUS_AR[mov.status] ?? mov.status}
                    </Badge>
                  </div>
                ))}

                {topAssignments.map((assign) => (
                  <div
                    key={assign.id}
                    className={`rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs ${
                      assign.isCurrent
                        ? "border-emerald-300/70 bg-emerald-50/40 dark:bg-emerald-950/15"
                        : "border-border/60 bg-muted/20"
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <span className="font-bold text-foreground block truncate">
                        {assign.positionTitle || employee.jobTitleAr} •{" "}
                        {assign.departmentName || employee.departmentName || "—"}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-mono block">
                        {assign.effectiveFrom} ➔ {assign.effectiveTo || "مستمر"}
                      </span>
                    </div>
                    {assign.isCurrent && (
                      <Badge className="rounded-full bg-emerald-600 text-white text-[10px] font-bold shrink-0">
                        التعيين الحالي
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Requests & Leaves Snapshot */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-primary" />
                الطلبات والإجازات الأخيرة
              </h4>
              {leaveBalance && (
                <Badge
                  variant="outline"
                  className="rounded-full text-[10px] font-bold px-2.5 py-0.5 bg-emerald-500/10 text-emerald-700 border-emerald-300/70"
                >
                  رصيد الإجازات: {leaveBalance.availableBalance} يوم
                </Badge>
              )}
            </div>

            {topRequests.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 p-4 text-center text-xs text-muted-foreground font-medium">
                لا توجد طلبات أو إجازات مسجلة للموظف مؤخراً
              </div>
            ) : (
              <div className="space-y-2">
                {topRequests.map((req) => {
                  const statusMeta = getRequestStatusMeta(req.status);
                  const submittedDate = req.submittedAt ? req.submittedAt.split("T")[0] : "—";
                  return (
                    <div
                      key={req.id}
                      className="rounded-2xl border border-border/60 bg-muted/20 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <span className="font-bold text-foreground block truncate">
                          {getRequestTitleAr(req)}
                        </span>
                        <span className="text-[10px] text-muted-foreground font-mono block">
                          {req.referenceNo} • {submittedDate}
                        </span>
                      </div>
                      <Badge
                        variant="outline"
                        className={`rounded-full text-[10px] font-bold px-2.5 py-0.5 shrink-0 ${statusMeta.className}`}
                      >
                        {statusMeta.labelAr}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
