import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  Copy,
  GitCompareArrows,
  LogOut,
  Timer,
  UserX,
  Wallet,
} from "lucide-react";
import {
  evaluateAttendanceLeavePayrollSync,
  type AttendancePayrollSyncAnomalyType,
  type BridgeAttendanceRecord,
  type BridgeEmployee,
  type BridgeLeaveRequest,
} from "../../lib/domains/attendance/attendance-leave-payroll-bridge";
import { cn } from "../../lib/utils";
import { useApp } from "../../lib/context/AppContext";
import { canAccessModule } from "../../lib/auth/permissions";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

export interface AttendancePayrollSyncCardProps {
  periodMonth: string;
  employees: BridgeEmployee[];
  attendanceRecords: BridgeAttendanceRecord[];
  leaveRequests: BridgeLeaveRequest[];
  daysBasis?: number;
  currencyLabel?: string;
  className?: string;
}

const ANOMALY_TYPE_META: Record<
  AttendancePayrollSyncAnomalyType,
  {
    labelAr: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  duplicate_punch: {
    labelAr: "بصمة مكررة",
    badgeClass:
      "bg-rose-500/10 text-rose-700 border-rose-300 dark:text-rose-300 dark:border-rose-700",
    icon: Copy,
  },
  missing_checkout: {
    labelAr: "انصراف مفقود",
    badgeClass:
      "bg-rose-500/10 text-rose-700 border-rose-300 dark:text-rose-300 dark:border-rose-700",
    icon: LogOut,
  },
  leave_attendance_overlap: {
    labelAr: "تعارض إجازة",
    badgeClass:
      "bg-rose-500/10 text-rose-700 border-rose-300 dark:text-rose-300 dark:border-rose-700",
    icon: CalendarDays,
  },
  unapproved_overtime: {
    labelAr: "إضافي غير معتمد",
    badgeClass:
      "bg-amber-500/10 text-amber-700 border-amber-300 dark:text-amber-300 dark:border-amber-700",
    icon: Timer,
  },
};

