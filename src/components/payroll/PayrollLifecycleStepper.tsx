import React from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Download,
  FileCheck,
  Landmark,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { PayrollRunStatus } from "../../types";
import { cn } from "../../lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../ui/tooltip";

export type PayrollLifecycleStatus = PayrollRunStatus | (string & {});

export interface PayrollLifecycleStepperProps {
  /** Current status of the selected payroll run */
  status: PayrollLifecycleStatus;
  /** Number of blocking exceptions that prevent approval or locking */
  blockingExceptionsCount: number;
  /** Number of Saudi Labor Law Article 93 (>50% deduction cap) blockers */
  article93BlockersCount: number;
  /** Optional count of non-blocking warning exceptions */
  warningExceptionsCount?: number;
  /** Whether the current user has permission to approve and lock payroll runs */
  canApprovePayroll: boolean;
  /** Whether the current user has permission to manage payments and WPS bank exports */
  canManagePayroll: boolean;
  /** Whether the approval mutation is currently running */
  isApproving?: boolean;
  /** Whether the lock mutation is currently running */
  isLocking?: boolean;
  /** Called when the user clicks the approve primary action */
  onApprove?: () => void | Promise<void>;
  /** Called when the user clicks the lock & finalize loans primary action */
  onLock?: () => void | Promise<void>;
  /** Called when the user navigates to the payroll payments / disbursement view */
  onGoToPayments?: () => void;
  /** Called when the user triggers the Bank WPS (SIF) export */
  onOpenBankWps?: () => void;
  /** Called when the user opens the bank transfer view for a paid run */
  onGoToBankTransfer?: () => void;
  /** Optional container className */
  className?: string;
}

