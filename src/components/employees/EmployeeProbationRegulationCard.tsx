import React, { useMemo } from "react";
import { CheckCircle2, Clock, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import type { Employee } from "../../types";
import type { BasicDataSetupState } from "../../lib/domains/setup/basic-data-setup-store";
import { computeEmployeeProbationBinding } from "../../lib/domains/employees/employee-regulations-binding";

interface EmployeeProbationRegulationCardProps {
  employee: Employee;
  canEdit: boolean;
  setupState: BasicDataSetupState;
  onQuickSavePatch: (patch: Partial<Employee>, successMsg: string) => Promise<boolean>;
}

export const EmployeeProbationRegulationCard: React.FC<
  EmployeeProbationRegulationCardProps
> = ({ employee, canEdit, setupState, onQuickSavePatch }) => {
  const probation = useMemo(
    () => computeEmployeeProbationBinding({ employee, setupState }),
    [employee, setupState],
  );

  const handlePassProbation = async () => {
    await onQuickSavePatch(
      { probationStatus: "passed" },
      "تم اعتماد اجتياز الموظف لفترة التجربة بنجاح",
    );
  };

  const handleExtendProbation180 = async () => {
    const startMs = Date.parse(`${probation.startDate}T00:00:00Z`);
    const endIso = new Date(
      (Number.isFinite(startMs) ? startMs : Date.now()) + 180 * 86400000,
    )
      .toISOString()
      .slice(0, 10);
    await onQuickSavePatch(
      {
        probationDays: 180,
        probationEndDate: endIso,
        probationStatus: "extended",
      },
      "تم تمديد فترة التجربة إلى 180 يوماً وفق المادة (53) من نظام العمل",
    );
  };

  const handleWaiveProbation = async () => {
    await onQuickSavePatch(
      { probationDays: 0, probationStatus: "waived", probationEndDate: "" },
      "تم إلغاء فترة التجربة للموظف",
    );
  };

  const handleToggleChecklistTask = async (taskId: string) => {
    if (!canEdit) return;
    const todayIso = new Date().toISOString().slice(0, 10);
    const nextList = probation.checklist.map((item) =>
      item.id === taskId
        ? {
            ...item,
            completed: !item.completed,
            completedAt: !item.completed ? todayIso : undefined,
          }
        : item,
    );
    await onQuickSavePatch({ onboardingChecklist: nextList }, "تم تحديث قائمة مهام المباشرة والتهيئة");
  };

  return (
    <div
      data-testid="employee-probation-regulation-card"
      className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-indigo-600" />
          <div>
            <h3 className="font-black text-sm text-foreground">
              فترة التجربة وقائمة المباشرة (مرتبطة بـ «لائحة التهيئة وفترة التجربة» — م53)
            </h3>
            <span className="text-[11px] text-muted-foreground font-semibold">
              المدة القياسية باللائحة: {probation.defaultRegulationDays} يوماً • الحد الأقصى النظامي:{" "}
              {probation.maxStatutoryDays} يوماً
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className={`text-[11px] font-bold rounded-full ${
              probation.status === "passed" || probation.status === "waived"
                ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                : probation.status === "ending_soon" || probation.status === "completed"
                  ? "bg-amber-500/10 text-amber-700 border-amber-300"
                  : "bg-indigo-500/10 text-indigo-700 border-indigo-300"
            }`}
          >
            {probation.statusLabelAr}
          </Badge>
          {canEdit && probation.status !== "passed" && probation.status !== "waived" && (
            <>
              <Button
                type="button"
                size="sm"
                onClick={() => void handlePassProbation()}
                data-testid="pass-probation-btn"
                className="h-7 rounded-full text-[11px] font-bold px-3 bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                اعتماد الاجتياز
              </Button>
              {probation.canExtendTo180 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleExtendProbation180()}
                  data-testid="extend-probation-180-btn"
                  className="h-7 rounded-full text-[11px] font-bold px-3 border-amber-400/70 text-amber-800 dark:text-amber-300 gap-1"
                >
                  <Clock className="h-3.5 w-3.5" />
                  تمديد لـ 180 يوماً
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void handleWaiveProbation()}
                className="h-7 rounded-full text-[11px] font-bold px-2.5 text-muted-foreground hover:text-destructive gap-1"
              >
                <XCircle className="h-3.5 w-3.5" />
                إلغاء
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Probation Timeline Strip */}
      {probation.probationDays > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
            <span className="text-muted-foreground">
              بداية التجربة: <span className="font-mono text-foreground">{probation.startDate}</span>{" "}
              ➔ نهاية التجربة:{" "}
              <span className="font-mono text-primary">{probation.endDate || "—"}</span>
            </span>
            <span className="font-mono text-foreground">
              {probation.status === "passed"
                ? "مكتملة ومعتمدة"
                : `المتبقي: ${probation.daysRemaining} يوماً من أصل ${probation.probationDays} يوماً`}
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                probation.status === "passed"
                  ? "bg-emerald-500"
                  : probation.status === "ending_soon" || probation.status === "completed"
                    ? "bg-amber-500"
                    : "bg-indigo-600"
              }`}
              style={{ width: `${probation.status === "passed" ? 100 : probation.progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Onboarding Checklist */}
      <div className="space-y-2 pt-1">
        <div className="flex items-center justify-between text-[11px] font-black text-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            قائمة مهام المباشرة والتهيئة ({probation.checklistCompletedCount}/
            {probation.checklist.length})
          </span>
          <span className="font-mono text-primary">
            {Math.round((probation.checklistCompletedCount / Math.max(1, probation.checklist.length)) * 100)}%
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {probation.checklist.map((task) => (
            <button
              key={task.id}
              type="button"
              disabled={!canEdit}
              onClick={() => void handleToggleChecklistTask(task.id)}
              className={`rounded-2xl border p-3 text-right flex items-center justify-between gap-2 transition-colors ${
                task.completed
                  ? "bg-emerald-500/10 border-emerald-300/70 text-emerald-900 dark:text-emerald-200"
                  : "bg-muted/20 border-border/60 text-foreground hover:bg-muted/40"
              } ${canEdit ? "cursor-pointer" : "cursor-default"}`}
            >
              <span className={`font-semibold text-xs ${task.completed ? "line-through opacity-80" : ""}`}>
                {task.titleAr}
              </span>
              <span
                className={`h-5 w-5 rounded-full flex items-center justify-center shrink-0 ${
                  task.completed ? "bg-emerald-600 text-white" : "border border-border bg-card"
                }`}
              >
                {task.completed && <CheckCircle2 className="h-3.5 w-3.5" />}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
