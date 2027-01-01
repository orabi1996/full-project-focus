import React from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowUpLeft,
  Banknote,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useApp } from "@/lib/context/AppContext";
import { canAccessModule, canManageModule } from "@/lib/auth/permissions";
import type {
  LeaveBalanceReconciliationReport,
  LeaveReconciliationIssue,
} from "@/lib/domains/leaves/leave-balance-reconciliation";

export interface LeaveBalanceSyncPanelProps {
  report: LeaveBalanceReconciliationReport;
  className?: string;
}

const MAX_PREVIEW_ISSUES = 5;

const ISSUE_META: Record<
  LeaveReconciliationIssue["kind"],
  { labelAr: string; badgeClass: string; rowClass: string }
> = {
  negative_balance: {
    labelAr: "رصيد سالب",
    badgeClass:
      "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    rowClass: "border-rose-500/20 bg-rose-500/[0.04]",
  },
  usage_mismatch: {
    labelAr: "فارق تسوية",
    badgeClass:
      "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    rowClass: "border-amber-500/20 bg-amber-500/[0.04]",
  },
  pending_request_overflow: {
    labelAr: "تجاوز معلق",
    badgeClass:
      "border-orange-500/30 bg-orange-500/10 text-orange-800 dark:text-orange-300",
    rowClass: "border-orange-500/20 bg-orange-500/[0.04]",
  },
  unpaid_leave_payroll_impact: {
    labelAr: "أثر رواتب",
    badgeClass:
      "border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300",
    rowClass: "border-sky-500/20 bg-sky-500/[0.04]",
  },
};

function formatDays(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  return String(rounded === 0 ? 0 : rounded);
}

function formatIssueDelta(issue: LeaveReconciliationIssue): string {
  if (issue.kind === "unpaid_leave_payroll_impact") {
    return `${formatDays(issue.deltaDays)} ي للخصم`;
  }
  if (issue.kind === "negative_balance") {
    return `${formatDays(issue.remainingDays)} ي`;
  }
  if (issue.kind === "pending_request_overflow") {
    return `عجز ${formatDays(issue.deltaDays)} ي`;
  }
  const sign = issue.deltaDays > 0 ? "+" : "";
  return `${sign}${formatDays(issue.deltaDays)} ي`;
}

