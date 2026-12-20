import React, { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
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
  Pencil,
  PlayCircle,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import type { Employee } from "../../types";
import { useSetEmployeePayrollHold } from "../../lib/domains/employees";
import { queryKeys } from "../../lib/query/query-keys";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";

// ============================================================================
// Public Types
// ============================================================================

export type EmployeeWithMetadata = Employee & {
  metadata?: Record<string, unknown> | null;
};

export interface EmployeeExtendedRecordsPanelProps {
  employee: EmployeeWithMetadata;
  canManage?: boolean;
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

function generateRecordId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// ============================================================================
// Component
// ============================================================================

export const EmployeeExtendedRecordsPanel: React.FC<EmployeeExtendedRecordsPanelProps> = ({
  employee,
  canManage,
  canManagePayrollHold = false,
  onUpdated,
}) => {
  const queryClient = useQueryClient();
  const { setPayrollHold } = useSetEmployeePayrollHold();
  const canManageRecords = canManage ?? canManagePayrollHold;

  const [activeTab, setActiveTab] = useState<PanelTabKey>("all");
  const [holdReasonInput, setHoldReasonInput] = useState<string>(employee.payrollHoldReason ?? "");
  const [isUpdatingHold, setIsUpdatingHold] = useState(false);
  const [isSavingMetadata, setIsSavingMetadata] = useState(false);

  // Dependent CRUD modal state
  const [isDepModalOpen, setIsDepModalOpen] = useState(false);
  const [editingDepId, setEditingDepId] = useState<string | null>(null);
  const [depForm, setDepForm] = useState({
    fullNameAr: "",
    relationship: "spouse",
    nationalIdOrIqama: "",
    birthDate: "",
    insuranceClass: "",
    passportNo: "",
  });

  // Contract CRUD modal state
  const [isContractModalOpen, setIsContractModalOpen] = useState(false);
  const [editingContractId, setEditingContractId] = useState<string | null>(null);
  const [contractForm, setContractForm] = useState({
    contractType: "full_time",
    qiwaContractNo: "",
    contractStartDate: "",
    contractEndDate: "",
    basicSalary: "",
    totalSalary: "",
    status: "active",
    notes: "",
  });

  // Recurring Adjustment (Earning / Deduction) CRUD modal state
  const [isAdjModalOpen, setIsAdjModalOpen] = useState(false);
  const [editingAdjId, setEditingAdjId] = useState<string | null>(null);
  const [editingAdjOrigKind, setEditingAdjOrigKind] = useState<"earning" | "deduction">("earning");
  const [adjForm, setAdjForm] = useState({
    kind: "earning" as "earning" | "deduction",
    titleAr: "",
    amount: "",
    recurrence: "monthly",
    category: "allowance",
    effectiveDate: "",
    payrollMonth: "",
    notes: "",
  });

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<{
    section: "dependent" | "contract" | "earning" | "deduction";
    id: string;
    label: string;
  } | null>(null);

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

  const persistMetadata = async (
    nextMetadata: Record<string, unknown>,
    successMessage: string,
  ): Promise<boolean> => {
    setIsSavingMetadata(true);
    try {
      const { error } = await (supabase as any)
        .from("employees")
        .update({ metadata: nextMetadata })
        .eq("id", employee.id);
      if (error) {
        throw new Error(error.message || "تعذر حفظ السجل في قاعدة البيانات");
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.employees.detail(employee.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.employees.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all }),
      ]);
      toast.success(successMessage);
      onUpdated?.();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تحديث السجلات الممتدة للموظف");
      return false;
    } finally {
      setIsSavingMetadata(false);
    }
  };

  // --- Dependents CRUD handlers ---
  const openAddDependent = () => {
    setEditingDepId(null);
    setDepForm({
      fullNameAr: "",
      relationship: "spouse",
      nationalIdOrIqama: "",
      birthDate: "",
      insuranceClass: "",
      passportNo: "",
    });
    setIsDepModalOpen(true);
  };

  const openEditDependent = (dep: NormalizedDependent) => {
    setEditingDepId(dep.id);
    setDepForm({
      fullNameAr: dep.fullNameAr === "—" ? "" : dep.fullNameAr,
      relationship: dep.relationship || "spouse",
      nationalIdOrIqama: dep.nationalIdOrIqama ?? "",
      birthDate: dep.birthDate ?? "",
      insuranceClass: dep.insuranceClass ?? "",
      passportNo: dep.passportNo ?? "",
    });
    setIsDepModalOpen(true);
  };

  const handleSaveDependent = async () => {
    if (!canManageRecords || isSavingMetadata) return;
    if (!depForm.fullNameAr.trim()) {
      toast.error("يرجى إدخال الاسم الكامل للمرافق");
      return;
    }
    const nextItem: NormalizedDependent = {
      id: editingDepId ?? generateRecordId("dep"),
      fullNameAr: depForm.fullNameAr.trim(),
      relationship: depForm.relationship || "other",
      nationalIdOrIqama: depForm.nationalIdOrIqama.trim() || null,
      birthDate: depForm.birthDate.trim() || null,
      insuranceClass: depForm.insuranceClass.trim() || null,
      passportNo: depForm.passportNo.trim() || null,
    };
    const nextList = editingDepId
      ? dependents.map((d) => (d.id === editingDepId ? nextItem : d))
      : [...dependents, nextItem];

    const ok = await persistMetadata(
      { ...metadata, dependents: nextList },
      editingDepId ? "تم تحديث بيانات المرافق بنجاح" : "تمت إضافة المرافق بنجاح",
    );
    if (ok) {
      setIsDepModalOpen(false);
      setEditingDepId(null);
    }
  };

  // --- Contracts CRUD handlers ---
  const openAddContract = () => {
    setEditingContractId(null);
    setContractForm({
      contractType: "full_time",
      qiwaContractNo: "",
      contractStartDate: "",
      contractEndDate: "",
      basicSalary: employee.basicSalary ? String(employee.basicSalary) : "",
      totalSalary: employee.totalSalary ? String(employee.totalSalary) : "",
      status: "active",
      notes: "",
    });
    setIsContractModalOpen(true);
  };

  const openEditContract = (contract: NormalizedContract) => {
    setEditingContractId(contract.id);
    setContractForm({
      contractType: contract.contractType || "full_time",
      qiwaContractNo: contract.qiwaContractNo ?? "",
      contractStartDate: contract.contractStartDate ?? "",
      contractEndDate: contract.contractEndDate ?? "",
      basicSalary: contract.basicSalary != null ? String(contract.basicSalary) : "",
      totalSalary: contract.totalSalary != null ? String(contract.totalSalary) : "",
      status: contract.status || "active",
      notes: contract.notes ?? "",
    });
    setIsContractModalOpen(true);
  };

  const handleSaveContract = async () => {
    if (!canManageRecords || isSavingMetadata) return;
    if (!contractForm.contractStartDate.trim()) {
      toast.error("يرجى تحديد تاريخ بداية العقد");
      return;
    }
    if (
      contractForm.contractEndDate.trim() &&
      contractForm.contractEndDate < contractForm.contractStartDate
    ) {
      toast.error("تاريخ نهاية العقد يجب أن يكون بعد تاريخ البداية");
      return;
    }
    const parsedBasic = contractForm.basicSalary.trim() ? Number(contractForm.basicSalary) : null;
    const parsedTotal = contractForm.totalSalary.trim() ? Number(contractForm.totalSalary) : null;
    const nextItem: NormalizedContract = {
      id: editingContractId ?? generateRecordId("contract"),
      contractType: contractForm.contractType || "full_time",
      qiwaContractNo: contractForm.qiwaContractNo.trim() || null,
      contractStartDate: contractForm.contractStartDate.trim() || null,
      contractEndDate: contractForm.contractEndDate.trim() || null,
      basicSalary: parsedBasic !== null && Number.isFinite(parsedBasic) ? parsedBasic : null,
      totalSalary: parsedTotal !== null && Number.isFinite(parsedTotal) ? parsedTotal : null,
      status: contractForm.status || "active",
      notes: contractForm.notes.trim() || null,
    };
    const nextList = editingContractId
      ? contracts.map((c) => (c.id === editingContractId ? nextItem : c))
      : [...contracts, nextItem];

    const ok = await persistMetadata(
      { ...metadata, contracts: nextList },
      editingContractId ? "تم تحديث سجل العقد بنجاح" : "تمت إضافة العقد بنجاح",
    );
    if (ok) {
      setIsContractModalOpen(false);
      setEditingContractId(null);
    }
  };

  // --- Recurring Adjustments (Earnings & Deductions) CRUD handlers ---
  const openAddAdjustment = (kind: "earning" | "deduction" = "earning") => {
    setEditingAdjId(null);
    setEditingAdjOrigKind(kind);
    setAdjForm({
      kind,
      titleAr: "",
      amount: "",
      recurrence: "monthly",
      category: kind === "earning" ? "allowance" : "penalty",
      effectiveDate: new Date().toISOString().slice(0, 10),
      payrollMonth: new Date().toISOString().slice(0, 7),
      notes: "",
    });
    setIsAdjModalOpen(true);
  };

  const openEditAdjustment = (kind: "earning" | "deduction", item: NormalizedAdjustment) => {
    setEditingAdjId(item.id);
    setEditingAdjOrigKind(kind);
    setAdjForm({
      kind,
      titleAr: item.titleAr,
      amount: String(item.amount),
      recurrence: item.recurrence || "monthly",
      category: item.category || (kind === "earning" ? "allowance" : "other"),
      effectiveDate: item.effectiveDate ?? "",
      payrollMonth: item.payrollMonth ?? "",
      notes: item.notes ?? "",
    });
    setIsAdjModalOpen(true);
  };

  const handleSaveAdjustment = async () => {
    if (!canManageRecords || isSavingMetadata) return;
    if (!adjForm.titleAr.trim()) {
      toast.error("يرجى إدخال وصف البدل أو الاستقطاع");
      return;
    }
    const numericAmount = Number(adjForm.amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("يرجى إدخال مبلغ صحيح أكبر من الصفر");
      return;
    }
    const nextItem: NormalizedAdjustment = {
      id: editingAdjId ?? generateRecordId(adjForm.kind),
      titleAr: adjForm.titleAr.trim(),
      amount: Math.round((numericAmount + Number.EPSILON) * 100) / 100,
      recurrence: adjForm.recurrence || "monthly",
      category: adjForm.category || null,
      effectiveDate: adjForm.effectiveDate.trim() || null,
      payrollMonth: adjForm.payrollMonth.trim() || null,
      notes: adjForm.notes.trim() || null,
    };

    let nextEarnings = [...earnings];
    let nextDeductions = [...deductions];

    if (editingAdjId) {
      if (editingAdjOrigKind === "earning") {
        nextEarnings = nextEarnings.filter((x) => x.id !== editingAdjId);
      } else {
        nextDeductions = nextDeductions.filter((x) => x.id !== editingAdjId);
      }
    }

    if (adjForm.kind === "earning") {
      nextEarnings = [...nextEarnings, nextItem];
    } else {
      nextDeductions = [...nextDeductions, nextItem];
    }

    const ok = await persistMetadata(
      { ...metadata, earnings: nextEarnings, deductions: nextDeductions },
      editingAdjId ? "تم تحديث البند المالي بنجاح" : "تمت إضافة البند المالي بنجاح",
    );
    if (ok) {
      setIsAdjModalOpen(false);
      setEditingAdjId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canManageRecords || isSavingMetadata) return;
    let nextMetadata: Record<string, unknown> = { ...metadata };
    let msg = "تم حذف السجل بنجاح";

    if (deleteTarget.section === "dependent") {
      nextMetadata = {
        ...metadata,
        dependents: dependents.filter((d) => d.id !== deleteTarget.id),
      };
      msg = "تم حذف المرافق من سجل الموظف";
    } else if (deleteTarget.section === "contract") {
      nextMetadata = {
        ...metadata,
        contracts: contracts.filter((c) => c.id !== deleteTarget.id),
      };
      msg = "تم حذف العقد من السجل التاريخي";
    } else if (deleteTarget.section === "earning") {
      nextMetadata = {
        ...metadata,
        earnings: earnings.filter((e) => e.id !== deleteTarget.id),
      };
      msg = "تم حذف بند الاستحقاق بنجاح";
    } else if (deleteTarget.section === "deduction") {
      nextMetadata = {
        ...metadata,
        deductions: deductions.filter((d) => d.id !== deleteTarget.id),
      };
      msg = "تم حذف بند الاستقطاع بنجاح";
    }

    const ok = await persistMetadata(nextMetadata, msg);
    if (ok) {
      setDeleteTarget(null);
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

            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="rounded-lg text-xs font-semibold">
                {dependents.length} مرافق
              </Badge>
              {canManageRecords && (
                <Button
                  type="button"
                  size="sm"
                  onClick={openAddDependent}
                  data-testid="add-dependent-btn"
                  className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>إضافة مرافق</span>
                </Button>
              )}
            </div>
          </div>

          {dependents.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-6 text-center">
              <HeartHandshake className="h-6 w-6 text-muted-foreground/70" />
              <p className="text-xs font-medium text-foreground">
                لا يوجد مرافقون أو تابعون مسجلون لهذا الموظف حالياً
              </p>
              <p className="text-[11px] text-muted-foreground">
                يمكنك إضافة مرافق مباشرة أو رفع بيانات المرافقين وفئات التأمين دفعة واحدة عبر ملف إكسيل
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                {canManageRecords && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={openAddDependent}
                    className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>إضافة مرافق يدوياً</span>
                  </Button>
                )}
                <Button variant="outline" size="sm" asChild className="h-8 rounded-xl text-xs">
                  <Link to="/data-update">
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    <span>رفع المرافقين من مركز تحديث البيانات</span>
                  </Link>
                </Button>
              </div>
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
                    {canManageRecords && (
                      <th className="px-3 py-2.5 text-center font-semibold">إجراءات</th>
                    )}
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
                      {canManageRecords && (
                        <td className="px-3 py-2.5 text-center">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => openEditDependent(dep)}
                              className="h-7 w-7 rounded-lg p-0 text-muted-foreground hover:text-primary"
                              title="تعديل بيانات المرافق"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setDeleteTarget({
                                  section: "dependent",
                                  id: dep.id,
                                  label: dep.fullNameAr,
                                })
                              }
                              className="h-7 w-7 rounded-lg p-0 text-muted-foreground hover:text-destructive"
                              title="حذف المرافق"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      )}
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

            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="rounded-lg text-xs font-semibold">
                {contracts.length} عقد
              </Badge>
              {canManageRecords && (
                <Button
                  type="button"
                  size="sm"
                  onClick={openAddContract}
                  data-testid="add-contract-btn"
                  className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>إضافة عقد</span>
                </Button>
              )}
            </div>
          </div>

          {contracts.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-6 text-center">
              <FileSignature className="h-6 w-6 text-muted-foreground/70" />
              <p className="text-xs font-medium text-foreground">
                لا توجد عقود مسجلة في السجل التاريخي لهذا الموظف بعد
              </p>
              <p className="text-[11px] text-muted-foreground">
                يمكنك تسجيل عقد جديد مباشرة أو رفع العقود دفعة واحدة عبر شيت العقود في مركز تحديث البيانات
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                {canManageRecords && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={openAddContract}
                    className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>إضافة عقد جديد</span>
                  </Button>
                )}
                <Button variant="outline" size="sm" asChild className="h-8 rounded-xl text-xs">
                  <Link to="/data-update">
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    <span>رفع العقود من مركز تحديث البيانات</span>
                  </Link>
                </Button>
              </div>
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
                    {canManageRecords && (
                      <th className="px-3 py-2.5 text-center font-semibold">إجراءات</th>
                    )}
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
                        {canManageRecords && (
                          <td className="px-3 py-2.5 text-center">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => openEditContract(contract)}
                                className="h-7 w-7 rounded-lg p-0 text-muted-foreground hover:text-primary"
                                title="تعديل العقد"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setDeleteTarget({
                                    section: "contract",
                                    id: contract.id,
                                    label: contract.qiwaContractNo || translateContractType(contract.contractType),
                                  })
                                }
                                className="h-7 w-7 rounded-lg p-0 text-muted-foreground hover:text-destructive"
                                title="حذف العقد"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        )}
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

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {totalAdjustmentsCount > 0 && (
                <>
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
                </>
              )}
              {canManageRecords && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => openAddAdjustment("earning")}
                  data-testid="add-adjustment-btn"
                  className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>إضافة بدل / استقطاع</span>
                </Button>
              )}
            </div>
          </div>

          {totalAdjustmentsCount === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-6 text-center">
              <Banknote className="h-6 w-6 text-muted-foreground/70" />
              <p className="text-xs font-medium text-foreground">
                لا توجد استحقاقات أو استقطاعات مرفوعة لهذا الموظف حالياً
              </p>
              <p className="text-[11px] text-muted-foreground">
                يمكنك إضافة البدلات والخصومات الدورية مباشرة أو استيرادها دفعة واحدة عبر شيت إكسيل
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                {canManageRecords && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => openAddAdjustment("earning")}
                    className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>إضافة بدل أو استقطاع</span>
                  </Button>
                )}
                <Button variant="outline" size="sm" asChild className="h-8 rounded-xl text-xs">
                  <Link to="/data-update">
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    <span>رفع الاستحقاقات والاستقطاعات</span>
                  </Link>
                </Button>
              </div>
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
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                                +{formatSar(item.amount)}
                              </span>
                              {canManageRecords && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => openEditAdjustment("earning", item)}
                                    className="h-6 w-6 rounded-md p-0 text-muted-foreground hover:text-primary"
                                    title="تعديل الاستحقاق"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() =>
                                      setDeleteTarget({
                                        section: "earning",
                                        id: item.id,
                                        label: item.titleAr,
                                      })
                                    }
                                    className="h-6 w-6 rounded-md p-0 text-muted-foreground hover:text-destructive"
                                    title="حذف الاستحقاق"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </>
                              )}
                            </div>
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
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-xs font-extrabold text-rose-600 dark:text-rose-400">
                                -{formatSar(item.amount)}
                              </span>
                              {canManageRecords && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => openEditAdjustment("deduction", item)}
                                    className="h-6 w-6 rounded-md p-0 text-muted-foreground hover:text-primary"
                                    title="تعديل الاستقطاع"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() =>
                                      setDeleteTarget({
                                        section: "deduction",
                                        id: item.id,
                                        label: item.titleAr,
                                      })
                                    }
                                    className="h-6 w-6 rounded-md p-0 text-muted-foreground hover:text-destructive"
                                    title="حذف الاستقطاع"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </>
                              )}
                            </div>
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
      {/* Dependent Add / Edit Dialog */}
      <Dialog
        open={canManageRecords && isDepModalOpen}
        onOpenChange={(open) => {
          if (!isSavingMetadata) setIsDepModalOpen(open);
        }}
      >
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6">
          <DialogHeader className="text-right sm:text-right ps-7 border-b border-border/60 pb-3">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Users className="h-5 w-5 text-sky-600" />
              {editingDepId ? "تعديل بيانات المرافق" : "إضافة مرافق / تابع جديد"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              توثيق بيانات المعالين وفئة التأمين الطبي ضمن ملف الموظف الموحد
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block font-bold">الاسم الكامل للمرافق *</label>
                <Input
                  value={depForm.fullNameAr}
                  onChange={(e) => setDepForm((prev) => ({ ...prev, fullNameAr: e.target.value }))}
                  placeholder="الاسم الرباعي للمرافق"
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">صلة القرابة *</label>
                <select
                  value={depForm.relationship}
                  onChange={(e) => setDepForm((prev) => ({ ...prev, relationship: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-border/80 bg-background px-3 text-xs font-semibold"
                >
                  <option value="spouse">زوج / زوجة</option>
                  <option value="son">ابن</option>
                  <option value="daughter">ابنة</option>
                  <option value="father">أب</option>
                  <option value="mother">أم</option>
                  <option value="other">أخرى</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">رقم الهوية / الإقامة</label>
                <Input
                  value={depForm.nationalIdOrIqama}
                  onChange={(e) =>
                    setDepForm((prev) => ({ ...prev, nationalIdOrIqama: e.target.value }))
                  }
                  placeholder="10xxxxxxxx"
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">تاريخ الميلاد</label>
                <Input
                  type="date"
                  value={depForm.birthDate}
                  onChange={(e) => setDepForm((prev) => ({ ...prev, birthDate: e.target.value }))}
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">فئة التأمين الطبي</label>
                <Input
                  value={depForm.insuranceClass}
                  onChange={(e) =>
                    setDepForm((prev) => ({ ...prev, insuranceClass: e.target.value }))
                  }
                  placeholder="مثال: VIP / A / B"
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block font-bold">رقم الجواز (اختياري)</label>
                <Input
                  value={depForm.passportNo}
                  onChange={(e) => setDepForm((prev) => ({ ...prev, passportNo: e.target.value }))}
                  placeholder="رقم جواز السفر"
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border/60 pt-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSavingMetadata}
              onClick={() => setIsDepModalOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSavingMetadata}
              onClick={() => void handleSaveDependent()}
              className="rounded-full text-xs font-bold px-5 h-9 gap-1.5"
            >
              {isSavingMetadata && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editingDepId ? "حفظ التعديلات" : "حفظ وإضافة المرافق"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Contract Add / Edit Dialog */}
      <Dialog
        open={canManageRecords && isContractModalOpen}
        onOpenChange={(open) => {
          if (!isSavingMetadata) setIsContractModalOpen(open);
        }}
      >
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6">
          <DialogHeader className="text-right sm:text-right ps-7 border-b border-border/60 pb-3">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <FileSignature className="h-5 w-5 text-violet-600" />
              {editingContractId ? "تعديل بيانات العقد" : "إضافة عقد جديد للسجل التاريخي"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              توثيق تفاصيل العقد وتواريخ السريان والراتب التعاقدي في ملف الموظف
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block font-bold">نوع العقد *</label>
                <select
                  value={contractForm.contractType}
                  onChange={(e) =>
                    setContractForm((prev) => ({ ...prev, contractType: e.target.value }))
                  }
                  className="w-full h-9 rounded-xl border border-border/80 bg-background px-3 text-xs font-semibold"
                >
                  <option value="full_time">دوام كامل</option>
                  <option value="part_time">دوام جزئي</option>
                  <option value="fixed_term">محدد المدة</option>
                  <option value="indefinite">غير محدد المدة</option>
                  <option value="contractor">متعاقد</option>
                  <option value="seasonal">موسمي</option>
                  <option value="internship">تدريب</option>
                  <option value="ajeer">أجير</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">حالة العقد *</label>
                <select
                  value={contractForm.status}
                  onChange={(e) => setContractForm((prev) => ({ ...prev, status: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-border/80 bg-background px-3 text-xs font-semibold"
                >
                  <option value="active">نشط</option>
                  <option value="draft">مسودة</option>
                  <option value="expired">منتهي</option>
                  <option value="terminated">ملغي</option>
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block font-bold">رقم عقد قوى (اختياري)</label>
                <Input
                  value={contractForm.qiwaContractNo}
                  onChange={(e) =>
                    setContractForm((prev) => ({ ...prev, qiwaContractNo: e.target.value }))
                  }
                  placeholder="مثال: QIWA-2026-00142"
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">تاريخ البداية *</label>
                <Input
                  type="date"
                  value={contractForm.contractStartDate}
                  onChange={(e) =>
                    setContractForm((prev) => ({ ...prev, contractStartDate: e.target.value }))
                  }
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">تاريخ النهاية</label>
                <Input
                  type="date"
                  value={contractForm.contractEndDate}
                  onChange={(e) =>
                    setContractForm((prev) => ({ ...prev, contractEndDate: e.target.value }))
                  }
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">الراتب الأساسي (ر.س)</label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={contractForm.basicSalary}
                  onChange={(e) =>
                    setContractForm((prev) => ({ ...prev, basicSalary: e.target.value }))
                  }
                  placeholder="0.00"
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">إجمالي الراتب (ر.س)</label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={contractForm.totalSalary}
                  onChange={(e) =>
                    setContractForm((prev) => ({ ...prev, totalSalary: e.target.value }))
                  }
                  placeholder="0.00"
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block font-bold">ملاحظات العقد</label>
                <Input
                  value={contractForm.notes}
                  onChange={(e) => setContractForm((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="بنود خاصة أو ملاحظات توثيقية..."
                  className="h-9 rounded-xl text-xs"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border/60 pt-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSavingMetadata}
              onClick={() => setIsContractModalOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSavingMetadata}
              onClick={() => void handleSaveContract()}
              className="rounded-full text-xs font-bold px-5 h-9 gap-1.5"
            >
              {isSavingMetadata && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editingContractId ? "حفظ تعديلات العقد" : "حفظ وإضافة العقد"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Recurring Adjustment (Earning / Deduction) Add / Edit Dialog */}
      <Dialog
        open={canManageRecords && isAdjModalOpen}
        onOpenChange={(open) => {
          if (!isSavingMetadata) setIsAdjModalOpen(open);
        }}
      >
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6">
          <DialogHeader className="text-right sm:text-right ps-7 border-b border-border/60 pb-3">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Wallet className="h-5 w-5 text-amber-600" />
              {editingAdjId ? "تعديل البدل / الاستقطاع" : "إضافة بدل أو استقطاع دوري"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              تُدرج البنود الشهرية أو الخاصة بشهر المسير تلقائياً عند احتساب مسير الرواتب
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  setAdjForm((prev) => ({
                    ...prev,
                    kind: "earning",
                    category: prev.category === "penalty" ? "allowance" : prev.category,
                  }))
                }
                className={`rounded-xl border py-2.5 px-3 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  adjForm.kind === "earning"
                    ? "border-emerald-400 bg-emerald-500/15 text-emerald-700"
                    : "border-border/70 bg-muted/20 text-muted-foreground hover:text-foreground"
                }`}
              >
                <ArrowUpCircle className="h-4 w-4" />
                <span>استحقاق / بدل (+)</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setAdjForm((prev) => ({
                    ...prev,
                    kind: "deduction",
                    category: prev.category === "allowance" ? "penalty" : prev.category,
                  }))
                }
                className={`rounded-xl border py-2.5 px-3 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  adjForm.kind === "deduction"
                    ? "border-rose-400 bg-rose-500/15 text-rose-700"
                    : "border-border/70 bg-muted/20 text-muted-foreground hover:text-foreground"
                }`}
              >
                <ArrowDownCircle className="h-4 w-4" />
                <span>استقطاع / خصم (-)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block font-bold">اسم البند / الوصف *</label>
                <Input
                  value={adjForm.titleAr}
                  onChange={(e) => setAdjForm((prev) => ({ ...prev, titleAr: e.target.value }))}
                  placeholder="مثال: بدل طبيعة عمل / قسط سلفة"
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">المبلغ (ر.س) *</label>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={adjForm.amount}
                  onChange={(e) => setAdjForm((prev) => ({ ...prev, amount: e.target.value }))}
                  placeholder="0.00"
                  className="h-9 rounded-xl text-xs font-mono font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">التكرار *</label>
                <select
                  value={adjForm.recurrence}
                  onChange={(e) => setAdjForm((prev) => ({ ...prev, recurrence: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-border/80 bg-background px-3 text-xs font-semibold"
                >
                  <option value="monthly">شهري متكرر</option>
                  <option value="one_time">لمرة واحدة</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">التصنيف</label>
                <select
                  value={adjForm.category}
                  onChange={(e) => setAdjForm((prev) => ({ ...prev, category: e.target.value }))}
                  className="w-full h-9 rounded-xl border border-border/80 bg-background px-3 text-xs font-semibold"
                >
                  <option value="allowance">بدل</option>
                  <option value="bonus">مكافأة</option>
                  <option value="commission">عمولة</option>
                  <option value="overtime">عمل إضافي</option>
                  <option value="absence">غياب</option>
                  <option value="penalty">جزاء</option>
                  <option value="loan_installment">قسط سلفة</option>
                  <option value="social_insurance">تأمينات</option>
                  <option value="other">أخرى</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">شهر المسير المستهدف</label>
                <Input
                  type="month"
                  value={adjForm.payrollMonth}
                  onChange={(e) =>
                    setAdjForm((prev) => ({ ...prev, payrollMonth: e.target.value }))
                  }
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block font-bold">تاريخ السريان</label>
                <Input
                  type="date"
                  value={adjForm.effectiveDate}
                  onChange={(e) =>
                    setAdjForm((prev) => ({ ...prev, effectiveDate: e.target.value }))
                  }
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border/60 pt-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSavingMetadata}
              onClick={() => setIsAdjModalOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSavingMetadata}
              onClick={() => void handleSaveAdjustment()}
              className="rounded-full text-xs font-bold px-5 h-9 gap-1.5"
            >
              {isSavingMetadata && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editingAdjId ? "حفظ التعديلات" : "حفظ البند المالي"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !isSavingMetadata) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent dir="rtl" className="max-w-md rounded-3xl p-6">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle className="text-base font-black text-destructive flex items-center gap-2">
              <Trash2 className="h-5 w-5" />
              تأكيد حذف السجل
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs leading-relaxed">
              هل أنت متأكد من حذف «{deleteTarget?.label}» نهائياً من السجل الممتد للموظف؟ لا يمكن التراجع عن هذا الإجراء بعد التأكيد.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-3 gap-2">
            <AlertDialogCancel
              disabled={isSavingMetadata}
              className="rounded-full text-xs font-bold h-9 px-4"
            >
              إلغاء
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isSavingMetadata}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDelete();
              }}
              className="rounded-full text-xs font-bold h-9 px-5 bg-destructive text-destructive-foreground hover:bg-destructive/90 gap-1.5"
            >
              {isSavingMetadata && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              تأكيد الحذف
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
};