function formatCurrency(value: number, currencyLabel: string): string {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
  return `${formatted} ${currencyLabel}`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export const AttendancePayrollSyncCard: React.FC<AttendancePayrollSyncCardProps> = ({
  periodMonth,
  employees,
  attendanceRecords,
  leaveRequests,
  daysBasis = 30,
  currencyLabel = "ر.س",
  className,
}) => {
  const navigate = useNavigate();
  const { currentRole } = useApp();
  const canOpenPayroll = canAccessModule(currentRole, "payroll");

  const report = React.useMemo(
    () =>
      evaluateAttendanceLeavePayrollSync({
        periodMonth,
        employees,
        attendanceRecords,
        leaveRequests,
        daysBasis,
      }),
    [periodMonth, employees, attendanceRecords, leaveRequests, daysBasis],
  );

  const hasAnomalies = report.anomalies.length > 0;
  const isCleanReady = report.isReadyForPayroll && !hasAnomalies;
  const topAnomalies = report.anomalies.slice(0, 5);
  const remainingAnomaliesCount = Math.max(0, report.anomalies.length - topAnomalies.length);

  const statusBadgeClass = isCleanReady
    ? "bg-emerald-500/15 text-emerald-700 border-emerald-300 dark:text-emerald-300 dark:border-emerald-700"
    : report.isReadyForPayroll
      ? "bg-amber-500/15 text-amber-800 border-amber-300 dark:text-amber-300 dark:border-amber-700"
      : "bg-rose-500/15 text-rose-700 border-rose-300 dark:text-rose-300 dark:border-rose-700";

  const metrics: Array<{
    key: string;
    label: string;
    value: string;
    hint?: string;
    icon: React.ComponentType<{ className?: string }>;
    toneClass: string;
  }> = [
    {
      key: "absent-days",
      label: "أيام غياب",
      value: formatNumber(report.totalAbsentDays),
      hint: "يوم",
      icon: UserX,
      toneClass:
        report.totalAbsentDays > 0
          ? "text-rose-700 dark:text-rose-300"
          : "text-foreground",
    },
    {
      key: "late-minutes",
      label: "دقائق تأخير",
      value: formatNumber(report.totalLateMinutes),
      hint: "دقيقة",
      icon: Clock,
      toneClass:
        report.totalLateMinutes > 0
          ? "text-amber-700 dark:text-amber-300"
          : "text-foreground",
    },
    {
      key: "approved-overtime",
      label: "إضافي معتمد (س)",
      value: formatNumber(report.totalApprovedOvertimeHours),
      hint: "ساعة",
      icon: Timer,
      toneClass:
        report.totalApprovedOvertimeHours > 0
          ? "text-emerald-700 dark:text-emerald-300"
          : "text-foreground",
    },
    {
      key: "unpaid-leave",
      label: "إجازات غير مدفوعة",
      value: formatNumber(report.totalUnpaidLeaveDays),
      hint: "يوم",
      icon: CalendarDays,
      toneClass:
        report.totalUnpaidLeaveDays > 0
          ? "text-amber-700 dark:text-amber-300"
          : "text-foreground",
    },
    {
      key: "unpaid-leave-deduction",
      label: "تقدير خصم الإجازات غير المدفوعة",
      value: formatCurrency(report.totalEstimatedUnpaidLeaveDeduction, currencyLabel),
      icon: Wallet,
      toneClass:
        report.totalEstimatedUnpaidLeaveDeduction > 0
          ? "text-rose-700 dark:text-rose-300"
          : "text-foreground",
    },
  ];

  if (currentRole === "employee") {
    return null;
  }

  return (
    <section
      dir="rtl"
      data-testid="attendance-payroll-sync-card"
      aria-label="ملخص ربط الحضور والإجازات بالرواتب"
      className={cn(
        "rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4",
        className,
      )}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-border/60 pb-3.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={cn(
              "h-9 w-9 rounded-2xl flex items-center justify-center shrink-0",
              isCleanReady
                ? "bg-emerald-500/15 text-emerald-600"
                : report.isReadyForPayroll
                  ? "bg-amber-500/15 text-amber-600"
                  : "bg-rose-500/15 text-rose-600",
            )}
          >
            <GitCompareArrows className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-black text-foreground">
                مزامنة الحضور ← الإجازات والرواتب
              </h2>
              {report.periodMonth && (
                <Badge
                  variant="outline"
                  className="rounded-full text-[10px] font-bold font-mono border-primary/30 text-primary bg-primary/5 px-2.5 py-0.5"
                >
                  {report.periodMonth}
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground font-medium mt-0.5">
              فحص فوري لتداخل الإجازات والبصمات والعمل الإضافي وتقدير خصومات الغياب والإجازة غير المدفوعة
            </p>
          </div>
        </div>

        <Badge
          variant="outline"
          data-testid="attendance-sync-status-badge"
          className={cn(
            "rounded-full text-[11px] font-bold px-3 py-1 self-start sm:self-center gap-1.5 shrink-0",
            statusBadgeClass,
          )}
        >
          {isCleanReady ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>جاهز للترحيل للرواتب ✓</span>
            </>
          ) : (
            <>
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{report.anomalies.length} ملاحظات تتطلب مراجعة</span>
            </>
          )}
        </Badge>
      </div>

      {/* 5 Compact Metric Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {metrics.map((metric) => {
          const MetricIcon = metric.icon;
          return (
            <div
              key={metric.key}
              className="rounded-2xl border border-border/70 bg-muted/20 p-3 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground leading-snug">
                  {metric.label}
                </span>
                <MetricIcon className="h-3.5 w-3.5 text-muted-foreground/80 shrink-0" />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className={cn("text-base font-black font-mono tabular-nums", metric.toneClass)}>
                  {metric.value}
                </span>
                {metric.hint && (
                  <span className="text-[10px] font-semibold text-muted-foreground">
                    {metric.hint}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Top 5 Anomalies Preview */}
      {hasAnomalies && (
        <div
          data-testid="attendance-sync-anomalies-list"
          className="rounded-2xl border border-border/70 bg-muted/15 p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-black text-foreground">
              <AlertTriangle
                className={cn(
                  "h-3.5 w-3.5",
                  report.isReadyForPayroll ? "text-amber-600" : "text-rose-600",
                )}
              />
              <span>أبرز الملاحظات المكتشفة</span>
            </div>
            <span className="text-[10px] font-bold text-muted-foreground">
              عرض {topAnomalies.length} من {report.anomalies.length}
            </span>
          </div>

          <ul className="divide-y divide-border/50">
            {topAnomalies.map((anomaly, index) => {
              const meta = ANOMALY_TYPE_META[anomaly.type];
              const AnomalyIcon = meta.icon;
              return (
                <li
                  key={`${anomaly.employeeId}-${anomaly.workDate}-${anomaly.type}-${index}`}
                  className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <Badge
                      variant="outline"
                      className={cn(
                        "rounded-full text-[10px] font-bold px-2 py-0.5 gap-1 shrink-0 mt-0.5 sm:mt-0",
                        meta.badgeClass,
                      )}
                    >
                      <AnomalyIcon className="h-3 w-3" />
                      <span>{meta.labelAr}</span>
                    </Badge>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-foreground truncate">
                        {anomaly.employeeName}
                        {anomaly.employeeNo && (
                          <span className="mr-1.5 text-[10px] font-mono font-semibold text-muted-foreground">
                            ({anomaly.employeeNo})
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-snug">
                        {anomaly.messageAr}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono font-semibold text-muted-foreground shrink-0 self-end sm:self-center">
                    {anomaly.workDate}
                  </span>
                </li>
              );
            })}
          </ul>

          {remainingAnomaliesCount > 0 && (
            <p className="text-[11px] font-semibold text-muted-foreground pt-1 border-t border-border/50">
              و {remainingAnomaliesCount} ملاحظات أخرى تتطلب المراجعة قبل إغلاق الفترة.
            </p>
          )}
        </div>
      )}

      {/* Footer Context + 1-Click Cross-Module Navigation */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground font-medium">
          <span>
            إجمالي السجلات:{" "}
            <strong className="font-mono text-foreground">{formatNumber(report.totalRecords)}</strong>
          </span>
          <span>
            إجازات مدفوعة:{" "}
            <strong className="font-mono text-foreground">
              {formatNumber(report.totalPaidLeaveDays)} يوم
            </strong>
          </span>
          {report.totalUnapprovedOvertimeHours > 0 && (
            <span>
              إضافي بانتظار الاعتماد:{" "}
              <strong className="font-mono text-amber-700 dark:text-amber-300">
                {formatNumber(report.totalUnapprovedOvertimeHours)} س
              </strong>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 justify-end">
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="attendance-sync-go-leaves-btn"
            onClick={() => navigate({ to: "/leaves" })}
            className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer border-border/80 bg-card hover:bg-secondary text-foreground"
          >
            <CalendarDays className="h-3.5 w-3.5 text-primary" />
            <span>مراجعة الإجازات</span>
          </Button>
          {canOpenPayroll && (
            <Button
              type="button"
              size="sm"
              data-testid="attendance-sync-go-payroll-btn"
              onClick={() => navigate({ to: "/payroll" })}
              className={cn(
                "rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer shadow-xs",
                report.isReadyForPayroll
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-primary hover:bg-primary/90 text-primary-foreground",
              )}
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>الانتقال للرواتب</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </section>
  );
};
