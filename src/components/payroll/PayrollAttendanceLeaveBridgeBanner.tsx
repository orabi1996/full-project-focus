import React from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowUpLeft,
  CalendarOff,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

export interface PayrollAttendanceLeaveBridgeBannerProps {
  periodMonth: string;
  totalRecords: number;
  absentDays: number;
  lateMinutes: number;
  approvedOvertimeHours: number;
  unpaidLeaveDays: number;
  estimatedUnpaidLeaveDeduction: number;
  anomaliesCount: number;
  currencyLabel?: string;
}

function sanitizeCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

function sanitizeMetric(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function formatMetric(value: number): string {
  return sanitizeMetric(value).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

interface BridgeMetricChipProps {
  label: string;
  value: string;
  testId: string;
  tone?: "default" | "positive" | "warning" | "danger";
}

const BridgeMetricChip: React.FC<BridgeMetricChipProps> = ({
  label,
  value,
  testId,
  tone = "default",
}) => {
  const valueToneClass =
    tone === "danger"
      ? "text-rose-700 dark:text-rose-300"
      : tone === "warning"
        ? "text-amber-700 dark:text-amber-300"
        : tone === "positive"
          ? "text-emerald-700 dark:text-emerald-300"
          : "text-foreground";

  return (
    <div
      data-testid={testId}
      className="inline-flex items-baseline gap-1.5 rounded-lg border border-border/60 bg-background/80 px-2 py-1 text-[11px] leading-none"
    >
      <span className="whitespace-nowrap font-medium text-muted-foreground">
        {label}
      </span>
      <span className={cn("whitespace-nowrap font-bold tabular-nums", valueToneClass)}>
        {value}
      </span>
    </div>
  );
};

export const PayrollAttendanceLeaveBridgeBanner: React.FC<
  PayrollAttendanceLeaveBridgeBannerProps
> = ({
  periodMonth,
  totalRecords,
  absentDays,
  lateMinutes,
  approvedOvertimeHours,
  unpaidLeaveDays,
  estimatedUnpaidLeaveDeduction,
  anomaliesCount,
  currencyLabel = "ر.س",
}) => {
  const navigate = useNavigate();

  const safePeriodMonth = periodMonth.trim();
  const safeTotalRecords = sanitizeCount(totalRecords);
  const safeAbsentDays = sanitizeMetric(absentDays);
  const safeLateMinutes = sanitizeMetric(lateMinutes);
  const safeOvertimeHours = sanitizeMetric(approvedOvertimeHours);
  const safeUnpaidLeaveDays = sanitizeMetric(unpaidLeaveDays);
  const safeUnpaidDeduction = sanitizeMetric(estimatedUnpaidLeaveDeduction);
  const safeAnomaliesCount = sanitizeCount(anomaliesCount);
  const hasAnomalies = safeAnomaliesCount > 0;

  return (
    <section
      dir="rtl"
      role="region"
      aria-label="حالة تزامن الحضور والبصمة والإجازات مع مسير الرواتب"
      data-testid="payroll-attendance-leave-bridge-banner"
      className={cn(
        "rounded-2xl border bg-card/95 px-3.5 py-2.5 shadow-xs transition-colors",
        hasAnomalies
          ? "border-amber-500/35 bg-gradient-to-l from-amber-500/[0.05] via-card to-card"
          : "border-emerald-500/30 bg-gradient-to-l from-emerald-500/[0.04] via-card to-card",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Status Pill & Period Context */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant="outline"
            data-testid="payroll-bridge-status-pill"
            className={cn(
              "gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap",
              hasAnomalies
                ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-300"
                : "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/40 dark:bg-emerald-500/15 dark:text-emerald-300",
            )}
          >
            {hasAnomalies ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="tabular-nums">
              {hasAnomalies
                ? `${safeAnomaliesCount.toLocaleString("en-US")} ملاحظة حضور تحتاج مراجعة`
                : "الحضور والإجازات متزامنة للترحيل ✓"}
            </span>
          </Badge>

          {safePeriodMonth && (
            <Badge
              variant="secondary"
              className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-muted-foreground tabular-nums"
            >
              فترة {safePeriodMonth}
            </Badge>
          )}

          <span className="whitespace-nowrap text-[10px] font-medium text-muted-foreground tabular-nums">
            {safeTotalRecords.toLocaleString("en-US")} سجل حضور
          </span>
        </div>

        {/* Compact Inline Metrics */}
        <div
          className="flex flex-wrap items-center gap-1.5"
          aria-label="ملخص مؤشرات الحضور والإجازات المؤثرة في الرواتب"
        >
          <BridgeMetricChip
            testId="payroll-bridge-absent-days"
            label="أيام غياب"
            value={formatMetric(safeAbsentDays)}
            tone={safeAbsentDays > 0 ? "danger" : "default"}
          />
          <BridgeMetricChip
            testId="payroll-bridge-late-minutes"
            label="تأخير (د)"
            value={formatMetric(safeLateMinutes)}
            tone={safeLateMinutes > 0 ? "warning" : "default"}
          />
          <BridgeMetricChip
            testId="payroll-bridge-overtime-hours"
            label="إضافي معتمد (س)"
            value={formatMetric(safeOvertimeHours)}
            tone={safeOvertimeHours > 0 ? "positive" : "default"}
          />
          <BridgeMetricChip
            testId="payroll-bridge-unpaid-leave-days"
            label="إجازة غير مدفوعة (يوم)"
            value={formatMetric(safeUnpaidLeaveDays)}
            tone={safeUnpaidLeaveDays > 0 ? "warning" : "default"}
          />
          <BridgeMetricChip
            testId="payroll-bridge-unpaid-deduction"
            label="تقدير خصم غير مدفوعة"
            value={`${formatMetric(safeUnpaidDeduction)} ${currencyLabel}`}
            tone={safeUnpaidDeduction > 0 ? "danger" : "default"}
          />
        </div>

        {/* 1-Click Cross-Module Navigation */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="payroll-bridge-review-attendance-btn"
            onClick={() => void navigate({ to: "/attendance" })}
            className={cn(
              "h-7 rounded-full px-2.5 text-[11px] font-bold gap-1",
              hasAnomalies
                ? "border-amber-500/40 bg-amber-500/10 text-amber-800 hover:bg-amber-500/15 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/20"
                : "border-border/80 bg-background text-foreground hover:border-primary/40 hover:bg-primary/5",
            )}
          >
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>مراجعة الحضور</span>
            <ArrowUpLeft className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="payroll-bridge-review-leaves-btn"
            onClick={() => void navigate({ to: "/leaves" })}
            className="h-7 rounded-full border-border/80 bg-background px-2.5 text-[11px] font-bold text-foreground gap-1 hover:border-primary/40 hover:bg-primary/5"
          >
            <CalendarOff className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>مراجعة الإجازات</span>
            <ArrowUpLeft className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </section>
  );
};