export const LeaveBalanceSyncPanel: React.FC<LeaveBalanceSyncPanelProps> = ({
  report,
  className,
}) => {
  const { currentRole } = useApp();
  const canOpenPayroll = canAccessModule(currentRole, "payroll");
  const previewIssues = report.issues.slice(0, MAX_PREVIEW_ISSUES);
  const remainingIssuesCount = Math.max(0, report.issues.length - previewIssues.length);
  const balanceAlertsTotal = report.negativeBalancesCount + report.mismatchCount;
  const isClean = report.isReconciled && report.issues.length === 0;

  if (
    currentRole === "employee" ||
    (!canManageModule(currentRole, "leaves") && !canOpenPayroll && currentRole !== "auditor")
  ) {
    return null;
  }

  return (
    <section
      dir="rtl"
      aria-label="لوحة تسوية ومزامنة أرصدة الإجازات"
      className={cn(
        "rounded-2xl border border-border/80 bg-card p-4 sm:p-5 text-card-foreground shadow-xs space-y-4",
        className,
      )}
    >
      {/* Header row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={cn(
              "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
              isClean
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
            )}
          >
            {isClean ? (
              <ShieldCheck className="h-4.5 w-4.5" />
            ) : (
              <AlertTriangle className="h-4.5 w-4.5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-black tracking-tight text-foreground">
              المزامنة والتسوية التلقائية لأرصدة الإجازات ({report.year})
            </h3>
            <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">
              فحص {report.totalBalancesChecked} رصيد مقابل الطلبات المعتمدة والمعلقة وتأثير مسير الرواتب
            </p>
          </div>
        </div>

        <Badge
          variant="outline"
          className={cn(
            "shrink-0 self-start sm:self-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold whitespace-nowrap",
            isClean
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300",
          )}
        >
          {isClean ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>الأرصدة متطابقة مع الطلبات والرواتب ✓</span>
            </>
          ) : (
            <>
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{`${report.issues.length} تنبيهات تسوية`}</span>
            </>
          )}
        </Badge>
      </div>

      {/* 4 compact KPI tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-border/70 bg-muted/30 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-muted-foreground">
            <span>أيام إجازة مدفوعة معتمدة</span>
            <CalendarCheck2 className="h-3.5 w-3.5 shrink-0 text-primary" />
          </div>
          <p className="mt-1 text-lg font-black text-foreground tabular-nums font-mono leading-none">
            {formatDays(report.totalApprovedPaidDays)}
          </p>
        </div>

        <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.04] px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-sky-800 dark:text-sky-300">
            <span>أيام إجازة غير مدفوعة للرواتب</span>
            <Banknote className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-black text-sky-900 dark:text-sky-200 tabular-nums font-mono leading-none">
              {formatDays(report.totalApprovedUnpaidDays)}
            </span>
            <span className="text-[10px] font-semibold text-sky-700/80 dark:text-sky-300/80 tabular-nums">
              {report.unpaidLeaveRequestsCount} طلب
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.04] px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            <span>أيام بانتظار الاعتماد</span>
            <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-1 text-lg font-black text-amber-900 dark:text-amber-200 tabular-nums font-mono leading-none">
            {formatDays(report.totalPendingDays)}
          </p>
        </div>

        <div
          className={cn(
            "rounded-xl border px-3.5 py-2.5",
            balanceAlertsTotal > 0
              ? "border-rose-500/25 bg-rose-500/[0.05]"
              : "border-emerald-500/20 bg-emerald-500/[0.04]",
          )}
        >
          <div
            className={cn(
              "flex items-center justify-between gap-2 text-[11px] font-semibold",
              balanceAlertsTotal > 0
                ? "text-rose-800 dark:text-rose-300"
                : "text-emerald-800 dark:text-emerald-300",
            )}
          >
            <span>أرصدة سالبة / فروقات</span>
            <Scale
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                balanceAlertsTotal > 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-emerald-600 dark:text-emerald-400",
              )}
            />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={cn(
                "text-lg font-black tabular-nums font-mono leading-none",
                balanceAlertsTotal > 0
                  ? "text-rose-900 dark:text-rose-200"
                  : "text-emerald-900 dark:text-emerald-200",
              )}
            >
              {balanceAlertsTotal}
            </span>
            <span className="text-[10px] font-semibold text-muted-foreground tabular-nums">
              {report.negativeBalancesCount} سالب · {report.mismatchCount} فارق
            </span>
          </div>
        </div>
      </div>

      {/* Preview list of up to 5 issues */}
      {isClean ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            لا توجد فروقات استخدام أو أرصدة سالبة أو إجازات غير مدفوعة معلّقة للخصم في سنة{" "}
            {report.year}.
          </span>
        </div>
      ) : (
        <div className="space-y-1.5">
          {previewIssues.map((issue, index) => {
            const meta = ISSUE_META[issue.kind];
            return (
              <div
                key={`${issue.employeeId}-${issue.kind}-${issue.leaveTypeName}-${index}`}
                className={cn(
                  "flex flex-col gap-1.5 rounded-xl border px-3 py-2 sm:flex-row sm:items-center sm:justify-between",
                  meta.rowClass,
                )}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className={cn(
                        "rounded-full px-2 py-0 text-[10px] font-bold leading-4",
                        meta.badgeClass,
                      )}
                    >
                      {meta.labelAr}
                    </Badge>
                    <span className="text-xs font-bold text-foreground truncate">
                      {issue.employeeName}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      · {issue.leaveTypeName}
                    </span>
                  </div>
                  <p className="text-[11px] font-medium text-muted-foreground leading-relaxed">
                    {issue.messageAr}
                  </p>
                </div>

                <span className="shrink-0 self-start sm:self-center rounded-lg border border-border/70 bg-background/80 px-2 py-0.5 text-[11px] font-bold text-foreground tabular-nums font-mono whitespace-nowrap">
                  {formatIssueDelta(issue)}
                </span>
              </div>
            );
          })}

          {remainingIssuesCount > 0 && (
            <p className="px-1 pt-0.5 text-[11px] font-medium text-muted-foreground">
              يتم عرض أول {MAX_PREVIEW_ISSUES} تنبيهات من أصل {report.issues.length} تنبيه تسوية (متبقٍ{" "}
              {remainingIssuesCount}).
            </p>
          )}
        </div>
      )}

      {/* 1-click navigation links */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
        <Link
          to="/attendance"
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>مراجعة الحضور والتداخلات</span>
          <ArrowUpLeft className="h-3.5 w-3.5 text-muted-foreground" />
        </Link>

        {canOpenPayroll && (
          <Link
            to="/payroll"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              report.unpaidLeaveRequestsCount > 0
                ? "border-sky-500/35 bg-sky-500/10 text-sky-800 hover:bg-sky-500/20 dark:text-sky-200"
                : "border-border bg-background text-foreground hover:bg-muted",
            )}
          >
            <span>خصم الإجازات غير المدفوعة</span>
            {report.unpaidLeaveRequestsCount > 0 && (
              <span className="rounded-full bg-sky-600/15 px-1.5 py-0 text-[10px] font-black tabular-nums font-mono">
                {formatDays(report.totalApprovedUnpaidDays)}
              </span>
            )}
            <ArrowUpLeft className="h-3.5 w-3.5 opacity-80" />
          </Link>
        )}
      </div>
    </section>
  );
};

export default LeaveBalanceSyncPanel;
