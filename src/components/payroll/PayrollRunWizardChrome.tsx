import React from "react";
import { Building2, Calendar, Check, Globe, Users } from "lucide-react";
import { cn } from "../../lib/utils";

export type PayrollWizardStep = 1 | 2 | 3;

export interface PayrollRunWizardChromeProps {
  currentStep: PayrollWizardStep;
  onStepSelect?: (step: PayrollWizardStep) => void;
  /** Highest step index allowed to jump to directly (defaults to currentStep so earlier/completed steps are clickable). */
  maxClickableStep?: PayrollWizardStep;
  /** Disables step interaction while payroll calculation or submission is running. */
  disabled?: boolean;
  /** Payroll period month (1-12). */
  periodMonth: number;
  /** Payroll period year (e.g. 2026). */
  periodYear: number;
  /** Localized country label (e.g. "المملكة العربية السعودية"). */
  countryLabel?: string;
  /** Currency ISO code (e.g. "SAR"). */
  currencyCode?: string;
  /** Selected payroll group label (e.g. "جميع موظفي المنشأة"). */
  groupLabel?: string;
  /** Selected branch / work location label (e.g. "جميع الفروع"). */
  branchLabel?: string;
  /** Number of currently selected employees in the run. */
  selectedEmployeesCount: number;
  /** Optional total eligible employees count for additional context. */
  totalEligibleCount?: number;
  className?: string;
}

const WIZARD_STEPS: ReadonlyArray<{
  step: PayrollWizardStep;
  title: string;
  subtitle: string;
}> = [
  {
    step: 1,
    title: "تحديد الدورة والنطاق",
    subtitle: "الفترة والسياسة والفرع",
  },
  {
    step: 2,
    title: "اختيار ومراجعة الموظفين",
    subtitle: "تصفية القائمة ونظام الاشتراك",
  },
  {
    step: 3,
    title: "المعاينة والاعتماد",
    subtitle: "التدقيق المالي وإنشاء المسودة",
  },
];

function formatPeriodMonthYear(month: number, year: number): string {
  const safeMonth = Number.isFinite(month)
    ? Math.max(1, Math.min(12, Math.trunc(month)))
    : 1;
  const safeYear = Number.isFinite(year) ? Math.trunc(year) : new Date().getFullYear();
  return `${String(safeMonth).padStart(2, "0")}/${safeYear}`;
}

export const PayrollRunWizardChrome: React.FC<PayrollRunWizardChromeProps> = ({
  currentStep,
  onStepSelect,
  maxClickableStep,
  disabled = false,
  periodMonth,
  periodYear,
  countryLabel,
  currencyCode,
  groupLabel,
  branchLabel,
  selectedEmployeesCount,
  totalEligibleCount,
  className,
}) => {
  const effectiveMaxClickable = Math.max(
    currentStep,
    maxClickableStep ?? currentStep,
  ) as PayrollWizardStep;

  const formattedPeriod = formatPeriodMonthYear(periodMonth, periodYear);
  const resolvedCountry = countryLabel?.trim() || "غير محددة";
  const resolvedCurrency = currencyCode?.trim() || "SAR";
  const resolvedGroup = groupLabel?.trim() || "جميع موظفي المنشأة";
  const resolvedBranch = branchLabel?.trim();
  const scopeText = resolvedBranch ? `${resolvedGroup} · ${resolvedBranch}` : resolvedGroup;
  const safeSelectedCount = Math.max(0, Math.trunc(selectedEmployeesCount || 0));

  return (
    <div dir="rtl" className={cn("space-y-3", className)}>
      {/* Interactive 3-Step Arabic RTL Stepper */}
      <nav
        aria-label="خطوات تشغيل مسير الرواتب"
        data-testid="payroll-run-wizard-stepper"
        className="w-full"
      >
        <ol className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {WIZARD_STEPS.map(({ step, title, subtitle }) => {
            const isCompleted = step < currentStep;
            const isCurrent = step === currentStep;
            const isClickable =
              !disabled &&
              Boolean(onStepSelect) &&
              !isCurrent &&
              (isCompleted || step <= effectiveMaxClickable);

            return (
              <li key={step} className="relative">
                <button
                  type="button"
                  data-testid={`payroll-wizard-step-${step}`}
                  aria-current={isCurrent ? "step" : undefined}
                  disabled={!isClickable && !isCurrent}
                  onClick={() => {
                    if (isClickable && onStepSelect) {
                      onStepSelect(step);
                    }
                  }}
                  className={cn(
                    "group flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-right transition-all",
                    isCurrent &&
                      "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary/25",
                    isCompleted &&
                      "border-emerald-500/35 bg-emerald-500/5 text-foreground hover:border-emerald-500/60 hover:bg-emerald-500/10 cursor-pointer",
                    !isCurrent &&
                      !isCompleted &&
                      isClickable &&
                      "border-border/80 bg-card text-foreground hover:border-primary/40 hover:bg-primary/5 cursor-pointer",
                    !isCurrent &&
                      !isCompleted &&
                      !isClickable &&
                      "border-border/60 bg-muted/20 text-muted-foreground opacity-70 cursor-not-allowed",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black transition-colors",
                      isCurrent && "bg-primary text-primary-foreground shadow-xs",
                      isCompleted &&
                        "bg-emerald-600 text-white dark:bg-emerald-500",
                      !isCurrent &&
                        !isCompleted &&
                        "bg-muted text-muted-foreground border border-border/80",
                    )}
                  >
                    {isCompleted ? (
                      <Check
                        className="h-3.5 w-3.5 stroke-[2.75]"
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="tabular-nums">{step}</span>
                    )}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block truncate text-xs font-bold leading-snug",
                        isCurrent ? "text-primary" : "text-foreground",
                      )}
                    >
                      {title}
                    </span>
                    <span className="block truncate text-[10px] text-muted-foreground">
                      {isCompleted
                        ? "مكتمل — انقر للعودة"
                        : isCurrent
                          ? subtitle
                          : subtitle}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Compact Live Summary Strip */}
      <div
        data-testid="payroll-wizard-live-summary"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2 rounded-xl border border-border/70 bg-muted/35 px-3 py-2 text-[11px]"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <span className="block text-[10px] text-muted-foreground leading-none">
              الدورة المالية
            </span>
            <span
              dir="ltr"
              className="mt-0.5 inline-block font-mono text-xs font-black text-foreground tabular-nums"
            >
              {formattedPeriod}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <span className="block text-[10px] text-muted-foreground leading-none">
              الدولة / العملة
            </span>
            <span className="mt-0.5 block truncate font-bold text-foreground">
              {resolvedCountry}{" "}
              <span className="font-mono text-[10px] text-muted-foreground">
                ({resolvedCurrency})
              </span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <span className="block text-[10px] text-muted-foreground leading-none">
              نطاق المسير
            </span>
            <span
              title={scopeText}
              className="mt-0.5 block truncate font-bold text-foreground"
            >
              {scopeText}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <span className="block text-[10px] text-muted-foreground leading-none">
              الموظفون المحددون
            </span>
            <span className="mt-0.5 block truncate font-black text-foreground tabular-nums">
              {safeSelectedCount} موظف
              {typeof totalEligibleCount === "number" && totalEligibleCount > 0 && (
                <span className="ms-1 text-[10px] font-medium text-muted-foreground">
                  / {totalEligibleCount}
                </span>
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
