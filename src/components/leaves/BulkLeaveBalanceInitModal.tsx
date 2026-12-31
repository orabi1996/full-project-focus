import React, { useMemo, useState } from "react";
import {
  Sparkles,
  Users,
  CheckCircle2,
  ShieldCheck,
  CalendarDays,
  Loader2,
  Scale,
  Info,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import {
  buildCompanyLeaveInitPreview,
  type InitializeCompanyLeaveBalancesResult,
  type LeaveBalanceInitEmployeeInput,
} from "../../lib/domains/leaves/leave-balance-initializer";
import type { EmployeeDirectoryItem } from "../../types";

interface BulkLeaveBalanceInitModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultYear: number;
  companyId?: string;
  companyName: string;
  employees: EmployeeDirectoryItem[];
  onExecute: (options: {
    year: number;
    companyId?: string;
    includeStatutory: boolean;
    educational30Policy: boolean;
    prorateNewHires: boolean;
    overwriteUnmodified: boolean;
  }) => Promise<InitializeCompanyLeaveBalancesResult | null>;
  onSuccess?: (result: InitializeCompanyLeaveBalancesResult) => void;
}

export const BulkLeaveBalanceInitModal: React.FC<BulkLeaveBalanceInitModalProps> = ({
  open,
  onOpenChange,
  defaultYear,
  companyId,
  companyName,
  employees,
  onExecute,
  onSuccess,
}) => {
  const [targetYear, setTargetYear] = useState<number>(defaultYear);
  const [educational30Policy, setEducational30Policy] = useState<boolean>(true);
  const [prorateNewHires, setProrateNewHires] = useState<boolean>(true);
  const [includeStatutory, setIncludeStatutory] = useState<boolean>(true);
  const [overwriteUnmodified, setOverwriteUnmodified] = useState<boolean>(false);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [lastResult, setLastResult] = useState<InitializeCompanyLeaveBalancesResult | null>(null);

  const mappedEmployees = useMemo<LeaveBalanceInitEmployeeInput[]>(() => {
    return employees.map((emp) => ({
      id: emp.id,
      employeeNo: emp.employeeNo,
      fullName: `${emp.firstNameAr || ""} ${emp.lastNameAr || ""}`.trim(),
      hireDate: emp.hireDate,
      gender: (emp as unknown as { gender?: string }).gender ?? null,
      jobTitle: emp.jobTitle,
      departmentName: emp.departmentName,
      status: emp.status,
    }));
  }, [employees]);

  const preview = useMemo(
    () =>
      buildCompanyLeaveInitPreview(mappedEmployees, {
        year: targetYear,
        includeStatutory,
        educational30Policy,
        prorateNewHires,
        overwriteUnmodified,
      }),
    [mappedEmployees, targetYear, includeStatutory, educational30Policy, prorateNewHires, overwriteUnmodified],
  );

  const yearChoices = useMemo(
    () => [defaultYear, defaultYear + 1],
    [defaultYear],
  );

  const handleRun = async () => {
    if (isRunning) return;
    setIsRunning(true);
    setLastResult(null);
    try {
      const res = await onExecute({
        year: targetYear,
        companyId,
        includeStatutory,
        educational30Policy,
        prorateNewHires,
        overwriteUnmodified,
      });
      if (res) {
        setLastResult(res);
        onSuccess?.(res);
      }
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isRunning) {
          if (!next) setLastResult(null);
          onOpenChange(next);
        }
      }}
    >
      <DialogContent dir="rtl" className="max-w-2xl rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
        <DialogHeader className="text-right sm:text-right space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="text-base font-black text-foreground flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              توليد وفتح أرصدة الإجازات الجماعي — نظام العمل السعودي
            </DialogTitle>
            <Badge variant="outline" className="rounded-full text-[10px] font-bold border-primary/30 text-primary bg-primary/5">
              {companyName}
            </Badge>
          </div>
          <DialogDescription className="text-xs leading-relaxed">
            يحتسب المحرك تلقائياً استحقاق كل موظف نشط حسب سنوات الخدمة المتصلة (المادة 109) وحماية الحق المكتسب (المادة 8) وسياسة الكادر التعليمي، مع فتح الإجازات النظامية الخاصة حسب الأهلية القانونية (الجنس وسنوات الخدمة) وتوثيق قيد افتتاحي في السجل.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Year Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-muted/30 p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <CalendarDays className="h-4 w-4 text-primary" />
              <span>السنة الميلادية المستهدفة لفتح الأرصدة:</span>
            </div>
            <div className="flex items-center gap-2">
              {yearChoices.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  data-testid={`bulk-init-year-${yr}`}
                  onClick={() => {
                    setTargetYear(yr);
                    setLastResult(null);
                  }}
                  className={`px-4 py-1.5 rounded-full text-xs font-black font-mono transition-all cursor-pointer border ${
                    targetYear === yr
                      ? "bg-primary text-primary-foreground border-primary shadow-xs"
                      : "bg-card text-muted-foreground border-border/80 hover:border-primary/50"
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>

          {/* Policy Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <label className="flex items-start gap-2.5 rounded-2xl border border-border/70 bg-card p-3 cursor-pointer hover:border-primary/40 transition-colors">
              <input
                type="checkbox"
                checked={educational30Policy}
                onChange={(e) => setEducational30Policy(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-primary"
              />
              <div>
                <span className="font-bold text-foreground block">سياسة الكادر التعليمي (30 يوماً)</span>
                <span className="text-[11px] text-muted-foreground">
                  منح المعلمين والقيادات التربوية وإدارة الشؤون التعليمية 30 يوماً سنوياً.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-2xl border border-border/70 bg-card p-3 cursor-pointer hover:border-primary/40 transition-colors">
              <input
                type="checkbox"
                checked={prorateNewHires}
                onChange={(e) => setProrateNewHires(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-primary"
              />
              <div>
                <span className="font-bold text-foreground block">احتساب نسبي للمعينين خلال {targetYear}</span>
                <span className="text-[11px] text-muted-foreground">
                  احتساب Pro-Rata بدقة من تاريخ التعيين حتى نهاية العام.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-2xl border border-border/70 bg-card p-3 cursor-pointer hover:border-primary/40 transition-colors">
              <input
                type="checkbox"
                checked={includeStatutory}
                onChange={(e) => setIncludeStatutory(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-primary"
              />
              <div>
                <span className="font-bold text-foreground block">فتح الإجازات النظامية الخاصة</span>
                <span className="text-[11px] text-muted-foreground">
                  مرضية، زواج، وفاة، وضع (إناث فقط)، أبوة (ذكور فقط)، وحج (سنتان+).
                </span>
              </div>
            </label>

            <label className="flex items-start gap-2.5 rounded-2xl border border-border/70 bg-card p-3 cursor-pointer hover:border-primary/40 transition-colors">
              <input
                type="checkbox"
                checked={overwriteUnmodified}
                onChange={(e) => setOverwriteUnmodified(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-primary"
              />
              <div>
                <span className="font-bold text-foreground block">تحديث الأرصدة غير المستخدمة فقط</span>
                <span className="text-[11px] text-muted-foreground">
                  آمن تماماً: لا يمس أي رصيد به أيام مستخدمة أو محجوزة.
                </span>
              </div>
            </label>
          </div>

          {/* Live Estimation Preview */}
          {preview.totalActiveEmployees > 0 && (
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-black text-foreground flex items-center gap-1.5">
                  <Scale className="h-4 w-4 text-primary" />
                  معاينة التوزيع التقديري للشرائح ({targetYear})
                </span>
                <Badge variant="secondary" className="font-mono font-bold text-[11px]">
                  <Users className="h-3 w-3 ml-1" />
                  {preview.totalActiveEmployees} موظف نشط
                </Badge>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="rounded-xl bg-card border border-border/60 p-2.5">
                  <p className="text-[10px] text-muted-foreground font-semibold">كادر تعليمي (30 يوماً)</p>
                  <p className="text-lg font-black text-sky-700 font-mono mt-0.5">{preview.annual30EduCount}</p>
                </div>
                <div className="rounded-xl bg-card border border-border/60 p-2.5">
                  <p className="text-[10px] text-muted-foreground font-semibold">5+ سنوات م109 (30 يوماً)</p>
                  <p className="text-lg font-black text-emerald-700 font-mono mt-0.5">{preview.annual30Art109Count}</p>
                </div>
                <div className="rounded-xl bg-card border border-border/60 p-2.5">
                  <p className="text-[10px] text-muted-foreground font-semibold">أقل من 5 سنوات (21 يوماً)</p>
                  <p className="text-lg font-black text-indigo-700 font-mono mt-0.5">{preview.annual21Count}</p>
                </div>
                <div className="rounded-xl bg-card border border-border/60 p-2.5">
                  <p className="text-[10px] text-muted-foreground font-semibold">احتساب نسبي Pro-Rata</p>
                  <p className="text-lg font-black text-amber-700 font-mono mt-0.5">{preview.proratedCount}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground pt-1 border-t border-primary/15">
                <Info className="h-3.5 w-3.5 text-primary shrink-0" />
                <span>
                  إجمالي أيام سنوية مقدّرة:{" "}
                  <strong className="text-foreground font-mono">{preview.totalAnnualDaysToOpen}</strong> يوماً
                  {includeStatutory && (
                    <>
                      {" "}• إجازة الحج (سنتان+):{" "}
                      <strong className="text-foreground font-mono">{preview.hajjEligibleCount}</strong> موظفاً
                    </>
                  )}
                </span>
              </div>
            </div>
          )}

          {/* Server Execution Summary */}
          {lastResult && (
            <div
              data-testid="bulk-init-result-banner"
              className="rounded-2xl border border-emerald-300/80 bg-emerald-500/10 p-4 space-y-2.5 text-xs"
            >
              <div className="flex items-center gap-2 font-black text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4.5 w-4.5 shrink-0" />
                <span>{lastResult.message}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] pt-1">
                <div className="rounded-xl bg-card/80 px-3 py-1.5 border border-emerald-200/70">
                  <span className="text-muted-foreground block">تم إنشاؤها</span>
                  <strong className="font-mono text-emerald-700 text-sm">{lastResult.balances_created}</strong>
                </div>
                <div className="rounded-xl bg-card/80 px-3 py-1.5 border border-emerald-200/70">
                  <span className="text-muted-foreground block">تم تحديثها</span>
                  <strong className="font-mono text-sky-700 text-sm">{lastResult.balances_updated}</strong>
                </div>
                <div className="rounded-xl bg-card/80 px-3 py-1.5 border border-emerald-200/70">
                  <span className="text-muted-foreground block">موجودة مسبقاً</span>
                  <strong className="font-mono text-muted-foreground text-sm">{lastResult.balances_skipped}</strong>
                </div>
                <div className="rounded-xl bg-card/80 px-3 py-1.5 border border-emerald-200/70">
                  <span className="text-muted-foreground block">إجمالي الأيام</span>
                  <strong className="font-mono text-foreground text-sm">{lastResult.total_days_opened}</strong>
                </div>
              </div>
              {lastResult.tier_breakdown && (
                <div className="flex flex-wrap gap-1.5 pt-1 text-[10px]">
                  <Badge variant="outline" className="bg-card">
                    تعليمي 30 يوم: {lastResult.tier_breakdown.annual_30_edu_count}
                  </Badge>
                  <Badge variant="outline" className="bg-card">
                    مادة 109 (30 يوم): {lastResult.tier_breakdown.annual_30_art109_count}
                  </Badge>
                  <Badge variant="outline" className="bg-card">
                    مادة 109 (21 يوم): {lastResult.tier_breakdown.annual_21_count}
                  </Badge>
                  <Badge variant="outline" className="bg-card">
                    وضع (إناث): {lastResult.tier_breakdown.maternity_count}
                  </Badge>
                  <Badge variant="outline" className="bg-card">
                    أبوة (ذكور): {lastResult.tier_breakdown.paternity_count}
                  </Badge>
                  <Badge variant="outline" className="bg-card">
                    حج (سنتان+): {lastResult.tier_breakdown.hajj_eligible_count}
                  </Badge>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 pt-2 border-t border-border/60">
          <Button
            type="button"
            variant="outline"
            disabled={isRunning}
            onClick={() => onOpenChange(false)}
            className="rounded-full text-xs font-bold h-9 px-4"
          >
            إغلاق
          </Button>
          <Button
            type="button"
            data-testid="bulk-init-execute-btn"
            disabled={isRunning}
            onClick={() => void handleRun()}
            className="classera-btn-primary rounded-full text-xs font-bold h-9 px-5 gap-2 cursor-pointer"
          >
            {isRunning ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                جاري فتح وتوليد الأرصدة لسنة {targetYear}...
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4" />
                اعتماد وتوليد أرصدة سنة {targetYear}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