interface LifecycleStageDefinition {
  id: "prepare" | "review" | "approve" | "lock" | "disburse";
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

const LIFECYCLE_STAGES: readonly LifecycleStageDefinition[] = [
  {
    id: "prepare",
    title: "الإعداد والاحتساب",
    subtitle: "مسودة واحتساب البنود",
    icon: Calculator,
  },
  {
    id: "review",
    title: "المراجعة والتدقيق",
    subtitle: "الاستثناءات والمادة 93",
    icon: ClipboardCheck,
  },
  {
    id: "approve",
    title: "الاعتماد المالي",
    subtitle: "موافقة صاحب الصلاحية",
    icon: FileCheck,
  },
  {
    id: "lock",
    title: "القفل وتثبيت السلف",
    subtitle: "تأكيد الأقساط ومنع التعديل",
    icon: Lock,
  },
  {
    id: "disburse",
    title: "الصرف وملف البنك (WPS)",
    subtitle: "التحويل وحماية الأجور",
    icon: Landmark,
  },
] as const;

/**
 * Pure helper mapping any Payroll Run status to its 0-based lifecycle stage index (0..4):
 * - 0: الإعداد والاحتساب (draft / calculating / calculated / reversed)
 * - 1: المراجعة والتدقيق (under_review / ready_for_review / pending_approval)
 * - 2: الاعتماد المالي (approved)
 * - 3: القفل وتثبيت السلف (locked / confirmed_locked / payment_processing)
 * - 4: الصرف وملف البنك (WPS) (paid / closed)
 */
// eslint-disable-next-line react-refresh/only-export-components
export function resolvePayrollLifecycleStageIndex(status: string): number {
  const normalized = status.trim().toLowerCase();
  switch (normalized) {
    case "draft":
    case "calculating":
    case "calculated":
    case "reversed":
      return 0;
    case "under_review":
    case "ready_for_review":
    case "pending_approval":
      return 1;
    case "approved":
      return 2;
    case "locked":
    case "confirmed_locked":
    case "payment_processing":
      return 3;
    case "paid":
    case "closed":
      return 4;
    default:
      return 0;
  }
}

interface StatusBadgePresentation {
  label: string;
  className: string;
}

function getStatusBadgePresentation(normalizedStatus: string): StatusBadgePresentation {
  if (normalizedStatus === "paid" || normalizedStatus === "closed") {
    return {
      label: "تم الصرف بنجاح",
      className: "bg-purple-500/10 text-purple-700 border-purple-200 dark:text-purple-300 dark:border-purple-800",
    };
  }
  if (
    normalizedStatus === "locked" ||
    normalizedStatus === "confirmed_locked" ||
    normalizedStatus === "payment_processing"
  ) {
    return {
      label: "مغلق ومؤكد",
      className: "bg-emerald-500/10 text-emerald-700 border-emerald-200 dark:text-emerald-300 dark:border-emerald-800",
    };
  }
  if (normalizedStatus === "approved") {
    return {
      label: "معتمد وجاهز للقفل",
      className: "bg-blue-500/10 text-blue-700 border-blue-200 dark:text-blue-300 dark:border-blue-800",
    };
  }
  if (normalizedStatus === "calculated") {
    return {
      label: "تم الاحتساب بنجاح",
      className: "bg-cyan-500/10 text-cyan-700 border-cyan-200 dark:text-cyan-300 dark:border-cyan-800",
    };
  }
  if (
    normalizedStatus === "under_review" ||
    normalizedStatus === "ready_for_review" ||
    normalizedStatus === "pending_approval"
  ) {
    return {
      label: "جاهز للمراجعة",
      className: "bg-amber-500/10 text-amber-700 border-amber-200 dark:text-amber-300 dark:border-amber-800",
    };
  }
  return {
    label: "مسودة عمل",
    className: "bg-amber-500/10 text-amber-700 border-amber-200 dark:text-amber-300 dark:border-amber-800",
  };
}

function buildBlockerReason(
  blockingExceptionsCount: number,
  article93BlockersCount: number,
): string {
  if (blockingExceptionsCount > 0 && article93BlockersCount > 0) {
    return `لا يمكن المتابعة قبل معالجة ${blockingExceptionsCount} استثناءات مانعة و ${article93BlockersCount} مخالفات للمادة 93 (تجاوز سقف الاستقطاع 50%).`;
  }
  if (blockingExceptionsCount > 0) {
    return `لا يمكن المتابعة قبل معالجة ${blockingExceptionsCount} استثناءات مانعة للاعتماد.`;
  }
  if (article93BlockersCount > 0) {
    return `لا يمكن المتابعة قبل معالجة ${article93BlockersCount} مخالفات للمادة 93 (تجاوز سقف الاستقطاع 50%).`;
  }
  return "";
}

function getActiveNodeAccentClasses(
  stageIndex: number,
  normalizedStatus: string,
  hasBlockers: boolean,
): { circle: string; halo: string; label: string } {
  if (stageIndex === 1 && hasBlockers) {
    return {
      circle: "bg-destructive text-destructive-foreground border-destructive shadow-md shadow-destructive/25",
      halo: "bg-destructive/25",
      label: "text-destructive",
    };
  }
  switch (stageIndex) {
    case 0:
      if (normalizedStatus === "calculated") {
        return {
          circle: "bg-cyan-600 text-white border-cyan-600 shadow-md shadow-cyan-500/25",
          halo: "bg-cyan-500/25",
          label: "text-cyan-700 dark:text-cyan-300",
        };
      }
      return {
        circle: "bg-amber-500 text-white border-amber-500 shadow-md shadow-amber-500/25",
        halo: "bg-amber-500/25",
        label: "text-amber-700 dark:text-amber-300",
      };
    case 1:
      return {
        circle: "bg-amber-500 text-white border-amber-500 shadow-md shadow-amber-500/25",
        halo: "bg-amber-500/25",
        label: "text-amber-700 dark:text-amber-300",
      };
    case 2:
      return {
        circle: "bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/25",
        halo: "bg-blue-500/25",
        label: "text-blue-700 dark:text-blue-300",
      };
    case 3:
      return {
        circle: "bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-500/25",
        halo: "bg-emerald-500/25",
        label: "text-emerald-700 dark:text-emerald-300",
      };
    default:
      return {
        circle: "bg-purple-600 text-white border-purple-600 shadow-md shadow-purple-500/25",
        halo: "bg-purple-500/25",
        label: "text-purple-700 dark:text-purple-300",
      };
  }
}

export const PayrollLifecycleStepper: React.FC<PayrollLifecycleStepperProps> = ({
  status,
  blockingExceptionsCount,
  article93BlockersCount,
  warningExceptionsCount = 0,
  canApprovePayroll,
  canManagePayroll,
  isApproving = false,
  isLocking = false,
  onApprove,
  onLock,
  onGoToPayments,
  onOpenBankWps,
  onGoToBankTransfer,
  className,
}) => {
  const normalizedStatus = status.trim().toLowerCase();
  const activeStageIndex = resolvePayrollLifecycleStageIndex(normalizedStatus);
  const totalBlockersCount = blockingExceptionsCount + article93BlockersCount;
  const hasBlockers = totalBlockersCount > 0;
  const blockerReason = buildBlockerReason(blockingExceptionsCount, article93BlockersCount);
  const statusBadge = getStatusBadgePresentation(normalizedStatus);

  const isPaidStage = normalizedStatus === "paid" || normalizedStatus === "closed";
  const isLockedStage =
    normalizedStatus === "locked" ||
    normalizedStatus === "confirmed_locked" ||
    normalizedStatus === "payment_processing";
  const isApprovedStage = normalizedStatus === "approved";
  const isApprovalEligibleStage =
    normalizedStatus === "calculated" ||
    normalizedStatus === "under_review" ||
    normalizedStatus === "ready_for_review" ||
    normalizedStatus === "pending_approval";

  const getGuidedDescription = (): string => {
    if (isPaidStage) {
      return "اكتملت دورة مسير الرواتب وتم تنفيذ الصرف بالكامل. يمكنك مراجعة تفاصيل التحويل البنكي وسجل حماية الأجور.";
    }
    if (isLockedStage) {
      return canManagePayroll
        ? "المسير مقفل وتم تثبيت أقساط السلف بنجاح. انتقل الآن لصرف الرواتب أو تصدير ملف البنك (WPS)."
        : "المسير مقفل ومؤكد — بانتظار إجراءات صرف الرواتب وتصدير ملف البنك من مسؤول الرواتب.";
    }
    if (isApprovedStage) {
      return canApprovePayroll
        ? "تم الاعتماد المالي للمسير. قم بقفل المسير لتثبيت أقساط السلف والانتقال لمرحلة الصرف البنكي."
        : "تم الاعتماد المالي للمسير — بانتظار قفل المسير وتثبيت السلف من صاحب الصلاحية.";
    }
    if (isApprovalEligibleStage) {
      if (hasBlockers) {
        return blockerReason;
      }
      return canApprovePayroll
        ? "اكتملت عمليات الاحتساب وفحص الامتثال دون معوقات. يمكنك اعتماد المسير الآن للانتقال إلى مرحلة القفل."
        : "المسير جاهز للاعتماد المالي — بانتظار موافقة صاحب الصلاحية للانتقال إلى مرحلة القفل.";
    }
    return "المسير لا يزال في مرحلة المسودة. أكمل إعداد واحتساب الرواتب للانتقال إلى المراجعة والتدقيق.";
  };

  const renderGuidedAction = (): React.ReactNode => {
    if (isApprovalEligibleStage && canApprovePayroll) {
      const approveDisabled = isApproving || hasBlockers;
      const approveButton = (
        <Button
          type="button"
          size="sm"
          disabled={approveDisabled}
          onClick={() => {
            if (!approveDisabled) {
              void onApprove?.();
            }
          }}
          data-testid="lifecycle-action-approve"
          className="rounded-full text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white gap-1.5 h-9 px-4 cursor-pointer"
        >
          {isApproving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" />
          )}
          <span>{isApproving ? "جاري الاعتماد..." : "اعتماد المسير والانتقال للقفل"}</span>
          {!isApproving && <ArrowLeft className="h-3.5 w-3.5" />}
        </Button>
      );

      if (hasBlockers) {
        return (
          <TooltipProvider delayDuration={150}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  tabIndex={0}
                  title={blockerReason}
                  className="inline-flex cursor-not-allowed rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50"
                >
                  {approveButton}
                </span>
              </TooltipTrigger>
              <TooltipContent
                side="top"
                className="max-w-xs text-right leading-relaxed bg-destructive text-destructive-foreground font-medium"
              >
                {blockerReason}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        );
      }

      return approveButton;
    }

    if (isApprovedStage && canApprovePayroll) {
      const lockDisabled = isLocking || hasBlockers;
      const lockButton = (
        <Button
          type="button"
          size="sm"
          disabled={lockDisabled}
          onClick={() => {
            if (!lockDisabled) {
              void onLock?.();
            }
          }}
          data-testid="lifecycle-action-lock"
          className="rounded-full text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 h-9 px-4 cursor-pointer"
        >
          {isLocking ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Lock className="h-3.5 w-3.5" />
          )}
          <span>{isLocking ? "جاري القفل..." : "قفل المسير وتثبيت السلف"}</span>
          {!isLocking && <ArrowLeft className="h-3.5 w-3.5" />}
        </Button>
      );

      if (hasBlockers) {
        return (
          <TooltipProvider delayDuration={150}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  tabIndex={0}
                  title={blockerReason}
                  className="inline-flex cursor-not-allowed rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50"
                >
                  {lockButton}
                </span>
              </TooltipTrigger>
              <TooltipContent
                side="top"
                className="max-w-xs text-right leading-relaxed bg-destructive text-destructive-foreground font-medium"
              >
                {blockerReason}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        );
      }

      return lockButton;
    }

