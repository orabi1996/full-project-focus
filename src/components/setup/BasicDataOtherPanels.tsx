import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  Building2,
  CalendarDays,
  CheckCircle2,
  Edit3,
  Lock,
  LockOpen,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import type { Employee, WorkLocation } from "../../types";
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
  buildFiscalYear,
  computeBranchHeadcountRows,
  DEFAULT_SUSPENSION_REASON_PRESETS,
  EOSB_IMPACT_LABELS_AR,
  SPONSOR_TYPE_LABELS_AR,
  SUSPENSION_CATEGORY_LABELS_AR,
  type BasicDataSetupState,
  type BranchHeadcountLimitRecord,
  type EosbImpactType,
  type FiscalMonthStatus,
  type SponsorRecord,
  type SponsorType,
  type SuspensionCategory,
  type SuspensionReasonRecord,
} from "../../lib/domains/setup/basic-data-setup-store";

interface SharedPanelProps {
  state: BasicDataSetupState;
  updateState: (updater: (prev: BasicDataSetupState) => BasicDataSetupState) => void;
  canManage: boolean;
}

// ============================================================================
// 5. تهيئة السنوات والشهور (Fiscal Years & Payroll Months)
// ============================================================================

export const FiscalYearsMonthsPanel: React.FC<SharedPanelProps> = ({
  state,
  updateState,
  canManage,
}) => {
  const sortedYears = useMemo(
    () => [...state.fiscalYears].sort((a, b) => b.year - a.year),
    [state.fiscalYears],
  );
  const [selectedYearId, setSelectedYearId] = useState<string>(sortedYears[0]?.id ?? "");
  const [newYearModalOpen, setNewYearModalOpen] = useState(false);
  const [newYearValue, setNewYearValue] = useState<number>(() => {
    const maxY = sortedYears.reduce((acc, y) => Math.max(acc, y.year), new Date().getFullYear());
    return maxY + 1;
  });

  const activeYear =
    sortedYears.find((y) => y.id === selectedYearId) ?? sortedYears[0] ?? null;

  const handleCreateFiscalYear = () => {
    if (!canManage) {
      toast.error("ليس لديك صلاحية إضافة سنة مالية جديدة");
      return;
    }
    const yr = Math.floor(Number(newYearValue));
    if (!Number.isFinite(yr) || yr < 2020 || yr > 2099) {
      toast.error("يرجى إدخال سنة صحيحة بين 2020 و2099");
      return;
    }
    if (state.fiscalYears.some((y) => y.year === yr)) {
      toast.error(`السنة المالية ${yr} مهيأة مسبقاً`);
      return;
    }
    const created = buildFiscalYear(yr);
    updateState((prev) => ({
      ...prev,
      fiscalYears: [created, ...prev.fiscalYears],
    }));
    setSelectedYearId(created.id);
    setNewYearModalOpen(false);
    toast.success(`تم إنشاء السنة المالية ${yr} وتوليد 12 فترة شهرية تلقائياً`);
  };

  const handleMonthStatusChange = (
    yearId: string,
    monthNumber: number,
    nextStatus: FiscalMonthStatus,
  ) => {
    if (!canManage) return;
    updateState((prev) => ({
      ...prev,
      fiscalYears: prev.fiscalYears.map((fy) => {
        if (fy.id !== yearId) return fy;
        return {
          ...fy,
          months: fy.months.map((m) =>
            m.monthNumber === monthNumber ? { ...m, status: nextStatus } : m,
          ),
        };
      }),
    }));
    const label =
      nextStatus === "open" ? "مفتوح" : nextStatus === "locked" ? "مغلق مؤقتاً" : "مقفل نهائياً";
    toast.success(`تم تحديث حالة الشهر إلى «${label}»`);
  };

  const handleSetCurrentMonth = (yearId: string, monthNumber: number) => {
    if (!canManage) return;
    updateState((prev) => ({
      ...prev,
      fiscalYears: prev.fiscalYears.map((fy) => ({
        ...fy,
        months: fy.months.map((m) => ({
          ...m,
          isCurrent: fy.id === yearId && m.monthNumber === monthNumber,
        })),
      })),
    }));
    toast.success("تم تعيين الشهر التشغيلي النشط للرواتب والحضور");
  };

  const handleWorkingDaysChange = (yearId: string, monthNumber: number, days: number) => {
    if (!canManage) return;
    const safeDays = Math.max(15, Math.min(31, Math.floor(days) || 22));
    updateState((prev) => ({
      ...prev,
      fiscalYears: prev.fiscalYears.map((fy) =>
        fy.id !== yearId
          ? fy
          : {
              ...fy,
              months: fy.months.map((m) =>
                m.monthNumber === monthNumber ? { ...m, workingDays: safeDays } : m,
              ),
            },
      ),
    }));
  };

  const handleToggleYearStatus = (yearId: string) => {
    if (!canManage) return;
    updateState((prev) => ({
      ...prev,
      fiscalYears: prev.fiscalYears.map((fy) => {
        if (fy.id !== yearId) return fy;
        const nextStatus = fy.status === "open" ? "closed" : "open";
        return {
          ...fy,
          status: nextStatus,
          months:
            nextStatus === "closed"
              ? fy.months.map((m) => ({ ...m, status: "closed" as FiscalMonthStatus }))
              : fy.months,
        };
      }),
    }));
    toast.success("تم تحديث حالة السنة المالية");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-primary" />
            تهيئة السنوات والشهور المالية والتشغيلية
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            إدارة السنوات المالية وفترات الـ 12 شهراً للرواتب والحضور والتحكم في فتح وإقفال الشهور.
          </p>
        </div>
        {canManage && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              const maxY = sortedYears.reduce(
                (acc, y) => Math.max(acc, y.year),
                new Date().getFullYear(),
              );
              setNewYearValue(maxY + 1);
              setNewYearModalOpen(true);
            }}
            className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            فتح سنة مالية جديدة
          </Button>
        )}
      </div>

      {/* Years Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        {sortedYears.map((fy) => {
          const isSelected = activeYear?.id === fy.id;
          const openCount = fy.months.filter((m) => m.status === "open").length;
          return (
            <button
              key={fy.id}
              type="button"
              onClick={() => setSelectedYearId(fy.id)}
              className={`rounded-2xl border px-4 py-2.5 text-xs font-bold transition-all flex items-center gap-2.5 cursor-pointer ${
                isSelected
                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                  : "bg-card text-foreground border-border/80 hover:border-primary/40"
              }`}
            >
              <span>{fy.nameAr}</span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                  isSelected ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"
                }`}
              >
                {fy.status === "closed" ? "مغلقة" : `${openCount}/12 مفتوح`}
              </span>
            </button>
          );
        })}
      </div>

      {activeYear && (
        <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
          <div className="px-4 py-3 border-b border-border/60 bg-muted/30 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-foreground">{activeYear.nameAr}</span>
              <Badge
                variant={activeYear.status === "open" ? "default" : "secondary"}
                className="rounded-full text-[10px]"
              >
                {activeYear.status === "open" ? "سنة مفتوحة" : "سنة مقفلة"}
              </Badge>
              <span className="text-[11px] font-mono text-muted-foreground">
                {activeYear.startDate} → {activeYear.endDate}
              </span>
            </div>
            {canManage && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleToggleYearStatus(activeYear.id)}
                className="rounded-full text-xs font-bold h-8 gap-1.5 cursor-pointer"
              >
                {activeYear.status === "open" ? (
                  <>
                    <Lock className="h-3.5 w-3.5" />
                    إقفال السنة المالية
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5" />
                    إعادة فتح السنة
                  </>
                )}
              </Button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="classera-table-head">
                  <th className="py-3 px-4 text-start">الفترة</th>
                  <th className="py-3 px-4 text-start">الشهر</th>
                  <th className="py-3 px-4 text-start">من تاريخ</th>
                  <th className="py-3 px-4 text-start">إلى تاريخ</th>
                  <th className="py-3 px-4 text-start">أيام العمل</th>
                  <th className="py-3 px-4 text-start">الحالة</th>
                  <th className="py-3 px-4 text-end">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {activeYear.months.map((month) => (
                  <tr key={month.periodCode} className="classera-table-row">
                    <td className="py-2.5 px-4 font-mono font-bold text-primary">
                      {month.periodCode}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-foreground">
                      <div className="flex items-center gap-2">
                        <span>{month.nameAr}</span>
                        {month.isCurrent && (
                          <Badge className="rounded-full text-[10px] bg-emerald-600 text-white">
                            الشهر النشط
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-muted-foreground">
                      {month.startDate}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-muted-foreground">
                      {month.endDate}
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="number"
                        min={15}
                        max={31}
                        disabled={!canManage || month.status === "closed"}
                        value={month.workingDays}
                        onChange={(e) =>
                          handleWorkingDaysChange(
                            activeYear.id,
                            month.monthNumber,
                            Number(e.target.value),
                          )
                        }
                        className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-center font-mono text-xs font-bold disabled:opacity-60"
                      />
                    </td>
                    <td className="py-2.5 px-4">
                      <Badge
                        variant="outline"
                        className={`rounded-full text-[10px] font-bold ${
                          month.status === "open"
                            ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                            : month.status === "locked"
                              ? "bg-amber-500/10 text-amber-800 border-amber-300"
                              : "bg-slate-500/10 text-slate-700 border-slate-300"
                        }`}
                      >
                        {month.status === "open"
                          ? "مفتوح"
                          : month.status === "locked"
                            ? "مغلق مؤقتاً"
                            : "مقفل نهائياً"}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        {canManage && !month.isCurrent && month.status === "open" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleSetCurrentMonth(activeYear.id, month.monthNumber)}
                            className="h-7 px-2.5 rounded-full text-[11px] font-bold text-primary cursor-pointer"
                          >
                            تعيين كنشط
                          </Button>
                        )}
                        {canManage && month.status === "open" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              handleMonthStatusChange(activeYear.id, month.monthNumber, "locked")
                            }
                            className="h-7 px-2.5 rounded-full text-[11px] font-bold cursor-pointer"
                          >
                            <Lock className="h-3 w-3 me-1" />
                            إغلاق
                          </Button>
                        )}
                        {canManage && month.status === "locked" && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleMonthStatusChange(activeYear.id, month.monthNumber, "open")
                              }
                              className="h-7 px-2.5 rounded-full text-[11px] font-bold cursor-pointer"
                            >
                              <LockOpen className="h-3 w-3 me-1" />
                              فتح
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                handleMonthStatusChange(activeYear.id, month.monthNumber, "closed")
                              }
                              className="h-7 px-2.5 rounded-full text-[11px] font-bold cursor-pointer"
                            >
                              ترحيل نهائي
                            </Button>
                          </>
                        )}
                        {canManage && month.status === "closed" && activeYear.status === "open" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              handleMonthStatusChange(activeYear.id, month.monthNumber, "open")
                            }
                            className="h-7 px-2.5 rounded-full text-[11px] font-bold text-muted-foreground cursor-pointer"
                          >
                            إعادة فتح
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={newYearModalOpen} onOpenChange={setNewYearModalOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">فتح سنة مالية جديدة</DialogTitle>
            <DialogDescription className="text-xs">
              سيتم توليد 12 فترة شهرية كاملة مع التواريخ وأيام العمل الافتراضية تلقائياً.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <label className="block text-xs font-bold text-foreground">
              السنة الميلادية (مثال: 2027)
            </label>
            <input
              type="number"
              min={2020}
              max={2099}
              value={newYearValue}
              onChange={(e) => setNewYearValue(Number(e.target.value))}
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-mono font-bold"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setNewYearModalOpen(false)}
              className="rounded-full text-xs font-bold px-4"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              onClick={handleCreateFiscalYear}
              className="rounded-full text-xs font-bold px-5"
            >
              توليد السنة والشهور
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

// ============================================================================
// 6. تهيئة الكفلاء (Sponsors / Kafeel Master Registry)
// ============================================================================

interface SponsorsPanelProps extends SharedPanelProps {
  employees: Employee[];
}

const emptySponsorForm: Omit<SponsorRecord, "id"> = {
  code: "",
  nameAr: "",
  nameEn: "",
  unifiedNumber: "",
  laborOfficeNumber: "",
  sponsorType: "main_company",
  city: "",
  contactPhone: "",
  maxVisaQuota: 50,
  isActive: true,
  notes: "",
};

export const SponsorsSetupPanel: React.FC<SponsorsPanelProps> = ({
  state,
  updateState,
  employees,
  canManage,
}) => {
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<SponsorRecord, "id">>({ ...emptySponsorForm });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return state.sponsors;
    return state.sponsors.filter((s) =>
      [s.code, s.nameAr, s.nameEn, s.unifiedNumber, s.laborOfficeNumber, s.city]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [state.sponsors, search]);

  const countSponsoredEmployees = (sponsor: SponsorRecord) => {
    const nameKey = sponsor.nameAr.trim().toLowerCase();
    return employees.filter((e) => {
      const sp = (e.sponsorName || "").trim().toLowerCase();
      return sp && (sp === nameKey || sp.includes(nameKey));
    }).length;
  };

  const openAdd = () => {
    setEditingId(null);
    setForm({
      ...emptySponsorForm,
      code: `KAF-${String(state.sponsors.length + 1).padStart(3, "0")}`,
    });
    setModalOpen(true);
  };

  const openEdit = (sp: SponsorRecord) => {
    setEditingId(sp.id);
    setForm({
      code: sp.code,
      nameAr: sp.nameAr,
      nameEn: sp.nameEn ?? "",
      unifiedNumber: sp.unifiedNumber,
      laborOfficeNumber: sp.laborOfficeNumber ?? "",
      sponsorType: sp.sponsorType,
      city: sp.city ?? "",
      contactPhone: sp.contactPhone ?? "",
      maxVisaQuota: sp.maxVisaQuota,
      isActive: sp.isActive,
      notes: sp.notes ?? "",
    });
    setModalOpen(true);
  };

  const handleSave = () => {
    if (!canManage) return;
    if (!form.nameAr.trim() || !form.unifiedNumber.trim()) {
      toast.error("يرجى إدخال اسم الكفيل والرقم الموحد / رقم الهوية");
      return;
    }
    if (editingId) {
      updateState((prev) => ({
        ...prev,
        sponsors: prev.sponsors.map((s) => (s.id === editingId ? { ...form, id: editingId } : s)),
      }));
      toast.success("تم تحديث بيانات الكفيل بنجاح");
    } else {
      const created: SponsorRecord = {
        ...form,
        id: `sp_${Date.now()}`,
        code: form.code.trim() || `KAF-${String(state.sponsors.length + 1).padStart(3, "0")}`,
      };
      updateState((prev) => ({ ...prev, sponsors: [...prev.sponsors, created] }));
      toast.success("تم إضافة الكفيل بنجاح");
    }
    setModalOpen(false);
  };

  const handleDelete = (id: string) => {
    if (!canManage) return;
    updateState((prev) => ({
      ...prev,
      sponsors: prev.sponsors.filter((s) => s.id !== id),
    }));
    toast.success("تم حذف الكفيل من الدليل");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-primary" />
            تهيئة دليل الكفلاء والمنشآت الكافلة
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            تعريف الكفلاء، الأرقام الموحدة (700)، أرقام ملفات مكتب العمل، وحدود التأشيرات لربطها بملفات الموظفين.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو الرقم الموحد..."
              className="rounded-full border border-border bg-background ps-8 pe-3 py-1.5 text-xs w-56"
            />
          </div>
          {canManage && (
            <Button
              type="button"
              size="sm"
              onClick={openAdd}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              إضافة كفيل
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="classera-table-head">
                <th className="py-3 px-4 text-start">الرمز</th>
                <th className="py-3 px-4 text-start">اسم الكفيل / المنشأة</th>
                <th className="py-3 px-4 text-start">النوع</th>
                <th className="py-3 px-4 text-start">الرقم الموحد / الهوية</th>
                <th className="py-3 px-4 text-start">ملف مكتب العمل</th>
                <th className="py-3 px-4 text-start">المكفولون حالياً</th>
                <th className="py-3 px-4 text-start">الحالة</th>
                <th className="py-3 px-4 text-end">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-muted-foreground">
                    لا توجد سجلات كفلاء مطابقة حالياً. أضف أول كفيل لربطه بملفات الموظفين.
                  </td>
                </tr>
              ) : (
                filtered.map((sp) => {
                  const linkedCount = countSponsoredEmployees(sp);
                  return (
                    <tr key={sp.id} className="classera-table-row">
                      <td className="py-3 px-4 font-mono font-bold text-primary">{sp.code}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-foreground">{sp.nameAr}</div>
                        {sp.city && (
                          <div className="text-[11px] text-muted-foreground">{sp.city}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <Badge variant="outline" className="rounded-full text-[10px]">
                          {SPONSOR_TYPE_LABELS_AR[sp.sponsorType]}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold">{sp.unifiedNumber}</td>
                      <td className="py-3 px-4 font-mono text-muted-foreground">
                        {sp.laborOfficeNumber || "—"}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold">
                        {linkedCount} / {sp.maxVisaQuota}
                      </td>
                      <td className="py-3 px-4">
                        <Badge
                          variant="outline"
                          className={`rounded-full text-[10px] font-bold ${
                            sp.isActive
                              ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                              : "bg-slate-500/10 text-slate-600 border-slate-300"
                          }`}
                        >
                          {sp.isActive ? "نشط" : "موقوف"}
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
                                onClick={() => openEdit(sp)}
                                className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                                title="تعديل"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDelete(sp.id)}
                                className="h-7 w-7 p-0 rounded-lg text-destructive hover:text-destructive cursor-pointer"
                                title="حذف"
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

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingId ? "تعديل بيانات الكفيل" : "إضافة كفيل جديد"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              أدخل بيانات الكفيل أو المنشأة الشقيقة لربطها ببيانات إقامات وكفالة الموظفين.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">رمز الكفيل</label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">نوع الكفيل</label>
              <select
                value={form.sponsorType}
                onChange={(e) => setForm({ ...form, sponsorType: e.target.value as SponsorType })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(SPONSOR_TYPE_LABELS_AR) as SponsorType[]).map((k) => (
                  <option key={k} value={k}>
                    {SPONSOR_TYPE_LABELS_AR[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="font-bold">اسم الكفيل (عربي) *</label>
              <input
                type="text"
                value={form.nameAr}
                onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                placeholder="مثال: شركة مدار إكس للخدمات"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">الرقم الموحد (700) / الهوية *</label>
              <input
                type="text"
                value={form.unifiedNumber}
                onChange={(e) => setForm({ ...form, unifiedNumber: e.target.value })}
                placeholder="700xxxxxxx"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">رقم ملف مكتب العمل</label>
              <input
                type="text"
                value={form.laborOfficeNumber}
                onChange={(e) => setForm({ ...form, laborOfficeNumber: e.target.value })}
                placeholder="1-123456"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">المدينة</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="الرياض"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">الحد الأقصى للتأشيرات / الكفالات</label>
              <input
                type="number"
                min={0}
                value={form.maxVisaQuota}
                onChange={(e) => setForm({ ...form, maxVisaQuota: Number(e.target.value) || 0 })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono"
              />
            </div>
            <label className="sm:col-span-2 flex items-center gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="rounded border-border"
              />
              <span className="font-bold">كفيل نشط ومتاح للتعيين</span>
            </label>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
              className="rounded-full text-xs font-bold px-4"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              className="rounded-full text-xs font-bold px-5"
            >
              حفظ الكفيل
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

// ============================================================================
// 7. تهيئة أسباب الإيقاف (Suspension / Hold / Termination Reasons)
// ============================================================================

const emptyReasonForm: Omit<SuspensionReasonRecord, "id"> = {
  code: "",
  nameAr: "",
  nameEn: "",
  category: "payroll_hold",
  stopsPayroll: true,
  eosbImpact: "not_applicable",
  requiresApproval: true,
  isActive: true,
  legalReference: "",
};

export const SuspensionReasonsPanel: React.FC<SharedPanelProps> = ({
  state,
  updateState,
  canManage,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<SuspensionReasonRecord, "id">>({ ...emptyReasonForm });

  const openAdd = () => {
    setEditingId(null);
    setForm({
      ...emptyReasonForm,
      code: `STOP-${String(state.suspensionReasons.length + 1).padStart(2, "0")}`,
    });
    setModalOpen(true);
  };

  const openEdit = (r: SuspensionReasonRecord) => {
    setEditingId(r.id);
    setForm({
      code: r.code,
      nameAr: r.nameAr,
      nameEn: r.nameEn ?? "",
      category: r.category,
      stopsPayroll: r.stopsPayroll,
      eosbImpact: r.eosbImpact,
      requiresApproval: r.requiresApproval,
      isActive: r.isActive,
      legalReference: r.legalReference ?? "",
    });
    setModalOpen(true);
  };

  const handleSave = () => {
    if (!canManage) return;
    if (!form.nameAr.trim()) {
      toast.error("يرجى إدخال وصف سبب الإيقاف");
      return;
    }
    if (editingId) {
      updateState((prev) => ({
        ...prev,
        suspensionReasons: prev.suspensionReasons.map((r) =>
          r.id === editingId ? { ...form, id: editingId } : r,
        ),
      }));
      toast.success("تم تحديث سبب الإيقاف بنجاح");
    } else {
      const created: SuspensionReasonRecord = {
        ...form,
        id: `sr_${Date.now()}`,
        code:
          form.code.trim() || `STOP-${String(state.suspensionReasons.length + 1).padStart(2, "0")}`,
      };
      updateState((prev) => ({
        ...prev,
        suspensionReasons: [...prev.suspensionReasons, created],
      }));
      toast.success("تم إضافة سبب الإيقاف بنجاح");
    }
    setModalOpen(false);
  };

  const handleRestoreSaudiPresets = () => {
    if (!canManage) return;
    updateState((prev) => {
      const existingCodes = new Set(prev.suspensionReasons.map((r) => r.code.toUpperCase()));
      const missing = DEFAULT_SUSPENSION_REASON_PRESETS.filter(
        (p) => !existingCodes.has(p.code.toUpperCase()),
      );
      if (missing.length === 0) {
        toast.info("جميع أسباب الإيقاف القياسية لنظام العمل موجودة بالفعل");
        return prev;
      }
      toast.success(`تمت إضافة ${missing.length} أسباب إيقاف قياسية وفق نظام العمل السعودي`);
      return {
        ...prev,
        suspensionReasons: [...prev.suspensionReasons, ...missing.map((m) => ({ ...m }))],
      };
    });
  };

  const handleDelete = (id: string) => {
    if (!canManage) return;
    updateState((prev) => ({
      ...prev,
      suspensionReasons: prev.suspensionReasons.filter((r) => r.id !== id),
    }));
    toast.success("تم حذف سبب الإيقاف");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <Ban className="h-5 w-5 text-primary" />
            تهيئة أسباب الإيقاف وإنهاء الخدمة
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            تحديد أسباب إيقاف المسير المالي والإيقاف المؤقت وإنهاء الخدمة (المواد 80 و84 و85) وأثر كل سبب على الراتب ومكافأة نهاية الخدمة.
          </p>
        </div>
        {canManage && (
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRestoreSaudiPresets}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              حزمة نظام العمل السعودي
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={openAdd}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              إضافة سبب إيقاف
            </Button>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="classera-table-head">
                <th className="py-3 px-4 text-start">الرمز</th>
                <th className="py-3 px-4 text-start">سبب الإيقاف</th>
                <th className="py-3 px-4 text-start">التصنيف</th>
                <th className="py-3 px-4 text-start">إيقاف الراتب</th>
                <th className="py-3 px-4 text-start">أثر نهاية الخدمة</th>
                <th className="py-3 px-4 text-start">المرجع النظامي</th>
                <th className="py-3 px-4 text-end">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {state.suspensionReasons.map((r) => (
                <tr key={r.id} className="classera-table-row">
                  <td className="py-3 px-4 font-mono font-bold text-primary">{r.code}</td>
                  <td className="py-3 px-4">
                    <div className="font-bold text-foreground">{r.nameAr}</div>
                    {r.nameEn && (
                      <div className="text-[11px] text-muted-foreground">{r.nameEn}</div>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <Badge variant="outline" className="rounded-full text-[10px]">
                      {SUSPENSION_CATEGORY_LABELS_AR[r.category]}
                    </Badge>
                  </td>
                  <td className="py-3 px-4">
                    <Badge
                      variant="outline"
                      className={`rounded-full text-[10px] font-bold ${
                        r.stopsPayroll
                          ? "bg-rose-500/10 text-rose-700 border-rose-300"
                          : "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                      }`}
                    >
                      {r.stopsPayroll ? "يوقف المسير" : "لا يوقف المسير"}
                    </Badge>
                  </td>
                  <td className="py-3 px-4 font-semibold text-foreground/90">
                    {EOSB_IMPACT_LABELS_AR[r.eosbImpact]}
                  </td>
                  <td className="py-3 px-4 text-muted-foreground">{r.legalReference || "—"}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-end gap-1">
                      {canManage && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => openEdit(r)}
                            className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleDelete(r.id)}
                            className="h-7 w-7 p-0 rounded-lg text-destructive hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingId ? "تعديل سبب الإيقاف" : "إضافة سبب إيقاف جديد"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              اضبط التصنيف والأثر المالي والنظامي ليُطبّق تلقائياً عند إيقاف الموظف أو إنهاء خدمته.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">رمز السبب</label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">التصنيف</label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as SuspensionCategory })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(SUSPENSION_CATEGORY_LABELS_AR) as SuspensionCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {SUSPENSION_CATEGORY_LABELS_AR[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="font-bold">وصف السبب (عربي) *</label>
              <input
                type="text"
                value={form.nameAr}
                onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">أثر مكافأة نهاية الخدمة (EOSB)</label>
              <select
                value={form.eosbImpact}
                onChange={(e) => setForm({ ...form, eosbImpact: e.target.value as EosbImpactType })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(EOSB_IMPACT_LABELS_AR) as EosbImpactType[]).map((k) => (
                  <option key={k} value={k}>
                    {EOSB_IMPACT_LABELS_AR[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold">المرجع النظامي</label>
              <input
                type="text"
                value={form.legalReference}
                onChange={(e) => setForm({ ...form, legalReference: e.target.value })}
                placeholder="مثال: المادة 80 من نظام العمل"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.stopsPayroll}
                onChange={(e) => setForm({ ...form, stopsPayroll: e.target.checked })}
              />
              <span className="font-bold">يوقف استحقاق الموظف في مسير الرواتب</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.requiresApproval}
                onChange={(e) => setForm({ ...form, requiresApproval: e.target.checked })}
              />
              <span className="font-bold">يتطلب اعتماد المدير قبل التفعيل</span>
            </label>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
              className="rounded-full text-xs font-bold px-4"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              className="rounded-full text-xs font-bold px-5"
            >
              حفظ السبب
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

// ============================================================================
// 8. تحديد أعداد الموظفين في الفروع (Branch Staffing Quotas & Headcount Limits)
// ============================================================================

interface BranchHeadcountProps extends SharedPanelProps {
  workLocations: WorkLocation[];
  employees: Employee[];
}

export const BranchHeadcountLimitsPanel: React.FC<BranchHeadcountProps> = ({
  state,
  updateState,
  workLocations,
  employees,
  canManage,
}) => {
  const rows = useMemo(
    () => computeBranchHeadcountRows(workLocations, employees, state.branchLimits),
    [workLocations, employees, state.branchLimits],
  );

  const [addBranchOpen, setAddBranchOpen] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [newBranchCity, setNewBranchCity] = useState("");
  const [newBranchCap, setNewBranchCap] = useState(25);
  const [newBranchSaudiPct, setNewBranchSaudiPct] = useState(30);

  const totals = useMemo(() => {
    const planned = rows.reduce((s, r) => s + r.plannedHeadcount, 0);
    const actual = rows.reduce((s, r) => s + r.actualHeadcount, 0);
    const overQuotaCount = rows.filter((r) => r.isOverQuota).length;
    return { planned, actual, vacancies: planned - actual, overQuotaCount };
  }, [rows]);

  const upsertLimit = (
    branchId: string,
    branchNameAr: string,
    city: string,
    patch: Partial<BranchHeadcountLimitRecord>,
  ) => {
    if (!canManage) return;
    updateState((prev) => {
      const existing = prev.branchLimits.find((l) => l.branchId === branchId);
      if (existing) {
        return {
          ...prev,
          branchLimits: prev.branchLimits.map((l) =>
            l.branchId === branchId ? { ...l, ...patch } : l,
          ),
        };
      }
      const created: BranchHeadcountLimitRecord = {
        branchId,
        branchNameAr,
        city,
        plannedHeadcount: 10,
        targetSaudiPercent: 30,
        monthlyBudgetCap: 0,
        enforceHardStop: false,
        ...patch,
      };
      return { ...prev, branchLimits: [...prev.branchLimits, created] };
    });
  };

  const handleAddCustomBranchQuota = () => {
    if (!canManage) return;
    if (!newBranchName.trim()) {
      toast.error("يرجى إدخال اسم الفرع");
      return;
    }
    const created: BranchHeadcountLimitRecord = {
      branchId: `custom_branch_${Date.now()}`,
      branchNameAr: newBranchName.trim(),
      city: newBranchCity.trim() || "—",
      plannedHeadcount: Math.max(1, Number(newBranchCap) || 10),
      targetSaudiPercent: Math.max(0, Math.min(100, Number(newBranchSaudiPct) || 0)),
      monthlyBudgetCap: 0,
      enforceHardStop: false,
    };
    updateState((prev) => ({
      ...prev,
      branchLimits: [...prev.branchLimits, created],
    }));
    setNewBranchName("");
    setNewBranchCity("");
    setAddBranchOpen(false);
    toast.success("تمت إضافة سقف أعداد الموظفين للفرع بنجاح");
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            تحديد أعداد الموظفين في الفروع (السقف الاستيعابي والتوطين)
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            ضبط العدد المخطط للموظفين ونسبة التوطين المستهدفة لكل فرع مع مقارنة فورية بالعدد الفعلي والشواغر.
          </p>
        </div>
        {canManage && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setAddBranchOpen(true)}
            className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            إضافة سقف فرع مخصص
          </Button>
        )}
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-border/80 bg-card p-4">
          <div className="text-[11px] font-bold text-muted-foreground">إجمالي الفروع المهيأة</div>
          <div className="text-xl font-black text-foreground font-tabular-nums mt-1">
            {rows.length}
          </div>
        </div>
        <div className="rounded-2xl border border-border/80 bg-card p-4">
          <div className="text-[11px] font-bold text-muted-foreground">السقف المخطط الإجمالي</div>
          <div className="text-xl font-black text-primary font-tabular-nums mt-1">
            {totals.planned}
          </div>
        </div>
        <div className="rounded-2xl border border-border/80 bg-card p-4">
          <div className="text-[11px] font-bold text-muted-foreground">العدد الفعلي النشط</div>
          <div className="text-xl font-black text-emerald-600 font-tabular-nums mt-1">
            {totals.actual}
          </div>
        </div>
        <div className="rounded-2xl border border-border/80 bg-card p-4">
          <div className="text-[11px] font-bold text-muted-foreground">
            {totals.overQuotaCount > 0 ? "فروع متجاوزة للسقف" : "الشواغر المتاحة"}
          </div>
          <div
            className={`text-xl font-black font-tabular-nums mt-1 ${
              totals.overQuotaCount > 0 ? "text-rose-600" : "text-foreground"
            }`}
          >
            {totals.overQuotaCount > 0 ? totals.overQuotaCount : Math.max(0, totals.vacancies)}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="classera-table-head">
                <th className="py-3 px-4 text-start">الفرع / الموقع</th>
                <th className="py-3 px-4 text-start">العدد الفعلي</th>
                <th className="py-3 px-4 text-start">الحد المخطط</th>
                <th className="py-3 px-4 text-start">الشواغر / الإشغال</th>
                <th className="py-3 px-4 text-start">التوطين المستهدف %</th>
                <th className="py-3 px-4 text-start">منع التجاوز</th>
                <th className="py-3 px-4 text-start">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-muted-foreground">
                    لا توجد فروع مضافة بعد في الهيكل والمقار. أضف فروعك من «الهيكل والمقار» أو أضف سقف فرع مخصص أعلاه.
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.branchId} className="classera-table-row">
                    <td className="py-3 px-4">
                      <div className="font-bold text-foreground flex items-center gap-1.5">
                        <Building2 className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span>{row.branchNameAr}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">{row.city}</div>
                    </td>
                    <td className="py-3 px-4 font-mono font-black text-foreground">
                      {row.actualHeadcount}
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min={0}
                        disabled={!canManage}
                        value={row.plannedHeadcount}
                        onChange={(e) =>
                          upsertLimit(row.branchId, row.branchNameAr, row.city, {
                            plannedHeadcount: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-20 rounded-lg border border-border bg-background px-2.5 py-1 font-mono font-bold text-center"
                      />
                    </td>
                    <td className="py-3 px-4 min-w-[150px]">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="font-bold">
                          {row.remainingVacancies >= 0
                            ? `شاغر: ${row.remainingVacancies}`
                            : `تجاوز: +${Math.abs(row.remainingVacancies)}`}
                        </span>
                        <span className="font-mono text-muted-foreground">
                          {row.occupancyPercent}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            row.isOverQuota
                              ? "bg-rose-500"
                              : row.occupancyPercent >= 85
                                ? "bg-amber-500"
                                : "bg-emerald-500"
                          }`}
                          style={{ width: `${Math.min(100, row.occupancyPercent)}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          disabled={!canManage}
                          value={row.targetSaudiPercent}
                          onChange={(e) =>
                            upsertLimit(row.branchId, row.branchNameAr, row.city, {
                              targetSaudiPercent: Math.max(
                                0,
                                Math.min(100, Number(e.target.value) || 0),
                              ),
                            })
                          }
                          className="w-16 rounded-lg border border-border bg-background px-2 py-1 font-mono font-bold text-center"
                        />
                        <span className="text-[11px] text-muted-foreground font-mono">
                          (فعلي {row.actualSaudiPercent}%)
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canManage}
                          checked={row.enforceHardStop}
                          onChange={(e) =>
                            upsertLimit(row.branchId, row.branchNameAr, row.city, {
                              enforceHardStop: e.target.checked,
                            })
                          }
                        />
                        <span className="text-[11px] font-semibold">
                          {row.enforceHardStop ? "صارم" : "تنبيه"}
                        </span>
                      </label>
                    </td>
                    <td className="py-3 px-4">
                      {row.isOverQuota ? (
                        <Badge
                          variant="outline"
                          className="rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-700 border-rose-300 gap-1"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          تجاوز السقف
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-300 gap-1"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          ضمن النطاق
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={addBranchOpen} onOpenChange={setAddBranchOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">إضافة سقف أعداد لفرع</DialogTitle>
            <DialogDescription className="text-xs">
              أضف فرعاً وحدد الحد الأقصى المسموح به للموظفين ونسبة التوطين المستهدفة.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">اسم الفرع *</label>
              <input
                type="text"
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                placeholder="مثال: فرع جدة الإقليمي"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">المدينة</label>
              <input
                type="text"
                value={newBranchCity}
                onChange={(e) => setNewBranchCity(e.target.value)}
                placeholder="جدة"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-bold">السقف الأقصى للموظفين</label>
                <input
                  type="number"
                  min={1}
                  value={newBranchCap}
                  onChange={(e) => setNewBranchCap(Number(e.target.value))}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold">التوطين المستهدف %</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={newBranchSaudiPct}
                  onChange={(e) => setNewBranchSaudiPct(Number(e.target.value))}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono"
                />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddBranchOpen(false)}
              className="rounded-full text-xs font-bold px-4"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              onClick={handleAddCustomBranchQuota}
              className="rounded-full text-xs font-bold px-5"
            >
              حفظ السقف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
