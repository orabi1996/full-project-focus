import React, { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpLeft,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  MinusCircle,
  PauseCircle,
  PlusCircle,
  Users,
} from "lucide-react";
import type {
  EmployeePayrollAdjustmentSummary,
  HeldPayrollEmployeeSummary,
} from "../../lib/domains/payroll/payroll-hold-and-adjustments";
import { cn } from "../../lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

export interface PayrollHoldSummaryBannerProps {
  /** Employees excluded from payroll due to an active payrollHold flag. */
  heldEmployees: HeldPayrollEmployeeSummary[];
  /** Total Excel-uploaded earnings matched to the active payroll period. */
  totalExcelEarnings: number;
  /** Total Excel-uploaded deductions matched to the active payroll period. */
  totalExcelDeductions: number;
  /** Optional per-employee breakdown of matched Excel adjustments. */
  adjustmentSummaries?: EmployeePayrollAdjustmentSummary[];
  /** Optional active payroll period (YYYY-MM) for contextual display. */
  periodMonth?: string;
  /** Optional localized currency suffix (defaults to "ر.س"). */
  currencyLabel?: string;
  /** Optional custom handler for navigating to `/employees`. */
  onNavigateEmployees?: () => void;
  /** Optional custom handler for navigating to `/data-update`. */
  onNavigateDataUpdate?: () => void;
  className?: string;
}

function formatAmount(value: number): string {
  const safe = Number.isFinite(value) ? Math.abs(value) : 0;
  return safe.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export const PayrollHoldSummaryBanner: React.FC<PayrollHoldSummaryBannerProps> = ({
  heldEmployees,
  totalExcelEarnings,
  totalExcelDeductions,
  adjustmentSummaries,
  periodMonth,
  currencyLabel = "ر.س",
  onNavigateEmployees,
  onNavigateDataUpdate,
  className,
}) => {
  const [isHeldExpanded, setIsHeldExpanded] = useState(false);
  const heldListId = useId();

  const safeEarnings = Number.isFinite(totalExcelEarnings) ? Math.max(0, totalExcelEarnings) : 0;
  const safeDeductions = Number.isFinite(totalExcelDeductions)
    ? Math.max(0, totalExcelDeductions)
    : 0;
  const hasHeld = heldEmployees.length > 0;
  const hasExcelAdjustments = safeEarnings > 0 || safeDeductions > 0;

  if (!hasHeld && !hasExcelAdjustments) {
    return null;
  }

  const affectedEmployeesCount = adjustmentSummaries?.length ?? 0;

  return (
    <section
      dir="rtl"
      role="region"
      aria-label="ملخص الموقوفين وتعديلات إكسيل الشهرية للمسير"
      data-testid="payroll-hold-summary-banner"
      className={cn(
        "rounded-2xl border bg-card/95 px-4 py-3 shadow-xs transition-colors",
        hasHeld
          ? "border-rose-500/30 bg-gradient-to-l from-rose-500/[0.04] via-card to-card"
          : "border-border/80",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Status & Financial Summary Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {hasHeld && (
            <button
              type="button"
              aria-expanded={isHeldExpanded}
              aria-controls={heldListId}
              data-testid="payroll-held-employees-toggle"
              onClick={() => setIsHeldExpanded((prev) => !prev)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors cursor-pointer",
                "border-rose-500/35 bg-rose-500/10 text-rose-700 hover:bg-rose-500/15",
                "dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/20",
              )}
            >
              <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>موقوفون من المسير ({heldEmployees.length})</span>
              {isHeldExpanded ? (
                <ChevronUp className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
              )}
            </button>
          )}

          {safeEarnings > 0 && (
            <Badge
              variant="outline"
              data-testid="payroll-excel-earnings-pill"
              className="gap-1.5 rounded-full border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-300"
            >
              <PlusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                استحقاقات الشهر (+{formatAmount(safeEarnings)} {currencyLabel})
              </span>
            </Badge>
          )}

          {safeDeductions > 0 && (
            <Badge
              variant="outline"
              data-testid="payroll-excel-deductions-pill"
              className="gap-1.5 rounded-full border-amber-500/35 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-700 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-300"
            >
              <MinusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                استقطاعات الشهر (-{formatAmount(safeDeductions)} {currencyLabel})
              </span>
            </Badge>
          )}

          {periodMonth && (
            <Badge
              variant="secondary"
              className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground tabular-nums"
            >
              فترة {periodMonth}
            </Badge>
          )}

          {affectedEmployeesCount > 0 && (
            <span className="text-[11px] font-medium text-muted-foreground">
              ({affectedEmployeesCount} موظف بتعديلات إكسيل)
            </span>
          )}
        </div>

        {/* 1-Click Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {hasHeld &&
            (onNavigateEmployees ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onNavigateEmployees}
                data-testid="payroll-jump-employees-btn"
                className="h-8 rounded-full border-rose-500/30 bg-rose-500/5 px-3 text-xs font-bold text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>سجل الموظفين</span>
                <ArrowUpLeft className="h-3 w-3 opacity-75" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                asChild
                variant="outline"
                size="sm"
                data-testid="payroll-jump-employees-btn"
                className="h-8 rounded-full border-rose-500/30 bg-rose-500/5 px-3 text-xs font-bold text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
              >
                <Link to="/employees">
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>سجل الموظفين</span>
                  <ArrowUpLeft className="h-3 w-3 opacity-75" aria-hidden="true" />
                </Link>
              </Button>
            ))}

          {hasExcelAdjustments &&
            (onNavigateDataUpdate ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onNavigateDataUpdate}
                data-testid="payroll-jump-data-update-btn"
                className="h-8 rounded-full border-border/80 bg-background px-3 text-xs font-bold text-foreground hover:border-primary/40 hover:bg-primary/5"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>تحديث بيانات Excel</span>
                <ArrowUpLeft className="h-3 w-3 opacity-75" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                asChild
                variant="outline"
                size="sm"
                data-testid="payroll-jump-data-update-btn"
                className="h-8 rounded-full border-border/80 bg-background px-3 text-xs font-bold text-foreground hover:border-primary/40 hover:bg-primary/5"
              >
                <Link to="/data-update">
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>تحديث بيانات Excel</span>
                  <ArrowUpLeft className="h-3 w-3 opacity-75" aria-hidden="true" />
                </Link>
              </Button>
            ))}
        </div>
      </div>

      {/* Collapsible Excluded Employees List */}
      {hasHeld && isHeldExpanded && (
        <div
          id={heldListId}
          data-testid="payroll-held-employees-list"
          className="mt-3 border-t border-rose-500/20 pt-3"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-rose-700 dark:text-rose-300">
              الموظفون المستبعدون تلقائياً من مسير الرواتب الحالي ({heldEmployees.length})
            </p>
            <span className="text-[11px] text-muted-foreground">
              لإعادة الإدراج، قم برفع الإيقاف من ملف الموظف
            </span>
          </div>

          <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {heldEmployees.map((emp) => (
              <li
                key={emp.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-rose-500/20 bg-rose-500/[0.04] px-3 py-2 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-bold text-foreground">{emp.name}</span>
                    {emp.employeeNo && (
                      <Badge
                        variant="outline"
                        className="shrink-0 rounded-md border-border/70 bg-background/80 px-1.5 py-0 text-[10px] font-semibold text-muted-foreground tabular-nums"
                      >
                        {emp.employeeNo}
                      </Badge>
                    )}
                  </div>
                  <p className="truncate text-[11px] text-rose-700/90 dark:text-rose-300/90">
                    {emp.reason ?? "إيقاف راتب إداري بدون سبب محدد"}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
