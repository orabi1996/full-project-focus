import React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  FileWarning,
  Lock,
  Sparkles,
  Timer,
  Unlock,
  Wallet,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

export type AttendancePipelineTabKey =
  | "timesheet"
  | "biometric"
  | "overtime"
  | "corrections"
  | "exceptions"
  | "periods"
  | "policies";

export type AttendancePipelineStageIndex = 0 | 1 | 2 | 3 | 4;

export interface AttendancePayrollReadinessInput {
  totalRecords: number;
  pendingCorrectionsCount: number;
  pendingOvertimeCount: number;
  unresolvedExceptionsCount: number;
  hasLockedPeriod?: boolean;
}

export interface AttendancePayrollReadinessResult {
  stageIndex: AttendancePipelineStageIndex;
  totalBlockers: number;
  isReadyForPayroll: boolean;
  nextTab: AttendancePipelineTabKey | "payroll";
  nextActionLabel: string;
  summaryText: string;
}

export interface AttendanceClosePipelineBarProps {
  /** Currently active tab inside AttendanceView */
  activeTab: AttendancePipelineTabKey;
  /** Total attendance records captured for the current view/period */
  totalRecords: number;
  /** Number of pending punch correction requests awaiting review */
  pendingCorrectionsCount: number;
  /** Number of pending overtime requests awaiting approval */
  pendingOvertimeCount: number;
  /** Number of unresolved attendance exceptions / violations */
  unresolvedExceptionsCount: number;
  /** Whether the active monthly attendance period is closed/locked */
  hasLockedPeriod?: boolean;
  /** Optional display label for the active attendance period (e.g. "دورة 12 / 2026") */
  currentPeriodLabel?: string;
  /** Whether the current user has HR / attendance officer management privileges */
  canManageAttendance?: boolean;
  /** Jumps to the target attendance tab */
  onSelectTab: (tab: AttendancePipelineTabKey) => void;
  /** Navigates directly to the Payroll module (/payroll) — omitted for non-payroll roles */
  onProceedToPayroll?: () => void;
  /** Optional outer className */
  className?: string;
}

/**
 * Pure helper evaluating the 5-stage Monthly Attendance Close Pipeline readiness
 * before handoff to the Payroll engine (/payroll).
 *
 * Stages:
 * - 0: الحضور والبصمة (`timesheet`) — no attendance records captured yet
 * - 1: الاستثناءات والتصحيحات (`corrections` / `exceptions`) — pending corrections or open exceptions
 * - 2: اعتماد الإضافي (`overtime`) — pending overtime requests awaiting approval
 * - 3: إقفال الفترة (`periods`) — all items resolved, ready for monthly period lock
 * - 4: الترحيل للرواتب (`payroll`) — period locked and ready for payroll run
 */