    if (isLockedStage && canManagePayroll) {
      return (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => onGoToPayments?.()}
            data-testid="lifecycle-action-payments"
            className="rounded-full text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white gap-1.5 h-9 px-4 cursor-pointer"
          >
            <CreditCard className="h-3.5 w-3.5" />
            <span>الانتقال لدفع الرواتب والصرف</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenBankWps?.()}
            data-testid="lifecycle-action-wps"
            className="rounded-full text-xs font-bold gap-1.5 text-primary border-primary/30 hover:bg-secondary h-9 px-3.5 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>تصدير ملف البنك (WPS)</span>
          </Button>
        </div>
      );
    }

    if (isPaidStage) {
      return (
        <Button
          type="button"
          size="sm"
          onClick={() => onGoToBankTransfer?.()}
          data-testid="lifecycle-action-bank-transfer"
          className="rounded-full text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white gap-1.5 h-9 px-4 cursor-pointer"
        >
          <Landmark className="h-3.5 w-3.5" />
          <span>تم صرف المسير بالكامل — عرض التحويل البنكي</span>
          <ArrowLeft className="h-3.5 w-3.5" />
        </Button>
      );
    }

    return (
      <Badge
        variant="outline"
        className="rounded-full px-3 py-1.5 text-xs font-bold bg-muted/60 text-muted-foreground border-border/80 gap-1.5"
      >
        <ShieldCheck className="h-3.5 w-3.5" />
        <span>بانتظار الإجراء المصرح به</span>
      </Badge>
    );
  };

  return (
    <section
      dir="rtl"
      data-testid="payroll-lifecycle-stepper"
      aria-label="مسار دورة حياة مسير الرواتب"
      className={cn(
        "rounded-2xl border border-border/80 bg-muted/20 p-4 sm:p-5 space-y-4",
        className,
      )}
    >
      {/* Pipeline Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <h3 className="text-xs sm:text-sm font-black text-foreground">
            مسار دورة حياة المسير
          </h3>
          <span className="text-[11px] font-bold text-muted-foreground bg-background border border-border/70 rounded-full px-2.5 py-0.5">
            المرحلة {activeStageIndex + 1} من {LIFECYCLE_STAGES.length}
          </span>
        </div>

        <Badge
          variant="outline"
          className={cn("text-[11px] rounded-full px-3 py-0.5 font-bold", statusBadge.className)}
        >
          {statusBadge.label}
        </Badge>
      </div>

      {/* 5-Stage Horizontal RTL Progress Pipeline */}
      <ol
        role="list"
        className="grid grid-cols-1 sm:grid-cols-5 gap-3 sm:gap-0"
      >
        {LIFECYCLE_STAGES.map((stage, index) => {
          const isCompleted = index < activeStageIndex || (isPaidStage && index === LIFECYCLE_STAGES.length - 1);
          const isActive = index === activeStageIndex && !isPaidStage;
          const isFinalPaidNode = isPaidStage && index === LIFECYCLE_STAGES.length - 1;
          const StageIcon = stage.icon;
          const activeAccent = getActiveNodeAccentClasses(index, normalizedStatus, hasBlockers);

          const startRailFilled = index <= activeStageIndex;
          const endRailFilled = index < activeStageIndex;

          return (
            <li
              key={stage.id}
              data-testid={`payroll-lifecycle-stage-${index}`}
              aria-current={index === activeStageIndex ? "step" : undefined}
              className={cn(
                "relative flex sm:flex-col items-center sm:items-stretch gap-3 sm:gap-2 rounded-xl sm:rounded-none p-2.5 sm:p-0 border sm:border-0 transition-colors",
                isActive
                  ? "bg-background/90 sm:bg-transparent border-border/80 shadow-xs sm:shadow-none"
                  : "bg-transparent border-border/40",
              )}
            >
              {/* Node + Horizontal RTL Connectors */}
              <div className="flex items-center sm:w-full shrink-0">
                {/* Start connector (right side in RTL, connects from previous stage) */}
                <div
                  aria-hidden="true"
                  className={cn(
                    "hidden sm:block h-1 flex-1 rounded-full transition-colors",
                    index === 0
                      ? "bg-transparent"
                      : startRailFilled
                        ? isPaidStage
                          ? "bg-purple-500/80"
                          : "bg-emerald-500/80"
                        : "bg-border/70",
                  )}
                />

                {/* Stage Circle Indicator */}
                <div className="relative flex items-center justify-center shrink-0 sm:mx-1.5">
                  {(isActive || isFinalPaidNode) && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute -inset-1.5 rounded-full motion-safe:animate-pulse",
                        isFinalPaidNode ? "bg-purple-500/20" : activeAccent.halo,
                      )}
                    />
                  )}
                  <div
                    className={cn(
                      "relative z-10 flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 transition-all",
                      isFinalPaidNode
                        ? "bg-purple-600 text-white border-purple-600 shadow-md shadow-purple-500/25"
                        : isCompleted
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                          : isActive
                            ? activeAccent.circle
                            : "bg-background text-muted-foreground border-border/80",
                    )}
                  >
                    {isCompleted ? (
                      <CheckCircle2 className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
                    ) : (
                      <StageIcon className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
                    )}
                  </div>
                </div>

                {/* End connector (left side in RTL, connects to next stage) */}
                <div
                  aria-hidden="true"
                  className={cn(
                    "hidden sm:block h-1 flex-1 rounded-full transition-colors",
                    index === LIFECYCLE_STAGES.length - 1
                      ? "bg-transparent"
                      : endRailFilled
                        ? isPaidStage
                          ? "bg-purple-500/80"
                          : "bg-emerald-500/80"
                        : "bg-border/70",
                  )}
                />
              </div>

              {/* Stage Text & Live Count Badge */}
              <div className="flex flex-col sm:items-center sm:text-center min-w-0 flex-1 sm:px-1.5">
                <span
                  className={cn(
                    "text-xs font-black leading-snug",
                    isFinalPaidNode
                      ? "text-purple-700 dark:text-purple-300"
                      : isCompleted
                        ? "text-emerald-700 dark:text-emerald-300"
                        : isActive
                          ? activeAccent.label
                          : "text-muted-foreground",
                  )}
                >
                  {stage.title}
                </span>
                <span className="text-[11px] font-medium text-muted-foreground leading-tight mt-0.5">
                  {stage.subtitle}
                </span>

                {/* Live Blocker / Warning Count Badge on Stage 2: المراجعة والتدقيق */}
                {stage.id === "review" && hasBlockers && (
                  <Badge
                    variant="destructive"
                    data-testid="lifecycle-review-blockers-badge"
                    title={blockerReason}
                    className="mt-1.5 w-fit rounded-full px-2 py-0.5 text-[10px] font-black gap-1 shadow-xs"
                  >
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    <span>{totalBlockersCount} معوق للاعتماد</span>
                  </Badge>
                )}
                {stage.id === "review" && !hasBlockers && warningExceptionsCount > 0 && (
                  <Badge
                    variant="outline"
                    data-testid="lifecycle-review-warnings-badge"
                    className="mt-1.5 w-fit rounded-full px-2 py-0.5 text-[10px] font-bold bg-amber-500/10 text-amber-700 border-amber-300 dark:text-amber-300 dark:border-amber-700"
                  >
                    {warningExceptionsCount} تنبيه مراجعة
                  </Badge>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Guided Next-Action Callout Bar */}
      <div
        data-testid="payroll-lifecycle-next-action"
        className={cn(
          "rounded-2xl border p-3.5 sm:px-4 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors",
          hasBlockers && (isApprovalEligibleStage || isApprovedStage)
            ? "border-destructive/35 bg-destructive/5"
            : isPaidStage
              ? "border-purple-200/80 bg-purple-500/5 dark:border-purple-800/60"
              : isLockedStage
                ? "border-emerald-200/80 bg-emerald-500/5 dark:border-emerald-800/60"
                : isApprovedStage
                  ? "border-blue-200/80 bg-blue-500/5 dark:border-blue-800/60"
                  : "border-border/80 bg-card",
        )}
      >
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-black uppercase tracking-wide text-primary">
              الخطوة التالية في المسار
            </span>
            {hasBlockers && (isApprovalEligibleStage || isApprovedStage) && (
              <Badge
                variant="destructive"
                className="rounded-full px-2 py-0 text-[10px] font-bold gap-1"
              >
                <AlertTriangle className="h-3 w-3" />
                <span>
                  {blockingExceptionsCount > 0 && article93BlockersCount > 0
                    ? `${blockingExceptionsCount} استثناء • ${article93BlockersCount} مادة 93`
                    : blockingExceptionsCount > 0
                      ? `${blockingExceptionsCount} استثناء مانع`
                      : `${article93BlockersCount} مخالفة مادة 93`}
                </span>
              </Badge>
            )}
          </div>
          <p
            className={cn(
              "text-xs font-medium leading-relaxed",
              hasBlockers && (isApprovalEligibleStage || isApprovedStage)
                ? "text-destructive font-bold"
                : "text-muted-foreground",
            )}
          >
            {getGuidedDescription()}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {renderGuidedAction()}
        </div>
      </div>
    </section>
  );
};
