import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  Calculator,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../lib/context/AppContext";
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
  createDefaultGosiGradualScheduleConfig,
  getGosiStepTotals,
  resolveEmployeeGosiContribution,
  type BasicDataSetupState,
  type GosiEmployeeCohort,
  type GosiGradualScheduleConfig,
  type GosiGradualStepRule,
} from "../../lib/domains/setup/basic-data-setup-store";

interface GosiGradualSchedulePanelProps {
  state: BasicDataSetupState;
  updateState: (updater: (prev: BasicDataSetupState) => BasicDataSetupState) => void;
  canManage: boolean;
}

const fmtNum = (n: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Number.isFinite(n) ? n : 0);

const isSaudiEmp = (nat?: string | null) => {
  if (!nat) return false;
  const v = nat.trim().toLowerCase();
  return v.includes("سعود") || v === "sa" || v === "saudi" || v === "saudi arabia";
};

const emptyStepForm: Omit<GosiGradualStepRule, "id" | "stepOrder"> = {
  labelAr: "",
  effectiveFrom: "2026-07-01",
  effectiveTo: null,
  employeePensionPct: 10.0,
  employeeSanedPct: 0.75,
  employerPensionPct: 10.0,
  employerSanedPct: 0.75,
  employerHazardsPct: 2.0,
  isActive: true,
  notes: "",
};