// eslint-disable-next-line react-refresh/only-export-components
export function evaluateAttendancePayrollReadiness(
  input: AttendancePayrollReadinessInput,
): AttendancePayrollReadinessResult {
  const totalRecords = Math.max(0, Number(input.totalRecords) || 0);
  const pendingCorrections = Math.max(0, Number(input.pendingCorrectionsCount) || 0);
  const pendingOvertime = Math.max(0, Number(input.pendingOvertimeCount) || 0);
  const unresolvedExceptions = Math.max(0, Number(input.unresolvedExceptionsCount) || 0);
  const hasLockedPeriod = Boolean(input.hasLockedPeriod);

  const issueBlockers = pendingCorrections + unresolvedExceptions;
  const totalBlockers = issueBlockers + pendingOvertime;

  if (totalRecords === 0) {
    return {
      stageIndex: 0,
      totalBlockers,
      isReadyForPayroll: false,
      nextTab: "timesheet",
      nextActionLabel: "مراجعة سجل الدوام والبصمة",
      summaryText:
        "لا توجد سجلات حضور مسجلة بعد — ابدأ بتسجيل الحضور أو معالجة البصمات الشهرية قبل إقفال الفترة.",
    };
  }

  if (issueBlockers > 0) {
    const nextTab: AttendancePipelineTabKey =
      pendingCorrections > 0 ? "corrections" : "exceptions";
    const nextActionLabel =
      pendingCorrections > 0 ? "مراجعة طلبات تصحيح البصمة" : "معالجة الاستثناءات والمخالفات";

    let summaryText: string;
    if (pendingCorrections > 0 && unresolvedExceptions > 0) {
      summaryText = `يوجد ${pendingCorrections} طلب تصحيح بصمة و ${unresolvedExceptions} استثناءات مفتوحة تتطلب المعالجة قبل اعتماد الإضافي والترحيل للرواتب.`;
    } else if (pendingCorrections > 0) {
      summaryText = `يوجد ${pendingCorrections} طلب تصحيح بصمة بانتظار المراجعة والاعتماد قبل إقفال فترة الحضور.`;
    } else {
      summaryText = `يوجد ${unresolvedExceptions} استثناءات ومخالفات حضور غير معالجة تتطلب التسوية قبل إقفال الفترة.`;
    }

    return {
      stageIndex: 1,
      totalBlockers,
      isReadyForPayroll: false,
      nextTab,
      nextActionLabel,
      summaryText,
    };
  }

  if (pendingOvertime > 0) {
    return {
      stageIndex: 2,
      totalBlockers,
      isReadyForPayroll: false,
      nextTab: "overtime",
      nextActionLabel: "مراجعة واعتماد العمل الإضافي",
      summaryText: `يوجد ${pendingOvertime} طلب عمل إضافي بانتظار الاعتماد قبل إقفال الفترة وترحيل الساعات لمسيّر الرواتب.`,
    };
  }

  if (!hasLockedPeriod) {
    return {
      stageIndex: 3,
      totalBlockers: 0,
      isReadyForPayroll: false,
      nextTab: "periods",
      nextActionLabel: "إقفال فترة الحضور للشهر الحالي",
      summaryText:
        "اكتملت مراجعة السجلات والاستثناءات واعتماد الإضافي — قم بإقفال فترة الحضور للشهر الحالي لتثبيت لقطة الرواتب المعتمدة.",
    };
  }

  return {
    stageIndex: 4,
    totalBlockers: 0,
    isReadyForPayroll: true,
    nextTab: "payroll",
    nextActionLabel: "تشغيل مسيّر الرواتب الآن",
    summaryText:
      "جاهز للترحيل إلى مسيّر الرواتب — تم إقفال دورة الحضور وتثبيت السجلات والعمل الإضافي المعتمد بنجاح.",
  };
}

interface PipelineStageCardMeta {
  index: AttendancePipelineStageIndex;
  id: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  isActiveTab: boolean;
  onClick: () => void;
  statusContent: React.ReactNode;
}

