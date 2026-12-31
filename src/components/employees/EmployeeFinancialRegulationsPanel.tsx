import React, { useMemo, useState } from "react";
import {
  Shield,
  Plus,
  Trash2,
  Building2,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  TrendingUp,
  Coins,
  Save,
} from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { toast } from "sonner";
import type { Employee } from "../../types";
import {
  BANK_FEE_BEARER_LABELS_AR,
  DEDUCTION_CATEGORY_LABELS_AR,
  computeEarningPreviewAmount,
  type BasicDataSetupState,
  type GosiEmployeeCohort,
} from "../../lib/domains/setup/basic-data-setup-store";
import {
  buildAllowanceFromRegulation,
  buildDeductionFromRegulation,
  computeDeductionPreviewAmount,
  computeEmployeeFinancialRegulationSummary,
} from "../../lib/domains/employees/employee-regulations-binding";

interface EmployeeFinancialRegulationsPanelProps {
  employee: Employee;
  formData: Partial<Employee>;
  setFormData: React.Dispatch<React.SetStateAction<Partial<Employee>>>;
  isEditing: boolean;
  canEdit: boolean;
  setupState: BasicDataSetupState;
  onQuickSavePatch: (patch: Partial<Employee>, successMsg: string) => Promise<boolean>;
}

export const EmployeeFinancialRegulationsPanel: React.FC<
  EmployeeFinancialRegulationsPanelProps