export const GosiGradualSchedulePanel: React.FC<GosiGradualSchedulePanelProps> = ({
  state,
  updateState,
  canManage,
}) => {
  const { employees } = useApp();
  const config = state.gosiSchedule;
  const todayIso = new Date().toISOString().slice(0, 10);

  // Interactive Simulator State
  const [simCohort, setSimCohort] = useState<GosiEmployeeCohort>("saudi_new_entrant");
  const [simBasic, setSimBasic] = useState(10000);
  const [simHousing, setSimHousing] = useState(2500);
  const [simPayrollDate, setSimPayrollDate] = useState(todayIso);

  // Step Modal State
  const [stepModalOpen, setStepModalOpen] = useState(false);
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [stepForm, setStepForm] = useState<Omit<GosiGradualStepRule, "id" | "stepOrder">>({
    ...emptyStepForm,
  });

  const sortedSteps = useMemo(
    () => [...(config.steps ?? [])].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom)),
    [config.steps],
  );

  // Today's active resolution for a sample new entrant
  const activeTodayResolution = useMemo(
    () =>
      resolveEmployeeGosiContribution({
        config,
        isSaudi: true,
        forceCohort: "saudi_new_entrant",
        payrollDate: todayIso,
        basicSalary: 10000,
        housingAllowance: 2500,
      }),
    [config, todayIso],
  );

  // Simulator live calculation
  const simResult = useMemo(
    () =>
      resolveEmployeeGosiContribution({
        config,
        isSaudi: simCohort !== "non_saudi",
        forceCohort: simCohort,
        payrollDate: simPayrollDate,
        basicSalary: simBasic,
        housingAllowance: simHousing,
      }),
    [config, simCohort, simPayrollDate, simBasic, simHousing],
  );

  // Live distribution of current active employees across GOSI cohorts
  const employeeCohortStats = useMemo(() => {
    const active = employees.filter((e) => e.status !== "terminated");
    let newEntrants = 0;
    let legacySaudi = 0;
    let nonSaudi = 0;
    for (const emp of active) {
      const saudi = isSaudiEmp(emp.nationality);
      if (!saudi) {
        nonSaudi += 1;
      } else {
        const reg = emp.hireDate ? emp.hireDate.slice(0, 10) : "";
        if (reg && reg >= config.newEntrantCutoffDate) {
          newEntrants += 1;
        } else {
          legacySaudi += 1;
        }
      }
    }
    return { total: active.length, newEntrants, legacySaudi, nonSaudi };
  }, [employees, config.newEntrantCutoffDate]);

  const updateGosi = (updater: (prev: GosiGradualScheduleConfig) => GosiGradualScheduleConfig) => {
    if (!canManage) return;
    updateState((prev) => ({
      ...prev,
      gosiSchedule: updater(prev.gosiSchedule),
    }));
  };

  const openAddStep = () => {
    setEditingStepId(null);
    setStepForm({
      ...emptyStepForm,
      labelAr: `المرحلة ${sortedSteps.length + 1}`,
    });
    setStepModalOpen(true);
  };

  const openEditStep = (step: GosiGradualStepRule) => {
    setEditingStepId(step.id);
    setStepForm({
      labelAr: step.labelAr,
      effectiveFrom: step.effectiveFrom,
      effectiveTo: step.effectiveTo,
      employeePensionPct: step.employeePensionPct,
      employeeSanedPct: step.employeeSanedPct,
      employerPensionPct: step.employerPensionPct,
      employerSanedPct: step.employerSanedPct,
      employerHazardsPct: step.employerHazardsPct,
      isActive: step.isActive,
      notes: step.notes ?? "",
    });
    setStepModalOpen(true);
  };

  const handleSaveStep = () => {
    if (!canManage) return;
    if (!stepForm.labelAr.trim() || !stepForm.effectiveFrom.trim()) {
      toast.error("يرجى إدخال اسم المرحلة وتاريخ بداية السريان");
      return;
    }
    if (editingStepId) {
      updateGosi((prev) => ({
        ...prev,
        steps: prev.steps
          .map((s) =>
            s.id === editingStepId
              ? {
                  ...s,
                  ...stepForm,
                  labelAr: stepForm.labelAr.trim(),
                  effectiveTo: stepForm.effectiveTo?.trim() || null,
                }
              : s,
          )
          .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
          .map((s, idx) => ({ ...s, stepOrder: idx + 1 })),
      }));
      toast.success("تم تحديث مرحلة تدرّج التأمينات بنجاح");
    } else {
      updateGosi((prev) => ({
        ...prev,
        steps: [
          ...prev.steps,
          {
            ...stepForm,
            id: `gosi_step_${Date.now()}`,
            stepOrder: prev.steps.length + 1,
            labelAr: stepForm.labelAr.trim(),
            effectiveTo: stepForm.effectiveTo?.trim() || null,
          },
        ]
          .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
          .map((s, idx) => ({ ...s, stepOrder: idx + 1 })),
      }));
      toast.success("تمت إضافة مرحلة تدرّج جديدة إلى سلسلة التأمينات");
    }
    setStepModalOpen(false);
  };

  const nextStepTotals = activeTodayResolution.nextScheduledStep
    ? getGosiStepTotals(activeTodayResolution.nextScheduledStep)
    : null;

  return (
    <div data-testid="gosi-gradual-schedule-panel" className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <h4 className="text-sm font-black text-foreground flex items-center gap-2">
            <ShieldCheck className="h-4.5 w-4.5 text-primary" />
            سلسلة تدرّج التأمينات الاجتماعية (النظام السعودي الجديد م/273)
          </h4>
          <p className="text-xs text-muted-foreground mt-0.5">
            تدرّج آلي سنوي للمشتركين السعوديين الجدد (من 3 يوليو 2024م) بواقع +0.5% كل 1 يوليو حتى الاستقرار عند 11.75% للموظف و13.75% للمنشأة في 2028م.
          </p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                updateState((prev) => ({
                  ...prev,
                  gosiSchedule: createDefaultGosiGradualScheduleConfig(),
                }));
                toast.success("تمت استعادة الجدول الرسمي لنظام التأمينات الاجتماعية (2024–2028)");
              }}
              className="rounded-full text-xs font-bold gap-1.5 h-8 px-3 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              الجدول الرسمي (م/273)
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={openAddStep}
              className="rounded-full text-xs font-bold gap-1.5 h-8 px-3.5 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              إضافة مرحلة
            </Button>
          </div>
        )}
      </div>

      {/* 4-Card KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-primary/25 bg-primary/5 p-3.5">
          <div className="text-[10px] font-bold text-primary">المرحلة السارية حالياً (للجدد)</div>
          <div className="text-sm font-black text-foreground mt-1">
            {activeTodayResolution.matchedStep?.labelAr || "نسبة ثابتة"}
          </div>
          <div className="text-[11px] font-mono font-bold text-primary mt-0.5">
            موظف {activeTodayResolution.employeePct}% • منشأة {activeTodayResolution.employerPct}%
          </div>
        </div>

        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-3.5">
          <div className="text-[10px] font-bold text-amber-800 flex items-center gap-1">
            <CalendarClock className="h-3 w-3" />
            الانتقال التلقائي القادم
          </div>
          {activeTodayResolution.nextScheduledStep && nextStepTotals ? (
            <>
              <div className="text-sm font-black font-mono text-amber-900 mt-1">
                {activeTodayResolution.nextScheduledStep.effectiveFrom}
              </div>
              <div className="text-[11px] font-mono font-bold text-amber-800 mt-0.5">
                موظف {nextStepTotals.employeePct}% • منشأة {nextStepTotals.employerPct}%
              </div>
            </>
          ) : (
            <div className="text-xs font-bold text-emerald-700 mt-1.5">
              وصلت السلسلة للسقف النهائي (11.75% / 13.75%)
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-3.5">
          <div className="text-[10px] font-bold text-muted-foreground">المشتركون القدامى / المقيمون</div>
          <div className="text-xs font-black font-mono text-foreground mt-1">
            قدامى: {config.legacySaudiEmployeePct}% / {config.legacySaudiEmployerPct}%
          </div>
          <div className="text-[11px] font-mono text-muted-foreground mt-0.5">
            مقيم: {config.nonSaudiEmployeePct}% موظف • {config.nonSaudiEmployerPct}% منشأة
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3.5">
          <div className="text-[10px] font-bold text-emerald-800 flex items-center gap-1">
            <Users className="h-3 w-3" />
            توزيع موظفي المنشأة ({employeeCohortStats.total})
          </div>
          <div className="text-xs font-black font-mono text-emerald-900 mt-1">
            جدد بالتدرج: {employeeCohortStats.newEntrants} • قدامى: {employeeCohortStats.legacySaudi}
          </div>
          <div className="text-[11px] font-mono text-emerald-800 mt-0.5">
            غير سعوديين (أخطار 2%): {employeeCohortStats.nonSaudi}
          </div>
        </div>
      </div>

      {/* Main Gradual Progression Chain Table */}
      <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="classera-table-head">
                <th className="py-2.5 px-3 text-start">المرحلة</th>
                <th className="py-2.5 px-3 text-start">فترة السريان</th>
                <th className="py-2.5 px-3 text-center">معاشات (موظف)</th>
                <th className="py-2.5 px-3 text-center">ساند (موظف)</th>
                <th className="py-2.5 px-3 text-center">إجمالي الموظف</th>
                <th className="py-2.5 px-3 text-center">معاشات (منشأة)</th>
                <th className="py-2.5 px-3 text-center">ساند + أخطار</th>
                <th className="py-2.5 px-3 text-center">إجمالي المنشأة</th>
                <th className="py-2.5 px-3 text-center">الإجمالي الكلي</th>
                <th className="py-2.5 px-3 text-start">الحالة</th>
                <th className="py-2.5 px-3 text-end">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {sortedSteps.map((step, idx) => {
                const totals = getGosiStepTotals(step);
                const isCurrent = activeTodayResolution.matchedStep?.id === step.id;
                const isPast = Boolean(step.effectiveTo && todayIso > step.effectiveTo);
                return (
                  <tr
                    key={step.id}
                    className={`classera-table-row ${isCurrent ? "bg-primary/[0.06]" : ""}`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-5 w-5 rounded-md font-mono font-black text-[10px] flex items-center justify-center shrink-0 ${
                            isCurrent
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span className="font-bold text-foreground">{step.labelAr}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                      {step.effectiveFrom} ← {step.effectiveTo || "مفتوح"}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono">{step.employeePensionPct}%</td>
                    <td className="py-2.5 px-3 text-center font-mono text-muted-foreground">
                      {step.employeeSanedPct}%
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-black text-rose-700">
                      {totals.employeePct}%
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono">{step.employerPensionPct}%</td>
                    <td className="py-2.5 px-3 text-center font-mono text-muted-foreground">
                      {Math.round((step.employerSanedPct + step.employerHazardsPct) * 100) / 100}%
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-black text-primary">
                      {totals.employerPct}%
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold">
                      {totals.totalPct}%
                    </td>
                    <td className="py-2.5 px-3">
                      {isCurrent ? (
                        <Badge
                          variant="outline"
                          className="rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-300 gap-1"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          سارية الآن
                        </Badge>
                      ) : isPast ? (
                        <Badge variant="outline" className="rounded-full text-[10px] bg-muted text-muted-foreground">
                          منتهية
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="rounded-full text-[10px] font-bold bg-blue-500/10 text-blue-700 border-blue-300"
                        >
                          قادمة
                        </Badge>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center justify-end gap-1">
                        {canManage && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => openEditStep(step)}
                              className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                updateGosi((prev) => ({
                                  ...prev,
                                  steps: prev.steps
                                    .filter((s) => s.id !== step.id)
                                    .map((s, i) => ({ ...s, stepOrder: i + 1 })),
                                }));
                                toast.success("تم حذف المرحلة من السلسلة");
                              }}
                              className="h-7 w-7 p-0 rounded-lg text-destructive hover:text-destructive cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom 2-Column Organized Strip: Statutory Constants + Interactive Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Statutory Thresholds & Auto-Advance Settings */}
        <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-3 text-xs">
          <div className="font-black text-foreground flex items-center justify-between border-b border-border/60 pb-2">
            <span>ضوابط الوعاء والحد الفاصل (الأساسي + بدل السكن)</span>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-primary cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={config.autoAdvanceEmployees}
                onChange={(e) =>
                  updateGosi((prev) => ({ ...prev, autoAdvanceEmployees: e.target.checked }))
                }
                className="h-3.5 w-3.5 rounded accent-primary"
              />
              ترقية تلقائية سنوية في 1 يوليو
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">تاريخ الحد الفاصل للجدد</label>
              <input
                type="date"
                dir="ltr"
                disabled={!canManage}
                value={config.newEntrantCutoffDate}
                onChange={(e) =>
                  updateGosi((prev) => ({ ...prev, newEntrantCutoffDate: e.target.value }))
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-1.5 font-mono font-bold text-right"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">سقف الأجر الخاضع (ر.س)</label>
              <input
                type="number"
                min={1500}
                step={500}
                disabled={!canManage}
                value={config.maxContributoryWage}
                onChange={(e) =>
                  updateGosi((prev) => ({
                    ...prev,
                    maxContributoryWage: Math.max(1500, Number(e.target.value) || 45000),
                  }))
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-1.5 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">الحد الأدنى للسعودي (ر.س)</label>
              <input
                type="number"
                min={0}
                step={100}
                disabled={!canManage}
                value={config.minContributoryWageSaudi}
                onChange={(e) =>
                  updateGosi((prev) => ({
                    ...prev,
                    minContributoryWageSaudi: Math.max(0, Number(e.target.value) || 1500),
                  }))
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-1.5 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-muted-foreground">الحد الأدنى للمقيم (ر.س)</label>
              <input
                type="number"
                min={0}
                step={100}
                disabled={!canManage}
                value={config.minContributoryWageNonSaudi}
                onChange={(e) =>
                  updateGosi((prev) => ({
                    ...prev,
                    minContributoryWageNonSaudi: Math.max(0, Number(e.target.value) || 400),
                  }))
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-1.5 font-mono font-bold"
              />
            </div>
          </div>
        </div>

        {/* Interactive GOSI Simulator */}
        <div
          data-testid="gosi-gradual-simulator"
          className="rounded-2xl border border-primary/25 bg-primary/[0.03] p-4 space-y-3 text-xs"
        >
          <div className="font-black text-foreground flex items-center gap-1.5 border-b border-primary/15 pb-2">
            <Calculator className="h-4 w-4 text-primary" />
            حاسبة محاكاة سلسلة التأمينات (اختبر أي سنة وراتب)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="space-y-1 col-span-2">
              <label className="font-bold text-muted-foreground">فئة الموظف</label>
              <select
                value={simCohort}
                onChange={(e) => setSimCohort(e.target.value as GosiEmployeeCohort)}
                className="w-full rounded-xl border border-border bg-background px-2.5 py-1.5 font-bold"
              >
                <option value="saudi_new_entrant">سعودي — ملتحق جديد (تدرّج 2024–2028)</option>
                <option value="saudi_legacy">سعودي — مشترك قديم (ثابت 9.75%)</option>
                <option value="non_saudi">غير سعودي (أخطار مهنية 2%)</option>
              </select>
            </div>
            <div className="space-y-1 col-span-2">
              <label className="font-bold text-muted-foreground">تاريخ المسير</label>
              <input
                type="date"
                dir="ltr"
                value={simPayrollDate}
                onChange={(e) => setSimPayrollDate(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-2.5 py-1.5 font-mono font-bold text-right"
              />
            </div>
            <div className="space-y-1 col-span-2">
              <label className="font-bold text-muted-foreground">الراتب الأساسي (ر.س)</label>
              <input
                type="number"
                min={0}
                step={500}
                value={simBasic}
                onChange={(e) => setSimBasic(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-border bg-background px-2.5 py-1.5 font-mono font-bold"
              />
            </div>
            <div className="space-y-1 col-span-2">
              <label className="font-bold text-muted-foreground">بدل السكن (ر.س)</label>
              <input
                type="number"
                min={0}
                step={250}
                value={simHousing}
                onChange={(e) => setSimHousing(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-border bg-background px-2.5 py-1.5 font-mono font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-xl bg-card border border-border/70 p-2.5 text-center">
            <div>
              <div className="text-[10px] text-muted-foreground">وعاء الاشتراك</div>
              <div className="text-xs font-black font-mono text-foreground mt-0.5">
                {fmtNum(simResult.contributoryWage)} ر.س
              </div>
            </div>
            <div className="border-x border-border/60">
              <div className="text-[10px] text-muted-foreground">
                استقطاع الموظف ({simResult.employeePct}%)
              </div>
              <div className="text-xs font-black font-mono text-rose-700 mt-0.5">
                {fmtNum(simResult.employeeAmount)} ر.س
              </div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">
                حصة المنشأة ({simResult.employerPct}%)
              </div>
              <div className="text-xs font-black font-mono text-primary mt-0.5">
                {fmtNum(simResult.employerAmount)} ر.س
              </div>
            </div>
          </div>

          {simResult.nextScheduledStep && (
            <div className="text-[11px] font-semibold text-primary flex items-center gap-1.5">
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              <span>
                الانتقال التالي للموظف في{" "}
                <strong className="font-mono">{simResult.nextScheduledStep.effectiveFrom}</strong>{" "}
                إلى{" "}
                <strong className="font-mono">
                  {getGosiStepTotals(simResult.nextScheduledStep).employeePct}%
                </strong>{" "}
                للموظف و{" "}
                <strong className="font-mono">
                  {getGosiStepTotals(simResult.nextScheduledStep).employerPct}%
                </strong>{" "}
                للمنشأة.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit GOSI Step Dialog */}
      <Dialog open={stepModalOpen} onOpenChange={setStepModalOpen}>
        <DialogContent className="max-w-lg rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingStepId ? "تعديل مرحلة تدرّج التأمينات" : "إضافة مرحلة تدرّج جديدة"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              حدد فترة السريان ونسب المعاشات وساند والأخطار المهنية لكل من الموظف والمنشأة.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2 text-xs">
            <div className="space-y-1 sm:col-span-2">
              <label className="font-bold">اسم المرحلة *</label>
              <input
                type="text"
                value={stepForm.labelAr}
                onChange={(e) => setStepForm({ ...stepForm, labelAr: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">تاريخ بداية السريان *</label>
              <input
                type="date"
                dir="ltr"
                value={stepForm.effectiveFrom}
                onChange={(e) => setStepForm({ ...stepForm, effectiveFrom: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-right"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">تاريخ النهاية (فارغ = مفتوح)</label>
              <input
                type="date"
                dir="ltr"
                value={stepForm.effectiveTo || ""}
                onChange={(e) =>
                  setStepForm({ ...stepForm, effectiveTo: e.target.value || null })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-right"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">معاشات الموظف (%)</label>
              <input
                type="number"
                step={0.25}
                min={0}
                value={stepForm.employeePensionPct}
                onChange={(e) =>
                  setStepForm({ ...stepForm, employeePensionPct: Number(e.target.value) || 0 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">ساند الموظف (%)</label>
              <input
                type="number"
                step={0.05}
                min={0}
                value={stepForm.employeeSanedPct}
                onChange={(e) =>
                  setStepForm({ ...stepForm, employeeSanedPct: Number(e.target.value) || 0 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">معاشات المنشأة (%)</label>
              <input
                type="number"
                step={0.25}
                min={0}
                value={stepForm.employerPensionPct}
                onChange={(e) =>
                  setStepForm({ ...stepForm, employerPensionPct: Number(e.target.value) || 0 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">ساند المنشأة (%)</label>
              <input
                type="number"
                step={0.05}
                min={0}
                value={stepForm.employerSanedPct}
                onChange={(e) =>
                  setStepForm({ ...stepForm, employerSanedPct: Number(e.target.value) || 0 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="font-bold">أخطار مهنية على المنشأة (%)</label>
              <input
                type="number"
                step={0.25}
                min={0}
                value={stepForm.employerHazardsPct}
                onChange={(e) =>
                  setStepForm({ ...stepForm, employerHazardsPct: Number(e.target.value) || 0 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setStepModalOpen(false)} className="rounded-full text-xs font-bold px-4">
              إلغاء
            </Button>
            <Button type="button" onClick={handleSaveStep} className="rounded-full text-xs font-bold px-5">
              حفظ المرحلة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
