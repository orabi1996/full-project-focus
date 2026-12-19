import React, { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Banknote,
  Calendar,
  CheckCircle2,
  FileSignature,
  FileSpreadsheet,
  HeartHandshake,
  Loader2,
  PauseCircle,
  PlayCircle,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import type { Employee } from "../../types";
import { useSetEmployeePayrollHold } from "../../lib/domains/employees";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

// ============================================================================
// Public Types
// ============================================================================

export type EmployeeWithMetadata = Employee & {
  metadata?: Record<string, unknown> | null;
};

export interface EmployeeExtendedRecordsPanelProps {
  employee: EmployeeWithMetadata;
  canManagePayrollHold?: boolean;
  onUpdated?: () => void;
}

// ============================================================================
// Internal Normalized Metadata Shapes
// ============================================================================

interface NormalizedDependent {
  id: string;
  fullNameAr: string;
  relationship: string;
  nationalIdOrIqama: string | null;
  birthDate: string | null;
  insuranceClass: string | null;
  passportNo: string | null;
}

interface NormalizedContract {
  id: string;
  contractType: string;
  contractStartDate: string | null;
  contractEndDate: string | null;
  qiwaContractNo: string | null;
  basicSalary: number | null;
  totalSalary: number | null;
  status: string;
  notes: string | null;
}

interface NormalizedAdjustment {
  id: string;
  titleAr: string;
  amount: number;
  recurrence: string;
  category: string | null;
  effectiveDate: string | null;
  payrollMonth: string | null;
  notes: string | null;
}

type PanelTabKey = "all" | "payroll" | "dependents" | "contracts" | "adjustments";

// ============================================================================
// Arabic Display Maps & Safe Parsers
// ============================================================================

const RELATIONSHIP_LABELS_AR: Record<string, string> = {
  spouse: "زوج / زوجة",
  son: "ابن",
  daughter: "ابنة",
  child: "ابن / ابنة",
  father: "أب",
  mother: "أم",
  parent: "والد / والدة",
  other: "أخرى",
};

const CONTRACT_TYPE_LABELS_AR: Record<string, string> = {
  full_time: "دوام كامل",
  part_time: "دوام جزئي",
  contractor: "متعاقد",
  seasonal: "موسمي",
  internship: "تدريب",
  fixed: "محدد المدة",
  fixed_term: "محدد المدة",
  indefinite: "غير محدد المدة",
  ajeer: "أجير",
};

const CONTRACT_STATUS_META: Record<string, { labelAr: string; className: string }> = {
  active: {
    labelAr: "نشط",
    className:
      "bg-emerald-500/10 text-emerald-700 border-emerald-200/80 dark:text-emerald-300 dark:border-emerald-800/70",
  },
  draft: {
    labelAr: "مسودة",
    className: "bg-muted text-muted-foreground border-border",
  },
  expired: {
    labelAr: "منتهي",
    className:
      "bg-amber-500/10 text-amber-700 border-amber-200/80 dark:text-amber-300 dark:border-amber-800/70",
  },
  terminated: {
    labelAr: "ملغي",
    className:
      "bg-rose-500/10 text-rose-700 border-rose-200/80 dark:text-rose-300 dark:border-rose-800/70",
  },
};

const RECURRENCE_LABELS_AR: Record<string, string> = {
  monthly: "شهري",
  one_time: "مرة واحدة",
};

const ADJUSTMENT_CATEGORY_LABELS_AR: Record<string, string> = {
  allowance: "بدل",
  bonus: "مكافأة",
  commission: "عمولة",
  overtime: "عمل إضافي",
  absence: "غياب",
  penalty: "جزاء",
  loan_installment: "قسط سلفة",
  social_insurance: "تأمينات",
  other: "أخرى",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readString(obj: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
    if (typeof val === "number" && Number.isFinite(val)) {
      return String(val);
    }
  }
  return null;
}

function readNumber(obj: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      return val;
    }
    if (typeof val === "string" && val.trim()) {
      const parsed = Number(val.replace(/,/g, "").trim());
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function readRecordArray(meta: Record<string, unknown>, key: string): Record<string, unknown>[] {
  const raw = meta[key];
  if (!Array.isArray(raw)) return [];
  return raw.filter(isRecord);
}

function formatSar(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return "—";
  return `${amount.toLocaleString("en-US", { maximumFractionDigits: 2 })} ر.س`;
}

function translateRelationship(value: string): string {
  const key = value.trim().toLowerCase();
  return RELATIONSHIP_LABELS_AR[key] ?? (value || "—");
}

function translateContractType(value: string): string {
  const key = value.trim().toLowerCase();
  return CONTRACT_TYPE_LABELS_AR[key] ?? (value || "—");
}

function translateRecurrence(value: string): string {
  const key = value.trim().toLowerCase();
  if (key === "monthly" || value.includes("شهري")) return RECURRENCE_LABELS_AR.monthly;
  if (key === "one_time" || key === "onetime" || value.includes("مرة")) {
    return RECURRENCE_LABELS_AR.one_time;
  }
  return value || "مرة واحدة";
}

function translateCategory(value: string | null): string | null {
  if (!value) return null;
  const key = value.trim().toLowerCase();
  return ADJUSTMENT_CATEGORY_LABELS_AR[key] ?? value;
}

function getContractStatusBadge(status: string): { labelAr: string; className: string } {
  const key = status.trim().toLowerCase();
  return (
    CONTRACT_STATUS_META[key] ?? {
      labelAr: status || "غير محدد",
      className: "bg-muted text-muted-foreground border-border",
    }
  );
}

// ============================================================================
// Component
// ============================================================================

export const EmployeeExtendedRecordsPanel: React.FC<EmployeeExtendedRecordsPanelProps> = ({
  employee,
  canManagePayrollHold = false,
  onUpdated,
}) => {
  const { setPayrollHold } = useSetEmployeePayrollHold();

  const [activeTab, setActiveTab] = useState<PanelTabKey>("all");
  const [holdReasonInput, setHoldReasonInput] = useState<string>(employee.payrollHoldReason ?? "");
  const [isUpdatingHold, setIsUpdatingHold] = useState(false);

  useEffect(() => {
    setHoldReasonInput(employee.payrollHoldReason ?? "");
  }, [employee.id, employee.payrollHoldReason]);

  const metadata = useMemo<Record<string, unknown>>(
    () => (isRecord(employee.metadata) ? employee.metadata : {}),
    [employee.metadata],
  );

  const dependents = useMemo<NormalizedDependent[]>(() => {
    return readRecordArray(metadata, "dependents").map((item, idx) => ({
      id: readString(item, "id") ?? `dep-${idx}`,
      fullNameAr: readString(item, "fullNameAr", "full_name_ar", "nameAr", "name") ?? "—",
      relationship: readString(item, "relationship", "relation") ?? "",
      nationalIdOrIqama: readString(item, "nationalIdOrIqama", "national_id_or_iqama", "nationalId"),
      birthDate: readString(item, "birthDate", "birth_date"),
      insuranceClass: readString(item, "insuranceClass", "insurance_class"),
      passportNo: readString(item, "passportNo", "passport_no"),
    }));
  }, [metadata]);

  const contracts = useMemo<NormalizedContract[]>(() => {
    return readRecordArray(metadata, "contracts").map((item, idx) => ({
      id: readString(item, "id") ?? `contract-${idx}`,
      contractType: readString(item, "contractType", "contract_type") ?? "",
      contractStartDate: readString(item, "contractStartDate", "contract_start_date"),
      contractEndDate: readString(item, "contractEndDate", "contract_end_date"),
      qiwaContractNo: readString(item, "qiwaContractNo", "qiwa_contract_no"),
      basicSalary: readNumber(item, "basicSalary", "basic_salary"),
      totalSalary: readNumber(item, "totalSalary", "total_salary"),
      status: readString(item, "status") ?? "active",
      notes: readString(item, "notes"),
    }));
  }, [metadata]);

  const earnings = useMemo<NormalizedAdjustment[]>(() => {
    return readRecordArray(metadata, "earnings").map((item, idx) => ({
      id: readString(item, "id") ?? `earning-${idx}`,
      titleAr: readString(item, "titleAr", "title_ar", "title", "name") ?? "استحقاق مالي",
      amount: readNumber(item, "amount") ?? 0,
      recurrence: readString(item, "recurrence") ?? "one_time",
      category: readString(item, "category"),
      effectiveDate: readString(item, "effectiveDate", "effective_date"),
      payrollMonth: readString(item, "payrollMonth", "payroll_month"),
      notes: readString(item, "notes"),
    }));
  }, [metadata]);

  const deductions = useMemo<NormalizedAdjustment[]>(() => {
    return readRecordArray(metadata, "deductions").map((item, idx) => ({
      id: readString(item, "id") ?? `deduction-${idx}`,
      titleAr: readString(item, "titleAr", "title_ar", "title", "name") ?? "استقطاع مالي",
      amount: readNumber(item, "amount") ?? 0,
      recurrence: readString(item, "recurrence") ?? "one_time",
      category: readString(item, "category"),
      effectiveDate: readString(item, "effectiveDate", "effective_date"),
      payrollMonth: readString(item, "payrollMonth", "payroll_month"),
      notes: readString(item, "notes"),
    }));
  }, [metadata]);

  const totalEarningsAmount = useMemo(
    () => earnings.reduce((acc, item) => acc + (Number.isFinite(item.amount) ? item.amount : 0), 0),
    [earnings],
  );

  const totalDeductionsAmount = useMemo(
    () =>
      deductions.reduce((acc, item) => acc + (Number.isFinite(item.amount) ? item.amount : 0), 0),
    [deductions],
  );

  const netAdjustmentsImpact = totalEarningsAmount - totalDeductionsAmount;
  const totalAdjustmentsCount = earnings.length + deductions.length;
  const isPayrollHeld = Boolean(employee.payrollHold);

  const handleTogglePayrollHold = async () => {
    if (!canManagePayrollHold || isUpdatingHold) return;
    setIsUpdatingHold(true);
    try {
      const nextHold = !isPayrollHeld;
      const reasonToSend = nextHold ? holdReasonInput.trim() || null : null;
      const ok = await setPayrollHold(employee.id, nextHold, reasonToSend);
      if (ok) {
        if (!nextHold) {
          setHoldReasonInput("");
        }
        onUpdated?.();
      }
    } finally {
      setIsUpdatingHold(false);
    }
  };

  const tabs: Array<{ key: PanelTabKey; labelAr: string; count?: number }> = [
    { key: "all", labelAr: "الكل" },
    { key: "payroll", labelAr: "مسير الرواتب" },
    { key: "dependents", labelAr: "المرافقون", count: dependents.length },
    { key: "contracts", labelAr: "سجل العقود", count: contracts.length },
    { key: "adjustments", labelAr: "الاستحقاقات والاستقطاعات", count: totalAdjustmentsCount },
  ];

  const showPayrollCard = activeTab === "all" || activeTab === "payroll";
  const showDependentsCard = activeTab === "all" || activeTab === "dependents";
  const showContractsCard = activeTab === "all" || activeTab === "contracts";
  const showAdjustmentsCard = activeTab === "all" || activeTab === "adjustments";

  return (
    <section
      dir="rtl"
      className="space-y-4 text-right"
      aria-label="السجلات الممتدة والبيانات المتزامنة للموظف"
    >
      {/* Executive Header & Compact Tab Filter Bar */}
      <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">
                السجلات الممتدة والمرفوعة للموظف
              </h3>
              <p className="text-xs text-muted-foreground">
                حالة مسير الرواتب، المرافقون، العقود، والاستحقاقات والاستقطاعات المتزامنة من مركز تحديث البيانات
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className={
                isPayrollHeld
                  ? "border-rose-300/80 bg-rose-500/10 text-rose-700 dark:border-rose-800/70 dark:text-rose-300"
                  : "border-emerald-300/80 bg-emerald-500/10 text-emerald-700 dark:border-emerald-800/70 dark:text-emerald-300"
              }
            >
              {isPayrollHeld ? "موقوف من المسير" : "نشط مالياً"}
            </Badge>
            <Button variant="outline" size="sm" asChild className="h-8 rounded-xl text-xs">
              <Link to="/data-update">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>مركز تحديث البيانات</span>
              </Link>
            </Button>
          </div>
        </div>

        {/* Compact Segmented Tab Navigation */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <span>{tab.labelAr}</span>
                {typeof tab.count === "number" && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      isActive
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-background text-foreground"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. Payroll Hold Status Card */}
      {showPayrollCard && (
        <div
          className={`rounded-2xl border p-4 shadow-xs transition-colors ${
            isPayrollHeld
              ? "border-rose-300/80 bg-rose-50/40 dark:border-rose-900/70 dark:bg-rose-950/15"
              : "border-border/80 bg-card"
          }`}
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  isPayrollHeld
                    ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                    : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {isPayrollHeld ? (
                  <ShieldAlert className="h-5 w-5" />
                ) : (
                  <ShieldCheck className="h-5 w-5" />
                )}
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-bold text-foreground">حالة مسير الرواتب</h4>
                  {isPayrollHeld ? (
                    <Badge
                      variant="outline"
                      className="border-rose-300/80 bg-rose-500/15 text-rose-700 dark:border-rose-800/70 dark:text-rose-300"
                    >
                      <PauseCircle className="h-3 w-3" />
                      <span>موقوف من المسير</span>
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-emerald-300/80 bg-emerald-500/15 text-emerald-700 dark:border-emerald-800/70 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>مُدرج في مسير الرواتب (نشط مالياً)</span>
                    </Badge>
                  )}
                </div>

                {isPayrollHeld ? (
                  <p className="text-xs text-rose-700/90 dark:text-rose-300/90">
                    <span className="font-semibold">سبب الإيقاف: </span>
                    {employee.payrollHoldReason?.trim()
                      ? employee.payrollHoldReason
                      : "لم يتم تسجيل سبب محدد للإيقاف"}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    يُحتسب راتب الموظف تلقائياً ضمن دورات مسير الرواتب الشهرية وملف حماية الأجور (WPS).
                  </p>
                )}
              </div>
            </div>

            {canManagePayrollHold && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:min-w-[360px]">
                {!isPayrollHeld && (
                  <Input
                    value={holdReasonInput}
                    onChange={(e) => setHoldReasonInput(e.target.value)}
                    placeholder="سبب الإيقاف من المسير (اختياري)..."
                    disabled={isUpdatingHold}
                    className="h-9 rounded-xl bg-background text-xs sm:min-w-[210px]"
                  />
                )}

                <Button
                  type="button"
                  size="sm"
                  variant={isPayrollHeld ? "default" : "destructive"}
                  disabled={isUpdatingHold}
                  onClick={handleTogglePayrollHold}
                  className={`h-9 shrink-0 rounded-xl px-4 text-xs font-semibold ${
                    isPayrollHeld
                      ? "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                      : ""
                  }`}
                >
                  {isUpdatingHold ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : isPayrollHeld ? (
                    <PlayCircle className="h-3.5 w-3.5" />
                  ) : (
                    <PauseCircle className="h-3.5 w-3.5" />
                  )}
                  <span>{isPayrollHeld ? "رفع إيقاف المسير" : "إيقاف من المسير"}</span>
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. Dependents Card */}
      {showDependentsCard && (
        <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <Users className="h-4 w-4" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">المرافقون والتابعون</h4>
                <p className="text-[11px] text-muted-foreground">
                  سجل المعالين وفئات التأمين الطبي المرتبطة بالموظف
                </p>
              </div>
            </div>

            <Badge variant="secondary" className="rounded-lg text-xs font-semibold">
              {dependents.length} مرافق
            </Badge>
          </div>

          {dependents.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-6 text-center">
              <HeartHandshake className="h-6 w-6 text-muted-foreground/70" />
              <p className="text-xs font-medium text-foreground">
                لا يوجد مرافقون أو تابعون مسجلون لهذا الموظف حالياً
              </p>
              <p className="text-[11px] text-muted-foreground">
                يمكنك رفع بيانات المرافقين وفئات التأمين دفعة واحدة عبر ملف إكسيل
              </p>
              <Button variant="outline" size="sm" asChild className="mt-1 h-8 rounded-xl text-xs">
                <Link to="/data-update">
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>رفع المرافقين من مركز تحديث البيانات</span>
                </Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border/70">
              <table className="w-full min-w-[640px] border-collapse text-right text-xs">
                <thead>
                  <tr className="border-b border-border/70 bg-muted/40 text-muted-foreground">
                    <th className="px-3 py-2.5 font-semibold">الاسم الكامل</th>
                    <th className="px-3 py-2.5 font-semibold">صلة القرابة</th>
                    <th className="px-3 py-2.5 font-semibold">الهوية / الإقامة</th>
                    <th className="px-3 py-2.5 font-semibold">تاريخ الميلاد</th>
                    <th className="px-3 py-2.5 font-semibold">فئة التأمين</th>
                    <th className="px-3 py-2.5 font-semibold">رقم الجواز</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {dependents.map((dep) => (
                    <tr key={dep.id} className="transition-colors hover:bg-muted/25">
                      <td className="px-3 py-2.5 font-semibold text-foreground">{dep.fullNameAr}</td>
                      <td className="px-3 py-2.5">
                        <Badge variant="outline" className="rounded-lg text-[11px]">
                          {translateRelationship(dep.relationship)}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {dep.nationalIdOrIqama ?? "—"}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {dep.birthDate ?? "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        {dep.insuranceClass ? (
                          <Badge
                            variant="outline"
                            className="border-sky-200/80 bg-sky-500/10 text-[11px] text-sky-700 dark:border-sky-800/70 dark:text-sky-300"
                          >
                            {dep.insuranceClass}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {dep.passportNo ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 3. Contract History Card */}
      {showContractsCard && (
        <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
                <FileSignature className="h-4 w-4" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">سجل العقود</h4>
                <p className="text-[11px] text-muted-foreground">
                  العقود المرفوعة والموثقة في منصة قوى وتفاصيل الرواتب التعاقدية
                </p>
              </div>
            </div>

            <Badge variant="secondary" className="rounded-lg text-xs font-semibold">
              {contracts.length} عقد
            </Badge>
          </div>

          {contracts.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-6 text-center">
              <FileSignature className="h-6 w-6 text-muted-foreground/70" />
              <p className="text-xs font-medium text-foreground">
                لا توجد عقود مسجلة في السجل التاريخي لهذا الموظف بعد
              </p>
              <p className="text-[11px] text-muted-foreground">
                ستظهر هنا العقود المرفوعة عبر شيت العقود في مركز تحديث البيانات
              </p>
              <Button variant="outline" size="sm" asChild className="mt-1 h-8 rounded-xl text-xs">
                <Link to="/data-update">
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>رفع العقود من مركز تحديث البيانات</span>
                </Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border/70">
              <table className="w-full min-w-[700px] border-collapse text-right text-xs">
                <thead>
                  <tr className="border-b border-border/70 bg-muted/40 text-muted-foreground">
                    <th className="px-3 py-2.5 font-semibold">نوع العقد</th>
                    <th className="px-3 py-2.5 font-semibold">رقم عقد قوى</th>
                    <th className="px-3 py-2.5 font-semibold">تاريخ البداية</th>
                    <th className="px-3 py-2.5 font-semibold">تاريخ النهاية</th>
                    <th className="px-3 py-2.5 font-semibold">الراتب الأساسي</th>
                    <th className="px-3 py-2.5 font-semibold">إجمالي الراتب</th>
                    <th className="px-3 py-2.5 font-semibold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {contracts.map((contract) => {
                    const statusMeta = getContractStatusBadge(contract.status);
                    return (
                      <tr key={contract.id} className="transition-colors hover:bg-muted/25">
                        <td className="px-3 py-2.5 font-semibold text-foreground">
                          {translateContractType(contract.contractType)}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                          {contract.qiwaContractNo ?? "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                          {contract.contractStartDate ?? "—"}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                          {contract.contractEndDate ?? "غير محدد"}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-foreground">
                          {formatSar(contract.basicSalary)}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-primary">
                          {formatSar(contract.totalSalary)}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant="outline" className={`rounded-lg text-[11px] ${statusMeta.className}`}>
                            {statusMeta.labelAr}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. Uploaded Earnings & Deductions Card */}
      {showAdjustmentsCard && (
        <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Wallet className="h-4 w-4" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-foreground">
                  الاستحقاقات والاستقطاعات المرفوعة
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  البدلات والمكافآت والخصومات المسجلة للموظف على مستوى مسير الرواتب
                </p>
              </div>
            </div>

            {totalAdjustmentsCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge
                  variant="outline"
                  className="border-emerald-300/70 bg-emerald-500/10 text-emerald-700 dark:border-emerald-800/70 dark:text-emerald-300"
                >
                  استحقاقات: +{formatSar(totalEarningsAmount)}
                </Badge>
                <Badge
                  variant="outline"
                  className="border-rose-300/70 bg-rose-500/10 text-rose-700 dark:border-rose-800/70 dark:text-rose-300"
                >
                  استقطاعات: -{formatSar(totalDeductionsAmount)}
                </Badge>
                <Badge variant="secondary" className="font-bold">
                  الصافي: {netAdjustmentsImpact >= 0 ? "+" : "-"}
                  {formatSar(Math.abs(netAdjustmentsImpact))}
                </Badge>
              </div>
            )}
          </div>

          {totalAdjustmentsCount === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-6 text-center">
              <Banknote className="h-6 w-6 text-muted-foreground/70" />
              <p className="text-xs font-medium text-foreground">
                لا توجد استحقاقات أو استقطاعات مرفوعة لهذا الموظف حالياً
              </p>
              <p className="text-[11px] text-muted-foreground">
                يمكنك استيراد المكافآت والبدلات والخصومات الشهرية أو لمرة واحدة عبر شيت إكسيل
              </p>
              <Button variant="outline" size="sm" asChild className="mt-1 h-8 rounded-xl text-xs">
                <Link to="/data-update">
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>رفع الاستحقاقات والاستقطاعات</span>
                </Link>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {/* Earnings Column */}
              <div className="rounded-xl border border-emerald-200/70 bg-emerald-500/[0.03] p-3 dark:border-emerald-900/60">
                <div className="mb-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                    <ArrowUpCircle className="h-4 w-4" />
                    <span className="text-xs font-bold">الاستحقاقات ({earnings.length})</span>
                  </div>
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    +{formatSar(totalEarningsAmount)}
                  </span>
                </div>

                {earnings.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-emerald-200/70 py-4 text-center text-[11px] text-muted-foreground dark:border-emerald-900/50">
                    لا توجد استحقاقات مرفوعة
                  </p>
                ) : (
                  <div className="space-y-2">
                    {earnings.map((item) => {
                      const categoryLabel = translateCategory(item.category);
                      return (
                        <div
                          key={item.id}
                          className="flex flex-col gap-1.5 rounded-xl border border-emerald-200/60 bg-background/90 p-2.5 dark:border-emerald-900/50"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-foreground">
                                {item.titleAr}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <Badge
                                  variant="outline"
                                  className="border-emerald-300/70 bg-emerald-500/10 text-[10px] text-emerald-700 dark:border-emerald-800/70 dark:text-emerald-300"
                                >
                                  {translateRecurrence(item.recurrence)}
                                </Badge>
                                {categoryLabel && (
                                  <Badge variant="secondary" className="text-[10px]">
                                    {categoryLabel}
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <span className="shrink-0 text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                              +{formatSar(item.amount)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 border-t border-border/50 pt-1.5 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              <span>التاريخ:</span>
                              <span className="font-mono">{item.effectiveDate ?? "—"}</span>
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span>شهر المسير:</span>
                              <span className="font-mono">{item.payrollMonth ?? "—"}</span>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Deductions Column */}
              <div className="rounded-xl border border-rose-200/70 bg-rose-500/[0.03] p-3 dark:border-rose-900/60">
                <div className="mb-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-rose-700 dark:text-rose-300">
                    <ArrowDownCircle className="h-4 w-4" />
                    <span className="text-xs font-bold">الاستقطاعات ({deductions.length})</span>
                  </div>
                  <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                    -{formatSar(totalDeductionsAmount)}
                  </span>
                </div>

                {deductions.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-rose-200/70 py-4 text-center text-[11px] text-muted-foreground dark:border-rose-900/50">
                    لا توجد استقطاعات مرفوعة
                  </p>
                ) : (
                  <div className="space-y-2">
                    {deductions.map((item) => {
                      const categoryLabel = translateCategory(item.category);
                      return (
                        <div
                          key={item.id}
                          className="flex flex-col gap-1.5 rounded-xl border border-rose-200/60 bg-background/90 p-2.5 dark:border-rose-900/50"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-foreground">
                                {item.titleAr}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <Badge
                                  variant="outline"
                                  className="border-rose-300/70 bg-rose-500/10 text-[10px] text-rose-700 dark:border-rose-800/70 dark:text-rose-300"
                                >
                                  {translateRecurrence(item.recurrence)}
                                </Badge>
                                {categoryLabel && (
                                  <Badge variant="secondary" className="text-[10px]">
                                    {categoryLabel}
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <span className="shrink-0 text-xs font-extrabold text-rose-600 dark:text-rose-400">
                              -{formatSar(item.amount)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 border-t border-border/50 pt-1.5 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              <span>التاريخ:</span>
                              <span className="font-mono">{item.effectiveDate ?? "—"}</span>
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span>شهر المسير:</span>
                              <span className="font-mono">{item.payrollMonth ?? "—"}</span>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