> = ({
  employee,
  formData,
  setFormData,
  isEditing,
  canEdit,
  setupState,
  onQuickSavePatch,
}) => {
  const effectiveEmp = useMemo<Partial<Employee>>(
    () => ({
      ...employee,
      ...(isEditing ? formData : {}),
      customAllowances: isEditing
        ? (formData.customAllowances ?? employee.customAllowances ?? [])
        : (employee.customAllowances ?? []),
      customDeductions: isEditing
        ? (formData.customDeductions ?? employee.customDeductions ?? [])
        : (employee.customDeductions ?? []),
    }),
    [employee, formData, isEditing],
  );

  const summary = useMemo(
    () =>
      computeEmployeeFinancialRegulationSummary({
        employee: effectiveEmp,
        setupState,
      }),
    [effectiveEmp, setupState],
  );

  const activeEarningsRegs = useMemo(
    () => (setupState.earningsRegulations ?? []).filter((r) => r.isActive),
    [setupState.earningsRegulations],
  );
  const activeDeductionsRegs = useMemo(
    () => (setupState.deductionsRegulations ?? []).filter((r) => r.isActive),
    [setupState.deductionsRegulations],
  );
  const activeBankRules = useMemo(
    () => (setupState.bankCommissions ?? []).filter((b) => b.isActive),
    [setupState.bankCommissions],
  );

  // Add Allowance from Earnings Regulation state
  const [selectedEarningRegId, setSelectedEarningRegId] = useState<string>("");
  const [overrideAllowanceAmount, setOverrideAllowanceAmount] = useState<string>("");

  // Add Deduction from Deductions Regulation state
  const [selectedDeductionRegId, setSelectedDeductionRegId] = useState<string>("");
  const [overrideDeductionAmount, setOverrideDeductionAmount] = useState<string>("");

  // Quick Bank & GOSI inline saving
  const [gosiRegDateInput, setGosiRegDateInput] = useState(
    employee.gosiRegistrationDate || employee.hireDate || "",
  );
  const [gosiCohortInput, setGosiCohortInput] = useState<"" | GosiEmployeeCohort>(
    employee.gosiCohortOverride || "",
  );
  const [isEditingGosiConfig, setIsEditingGosiConfig] = useState(false);

  const selectedEarningReg = activeEarningsRegs.find((r) => r.id === selectedEarningRegId);
  const selectedDeductionReg = activeDeductionsRegs.find((r) => r.id === selectedDeductionRegId);

  const handleAddAllowanceFromRegulation = async () => {
    if (!canEdit || !selectedEarningReg) {
      toast.error("يرجى اختيار بدل من لائحة الاستحقاقات أولاً");
      return;
    }
    const built = buildAllowanceFromRegulation(selectedEarningReg, summary.basicSalary);
    if (overrideAllowanceAmount.trim() !== "") {
      const parsed = Number(overrideAllowanceAmount);
      if (Number.isFinite(parsed) && parsed >= 0) {
        built.amount = Math.round(parsed);
      }
    }
    const nextAllowances = [...(effectiveEmp.customAllowances ?? []), built];
    const nextOther = nextAllowances.reduce((s, a) => s + (Number(a.amount) || 0), 0);
    const nextTotal =
      summary.basicSalary + summary.housingAllowance + summary.transportAllowance + nextOther;

    setFormData((prev) => ({
      ...prev,
      customAllowances: nextAllowances,
      otherAllowances: nextOther,
      totalSalary: nextTotal,
    }));

    if (!isEditing) {
      await onQuickSavePatch(
        {
          customAllowances: nextAllowances,
          otherAllowances: nextOther,
          totalSalary: nextTotal,
        },
        `تمت إضافة «${built.name}» من لائحة الاستحقاقات بنجاح`,
      );
    } else {
      toast.success(`تمت إضافة «${built.name}» — اضغط حفظ التعديلات للاعتماد`);
    }
    setSelectedEarningRegId("");
    setOverrideAllowanceAmount("");
  };

  const handleRemoveAllowance = async (id: string) => {
    if (!canEdit) return;
    const nextAllowances = (effectiveEmp.customAllowances ?? []).filter((a) => a.id !== id);
    const nextOther = nextAllowances.reduce((s, a) => s + (Number(a.amount) || 0), 0);
    const nextTotal =
      summary.basicSalary + summary.housingAllowance + summary.transportAllowance + nextOther;
    setFormData((prev) => ({
      ...prev,
      customAllowances: nextAllowances,
      otherAllowances: nextOther,
      totalSalary: nextTotal,
    }));
    if (!isEditing) {
      await onQuickSavePatch(
        { customAllowances: nextAllowances, otherAllowances: nextOther, totalSalary: nextTotal },
        "تم حذف البدل من ملف الموظف",
      );
    }
  };

  const handleAddDeductionFromRegulation = async () => {
    if (!canEdit || !selectedDeductionReg) {
      toast.error("يرجى اختيار بند من لائحة الاستقطاعات أولاً");
      return;
    }
    const built = buildDeductionFromRegulation(
      selectedDeductionReg,
      summary.basicSalary,
      summary.grossSalary,
    );
    if (overrideDeductionAmount.trim() !== "") {
      const parsed = Number(overrideDeductionAmount);
      if (Number.isFinite(parsed) && parsed >= 0) {
        built.amount = Math.round(parsed);
      }
    }
    const nextDeductions = [...(effectiveEmp.customDeductions ?? []), built];
    setFormData((prev) => ({ ...prev, customDeductions: nextDeductions }));
    if (!isEditing) {
      await onQuickSavePatch(
        { customDeductions: nextDeductions },
        `تمت إضافة استقطاع «${built.name}» من لائحة الاستقطاعات بنجاح`,
      );
    } else {
      toast.success(`تمت إضافة «${built.name}» — اضغط حفظ التعديلات للاعتماد`);
    }
    setSelectedDeductionRegId("");
    setOverrideDeductionAmount("");
  };

  const handleRemoveDeduction = async (id: string) => {
    if (!canEdit) return;
    const nextDeductions = (effectiveEmp.customDeductions ?? []).filter((d) => d.id !== id);
    setFormData((prev) => ({ ...prev, customDeductions: nextDeductions }));
    if (!isEditing) {
      await onQuickSavePatch({ customDeductions: nextDeductions }, "تم حذف الاستقطاع من ملف الموظف");
    }
  };

  const handleQuickBankRuleSelect = async (bankNameAr: string) => {
    const matched = activeBankRules.find((b) => b.bankNameAr === bankNameAr);
    const nextCommissionStatus: "deducted" | "not_deducted" =
      matched?.feeBearer === "employee" ? "deducted" : "not_deducted";
    setFormData((prev) => ({
      ...prev,
      bankName: bankNameAr,
      bankCommissionStatus: nextCommissionStatus,
    }));
    if (!isEditing && canEdit && !employee.lockBankData) {
      await onQuickSavePatch(
        {
          bankName: bankNameAr,
          bankCommissionStatus: nextCommissionStatus,
        },
        `تم ربط الموظف بـ «${bankNameAr}» وقواعد العمولات البنكية بنجاح`,
      );
    }
  };

  const handleSaveGosiConfig = async () => {
    if (!canEdit) return;
    const nextCohort = gosiCohortInput || undefined;
    const recomputed = computeEmployeeFinancialRegulationSummary({
      employee: {
        ...effectiveEmp,
        gosiRegistrationDate: gosiRegDateInput || undefined,
        gosiCohortOverride: nextCohort,
      },
      setupState,
    });
    const ok = await onQuickSavePatch(
      {
        gosiRegistrationDate: gosiRegDateInput || undefined,
        gosiCohortOverride: nextCohort,
        gosiEmployeeDeduction: recomputed.gosi.employeeAmount,
        gosiEmployerContribution: recomputed.gosi.employerAmount,
        gosiDeductionPercentage: recomputed.gosi.employeePct,
      },
      "تم تحديث شريحة وتدرّج التأمينات الاجتماعية (GOSI) بنجاح",
    );
    if (ok) {
      setIsEditingGosiConfig(false);
    }
  };

  return (
    <div className="sm:col-span-4 space-y-4 pt-2">
      {/* 1. Bank Commission Regulation Live Card */}
      <div
        data-testid="employee-bank-commission-regulation-card"
        className="rounded-2xl border border-sky-300/70 bg-sky-500/5 p-4 space-y-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-black text-sky-900 dark:text-sky-200">
            <Building2 className="h-4 w-4 text-sky-600" />
            <span>الربط الحيّ بـ «تهيئة العمولات البنكية» (WPS والتحويلات)</span>
          </div>
          <Badge variant="outline" className="text-[10px] font-bold border-sky-300 text-sky-700 bg-card">
            {summary.bankCommission.matchedRule
              ? `مربوط ببنك: ${summary.bankCommission.bankNameAr}`
              : "اختر بنكاً من اللائحة للربط التلقائي"}
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          {canEdit && !employee.lockBankData && (
            <div className="space-y-1 sm:col-span-2">
              <label className="text-[10px] font-bold text-muted-foreground">
                اختيار البنك من لائحة العمولات البنكية
              </label>
              <select
                data-testid="employee-bank-regulation-select"
                value={
                  activeBankRules.find((b) => b.bankNameAr === (effectiveEmp.bankName || ""))
                    ?.bankNameAr || ""
                }
                onChange={(e) => {
                  if (e.target.value) void handleQuickBankRuleSelect(e.target.value);
                }}
                className="w-full h-9 rounded-xl border border-border/80 bg-card px-2.5 text-xs font-bold"
              >
                <option value="">
                  {effectiveEmp.bankName
                    ? `${effectiveEmp.bankName} (اختر لتحديث الربط)`
                    : "— اختر البنك المعتمد من اللائحة —"}
                </option>
                {activeBankRules.map((b) => (
                  <option key={b.id} value={b.bankNameAr}>
                    {b.bankNameAr} — WPS: {b.wpsFileFee} ر.س ({BANK_FEE_BEARER_LABELS_AR[b.feeBearer]})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="rounded-xl bg-card border border-border/60 p-2.5">
            <span className="text-[10px] text-muted-foreground font-bold block">
              رسوم WPS / داخلي / محلي
            </span>
            <span className="font-mono font-black text-foreground">
              {summary.bankCommission.wpsFileFee} / {summary.bankCommission.sameBankFee} /{" "}
              {summary.bankCommission.localBankFee} ر.س
            </span>
          </div>

          <div className="rounded-xl bg-card border border-border/60 p-2.5">
            <span className="text-[10px] text-muted-foreground font-bold block">
              الجهة المتحملة للعمولة
            </span>
            <span className="font-bold text-primary block truncate">
              {summary.bankCommission.feeBearerLabelAr}
            </span>
            {summary.bankCommission.employeeFeeDeduction > 0 && (
              <span className="text-[10px] font-mono text-rose-600 font-bold block">
                استقطاع من الموظف: -{summary.bankCommission.employeeFeeDeduction} ر.س
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 2. Earnings & Deductions Regulation Live CRUD Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        {/* Earnings Regulation (البدلات والاستحقاقات) */}
        <div
          data-testid="employee-earnings-regulation-card"
          className="rounded-2xl border border-emerald-500/35 bg-emerald-500/5 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-emerald-500/20 pb-2">
            <span className="font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <Coins className="h-4 w-4 text-emerald-600" />
              البدلات والاستحقاقات (مرتبطة بـ «لائحة الاستحقاقات»)
            </span>
            <Badge className="bg-emerald-600 text-white text-[10px] font-mono">
              +{summary.customAllowancesTotal.toLocaleString()} ر.س
            </Badge>
          </div>

          {(effectiveEmp.customAllowances ?? []).length > 0 ? (
            <div className="space-y-2">
              {(effectiveEmp.customAllowances ?? []).map((alw) => (
                <div
                  key={alw.id}
                  className="rounded-xl bg-card border border-border/60 p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="space-y-0.5 min-w-0">
                    <span className="font-bold text-foreground block truncate">{alw.name}</span>
                    <div className="flex flex-wrap gap-1">
                      {alw.code && (
                        <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                          {alw.code}
                        </span>
                      )}
                      {alw.isTaxableGosi && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 font-bold">
                          خاضع لـ GOSI
                        </span>
                      )}
                      {alw.includeInEosb && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 font-bold">
                          مكافأة نهاية الخدمة
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono font-black text-emerald-700">
                      +{Number(alw.amount).toLocaleString()} ر.س
                    </span>
                    {canEdit && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => void handleRemoveAllowance(alw.id)}
                        className="h-7 w-7 rounded-full text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-[11px] text-center py-2">
              لا توجد بدلات إضافية مسجلة من لائحة الاستحقاقات بعد
            </p>
          )}

          {canEdit && (
            <div className="pt-2 border-t border-emerald-500/20 space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  data-testid="add-allowance-regulation-select"
                  value={selectedEarningRegId}
                  onChange={(e) => {
                    setSelectedEarningRegId(e.target.value);
                    const reg = activeEarningsRegs.find((r) => r.id === e.target.value);
                    if (reg) {
                      setOverrideAllowanceAmount(
                        String(computeEarningPreviewAmount(reg, summary.basicSalary)),
                      );
                    }
                  }}
                  className="flex-1 h-9 rounded-xl border border-border/80 bg-card px-2.5 text-xs font-bold"
                >
                  <option value="">+ اختر بدلاً من لائحة الاستحقاقات...</option>
                  {activeEarningsRegs.map((reg) => (
                    <option key={reg.id} value={reg.id}>
                      {reg.nameAr} (
                      {reg.calcType === "percent_of_basic"
                        ? `${reg.defaultValue}% = ${computeEarningPreviewAmount(reg, summary.basicSalary)} ر.س`
                        : `${reg.defaultValue} ر.س`}
                      )
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  value={overrideAllowanceAmount}
                  onChange={(e) => setOverrideAllowanceAmount(e.target.value)}
                  placeholder="المبلغ (ر.س)"
                  className="w-28 h-9 rounded-xl border border-border/80 bg-card px-2.5 font-mono font-bold text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={!selectedEarningRegId}
                  onClick={() => void handleAddAllowanceFromRegulation()}
                  data-testid="add-allowance-regulation-btn"
                  className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  إضافة
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Deductions Regulation (الاستقطاعات الثابتة وسقف المادة 93) */}
        <div
          data-testid="employee-deductions-regulation-card"
          className="rounded-2xl border border-rose-500/35 bg-rose-500/5 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 border-b border-rose-500/20 pb-2">
            <span className="font-black text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              الاستقطاعات الثابتة (مرتبطة بـ «لائحة الاستقطاعات» وم93)
            </span>
            <Badge className="bg-rose-600 text-white text-[10px] font-mono">
              -{summary.customDeductionsTotal.toLocaleString()} ر.س
            </Badge>
          </div>

          {summary.exceedsArt93Cap ? (
            <div className="rounded-xl bg-rose-500/15 border border-rose-400 px-3 py-2 text-[11px] font-bold text-rose-800 dark:text-rose-200">
              تحذير المادة (93): الاستقطاعات الخاضعة للسقف ({summary.art93DeductionsTotal.toLocaleString()} ر.س) تتجاوز الحد الأقصى النظامي 50% ({summary.art93CapLimit.toLocaleString()} ر.س)!
            </div>
          ) : summary.exceedsArt93Alert ? (
            <div className="rounded-xl bg-amber-500/15 border border-amber-400/70 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-200">
              ملاحظة المادة (93): الاستقطاعات تتجاوز 10% من الأجر ({summary.art93StandardAlertLimit.toLocaleString()} ر.س) — تأكد من موافقة الموظف الخطية.
            </div>
          ) : null}

          {(effectiveEmp.customDeductions ?? []).length > 0 ? (
            <div className="space-y-2">
              {(effectiveEmp.customDeductions ?? []).map((ded) => (
                <div
                  key={ded.id}
                  className="rounded-xl bg-card border border-border/60 p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="space-y-0.5 min-w-0">
                    <span className="font-bold text-foreground block truncate">{ded.name}</span>
                    <div className="flex flex-wrap gap-1">
                      {ded.category && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-bold">
                          {DEDUCTION_CATEGORY_LABELS_AR[ded.category as keyof typeof DEDUCTION_CATEGORY_LABELS_AR] ||
                            ded.category}
                        </span>
                      )}
                      {ded.subjectToArt93Cap !== false && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-700 font-bold">
                          سقف م93
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono font-black text-rose-700">
                      -{Number(ded.amount).toLocaleString()} ر.س
                    </span>
                    {canEdit && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => void handleRemoveDeduction(ded.id)}
                        className="h-7 w-7 rounded-full text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-[11px] text-center py-2">
              لا توجد استقطاعات إضافية ثابتة مسجلة من لائحة الاستقطاعات
            </p>
          )}

          {canEdit && (
            <div className="pt-2 border-t border-rose-500/20 space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  data-testid="add-deduction-regulation-select"
                  value={selectedDeductionRegId}
                  onChange={(e) => {
                    setSelectedDeductionRegId(e.target.value);
                    const reg = activeDeductionsRegs.find((r) => r.id === e.target.value);
                    if (reg) {
                      setOverrideDeductionAmount(
                        String(
                          computeDeductionPreviewAmount(
                            reg,
                            summary.basicSalary,
                            summary.grossSalary,
                          ),
                        ),
                      );
                    }
                  }}
                  className="flex-1 h-9 rounded-xl border border-border/80 bg-card px-2.5 text-xs font-bold"
                >
                  <option value="">+ اختر استقطاعاً من لائحة الاستقطاعات...</option>
                  {activeDeductionsRegs.map((reg) => (
                    <option key={reg.id} value={reg.id}>
                      {reg.nameAr} (
                      {computeDeductionPreviewAmount(reg, summary.basicSalary, summary.grossSalary)} ر.س)
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  value={overrideDeductionAmount}
                  onChange={(e) => setOverrideDeductionAmount(e.target.value)}
                  placeholder="المبلغ (ر.س)"
                  className="w-28 h-9 rounded-xl border border-border/80 bg-card px-2.5 font-mono font-bold text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={!selectedDeductionRegId}
                  onClick={() => void handleAddDeductionFromRegulation()}
                  data-testid="add-deduction-regulation-btn"
                  className="h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3 gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  إضافة
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Live GOSI 2024–2028 Gradual Schedule Card (Replaces hardcoded 9.75% / 11.75%) */}
      <div
        data-testid="employee-gosi-gradient-card"
        className="rounded-2xl border border-emerald-300 bg-emerald-500/10 p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <span className="font-black text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5 text-xs">
              <Shield className="h-4 w-4 text-emerald-600" />
              التأمينات الاجتماعية (GOSI) — مربوط حياً بسلسلة التدرّج (2024–2028) • رقم:{" "}
              {employee.gosiNumber || "غير مسجل"}
            </span>
            <span className="text-[11px] font-bold text-emerald-800/90 dark:text-emerald-300 block">
              {summary.gosi.cohortLabelAr}
              {summary.gosi.matchedStep ? ` • ${summary.gosi.matchedStep.labelAr}` : ""}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Badge className="bg-emerald-600 text-white text-[10px] rounded-full">
              وعاء الاشتراك: {summary.gosi.contributoryWage.toLocaleString()} ر.س
            </Badge>
            {canEdit && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIsEditingGosiConfig((v) => !v)}
                className="h-7 rounded-full text-[11px] font-bold px-2.5 bg-card"
              >
                {isEditingGosiConfig ? "إغلاق" : "ضبط شريحة GOSI"}
              </Button>
            )}
          </div>
        </div>

        {isEditingGosiConfig && canEdit && (
          <div className="rounded-xl bg-card border border-emerald-300/70 p-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-muted-foreground">
                تاريخ أول تسجيل بالتأمينات (الفاصل: 2024-07-03)
              </label>
              <input
                type="date"
                value={gosiRegDateInput}
                onChange={(e) => setGosiRegDateInput(e.target.value)}
                className="w-full h-9 rounded-xl border border-border/80 bg-muted/30 px-2.5 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-muted-foreground">
                تصنيف الاشتراك (اختياري)
              </label>
              <select
                value={gosiCohortInput}
                onChange={(e) => setGosiCohortInput(e.target.value as "" | GosiEmployeeCohort)}
                className="w-full h-9 rounded-xl border border-border/80 bg-muted/30 px-2.5 font-bold"
              >
                <option value="">تلقائي حسب الجنسية وتاريخ الاشتراك</option>
                <option value="saudi_legacy">سعودي — مشترك قديم (9.75% / 11.75%)</option>
                <option value="saudi_new_entrant">سعودي — ملتحق جديد (تدرّج 2024–2028)</option>
                <option value="non_saudi">غير سعودي — أخطار مهنية فقط (0% / 2%)</option>
              </select>
            </div>
            <div className="flex items-end">
              <Button
                type="button"
                size="sm"
                onClick={() => void handleSaveGosiConfig()}
                className="w-full h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1.5"
              >
                <Save className="h-3.5 w-3.5" />
                حفظ شريحة التأمينات
              </Button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs pt-1">
          <div className="bg-card/90 p-3 rounded-2xl border border-border/60">
            <span className="text-muted-foreground block text-[10px]">
              حصة الموظف ({summary.gosi.employeePct}%)
            </span>
            <span
              data-testid="gosi-employee-amount"
              className="font-mono font-bold text-destructive text-sm"
            >
              {summary.gosi.employeeAmount > 0
                ? `-${summary.gosi.employeeAmount.toLocaleString()}`
                : "0"}{" "}
              ر.س
            </span>
          </div>
          <div className="bg-card/90 p-3 rounded-2xl border border-border/60">
            <span className="text-muted-foreground block text-[10px]">
              حصة المنشأة ({summary.gosi.employerPct}%)
            </span>
            <span className="font-mono font-bold text-emerald-700 text-sm">
              +{summary.gosi.employerAmount.toLocaleString()} ر.س
            </span>
          </div>
          <div className="bg-card/90 p-3 rounded-2xl border border-border/60">
            <span className="text-muted-foreground block text-[10px]">
              إجمالي الاستقطاعات + العمولة
            </span>
            <span className="font-mono font-bold text-rose-700 text-sm">
              -
              {(
                summary.gosi.employeeAmount +
                summary.customDeductionsTotal +
                summary.bankCommission.employeeFeeDeduction
              ).toLocaleString()}{" "}
              ر.س
            </span>
          </div>
          <div className="bg-card/90 p-3 rounded-2xl border border-primary/40">
            <span className="text-muted-foreground block text-[10px]">
              صافي الراتب المحوّل للحساب
            </span>
            <span
              data-testid="gosi-net-transferred-salary"
              className="font-mono font-black text-primary text-sm"
            >
              {summary.netTransferredSalary.toLocaleString()} ر.س
            </span>
          </div>
        </div>

        {summary.gosi.nextScheduledStep && (
          <div className="rounded-xl bg-card/80 border border-emerald-300/60 px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
              المرحلة القادمة بالتدرّج: {summary.gosi.nextScheduledStep.labelAr} (سريان:{" "}
              {summary.gosi.nextScheduledStep.effectiveFrom})
            </span>
            <span className="font-mono font-bold text-primary">
              موظف:{" "}
              {(
                summary.gosi.nextScheduledStep.employeePensionPct +
                summary.gosi.nextScheduledStep.employeeSanedPct
              ).toFixed(2)}
              % • منشأة:{" "}
              {(
                summary.gosi.nextScheduledStep.employerPensionPct +
                summary.gosi.nextScheduledStep.employerSanedPct +
                summary.gosi.nextScheduledStep.employerHazardsPct
              ).toFixed(2)}
              %
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