export const AttendanceClosePipelineBar: React.FC<AttendanceClosePipelineBarProps> = ({
  activeTab,
  totalRecords,
  pendingCorrectionsCount,
  pendingOvertimeCount,
  unresolvedExceptionsCount,
  hasLockedPeriod = false,
  currentPeriodLabel,
  canManageAttendance = true,
  onSelectTab,
  onProceedToPayroll,
  className,
}) => {
  const safeTotalRecords = Math.max(0, Number(totalRecords) || 0);
  const safePendingCorrections = Math.max(0, Number(pendingCorrectionsCount) || 0);
  const safePendingOvertime = Math.max(0, Number(pendingOvertimeCount) || 0);
  const safeUnresolvedExceptions = Math.max(0, Number(unresolvedExceptionsCount) || 0);
  const totalIssuesCount = safePendingCorrections + safeUnresolvedExceptions;

  const readiness = evaluateAttendancePayrollReadiness({
    totalRecords: safeTotalRecords,
    pendingCorrectionsCount: safePendingCorrections,
    pendingOvertimeCount: safePendingOvertime,
    unresolvedExceptionsCount: safeUnresolvedExceptions,
    hasLockedPeriod,
  });

  const handlePrimaryAction = () => {
    if (readiness.nextTab === "payroll") {
      if (onProceedToPayroll) {
        onProceedToPayroll();
      } else {
        onSelectTab("periods");
      }
      return;
    }
    onSelectTab(readiness.nextTab);
  };

  const stages: readonly PipelineStageCardMeta[] = [
    {
      index: 0,
      id: "attendance-capture",
      title: "الحضور والبصمة",
      subtitle: "سجل الدوام والتايم شيت",
      icon: Clock,
      isActiveTab: activeTab === "timesheet" || activeTab === "biometric",
      onClick: () => onSelectTab("timesheet"),
      statusContent: (
        <Badge
          variant="outline"
          className={cn(
            "rounded-full text-[10px] font-bold font-mono px-2 py-0.5",
            safeTotalRecords > 0
              ? "bg-emerald-500/10 text-emerald-700 border-emerald-300 dark:text-emerald-300 dark:border-emerald-700"
              : "bg-amber-500/10 text-amber-700 border-amber-300 dark:text-amber-300 dark:border-amber-700",
          )}
        >
          {safeTotalRecords} سجل
        </Badge>
      ),
    },
    {
      index: 1,
      id: "exceptions-corrections",
      title: "الاستثناءات والتصحيحات",
      subtitle: "تسوية المخالفات والبصمات",
      icon: FileWarning,
      isActiveTab: activeTab === "corrections" || activeTab === "exceptions",
      onClick: () =>
        onSelectTab(safePendingCorrections > 0 ? "corrections" : "exceptions"),
      statusContent: (
        <Badge
          data-testid="attendance-pipeline-exceptions-badge"
          variant="outline"
          className={cn(
            "rounded-full text-[10px] font-bold font-mono px-2 py-0.5",
            totalIssuesCount > 0
              ? "bg-rose-500/10 text-rose-700 border-rose-300 dark:text-rose-300 dark:border-rose-700"
              : "bg-emerald-500/10 text-emerald-700 border-emerald-300 dark:text-emerald-300 dark:border-emerald-700",
          )}
        >
          {totalIssuesCount > 0 ? `${totalIssuesCount} معلق` : "0 معلق"}
        </Badge>
      ),
    },
    {
      index: 2,
      id: "overtime-approval",
      title: "اعتماد الإضافي",
      subtitle: "ساعات العمل الإضافي (م107)",
      icon: Timer,
      isActiveTab: activeTab === "overtime",
      onClick: () => onSelectTab("overtime"),
      statusContent: (
        <Badge
          data-testid="attendance-pipeline-overtime-badge"
          variant="outline"
          className={cn(
            "rounded-full text-[10px] font-bold font-mono px-2 py-0.5",
            safePendingOvertime > 0
              ? "bg-amber-500/10 text-amber-700 border-amber-300 dark:text-amber-300 dark:border-amber-700"
              : "bg-emerald-500/10 text-emerald-700 border-emerald-300 dark:text-emerald-300 dark:border-emerald-700",
          )}
        >
          {safePendingOvertime > 0 ? `${safePendingOvertime} بانتظار الاعتماد` : "0 معلق"}
        </Badge>
      ),
    },
    {
      index: 3,
      id: "period-lock",
      title: "إقفال الفترة",
      subtitle: "تثبيت لقطة الدوام الشهرية",
      icon: hasLockedPeriod ? Lock : Unlock,
      isActiveTab: activeTab === "periods",
      onClick: () => onSelectTab("periods"),
      statusContent: (
        <Badge
          variant="outline"
          className={cn(
            "rounded-full text-[10px] font-bold px-2 py-0.5",
            hasLockedPeriod
              ? "bg-emerald-500/10 text-emerald-700 border-emerald-300 dark:text-emerald-300 dark:border-emerald-700"
              : "bg-indigo-500/10 text-indigo-700 border-indigo-300 dark:text-indigo-300 dark:border-indigo-700",
          )}
        >
          {hasLockedPeriod ? "مقفلة وموثقة" : "مفتوحة"}
        </Badge>
      ),
    },
    {
      index: 4,
      id: "payroll-handoff",
      title: "الترحيل للرواتب",
      subtitle: "تشغيل مسيّر الرواتب الشهري",
      icon: Wallet,
      isActiveTab: false,
      onClick: () => {
        if (onProceedToPayroll) {
          onProceedToPayroll();
        } else {
          onSelectTab("periods");
        }
      },
      statusContent: (
        <Badge
          variant="outline"
          className={cn(
            "rounded-full text-[10px] font-bold px-2 py-0.5",
            readiness.isReadyForPayroll
              ? "bg-emerald-500/15 text-emerald-700 border-emerald-400 dark:text-emerald-300 dark:border-emerald-700"
              : "bg-muted text-muted-foreground border-border",
          )}
        >
          {readiness.isReadyForPayroll ? "جاهز للترحيل" : "بانتظار الإقفال"}
        </Badge>
      ),
    },
  ];

  const readinessBadge = readiness.isReadyForPayroll
    ? {
        label: "جاهز للترحيل إلى مسيّر الرواتب",
        className:
          "bg-emerald-500/15 text-emerald-700 border-emerald-300 dark:text-emerald-300 dark:border-emerald-700",
      }
    : readiness.stageIndex === 3
      ? {
          label: "جاهز لإقفال الفترة الشهرية",
          className:
            "bg-indigo-500/10 text-indigo-700 border-indigo-300 dark:text-indigo-300 dark:border-indigo-700",
        }
      : readiness.totalBlockers > 0
        ? {
            label: `${readiness.totalBlockers} عناصر تتطلب معالجة`,
            className:
              "bg-amber-500/15 text-amber-800 border-amber-300 dark:text-amber-300 dark:border-amber-700",
          }
        : {
            label: "بانتظار تسجيل البصمات",
            className:
              "bg-muted text-muted-foreground border-border",
          };

  return (
    <section
      dir="rtl"
      data-testid="attendance-close-pipeline"
      aria-label="مسار إقفال الحضور الشهري والترحيل إلى الرواتب"
      className={cn(
        "rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4",
        className,
      )}
    >
      {/* Top Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-border/60 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div
            className={cn(
              "h-9 w-9 rounded-2xl flex items-center justify-center shrink-0",
              readiness.isReadyForPayroll
                ? "bg-emerald-500/15 text-emerald-600"
                : "bg-primary/10 text-primary",
            )}
          >
            <CalendarCheck2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-black text-foreground">
                مسار إقفال الحضور الشهري والترحيل للرواتب
              </h2>
              {currentPeriodLabel && (
                <Badge
                  variant="outline"
                  className="rounded-full text-[10px] font-bold border-primary/30 text-primary bg-primary/5 px-2.5 py-0.5"
                >
                  {currentPeriodLabel}
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground font-medium mt-0.5">
              5 خطوات موجّهة لتسوية البصمات والعمل الإضافي وإقفال الفترة قبل إصدار مسيّر الرواتب
            </p>
          </div>
        </div>

        <Badge
          variant="outline"
          className={cn(
            "rounded-full text-[11px] font-bold px-3 py-1 self-start sm:self-center gap-1.5",
            readinessBadge.className,
          )}
        >
          {readiness.isReadyForPayroll ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5" />
          )}
          {readinessBadge.label}
        </Badge>
      </div>

      {/* 5 Clickable Stage Cards */}
      <div
        role="list"
        aria-label="مراحل إقفال الحضور الشهري"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5"
      >
        {stages.map((stage) => {
          const StageIcon = stage.icon;
          const isCompleted =
            stage.index < readiness.stageIndex ||
            (readiness.isReadyForPayroll && stage.index === 4);
          const isCurrentFocus = stage.index === readiness.stageIndex;
          const isBlockerStage =
            isCurrentFocus &&
            !readiness.isReadyForPayroll &&
            (stage.index === 1 || stage.index === 2);

          return (
            <button
              key={stage.id}
              type="button"
              role="listitem"
              data-testid={`attendance-pipeline-stage-${stage.index}`}
              aria-current={isCurrentFocus ? "step" : undefined}
              onClick={stage.onClick}
              className={cn(
                "group relative text-right rounded-2xl border p-3.5 transition-all cursor-pointer flex flex-col justify-between gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                isBlockerStage
                  ? "border-amber-400/80 bg-amber-500/5 hover:bg-amber-500/10 shadow-xs"
                  : isCurrentFocus && readiness.isReadyForPayroll
                    ? "border-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/15 shadow-xs"
                    : isCurrentFocus
                      ? "border-primary/60 bg-primary/5 hover:bg-primary/10 shadow-xs"
                      : isCompleted
                        ? "border-emerald-300/70 bg-emerald-500/[0.04] hover:bg-emerald-500/[0.08]"
                        : "border-border/70 bg-muted/20 hover:bg-muted/40",
                stage.isActiveTab && "ring-2 ring-primary/35 ring-offset-1 ring-offset-card",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "h-7 w-7 rounded-xl flex items-center justify-center shrink-0 text-xs font-black transition-colors",
                      isCompleted
                        ? "bg-emerald-600 text-white"
                        : isBlockerStage
                          ? "bg-amber-500 text-white"
                          : isCurrentFocus
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground group-hover:text-foreground",
                    )}
                  >
                    {isCompleted ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <StageIcon className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <span className="text-[10px] font-mono font-bold text-muted-foreground">
                    {stage.index + 1} / 5
                  </span>
                </div>
                {stage.statusContent}
              </div>

              <div>
                <div className="text-xs font-black text-foreground group-hover:text-primary transition-colors">
                  {stage.title}
                </div>
                <div className="text-[10px] text-muted-foreground font-medium mt-0.5 leading-snug">
                  {stage.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Guided Bottom Action Bar: الخطوة التالية قبل تشغيل الرواتب */}
      <div
        className={cn(
          "rounded-2xl border p-3.5 flex flex-col md:flex-row items-start md:items-center justify-between gap-3",
          readiness.isReadyForPayroll
            ? "border-emerald-300/80 bg-emerald-500/10"
            : readiness.totalBlockers > 0
              ? "border-amber-300/80 bg-amber-500/10"
              : "border-primary/25 bg-primary/5",
        )}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={cn(
              "h-8 w-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5",
              readiness.isReadyForPayroll
                ? "bg-emerald-600 text-white"
                : readiness.totalBlockers > 0
                  ? "bg-amber-500 text-white"
                  : "bg-primary text-primary-foreground",
            )}
          >
            {readiness.isReadyForPayroll ? (
              <Sparkles className="h-4 w-4" />
            ) : readiness.totalBlockers > 0 ? (
              <AlertTriangle className="h-4 w-4" />
            ) : (
              <Lock className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-black text-foreground">
              الخطوة التالية قبل تشغيل الرواتب
            </div>
            <p className="text-xs text-muted-foreground font-medium leading-relaxed mt-0.5">
              {readiness.summaryText}
              {!canManageAttendance && !readiness.isReadyForPayroll && (
                <span className="mr-1 text-[11px] text-muted-foreground/90">
                  (متابعة الحالة للاطلاع — إجراءات الاعتماد والإقفال متاحة لمشرفي الحضور والموارد البشرية)
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full md:w-auto justify-end">
          <Button
            type="button"
            size="sm"
            data-testid="attendance-pipeline-primary-cta"
            onClick={handlePrimaryAction}
            className={cn(
              "rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer shadow-xs",
              readiness.isReadyForPayroll
                ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                : readiness.totalBlockers > 0
                  ? "bg-amber-600 hover:bg-amber-700 text-white"
                  : "bg-primary hover:bg-primary/90 text-primary-foreground",
            )}
          >
            <span>{readiness.nextActionLabel}</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </Button>

          {onProceedToPayroll && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="attendance-go-to-payroll-btn"
              onClick={onProceedToPayroll}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer border-border/80 bg-card hover:bg-secondary text-foreground"
            >
              <Wallet className="h-3.5 w-3.5 text-primary" />
              <span>الانتقال لمسيّر الرواتب</span>
            </Button>
          )}
        </div>
      </div>
    </section>
  );
};
