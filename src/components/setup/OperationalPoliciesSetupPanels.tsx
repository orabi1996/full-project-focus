import React, { useMemo, useState } from "react";
import {
  Banknote,
  Building2,
  Calculator,
  CheckCircle2,
  Clock,
  Edit3,
  Landmark,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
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
import { ShiftDefinitionsSetupPanel } from "./ShiftDefinitionsSetupPanel";
import { AttendancePolicySetupPanel } from "./AttendancePolicySetupPanel";
import { GosiGradualSchedulePanel } from "./GosiGradualSchedulePanel";
import {
  BANK_FEE_BEARER_LABELS_AR,
  DEDUCTION_CALC_TYPE_LABELS_AR,
  DEDUCTION_CATEGORY_LABELS_AR,
  DEFAULT_BANK_COMMISSION_PRESETS,
  DEFAULT_DEDUCTIONS_REGULATION_PRESETS,
  DEFAULT_EARNINGS_REGULATION_PRESETS,
  DEFAULT_LOAN_POLICY_PRESETS,
  EARNING_CALC_TYPE_LABELS_AR,
  LOAN_CATEGORY_LABELS_AR,
  LOAN_MAX_AMOUNT_TYPE_LABELS_AR,
  computeEarningPreviewAmount,
  computeLoanMaxPreviewAmount,
  type BankCommissionRule,
  type BankFeeBearer,
  type BasicDataSetupState,
  type DeductionCalcType,
  type DeductionCategory,
  type DeductionRegulationItem,
  type EarningCalcType,
  type EarningRegulationItem,
  type LoanCategory,
  type LoanMaxAmountType,
  type LoanPolicyRule,
} from "../../lib/domains/setup/basic-data-setup-store";

interface PolicyPanelProps {
  state: BasicDataSetupState;
  updateState: (updater: (prev: BasicDataSetupState) => BasicDataSetupState) => void;
  canManage: boolean;
}

const fmtNum = (n: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Number.isFinite(n) ? n : 0);

// ============================================================================
// 1. لائحة الاستحقاقات (Earnings Regulation)
// ============================================================================

const emptyEarningForm: Omit<EarningRegulationItem, "id"> = {
  code: "",
  nameAr: "",
  nameEn: "",
  calcType: "fixed",
  defaultValue: 0,
  isTaxableGosi: false,
  includeInEosb: true,
  includeInLeavePay: true,
  includeInOvertimeBase: false,
  isRecurring: true,
  linkedGlAccountCode: "510203",
  isActive: true,
  notes: "",
};

export const EarningsRegulationPanel: React.FC<PolicyPanelProps> = ({
  state,
  updateState,
  canManage,
}) => {
  const [deductionSubTab, setDeductionSubTab] = useState<"items" | "gosi_schedule">("items");
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "gosi" | "eosb" | "recurring">("all");
  const [sampleBasic, setSampleBasic] = useState(10000);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<EarningRegulationItem, "id">>({ ...emptyEarningForm });

  const glAccounts = state.accountLinking.chartOfAccounts;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.earningsRegulations.filter((item) => {
      if (filterMode === "gosi" && !item.isTaxableGosi) return false;
      if (filterMode === "eosb" && !item.includeInEosb) return false;
      if (filterMode === "recurring" && !item.isRecurring) return false;
      if (!q) return true;
      return [item.code, item.nameAr, item.nameEn, item.linkedGlAccountCode]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [state.earningsRegulations, search, filterMode]);

  const stats = useMemo(() => {
    const active = state.earningsRegulations.filter((e) => e.isActive);
    return {
      total: state.earningsRegulations.length,
      activeCount: active.length,
      gosiCount: active.filter((e) => e.isTaxableGosi).length,
      eosbCount: active.filter((e) => e.includeInEosb).length,
    };
  }, [state.earningsRegulations]);

  const openAdd = () => {
    const nextNum = state.earningsRegulations.length + 1;
    setEditingId(null);
    setForm({
      ...emptyEarningForm,
      code: `ERN-${String(nextNum).padStart(3, "0")}`,
    });
    setModalOpen(true);
  };

  const openEdit = (item: EarningRegulationItem) => {
    setEditingId(item.id);
    setForm({
      code: item.code,
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      calcType: item.calcType,
      defaultValue: item.defaultValue,
      isTaxableGosi: item.isTaxableGosi,
      includeInEosb: item.includeInEosb,
      includeInLeavePay: item.includeInLeavePay,
      includeInOvertimeBase: item.includeInOvertimeBase,
      isRecurring: item.isRecurring,
      linkedGlAccountCode: item.linkedGlAccountCode,
      isActive: item.isActive,
      notes: item.notes ?? "",
    });
    setModalOpen(true);
  };

  const handleSave = () => {
    if (!canManage) return;
    if (!form.nameAr.trim()) {
      toast.error("يرجى إدخال اسم بند الاستحقاق بالعربية");
      return;
    }
    const payload: Omit<EarningRegulationItem, "id"> = {
      ...form,
      code: form.code.trim() || `ERN-${String(state.earningsRegulations.length + 1).padStart(3, "0")}`,
      nameAr: form.nameAr.trim(),
      nameEn: form.nameEn.trim(),
      defaultValue: Math.max(0, Number(form.defaultValue) || 0),
    };

    if (editingId) {
      updateState((prev) => ({
        ...prev,
        earningsRegulations: prev.earningsRegulations.map((item) =>
          item.id === editingId ? { ...payload, id: editingId } : item,
        ),
      }));
      toast.success("تم تحديث بند الاستحقاق بنجاح");
    } else {
      updateState((prev) => ({
        ...prev,
        earningsRegulations: [
          ...prev.earningsRegulations,
          { ...payload, id: `ern_${Date.now()}` },
        ],
      }));
      toast.success("تمت إضافة بند الاستحقاق إلى اللائحة بنجاح");
    }
    setModalOpen(false);
  };

  const handleLoadPresets = () => {
    if (!canManage) return;
    updateState((prev) => {
      const existingNames = new Set(prev.earningsRegulations.map((e) => e.nameAr.trim()));
      const missing = DEFAULT_EARNINGS_REGULATION_PRESETS.filter(
        (p) => !existingNames.has(p.nameAr.trim()),
      );
      if (missing.length === 0) {
        toast.info("جميع بنود الاستحقاق القياسية مضافة بالفعل");
        return prev;
      }
      toast.success(`تمت إضافة ${missing.length} بنود استحقاق قياسية وفق نظام العمل`);
      return {
        ...prev,
        earningsRegulations: [
          ...prev.earningsRegulations,
          ...missing.map((m) => ({ ...m })),
        ],
      };
    });
  };

  return (
    <div data-testid="earnings-regulation-panel" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-emerald-600" />
            لائحة الاستحقاقات والبدلات
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            ضبط البدلات والمزايا المالية، طريقة احتسابها (ثابت / نسبة من الأساسي)، خضوعها للتأمينات GOSI ونهاية الخدمة والإجازة، وربطها بدليل الحسابات.
          </p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleLoadPresets}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              استعادة القوالب السعودية
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={openAdd}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              إضافة بند استحقاق
            </Button>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-border/70 bg-muted/20 p-3.5">
          <div className="text-[11px] font-bold text-muted-foreground">إجمالي بنود الاستحقاق</div>
          <div className="text-xl font-black text-foreground mt-1">{stats.total}</div>
        </div>
        <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
          <div className="text-[11px] font-bold text-emerald-700">بنود مفعّلة</div>
          <div className="text-xl font-black text-emerald-700 mt-1">{stats.activeCount}</div>
        </div>
        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3.5">
          <div className="text-[11px] font-bold text-primary">خاضعة للتأمينات (GOSI)</div>
          <div className="text-xl font-black text-primary mt-1">{stats.gosiCount}</div>
        </div>
        <div className="rounded-2xl border border-blue-500/20 bg-blue-500/5 p-3.5">
          <div className="text-[11px] font-bold text-blue-700">تدخل في نهاية الخدمة</div>
          <div className="text-xl font-black text-blue-700 mt-1">{stats.eosbCount}</div>
        </div>
      </div>

      {/* Search, Filters & Live Basic Salary Preview */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالرمز أو مسمى البدل..."
              className="rounded-full border border-border bg-background ps-8 pe-3 py-1.5 text-xs w-56"
            />
          </div>
          {(
            [
              { id: "all", label: "الكل" },
              { id: "gosi", label: "خاضع لـ GOSI" },
              { id: "eosb", label: "يدخل بنهاية الخدمة" },
              { id: "recurring", label: "شهري متكرر" },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilterMode(chip.id)}
              className={`rounded-full px-3 py-1.5 text-[11px] font-bold border transition-colors cursor-pointer ${
                filterMode === chip.id
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background text-muted-foreground border-border hover:text-foreground"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-full border border-border/80 bg-muted/30 px-3 py-1 text-[11px]">
          <Calculator className="h-3.5 w-3.5 text-primary" />
          <span className="font-bold text-muted-foreground">معاينة على أساسي:</span>
          <input
            type="number"
            min={1000}
            step={500}
            value={sampleBasic}
            onChange={(e) => setSampleBasic(Math.max(0, Number(e.target.value) || 0))}
            className="w-20 rounded-lg border border-border bg-background px-2 py-0.5 text-xs font-mono font-bold text-center"
          />
          <span className="text-muted-foreground">ر.س</span>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="classera-table-head">
                <th className="py-3 px-4 text-start">الرمز والبند</th>
                <th className="py-3 px-4 text-start">طريقة الاحتساب</th>
                <th className="py-3 px-4 text-start">القيمة / المعاينة</th>
                <th className="py-3 px-4 text-start">الأثر النظامي</th>
                <th className="py-3 px-4 text-start">الحساب المحاسبي</th>
                <th className="py-3 px-4 text-start">الحالة</th>
                <th className="py-3 px-4 text-end">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-muted-foreground">
                    لا توجد بنود مطابقة. اضغط «إضافة بند استحقاق» أو «استعادة القوالب السعودية».
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const preview = computeEarningPreviewAmount(item, sampleBasic);
                  const gl = glAccounts.find((a) => a.code === item.linkedGlAccountCode);
                  return (
                    <tr key={item.id} className="classera-table-row">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                            {item.code}
                          </span>
                          <span className="font-bold text-foreground">{item.nameAr}</span>
                        </div>
                        {item.nameEn && (
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {item.nameEn}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-foreground/90">
                          {EARNING_CALC_TYPE_LABELS_AR[item.calcType]}
                        </span>
                        <div className="text-[10px] text-muted-foreground">
                          {item.isRecurring ? "متكرر شهرياً" : "متغير / عند الصرف"}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono">
                        <div className="font-bold text-foreground">
                          {item.calcType === "percent_of_basic"
                            ? `${fmtNum(item.defaultValue)}%`
                            : `${fmtNum(item.defaultValue)} ر.س`}
                        </div>
                        {item.defaultValue > 0 && (
                          <div className="text-[10px] text-emerald-700">
                            ≈ {fmtNum(preview)} ر.س / شهر
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {item.isTaxableGosi && (
                            <Badge variant="outline" className="text-[10px] rounded-full bg-primary/10 text-primary border-primary/25">
                              GOSI
                            </Badge>
                          )}
                          {item.includeInEosb && (
                            <Badge variant="outline" className="text-[10px] rounded-full bg-blue-500/10 text-blue-700 border-blue-500/25">
                              نهاية الخدمة
                            </Badge>
                          )}
                          {item.includeInLeavePay && (
                            <Badge variant="outline" className="text-[10px] rounded-full bg-emerald-500/10 text-emerald-700 border-emerald-500/25">
                              يُصرف بالإجازة
                            </Badge>
                          )}
                          {item.includeInOvertimeBase && (
                            <Badge variant="outline" className="text-[10px] rounded-full bg-amber-500/10 text-amber-800 border-amber-500/25">
                              وعاء الإضافي
                            </Badge>
                          )}
                          {!item.isTaxableGosi &&
                            !item.includeInEosb &&
                            !item.includeInLeavePay &&
                            !item.includeInOvertimeBase && (
                              <span className="text-[11px] text-muted-foreground">غير مشمول</span>
                            )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-primary">
                          {item.linkedGlAccountCode || "—"}
                        </div>
                        {gl && (
                          <div className="text-[10px] text-muted-foreground truncate max-w-[150px]">
                            {gl.nameAr}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <Badge
                          variant="outline"
                          className={`rounded-full text-[10px] font-bold ${
                            item.isActive
                              ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {item.isActive ? "مفعّل" : "موقوف"}
                        </Badge>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          {canManage && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => openEdit(item)}
                                className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  updateState((prev) => ({
                                    ...prev,
                                    earningsRegulations: prev.earningsRegulations.filter(
                                      (e) => e.id !== item.id,
                                    ),
                                  }));
                                  toast.success("تم حذف بند الاستحقاق");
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
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingId ? "تعديل بند استحقاق" : "إضافة بند استحقاق جديد"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              حدد قاعدة الاحتساب والأثر النظامي على التأمينات الاجتماعية ونهاية الخدمة وربط الحساب العام.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">رمز البند</label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">الحساب المحاسبي (GL)</label>
              <select
                value={form.linkedGlAccountCode}
                onChange={(e) => setForm({ ...form, linkedGlAccountCode: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                <option value="">بدون ربط محاسبي</option>
                {glAccounts.map((acc) => (
                  <option key={acc.code} value={acc.code}>
                    {acc.code} — {acc.nameAr}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold">اسم البند (عربي) *</label>
              <input
                type="text"
                value={form.nameAr}
                onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                placeholder="مثال: بدل سكن"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">اسم البند (إنجليزي)</label>
              <input
                type="text"
                value={form.nameEn}
                onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                placeholder="Housing Allowance"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
                dir="ltr"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">طريقة الاحتساب</label>
              <select
                value={form.calcType}
                onChange={(e) =>
                  setForm({ ...form, calcType: e.target.value as EarningCalcType })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(EARNING_CALC_TYPE_LABELS_AR) as EarningCalcType[]).map((k) => (
                  <option key={k} value={k}>
                    {EARNING_CALC_TYPE_LABELS_AR[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold">
                {form.calcType === "percent_of_basic" ? "النسبة الافتراضية (%)" : "القيمة الافتراضية (ر.س)"}
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={form.defaultValue}
                onChange={(e) => setForm({ ...form, defaultValue: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {[
                { key: "isTaxableGosi", label: "خاضع للتأمينات الاجتماعية (GOSI)" },
                { key: "includeInEosb", label: "يدخل في حساب مكافأة نهاية الخدمة" },
                { key: "includeInLeavePay", label: "يُصرف خلال الإجازة السنوية" },
                { key: "includeInOvertimeBase", label: "يدخل في وعاء احتساب العمل الإضافي" },
                { key: "isRecurring", label: "بند شهري متكرر تلقائياً" },
                { key: "isActive", label: "البند مفعّل ومتاح في المسير" },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(form[opt.key as keyof typeof form])}
                    onChange={(e) => setForm({ ...form, [opt.key]: e.target.checked })}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  <span className="font-semibold text-foreground">{opt.label}</span>
                </label>
              ))}
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label className="font-bold">ملاحظات نظامية</label>
              <input
                type="text"
                value={form.notes ?? ""}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="أي ضوابط إضافية للصرف..."
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)} className="rounded-full text-xs font-bold px-4">
              إلغاء
            </Button>
            <Button type="button" onClick={handleSave} className="rounded-full text-xs font-bold px-5">
              حفظ البند
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

// ============================================================================
// 2. لائحة الاستقطاعات (Deductions Regulation)
// ============================================================================

const emptyDeductionForm: Omit<DeductionRegulationItem, "id"> = {
  code: "",
  nameAr: "",
  nameEn: "",
  category: "other",
  calcType: "fixed",
  defaultValue: 0,
  priority: 5,
  subjectToArt93Cap: true,
  requiresApproval: false,
  linkedGlAccountCode: "210301",
  isActive: true,
  notes: "",
};

export const DeductionsRegulationPanel: React.FC<PolicyPanelProps> = ({
  state,
  updateState,
  canManage,
}) => {
  const [deductionSubTab, setDeductionSubTab] = useState<"items" | "gosi_schedule">("items");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<DeductionCategory | "all">("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<DeductionRegulationItem, "id">>({ ...emptyDeductionForm });

  const glAccounts = state.accountLinking.chartOfAccounts;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...state.deductionsRegulations]
      .sort((a, b) => a.priority - b.priority)
      .filter((item) => {
        if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
        if (!q) return true;
        return [item.code, item.nameAr, item.nameEn, item.linkedGlAccountCode]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(q);
      });
  }, [state.deductionsRegulations, search, categoryFilter]);

  const openAdd = () => {
    const nextNum = state.deductionsRegulations.length + 1;
    setEditingId(null);
    setForm({
      ...emptyDeductionForm,
      code: `DED-${String(nextNum).padStart(3, "0")}`,
      priority: Math.min(10, nextNum),
    });
    setModalOpen(true);
  };

  const openEdit = (item: DeductionRegulationItem) => {
    setEditingId(item.id);
    setForm({
      code: item.code,
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      category: item.category,
      calcType: item.calcType,
      defaultValue: item.defaultValue,
      priority: item.priority,
      subjectToArt93Cap: item.subjectToArt93Cap,
      requiresApproval: item.requiresApproval,
      linkedGlAccountCode: item.linkedGlAccountCode,
      isActive: item.isActive,
      notes: item.notes ?? "",
    });
    setModalOpen(true);
  };

  const handleSave = () => {
    if (!canManage) return;
    if (!form.nameAr.trim()) {
      toast.error("يرجى إدخال اسم بند الاستقطاع بالعربية");
      return;
    }
    const payload: Omit<DeductionRegulationItem, "id"> = {
      ...form,
      code: form.code.trim() || `DED-${String(state.deductionsRegulations.length + 1).padStart(3, "0")}`,
      nameAr: form.nameAr.trim(),
      nameEn: form.nameEn.trim(),
      defaultValue: Math.max(0, Number(form.defaultValue) || 0),
      priority: Math.max(1, Math.min(10, Math.floor(Number(form.priority) || 5))),
    };

    if (editingId) {
      updateState((prev) => ({
        ...prev,
        deductionsRegulations: prev.deductionsRegulations.map((item) =>
          item.id === editingId ? { ...payload, id: editingId } : item,
        ),
      }));
      toast.success("تم تحديث بند الاستقطاع بنجاح");
    } else {
      updateState((prev) => ({
        ...prev,
        deductionsRegulations: [
          ...prev.deductionsRegulations,
          { ...payload, id: `ded_${Date.now()}` },
        ],
      }));
      toast.success("تمت إضافة بند الاستقطاع إلى اللائحة بنجاح");
    }
    setModalOpen(false);
  };

  const handleLoadPresets = () => {
    if (!canManage) return;
    updateState((prev) => {
      const existingNames = new Set(prev.deductionsRegulations.map((d) => d.nameAr.trim()));
      const missing = DEFAULT_DEDUCTIONS_REGULATION_PRESETS.filter(
        (p) => !existingNames.has(p.nameAr.trim()),
      );
      if (missing.length === 0) {
        toast.info("جميع بنود الاستقطاع القياسية مضافة بالفعل");
        return prev;
      }
      toast.success(`تمت إضافة ${missing.length} بنود استقطاع قياسية`);
      return {
        ...prev,
        deductionsRegulations: [
          ...prev.deductionsRegulations,
          ...missing.map((m) => ({ ...m })),
        ],
      };
    });
  };

  return (
    <div data-testid="deductions-regulation-panel" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <TrendingDown className="h-5 w-5 text-rose-600" />
            لائحة الاستقطاعات والخصومات
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            ضبط قواعد الاستقطاع وأولوية التنفيذ والامتثال لسقف الاستقطاع النظامي (50% وفق المادة 93 من نظام العمل السعودي) والربط المحاسبي.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            data-testid="deductions-subtabs"
            className="inline-flex items-center rounded-2xl border border-border/80 bg-muted/35 p-1 gap-1"
          >
            <button
              type="button"
              data-testid="deductions-tab-items"
              onClick={() => setDeductionSubTab("items")}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                deductionSubTab === "items"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              بنود الاستقطاعات ({state.deductionsRegulations.length})
            </button>
            <button
              type="button"
              data-testid="deductions-tab-gosi-schedule"
              onClick={() => setDeductionSubTab("gosi_schedule")}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                deductionSubTab === "gosi_schedule"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              سلسلة تدرّج التأمينات GOSI ({state.gosiSchedule.steps.length} مراحل)
            </button>
          </div>
          {deductionSubTab === "items" && canManage && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleLoadPresets}
                className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                استعادة القوالب السعودية
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={openAdd}
                className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                إضافة بند استقطاع
              </Button>
            </>
          )}
        </div>
      </div>

      {deductionSubTab === "gosi_schedule" ? (
        <GosiGradualSchedulePanel
          state={state}
          updateState={updateState}
          canManage={canManage}
        />
      ) : (
      <>
      {/* Article 93 Compliance Banner */}
      <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 px-4 py-3 flex items-start gap-3 text-xs">
        <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <span className="font-black text-amber-900">حوكمة المادة 93 (نظام العمل السعودي): </span>
          <span className="text-amber-900/85">
            يُرتّب خصم البنود تلقائياً حسب «أولوية الخصم» (1 هو الأعلى)، مع تطبيق سقف الاستقطاع 50% على جميع البنود الخاضعة للمادة 93 لحماية صافي راتب الموظف.
          </span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالرمز أو مسمى الاستقطاع..."
            className="rounded-full border border-border bg-background ps-8 pe-3 py-1.5 text-xs w-56"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as DeductionCategory | "all")}
          className="rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-bold"
        >
          <option value="all">جميع التصنيفات</option>
          {(Object.keys(DEDUCTION_CATEGORY_LABELS_AR) as DeductionCategory[]).map((cat) => (
            <option key={cat} value={cat}>
              {DEDUCTION_CATEGORY_LABELS_AR[cat]}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="classera-table-head">
                <th className="py-3 px-4 text-start">الأولوية</th>
                <th className="py-3 px-4 text-start">الرمز والبند</th>
                <th className="py-3 px-4 text-start">التصنيف وطريقة الحساب</th>
                <th className="py-3 px-4 text-start">الضوابط والامتثال</th>
                <th className="py-3 px-4 text-start">الحساب المحاسبي</th>
                <th className="py-3 px-4 text-start">الحالة</th>
                <th className="py-3 px-4 text-end">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-muted-foreground">
                    لا توجد بنود استقطاع مطابقة.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const gl = glAccounts.find((a) => a.code === item.linkedGlAccountCode);
                  return (
                    <tr key={item.id} className="classera-table-row">
                      <td className="py-3 px-4">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-primary/10 text-primary font-mono font-black text-xs">
                          {item.priority}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                            {item.code}
                          </span>
                          <span className="font-bold text-foreground">{item.nameAr}</span>
                        </div>
                        {item.notes && (
                          <div className="text-[10px] text-muted-foreground mt-0.5">
                            {item.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-foreground">
                          {DEDUCTION_CATEGORY_LABELS_AR[item.category]}
                        </div>
                        <div className="text-[10px] text-muted-foreground font-mono">
                          {DEDUCTION_CALC_TYPE_LABELS_AR[item.calcType]}
                          {item.defaultValue > 0 ? ` (${fmtNum(item.defaultValue)})` : ""}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {item.subjectToArt93Cap ? (
                            <Badge variant="outline" className="text-[10px] rounded-full bg-amber-500/10 text-amber-800 border-amber-500/25">
                              سقف المادة 93 (50%)
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] rounded-full bg-blue-500/10 text-blue-700 border-blue-500/25">
                              نظامي إلزامي
                            </Badge>
                          )}
                          {item.requiresApproval && (
                            <Badge variant="outline" className="text-[10px] rounded-full bg-violet-500/10 text-violet-700 border-violet-500/25">
                              يتطلب اعتماداً
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-primary">
                          {item.linkedGlAccountCode || "—"}
                        </div>
                        {gl && (
                          <div className="text-[10px] text-muted-foreground truncate max-w-[140px]">
                            {gl.nameAr}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <Badge
                          variant="outline"
                          className={`rounded-full text-[10px] font-bold ${
                            item.isActive
                              ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {item.isActive ? "مفعّل" : "موقوف"}
                        </Badge>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          {canManage && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => openEdit(item)}
                                className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  updateState((prev) => ({
                                    ...prev,
                                    deductionsRegulations: prev.deductionsRegulations.filter(
                                      (d) => d.id !== item.id,
                                    ),
                                  }));
                                  toast.success("تم حذف بند الاستقطاع");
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
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingId ? "تعديل بند استقطاع" : "إضافة بند استقطاع جديد"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              اضبط التصنيف والأولوية والالتزام بسقف الاستقطاع الشهري والربط المحاسبي.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">رمز الاستقطاع</label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">أولوية الخصم (1 الأعلى – 10 الأدنى)</label>
              <input
                type="number"
                min={1}
                max={10}
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: Number(e.target.value) || 5 })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">اسم الاستقطاع (عربي) *</label>
              <input
                type="text"
                value={form.nameAr}
                onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">التصنيف</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as DeductionCategory })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(DEDUCTION_CATEGORY_LABELS_AR) as DeductionCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {DEDUCTION_CATEGORY_LABELS_AR[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold">طريقة الاحتساب</label>
              <select
                value={form.calcType}
                onChange={(e) => setForm({ ...form, calcType: e.target.value as DeductionCalcType })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(DEDUCTION_CALC_TYPE_LABELS_AR) as DeductionCalcType[]).map((k) => (
                  <option key={k} value={k}>
                    {DEDUCTION_CALC_TYPE_LABELS_AR[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold">القيمة / النسبة / المعامل الافتراضي</label>
              <input
                type="number"
                min={0}
                step={0.25}
                value={form.defaultValue}
                onChange={(e) => setForm({ ...form, defaultValue: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label className="font-bold">الحساب المحاسبي (GL)</label>
              <select
                value={form.linkedGlAccountCode}
                onChange={(e) => setForm({ ...form, linkedGlAccountCode: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                <option value="">بدون ربط محاسبي</option>
                {glAccounts.map((acc) => (
                  <option key={acc.code} value={acc.code}>
                    {acc.code} — {acc.nameAr}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              {[
                { key: "subjectToArt93Cap", label: "خاضع لسقف المادة 93 (50%)" },
                { key: "requiresApproval", label: "يتطلب اعتماداً قبل الخصم" },
                { key: "isActive", label: "البند مفعّل" },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(form[opt.key as keyof typeof form])}
                    onChange={(e) => setForm({ ...form, [opt.key]: e.target.checked })}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  <span className="font-semibold text-foreground">{opt.label}</span>
                </label>
              ))}
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label className="font-bold">ملاحظات نظامية</label>
              <input
                type="text"
                value={form.notes ?? ""}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)} className="rounded-full text-xs font-bold px-4">
              إلغاء
            </Button>
            <Button type="button" onClick={handleSave} className="rounded-full text-xs font-bold px-5">
              حفظ الاستقطاع
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </>
      )}
    </div>
  );
};

// ============================================================================
// 3. تهيئة العمولات البنكية (Bank Commissions Setup)
// ============================================================================

const emptyBankCommissionForm: Omit<BankCommissionRule, "id"> = {
  bankCode: "",
  bankNameAr: "",
  sameBankFee: 0,
  localBankFee: 1.15,
  internationalFee: 45,
  wpsFileFee: 0,
  feeBearer: "company",
  vatIncluded: true,
  linkedGlAccountCode: "520401",
  isActive: true,
  notes: "",
};

export const BankCommissionsSetupPanel: React.FC<PolicyPanelProps> = ({
  state,
  updateState,
  canManage,
}) => {
  const [deductionSubTab, setDeductionSubTab] = useState<"items" | "gosi_schedule">("items");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<BankCommissionRule, "id">>({
    ...emptyBankCommissionForm,
  });

  const glAccounts = state.accountLinking.chartOfAccounts;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.bankCommissions.filter((item) => {
      if (!q) return true;
      return [item.bankCode, item.bankNameAr, item.notes]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [state.bankCommissions, search]);

  const handleSyncFromBasicBanks = () => {
    if (!canManage) return;
    const lookupBanks = state.basicLookups.banks;
    if (lookupBanks.length === 0) {
      toast.info("لا توجد بنوك مسجلة في تهيئة البيانات الأساسية");
      return;
    }
    updateState((prev) => {
      const existingNames = new Set(prev.bankCommissions.map((b) => b.bankNameAr.trim()));
      const additions: BankCommissionRule[] = [];
      for (const b of lookupBanks) {
        if (!b.nameAr.trim() || existingNames.has(b.nameAr.trim())) continue;
        additions.push({
          id: `bcom_sync_${b.id}_${Date.now()}`,
          bankCode: (b.bankCode || b.sabbBankCode || b.nameEn || "BNK").slice(0, 6).toUpperCase(),
          bankNameAr: b.nameAr.trim(),
          sameBankFee: 0,
          localBankFee: 1.15,
          internationalFee: 45,
          wpsFileFee: 0,
          feeBearer: "company",
          vatIncluded: true,
          linkedGlAccountCode: "520401",
          isActive: true,
          notes: "متزامن من قائمة البنوك في البيانات الأساسية",
        });
      }
      if (additions.length === 0) {
        toast.info("جميع البنوك المعرّفة في البيانات الأساسية موجودة ومضبوطة بالفعل");
        return prev;
      }
      toast.success(`تمت مزامنة ${additions.length} بنوك من تهيئة البيانات الأساسية`);
      return {
        ...prev,
        bankCommissions: [...prev.bankCommissions, ...additions],
      };
    });
  };

  const handleLoadSaudiPresets = () => {
    if (!canManage) return;
    updateState((prev) => {
      const existingCodes = new Set(prev.bankCommissions.map((b) => b.bankCode.toUpperCase()));
      const missing = DEFAULT_BANK_COMMISSION_PRESETS.filter(
        (p) => !existingCodes.has(p.bankCode.toUpperCase()),
      );
      if (missing.length === 0) {
        toast.info("قائمة البنوك السعودية القياسية مضافة بالكامل");
        return prev;
      }
      toast.success(`تمت إضافة ${missing.length} بنوك سعودية رئيسية`);
      return {
        ...prev,
        bankCommissions: [...prev.bankCommissions, ...missing.map((m) => ({ ...m }))],
      };
    });
  };

  const openAdd = () => {
    setEditingId(null);
    setForm({ ...emptyBankCommissionForm });
    setModalOpen(true);
  };

  const openEdit = (item: BankCommissionRule) => {
    setEditingId(item.id);
    setForm({
      bankCode: item.bankCode,
      bankNameAr: item.bankNameAr,
      sameBankFee: item.sameBankFee,
      localBankFee: item.localBankFee,
      internationalFee: item.internationalFee,
      wpsFileFee: item.wpsFileFee,
      feeBearer: item.feeBearer,
      vatIncluded: item.vatIncluded,
      linkedGlAccountCode: item.linkedGlAccountCode,
      isActive: item.isActive,
      notes: item.notes ?? "",
    });
    setModalOpen(true);
  };

  const handleSave = () => {
    if (!canManage) return;
    if (!form.bankNameAr.trim()) {
      toast.error("يرجى إدخال اسم البنك");
      return;
    }
    const payload: Omit<BankCommissionRule, "id"> = {
      ...form,
      bankCode: (form.bankCode.trim() || "BANK").toUpperCase(),
      bankNameAr: form.bankNameAr.trim(),
      sameBankFee: Math.max(0, Number(form.sameBankFee) || 0),
      localBankFee: Math.max(0, Number(form.localBankFee) || 0),
      internationalFee: Math.max(0, Number(form.internationalFee) || 0),
      wpsFileFee: Math.max(0, Number(form.wpsFileFee) || 0),
    };

    if (editingId) {
      updateState((prev) => ({
        ...prev,
        bankCommissions: prev.bankCommissions.map((item) =>
          item.id === editingId ? { ...payload, id: editingId } : item,
        ),
      }));
      toast.success("تم تحديث عمولات البنك بنجاح");
    } else {
      updateState((prev) => ({
        ...prev,
        bankCommissions: [...prev.bankCommissions, { ...payload, id: `bcom_${Date.now()}` }],
      }));
      toast.success("تمت إضافة قاعدة العمولات البنكية بنجاح");
    }
    setModalOpen(false);
  };

  return (
    <div data-testid="bank-commissions-setup-panel" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <Landmark className="h-5 w-5 text-primary" />
            تهيئة العمولات البنكية وتحويلات WPS
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            تحديد عمولة التحويل لكل بنك (داخلي / محلي سريع / دولي SWIFT / رسوم ملف حماية الأجور WPS) وتحديد الجهة المتحملة للعمولة والربط المحاسبي.
          </p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleSyncFromBasicBanks}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
            >
              <Building2 className="h-3.5 w-3.5 text-primary" />
              مزامنة بنوك البيانات الأساسية
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleLoadSaudiPresets}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              البنوك السعودية القياسية
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={openAdd}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              إضافة بنك وعمولاته
            </Button>
          </div>
        )}
      </div>

      {/* Search */}
      <div className="relative w-full sm:w-64">
        <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="بحث باسم البنك أو رمزه..."
          className="rounded-full border border-border bg-background ps-8 pe-3 py-1.5 text-xs w-full"
        />
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="classera-table-head">
                <th className="py-3 px-4 text-start">البنك</th>
                <th className="py-3 px-4 text-start">نفس البنك</th>
                <th className="py-3 px-4 text-start">محلي (سريع/WPS)</th>
                <th className="py-3 px-4 text-start">دولي (SWIFT)</th>
                <th className="py-3 px-4 text-start">رسوم ملف WPS</th>
                <th className="py-3 px-4 text-start">الجهة المتحملة</th>
                <th className="py-3 px-4 text-start">ضريبة 15%</th>
                <th className="py-3 px-4 text-end">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-muted-foreground">
                    لا توجد عمولات بنكية مسجلة. اضغط «البنوك السعودية القياسية» أو «إضافة بنك وعمولاته».
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id} className="classera-table-row">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                          {item.bankCode}
                        </span>
                        <span className="font-bold text-foreground">{item.bankNameAr}</span>
                      </div>
                      {item.notes && (
                        <div className="text-[10px] text-muted-foreground mt-0.5">{item.notes}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-emerald-700">
                      {fmtNum(item.sameBankFee)} ر.س
                    </td>
                    <td className="py-3 px-4 font-mono font-bold">
                      {fmtNum(item.localBankFee)} ر.س
                    </td>
                    <td className="py-3 px-4 font-mono font-bold">
                      {fmtNum(item.internationalFee)} ر.س
                    </td>
                    <td className="py-3 px-4 font-mono">
                      {fmtNum(item.wpsFileFee)} ر.س
                    </td>
                    <td className="py-3 px-4">
                      <Badge
                        variant="outline"
                        className={`rounded-full text-[10px] font-bold ${
                          item.feeBearer === "company"
                            ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                            : item.feeBearer === "employee"
                              ? "bg-rose-500/10 text-rose-700 border-rose-300"
                              : "bg-amber-500/10 text-amber-800 border-amber-300"
                        }`}
                      >
                        {BANK_FEE_BEARER_LABELS_AR[item.feeBearer]}
                      </Badge>
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-[11px] font-semibold">
                        {item.vatIncluded ? "شامل الضريبة" : "تُضاف 15%"}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        {canManage && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => openEdit(item)}
                              className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                updateState((prev) => ({
                                  ...prev,
                                  bankCommissions: prev.bankCommissions.filter(
                                    (b) => b.id !== item.id,
                                  ),
                                }));
                                toast.success("تم حذف قاعدة العمولة البنكية");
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingId ? "تعديل العمولات البنكية" : "إضافة بنك وعمولات التحويل"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              اضبط رسوم التحويلات البنكية والجهة التي تتحمل العمولة وحساب المصروف المحاسبي.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">اسم البنك *</label>
              <input
                type="text"
                value={form.bankNameAr}
                onChange={(e) => setForm({ ...form, bankNameAr: e.target.value })}
                placeholder="مثال: مصرف الراجحي"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">رمز البنك (SARIE / SWIFT)</label>
              <input
                type="text"
                value={form.bankCode}
                onChange={(e) => setForm({ ...form, bankCode: e.target.value })}
                placeholder="RJHI"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold uppercase"
                dir="ltr"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">عمولة نفس البنك (ر.س)</label>
              <input
                type="number"
                min={0}
                step={0.05}
                value={form.sameBankFee}
                onChange={(e) => setForm({ ...form, sameBankFee: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">عمولة بنك محلي آخر (ر.س)</label>
              <input
                type="number"
                min={0}
                step={0.05}
                value={form.localBankFee}
                onChange={(e) => setForm({ ...form, localBankFee: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">عمولة التحويل الدولي (ر.س)</label>
              <input
                type="number"
                min={0}
                step={1}
                value={form.internationalFee}
                onChange={(e) =>
                  setForm({ ...form, internationalFee: Number(e.target.value) || 0 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">رسوم ملف حماية الأجور WPS (ر.س)</label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={form.wpsFileFee}
                onChange={(e) => setForm({ ...form, wpsFileFee: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">الجهة المتحملة للعمولة</label>
              <select
                value={form.feeBearer}
                onChange={(e) => setForm({ ...form, feeBearer: e.target.value as BankFeeBearer })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(BANK_FEE_BEARER_LABELS_AR) as BankFeeBearer[]).map((k) => (
                  <option key={k} value={k}>
                    {BANK_FEE_BEARER_LABELS_AR[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold">حساب مصروف العمولات (GL)</label>
              <select
                value={form.linkedGlAccountCode}
                onChange={(e) => setForm({ ...form, linkedGlAccountCode: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                <option value="">بدون ربط محاسبي</option>
                {glAccounts.map((acc) => (
                  <option key={acc.code} value={acc.code}>
                    {acc.code} — {acc.nameAr}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <label className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.vatIncluded}
                  onChange={(e) => setForm({ ...form, vatIncluded: e.target.checked })}
                  className="h-4 w-4 rounded accent-primary"
                />
                <span className="font-semibold">العمولة شاملة ضريبة القيمة المضافة 15%</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="h-4 w-4 rounded accent-primary"
                />
                <span className="font-semibold">مفعّل في مسيرات الرواتب</span>
              </label>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)} className="rounded-full text-xs font-bold px-4">
              إلغاء
            </Button>
            <Button type="button" onClick={handleSave} className="rounded-full text-xs font-bold px-5">
              حفظ العمولات
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

// ============================================================================
// 4. تهيئة السلف (Loans & Advances Setup)
// ============================================================================

const emptyLoanForm: Omit<LoanPolicyRule, "id"> = {
  code: "",
  nameAr: "",
  nameEn: "",
  loanCategory: "personal_loan",
  maxAmountType: "months_of_basic",
  maxAmountValue: 2,
  maxInstallments: 12,
  maxSalaryDeductionPercent: 25,
  minServiceMonths: 6,
  allowMultipleActive: false,
  requireGuarantor: false,
  deductFromEosbOnExit: true,
  linkedGlAccountCode: "110501",
  isActive: true,
  notes: "",
};

export const LoanPoliciesSetupPanel: React.FC<PolicyPanelProps> = ({
  state,
  updateState,
  canManage,
}) => {
  const [sampleBasic, setSampleBasic] = useState(10000);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<LoanPolicyRule, "id">>({ ...emptyLoanForm });

  const glAccounts = state.accountLinking.chartOfAccounts;

  const openAdd = () => {
    const nextNum = state.loanPolicies.length + 1;
    setEditingId(null);
    setForm({
      ...emptyLoanForm,
      code: `LN-${String(nextNum).padStart(3, "0")}`,
    });
    setModalOpen(true);
  };

  const openEdit = (item: LoanPolicyRule) => {
    setEditingId(item.id);
    setForm({
      code: item.code,
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      loanCategory: item.loanCategory,
      maxAmountType: item.maxAmountType,
      maxAmountValue: item.maxAmountValue,
      maxInstallments: item.maxInstallments,
      maxSalaryDeductionPercent: item.maxSalaryDeductionPercent,
      minServiceMonths: item.minServiceMonths,
      allowMultipleActive: item.allowMultipleActive,
      requireGuarantor: item.requireGuarantor,
      deductFromEosbOnExit: item.deductFromEosbOnExit,
      linkedGlAccountCode: item.linkedGlAccountCode,
      isActive: item.isActive,
      notes: item.notes ?? "",
    });
    setModalOpen(true);
  };

  const handleSave = () => {
    if (!canManage) return;
    if (!form.nameAr.trim()) {
      toast.error("يرجى إدخال اسم سياسة السلفة");
      return;
    }
    const payload: Omit<LoanPolicyRule, "id"> = {
      ...form,
      code: form.code.trim() || `LN-${String(state.loanPolicies.length + 1).padStart(3, "0")}`,
      nameAr: form.nameAr.trim(),
      nameEn: form.nameEn.trim(),
      maxAmountValue: Math.max(0, Number(form.maxAmountValue) || 0),
      maxInstallments: Math.max(1, Math.min(60, Math.floor(Number(form.maxInstallments) || 1))),
      maxSalaryDeductionPercent: Math.max(
        5,
        Math.min(50, Number(form.maxSalaryDeductionPercent) || 25),
      ),
      minServiceMonths: Math.max(0, Math.floor(Number(form.minServiceMonths) || 0)),
    };

    if (editingId) {
      updateState((prev) => ({
        ...prev,
        loanPolicies: prev.loanPolicies.map((item) =>
          item.id === editingId ? { ...payload, id: editingId } : item,
        ),
      }));
      toast.success("تم تحديث سياسة السلفة بنجاح");
    } else {
      updateState((prev) => ({
        ...prev,
        loanPolicies: [...prev.loanPolicies, { ...payload, id: `ln_${Date.now()}` }],
      }));
      toast.success("تمت إضافة سياسة السلفة بنجاح");
    }
    setModalOpen(false);
  };

  const handleLoadPresets = () => {
    if (!canManage) return;
    updateState((prev) => {
      const existingNames = new Set(prev.loanPolicies.map((p) => p.nameAr.trim()));
      const missing = DEFAULT_LOAN_POLICY_PRESETS.filter(
        (p) => !existingNames.has(p.nameAr.trim()),
      );
      if (missing.length === 0) {
        toast.info("جميع سياسات السلف القياسية مضافة بالفعل");
        return prev;
      }
      toast.success(`تمت إضافة ${missing.length} سياسات سلف قياسية`);
      return {
        ...prev,
        loanPolicies: [...prev.loanPolicies, ...missing.map((m) => ({ ...m }))],
      };
    });
  };

  return (
    <div data-testid="loan-policies-setup-panel" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <Banknote className="h-5 w-5 text-primary" />
            تهيئة السلف والقروض للموظفين
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            تحديد أنواع السلف، السقف الأعلى (مقطوع أو مضاعف الراتب)، أقصى عدد أقساط، سقف الاستقطاع الشهري، وشرط مدة الخدمة والتسوية عند نهاية الخدمة.
          </p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleLoadPresets}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              استعادة سياسات السلف القياسية
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={openAdd}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              إضافة نوع سلفة
            </Button>
          </div>
        )}
      </div>

      {/* Live Preview Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>
            إجمالي السياسات المفعّلة:{" "}
            <strong className="text-foreground">
              {state.loanPolicies.filter((p) => p.isActive).length}
            </strong>{" "}
            من أصل {state.loanPolicies.length}
          </span>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-border/80 bg-muted/30 px-3 py-1 text-[11px]">
          <Calculator className="h-3.5 w-3.5 text-primary" />
          <span className="font-bold text-muted-foreground">محاكاة على راتب أساسي:</span>
          <input
            type="number"
            min={1000}
            step={500}
            value={sampleBasic}
            onChange={(e) => setSampleBasic(Math.max(0, Number(e.target.value) || 0))}
            className="w-20 rounded-lg border border-border bg-background px-2 py-0.5 text-xs font-mono font-bold text-center"
          />
          <span className="text-muted-foreground">ر.س</span>
        </div>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {state.loanPolicies.map((policy) => {
          const preview = computeLoanMaxPreviewAmount(policy, sampleBasic, Math.round(sampleBasic * 1.35));
          return (
            <div
              key={policy.id}
              className="rounded-2xl border border-border/80 bg-card p-4 space-y-3 hover:border-primary/40 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-primary/10 text-primary">
                      {policy.code}
                    </span>
                    <h4 className="text-sm font-black text-foreground">{policy.nameAr}</h4>
                    <Badge
                      variant="outline"
                      className={`rounded-full text-[10px] font-bold ${
                        policy.isActive
                          ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {policy.isActive ? "مفعّلة" : "موقوفة"}
                    </Badge>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    {LOAN_CATEGORY_LABELS_AR[policy.loanCategory]}
                  </div>
                </div>
                {canManage && (
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => openEdit(policy)}
                      className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        updateState((prev) => ({
                          ...prev,
                          loanPolicies: prev.loanPolicies.filter((p) => p.id !== policy.id),
                        }));
                        toast.success("تم حذف سياسة السلفة");
                      }}
                      className="h-7 w-7 p-0 rounded-lg text-destructive hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/25 p-2.5 text-center">
                <div>
                  <div className="text-[10px] text-muted-foreground">السقف الأعلى</div>
                  <div className="text-xs font-black font-mono text-primary mt-0.5">
                    {fmtNum(preview.maxLoanAmount)} ر.س
                  </div>
                </div>
                <div className="border-x border-border/60">
                  <div className="text-[10px] text-muted-foreground">أقصى أقساط</div>
                  <div className="text-xs font-black font-mono text-foreground mt-0.5">
                    {policy.maxInstallments} شهر
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-muted-foreground">سقف الاستقطاع</div>
                  <div className="text-xs font-black font-mono text-amber-700 mt-0.5">
                    {policy.maxSalaryDeductionPercent}%
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[10px]">
                <Badge variant="outline" className="rounded-full bg-background">
                  مدة الخدمة: {policy.minServiceMonths === 0 ? "فوري" : `${policy.minServiceMonths} أشهر`}
                </Badge>
                <Badge variant="outline" className="rounded-full bg-background">
                  القسط التقديري: {fmtNum(preview.monthlyInstallment)} ر.س/شهر
                </Badge>
                {policy.deductFromEosbOnExit && (
                  <Badge variant="outline" className="rounded-full bg-emerald-500/10 text-emerald-700 border-emerald-500/25">
                    تُخصم من نهاية الخدمة
                  </Badge>
                )}
                {policy.requireGuarantor && (
                  <Badge variant="outline" className="rounded-full bg-amber-500/10 text-amber-800 border-amber-500/25">
                    تتطلب كفيلاً
                  </Badge>
                )}
                {!policy.allowMultipleActive && (
                  <Badge variant="outline" className="rounded-full bg-blue-500/10 text-blue-700 border-blue-500/25">
                    سلفة واحدة نشطة فقط
                  </Badge>
                )}
              </div>

              {policy.notes && (
                <p className="text-[11px] text-muted-foreground border-t border-border/50 pt-2">
                  {policy.notes}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingId ? "تعديل سياسة سلفة" : "إضافة نوع سلفة جديد"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              اضبط السقف وعدد الأقساط وشروط الاستحقاق والربط المحاسبي لحساب ذمم السلف.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">رمز السلفة</label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">فئة السلفة</label>
              <select
                value={form.loanCategory}
                onChange={(e) => setForm({ ...form, loanCategory: e.target.value as LoanCategory })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(LOAN_CATEGORY_LABELS_AR) as LoanCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {LOAN_CATEGORY_LABELS_AR[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="font-bold">اسم سياسة السلفة (عربي) *</label>
              <input
                type="text"
                value={form.nameAr}
                onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">طريقة تحديد السقف الأعلى</label>
              <select
                value={form.maxAmountType}
                onChange={(e) =>
                  setForm({ ...form, maxAmountType: e.target.value as LoanMaxAmountType })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(LOAN_MAX_AMOUNT_TYPE_LABELS_AR) as LoanMaxAmountType[]).map((k) => (
                  <option key={k} value={k}>
                    {LOAN_MAX_AMOUNT_TYPE_LABELS_AR[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold">
                {form.maxAmountType === "fixed" ? "السقف المقطوع (ر.س)" : "عدد الرواتب (مضاعف)"}
              </label>
              <input
                type="number"
                min={0}
                step={form.maxAmountType === "fixed" ? 500 : 0.5}
                value={form.maxAmountValue}
                onChange={(e) => setForm({ ...form, maxAmountValue: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">أقصى عدد أقساط (أشهر)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={form.maxInstallments}
                onChange={(e) => setForm({ ...form, maxInstallments: Number(e.target.value) || 1 })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">سقف الاستقطاع الشهري (% حتى 50%)</label>
              <input
                type="number"
                min={5}
                max={50}
                value={form.maxSalaryDeductionPercent}
                onChange={(e) =>
                  setForm({ ...form, maxSalaryDeductionPercent: Number(e.target.value) || 25 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">أقل مدة خدمة للأهلية (أشهر)</label>
              <input
                type="number"
                min={0}
                value={form.minServiceMonths}
                onChange={(e) => setForm({ ...form, minServiceMonths: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">حساب ذمم السلف (GL)</label>
              <select
                value={form.linkedGlAccountCode}
                onChange={(e) => setForm({ ...form, linkedGlAccountCode: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                <option value="">بدون ربط محاسبي</option>
                {glAccounts.map((acc) => (
                  <option key={acc.code} value={acc.code}>
                    {acc.code} — {acc.nameAr}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {[
                { key: "deductFromEosbOnExit", label: "خصم الرصيد المتبقي من نهاية الخدمة" },
                { key: "requireGuarantor", label: "اشتراط كفيل / ضامن" },
                { key: "allowMultipleActive", label: "السماح بأكثر من سلفة نشطة" },
                { key: "isActive", label: "السياسة مفعّلة" },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(form[opt.key as keyof typeof form])}
                    onChange={(e) => setForm({ ...form, [opt.key]: e.target.checked })}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  <span className="font-semibold">{opt.label}</span>
                </label>
              ))}
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label className="font-bold">ملاحظات</label>
              <input
                type="text"
                value={form.notes ?? ""}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)} className="rounded-full text-xs font-bold px-4">
              إلغاء
            </Button>
            <Button type="button" onClick={handleSave} className="rounded-full text-xs font-bold px-5">
              حفظ سياسة السلفة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

// ============================================================================
// 5. تهيئة مجموعات الدوام (الورديات + سياسات الحضور والبصمة)
// ============================================================================

export const WorkGroupsSetupPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<"shifts" | "attendance_policy">("shifts");

  return (
    <div data-testid="work-schedules-regulation-panel" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border/70">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" />
            لائحة جداول الدوام
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            المرجع الموحّد للورديات وجداول الدوام وساعات العمل مع سياسات الحضور والتأخير والإضافي والبصمة الجغرافية (GPS).
          </p>
        </div>

        <div className="inline-flex items-center rounded-full border border-border/80 bg-muted/40 p-1 gap-1 self-start">
          <button
            type="button"
            onClick={() => setSubTab("shifts")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
              subTab === "shifts"
                ? "bg-primary text-primary-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            الورديات وجداول الدوام
          </button>
          <button
            type="button"
            onClick={() => setSubTab("attendance_policy")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
              subTab === "attendance_policy"
                ? "bg-primary text-primary-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            سياسات الحضور والبصمة
          </button>
        </div>
      </div>

      {subTab === "shifts" ? <ShiftDefinitionsSetupPanel /> : <AttendancePolicySetupPanel />}
    </div>
  );
};
