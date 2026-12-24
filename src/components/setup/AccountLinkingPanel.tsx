import React, { useMemo, useRef, useState } from "react";
import {
  ACCOUNT_LINKING_TABS,
  AccountLinkingConfig,
  AccountLinkingTabId,
  BasicDataLookupsState,
  ChartOfAccountOption,
  CostCenterLinkRecord,
  DEFAULT_COST_CENTER_OPTIONS,
  DEFAULT_DEDUCTION_TYPES,
  DEFAULT_EARNING_TYPES,
  DEFAULT_GOV_EXPENSE_TYPES,
  DeductionAccountLinkRecord,
  EarningAccountLinkRecord,
  EosbAccountLinkRecord,
  GovExpenseLinkRecord,
  INQUIRY_PENALTY_OPTIONS,
  JOURNAL_OPERATION_TYPE_OPTIONS,
  LeaveAccountLinkRecord,
  PenaltyAccountLinkRecord,
  computeAccountLinkingReadiness,
  createDefaultAccountLinkingConfig,
  createStandardSocpaAccountLinkingConfig,
  formatChartAccountLabel,
} from "@/lib/domains/setup/basic-data-setup-store";
import { buildPrintTitle, renderPrintDocument } from "../../lib/utils/print-window";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Landmark,
  Plus,
  RotateCcw,
  Save,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";

interface AccountLinkingPanelProps {
  config: AccountLinkingConfig;
  lookups: BasicDataLookupsState;
  branchNames: string[];
  leaveTypeNames: string[];
  companyNameAr?: string;
  canManage: boolean;
  onChange: (next: AccountLinkingConfig) => void;
}

const uniqueList = (values: string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const clean = raw.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
};

const ClearableSelect: React.FC<{
  label: string;
  value: string;
  options: string[];
  placeholder?: string;
  disabled?: boolean;
  onChange: (val: string) => void;
}> = ({ label, value, options, placeholder = "اختر ....", disabled, onChange }) => {
  const allOptions = useMemo(
    () => (value && !options.includes(value) ? [value, ...options] : options),
    [options, value],
  );

  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-bold text-foreground">{label}</Label>
      <div className="relative flex items-center">
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="h-10 w-full rounded-xl border border-border bg-background pe-9 ps-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60"
        >
          <option value="">{placeholder}</option>
          {allOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
        {value && !disabled && (
          <button
            type="button"
            onClick={() => onChange("")}
            title="مسح الاختيار"
            className="absolute left-7 inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
};

export const AccountLinkingPanel: React.FC<AccountLinkingPanelProps> = ({
  config,
  lookups,
  branchNames,
  leaveTypeNames,
  companyNameAr,
  canManage,
  onChange,
}) => {
  const [activeTab, setActiveTab] = useState<AccountLinkingTabId>("regulations");
  const [searchQuery, setSearchQuery] = useState("");
  const [pageSize, setPageSize] = useState<10 | 20 | 50>(10);
  const [page, setPage] = useState(1);

  // Dialogs for Smart Enhancements
  const [coaDialogOpen, setCoaDialogOpen] = useState(false);
  const [previewDialogOpen, setPreviewDialogOpen] = useState(false);
  const [newCoaCode, setNewCoaCode] = useState("");
  const [newCoaName, setNewCoaName] = useState("");
  const [newCoaCategory, setNewCoaCategory] = useState<ChartOfAccountOption["category"]>("expense");

  // Local drafts for Tab 1 (Regulations) & Tab 9 (Journal Ops)
  const [regDraft, setRegDraft] = useState(config.regulations);
  const [opsDraft, setOpsDraft] = useState(config.journalOperations);

  // Sync drafts if config updates externally (e.g., SOCPA preset applied)
  React.useEffect(() => {
    setRegDraft(config.regulations);
  }, [config.regulations]);
  React.useEffect(() => {
    setOpsDraft(config.journalOperations);
  }, [config.journalOperations]);

  // Tab 2: Cost Centers form & multi-select & CSV upload ref
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [editingCostCenterId, setEditingCostCenterId] = useState<string | null>(null);
  const [selectedCostCenterIds, setSelectedCostCenterIds] = useState<string[]>([]);
  const [ccForm, setCcForm] = useState<Omit<CostCenterLinkRecord, "id">>({
    branch: "",
    department: "",
    specialty: "",
    sector: "",
    mainDepartment: "",
    currentJob: "",
    track: "",
    adminUnit: "",
    costCenter: "",
  });

  // Tab 3: Gov Expenses form
  const [editingGovId, setEditingGovId] = useState<string | null>(null);
  const [govForm, setGovForm] = useState<Omit<GovExpenseLinkRecord, "id">>({
    expenseName: "",
    jobLevel: "",
    expenseDebitAccount: "",
    accrualCreditAccount: "",
  });

  // Tab 4: Leaves form
  const [editingLeaveId, setEditingLeaveId] = useState<string | null>(null);
  const [leaveForm, setLeaveForm] = useState<Omit<LeaveAccountLinkRecord, "id">>({
    leaveName: "",
    jobLevel: "",
    expenseDebitAccount: "",
    provisionCreditAccount: "",
  });

  // Tab 5: Earnings form
  const [editingEarningId, setEditingEarningId] = useState<string | null>(null);
  const [earningForm, setEarningForm] = useState<Omit<EarningAccountLinkRecord, "id">>({
    earningName: "",
    jobLevel: "",
    debitAccount: "",
  });

  // Tab 6: Deductions form
  const [editingDeductionId, setEditingDeductionId] = useState<string | null>(null);
  const [deductionForm, setDeductionForm] = useState<Omit<DeductionAccountLinkRecord, "id">>({
    deductionName: "",
    jobLevel: "",
    creditAccount: "",
  });

  // Tab 7: Penalties form
  const [editingPenaltyId, setEditingPenaltyId] = useState<string | null>(null);
  const [penaltyForm, setPenaltyForm] = useState<Omit<PenaltyAccountLinkRecord, "id">>({
    penaltyName: "",
    jobLevel: "",
    creditAccount: "",
  });

  // Tab 8: EOSB form
  const [editingEosbId, setEditingEosbId] = useState<string | null>(null);
  const [eosbForm, setEosbForm] = useState<Omit<EosbAccountLinkRecord, "id">>({
    jobLevel: "",
    expenseDebitAccount: "",
    provisionCreditAccount: "",
  });

  const readiness = useMemo(() => computeAccountLinkingReadiness(config), [config]);

  // Dynamic Lookup Options wired directly from Basic Data Setup + live workspace data
  const accountOptions = useMemo(
    () => config.chartOfAccounts.map((acc) => formatChartAccountLabel(acc)),
    [config.chartOfAccounts],
  );

  const branchOptions = useMemo(
    () => uniqueList([companyNameAr || "المقر الرئيسي", ...branchNames]),
    [branchNames, companyNameAr],
  );
  const departmentOptions = useMemo(
    () => uniqueList(lookups.departments.map((d) => d.nameAr)),
    [lookups.departments],
  );
  const mainDeptOptions = useMemo(
    () => uniqueList(lookups.mainDepartments.map((d) => d.nameAr)),
    [lookups.mainDepartments],
  );
  const specialtyOptions = useMemo(
    () => uniqueList(lookups.specialties.map((d) => d.nameAr)),
    [lookups.specialties],
  );
  const sectorOptions = useMemo(
    () => uniqueList(lookups.sectors.map((d) => d.nameAr)),
    [lookups.sectors],
  );
  const currentJobOptions = useMemo(
    () => uniqueList(lookups.currentJobs.map((d) => d.nameAr)),
    [lookups.currentJobs],
  );
  const trackOptions = useMemo(
    () => uniqueList(lookups.tracks.map((d) => d.nameAr)),
    [lookups.tracks],
  );
  const jobLevelOptions = useMemo(
    () => uniqueList(["افتراضي", ...lookups.jobLevels.map((l) => l.nameAr)]),
    [lookups.jobLevels],
  );
  const adminUnitOptions = useMemo(
    () => uniqueList([...branchOptions, ...mainDeptOptions, ...departmentOptions]),
    [branchOptions, mainDeptOptions, departmentOptions],
  );
  const costCenterOptions = useMemo(
    () =>
      uniqueList([
        ...DEFAULT_COST_CENTER_OPTIONS,
        ...departmentOptions,
        ...config.costCenters.map((c) => c.costCenter),
      ]),
    [departmentOptions, config.costCenters],
  );
  const leaveOptions = useMemo(
    () =>
      uniqueList([
        ...leaveTypeNames,
        "إجازة سنوية",
        "إجازة مرضية",
        "إجازة طارئة",
        "إجازة أمومة / وضع",
        "إجازة زواج",
        "إجازة وفاة",
        "إجازة حج",
      ]),
    [leaveTypeNames],
  );
  const penaltyOptions = useMemo(
    () =>
      uniqueList([
        ...lookups.inquiryCategories.map((c) => c.nameAr),
        ...INQUIRY_PENALTY_OPTIONS,
      ]),
    [lookups.inquiryCategories],
  );

  const handleTabSwitch = (tab: AccountLinkingTabId) => {
    setActiveTab(tab);
    setSearchQuery("");
    setPage(1);
  };

  // Smart Enhancement: Apply Standard Saudi SOCPA Account Linking (non-destructive merge)
  const handleApplySocpaPreset = () => {
    if (!canManage) return;
    const preset = createStandardSocpaAccountLinkingConfig(branchOptions[0] || "المقر الرئيسي");
    onChange({
      ...config,
      regulations: {
        overtimeDebitAccount:
          config.regulations.overtimeDebitAccount || preset.regulations.overtimeDebitAccount,
        absenceCreditAccount:
          config.regulations.absenceCreditAccount || preset.regulations.absenceCreditAccount,
        latenessCreditAccount:
          config.regulations.latenessCreditAccount || preset.regulations.latenessCreditAccount,
        loansCreditAccount:
          config.regulations.loansCreditAccount || preset.regulations.loansCreditAccount,
        earlyLeaveCreditAccount:
          config.regulations.earlyLeaveCreditAccount || preset.regulations.earlyLeaveCreditAccount,
        netSalaryCreditAccount:
          config.regulations.netSalaryCreditAccount || preset.regulations.netSalaryCreditAccount,
        biometricCreditAccount:
          config.regulations.biometricCreditAccount || preset.regulations.biometricCreditAccount,
      },
      costCenters: config.costCenters.length > 0 ? config.costCenters : preset.costCenters,
      govExpenses: config.govExpenses.length > 0 ? config.govExpenses : preset.govExpenses,
      leaves: config.leaves.length > 0 ? config.leaves : preset.leaves,
      earnings: config.earnings.length > 0 ? config.earnings : preset.earnings,
      deductions: config.deductions.length > 0 ? config.deductions : preset.deductions,
      penalties: config.penalties.length > 0 ? config.penalties : preset.penalties,
      eosb: config.eosb.length > 0 ? config.eosb : preset.eosb,
      journalOperations: {
        ...preset.journalOperations,
        ...config.journalOperations,
      },
    });
    toast.success("تمت تعبئة بنود الربط المحاسبي القياسي (SOCPA) للتبويبات الفارغة بنجاح");
  };

  // Smart Enhancement: Add Custom Account to Chart of Accounts
  const handleAddChartAccount = () => {
    const code = newCoaCode.trim();
    const nameAr = newCoaName.trim();
    if (!code || !nameAr) {
      toast.error("يرجى إدخال رقم الحساب واسمه بالعربية");
      return;
    }
    if (config.chartOfAccounts.some((a) => a.code === code)) {
      toast.error("رقم الحساب موجود مسبقاً في دليل الحسابات");
      return;
    }
    onChange({
      ...config,
      chartOfAccounts: [...config.chartOfAccounts, { code, nameAr, category: newCoaCategory }],
    });
    setNewCoaCode("");
    setNewCoaName("");
    toast.success(`تمت إضافة الحساب ${code} - ${nameAr} إلى دليل الحسابات`);
  };

  // Tab 1 Save
  const handleSaveRegulations = () => {
    if (!canManage) return;
    onChange({ ...config, regulations: { ...regDraft } });
    toast.success("تم حفظ ربط حسابات اللوائح لمسير الرواتب بنجاح");
  };

  // Tab 9 Save
  const handleSaveJournalOps = () => {
    if (!canManage) return;
    onChange({ ...config, journalOperations: { ...opsDraft } });
    toast.success("تم حفظ ربط أنواع العمليات للحسابات العامة بنجاح");
  };

  // Tab 2 Save / Import / Export Template
  const handleSaveCostCenter = () => {
    if (!canManage) return;
    if (!ccForm.branch && !ccForm.department && !ccForm.adminUnit) {
      toast.error("يرجى اختيار الفرع أو القسم أو الوحدة الإدارية على الأقل");
      return;
    }
    if (!ccForm.costCenter.trim()) {
      toast.error("يرجى اختيار مركز التكلفة");
      return;
    }
    const isDup = config.costCenters.some(
      (r) =>
        r.id !== editingCostCenterId &&
        r.branch === ccForm.branch &&
        r.department === ccForm.department &&
        r.specialty === ccForm.specialty &&
        r.currentJob === ccForm.currentJob &&
        r.costCenter === ccForm.costCenter,
    );
    if (isDup) {
      toast.error("هذا الربط لمركز التكلفة مسجّل مسبقاً");
      return;
    }
    if (editingCostCenterId) {
      onChange({
        ...config,
        costCenters: config.costCenters.map((r) =>
          r.id === editingCostCenterId ? { ...ccForm, id: editingCostCenterId } : r,
        ),
      });
      toast.success("تم تحديث ربط مركز التكلفة بنجاح");
    } else {
      onChange({
        ...config,
        costCenters: [...config.costCenters, { ...ccForm, id: `cc_${Date.now()}` }],
      });
      toast.success("تم حفظ ربط مركز التكلفة بنجاح");
    }
    setEditingCostCenterId(null);
    setCcForm({
      branch: "",
      department: "",
      specialty: "",
      sector: "",
      mainDepartment: "",
      currentJob: "",
      track: "",
      adminUnit: "",
      costCenter: "",
    });
  };

  const handleDownloadCostCenterTemplate = () => {
    const headers = [
      "الفرع",
      "القسم",
      "التخصص",
      "القطاع",
      "القسم الرئيسي",
      "الوظيفة الحالية",
      "المسار",
      "الوحدة الإدارية",
      "مراكز التكلفة",
    ];
    const sample = [
      branchOptions[0] || "المقر الرئيسي",
      departmentOptions[0] || "الإدارة العامة",
      "",
      "",
      mainDeptOptions[0] || "",
      "",
      "",
      branchOptions[0] || "المقر الرئيسي",
      "جميع المراحل",
    ];
    const csv = "\uFEFF" + [headers.join(","), sample.join(",")].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cost_centers_mapping_template.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("تم تنزيل نموذج إكسيل (CSV) لربط مراكز التكلفة");
  };

  const handleImportCostCentersCsv = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "").replace(/^\uFEFF/, "");
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        toast.error("الملف فارغ أو لا يحتوي على صفوف بيانات بعد الترويسة");
        return;
      }
      const sep = lines[0].includes("\t") ? "\t" : ",";
      const imported: CostCenterLinkRecord[] = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(sep).map((c) => c.replace(/^"|"$/g, "").trim());
        if (cols.length < 2) continue;
        const costCenter = cols[8] || "جميع المراحل";
        imported.push({
          id: `cc_imp_${Date.now()}_${i}`,
          branch: cols[0] || "",
          department: cols[1] || "",
          specialty: cols[2] || "",
          sector: cols[3] || "",
          mainDepartment: cols[4] || "",
          currentJob: cols[5] || "",
          track: cols[6] || "",
          adminUnit: cols[7] || cols[0] || "",
          costCenter,
        });
      }
      if (imported.length === 0) {
        toast.error("تعذّر قراءة أي صف صالح من الملف");
        return;
      }
      onChange({ ...config, costCenters: [...config.costCenters, ...imported] });
      toast.success(`تم استيراد ${imported.length} صفاً لربط مراكز التكلفة بنجاح`);
    };
    reader.readAsText(file, "utf-8");
    event.target.value = "";
  };

  // Tab 3 Save: Gov Expenses
  const handleSaveGovExpense = () => {
    if (!canManage) return;
    if (!govForm.expenseName || !govForm.expenseDebitAccount || !govForm.accrualCreditAccount) {
      toast.error("يرجى اختيار المصروف الحكومي وحسابي المصروف والاستحقاق");
      return;
    }
    if (editingGovId) {
      onChange({
        ...config,
        govExpenses: config.govExpenses.map((r) =>
          r.id === editingGovId ? { ...govForm, id: editingGovId } : r,
        ),
      });
      toast.success("تم تحديث ربط المصروف الحكومي بنجاح");
    } else {
      onChange({
        ...config,
        govExpenses: [...config.govExpenses, { ...govForm, id: `gov_${Date.now()}` }],
      });
      toast.success("تم إضافة ربط المصروف الحكومي بنجاح");
    }
    setEditingGovId(null);
    setGovForm({
      expenseName: "",
      jobLevel: "",
      expenseDebitAccount: "",
      accrualCreditAccount: "",
    });
  };

  // Tab 4 Save: Leaves
  const handleSaveLeaveLink = () => {
    if (!canManage) return;
    if (!leaveForm.leaveName || !leaveForm.expenseDebitAccount || !leaveForm.provisionCreditAccount) {
      toast.error("يرجى اختيار اسم الإجازة وحسابي المصروف والمخصص");
      return;
    }
    if (editingLeaveId) {
      onChange({
        ...config,
        leaves: config.leaves.map((r) =>
          r.id === editingLeaveId ? { ...leaveForm, id: editingLeaveId } : r,
        ),
      });
      toast.success("تم تحديث ربط حساب الإجازة بنجاح");
    } else {
      onChange({
        ...config,
        leaves: [...config.leaves, { ...leaveForm, id: `lv_${Date.now()}` }],
      });
      toast.success("تم إضافة ربط حساب الإجازة بنجاح");
    }
    setEditingLeaveId(null);
    setLeaveForm({
      leaveName: "",
      jobLevel: "",
      expenseDebitAccount: "",
      provisionCreditAccount: "",
    });
  };

  // Tab 5 Save: Earnings
  const handleSaveEarningLink = () => {
    if (!canManage) return;
    if (!earningForm.earningName || !earningForm.debitAccount) {
      toast.error("يرجى اختيار بند الاستحقاق وحساب الطرف المدين");
      return;
    }
    if (editingEarningId) {
      onChange({
        ...config,
        earnings: config.earnings.map((r) =>
          r.id === editingEarningId ? { ...earningForm, id: editingEarningId } : r,
        ),
      });
      toast.success("تم تحديث ربط الاستحقاق بنجاح");
    } else {
      onChange({
        ...config,
        earnings: [...config.earnings, { ...earningForm, id: `earn_${Date.now()}` }],
      });
      toast.success("تم إضافة ربط الاستحقاق بنجاح");
    }
    setEditingEarningId(null);
    setEarningForm({ earningName: "", jobLevel: "", debitAccount: "" });
  };

  // Tab 6 Save: Deductions
  const handleSaveDeductionLink = () => {
    if (!canManage) return;
    if (!deductionForm.deductionName || !deductionForm.creditAccount) {
      toast.error("يرجى اختيار بند الاستقطاع وحساب الطرف الدائن");
      return;
    }
    if (editingDeductionId) {
      onChange({
        ...config,
        deductions: config.deductions.map((r) =>
          r.id === editingDeductionId ? { ...deductionForm, id: editingDeductionId } : r,
        ),
      });
      toast.success("تم تحديث ربط الاستقطاع بنجاح");
    } else {
      onChange({
        ...config,
        deductions: [...config.deductions, { ...deductionForm, id: `ded_${Date.now()}` }],
      });
      toast.success("تم إضافة ربط الاستقطاع بنجاح");
    }
    setEditingDeductionId(null);
    setDeductionForm({ deductionName: "", jobLevel: "", creditAccount: "" });
  };

  // Tab 7 Save: Penalties
  const handleSavePenaltyLink = () => {
    if (!canManage) return;
    if (!penaltyForm.penaltyName || !penaltyForm.creditAccount) {
      toast.error("يرجى اختيار الجزاء وحساب الطرف الدائن");
      return;
    }
    if (editingPenaltyId) {
      onChange({
        ...config,
        penalties: config.penalties.map((r) =>
          r.id === editingPenaltyId ? { ...penaltyForm, id: editingPenaltyId } : r,
        ),
      });
      toast.success("تم تحديث ربط الجزاء بنجاح");
    } else {
      onChange({
        ...config,
        penalties: [...config.penalties, { ...penaltyForm, id: `pen_${Date.now()}` }],
      });
      toast.success("تم إضافة ربط الجزاء بنجاح");
    }
    setEditingPenaltyId(null);
    setPenaltyForm({ penaltyName: "", jobLevel: "", creditAccount: "" });
  };

  // Tab 8 Save: EOSB
  const handleSaveEosbLink = () => {
    if (!canManage) return;
    if (!eosbForm.jobLevel || !eosbForm.expenseDebitAccount || !eosbForm.provisionCreditAccount) {
      toast.error("يرجى اختيار المستوى الوظيفي وحسابي مصروف ومخصص نهاية الخدمة");
      return;
    }
    if (editingEosbId) {
      onChange({
        ...config,
        eosb: config.eosb.map((r) =>
          r.id === editingEosbId ? { ...eosbForm, id: editingEosbId } : r,
        ),
      });
      toast.success("تم تحديث ربط نهاية الخدمة بنجاح");
    } else {
      onChange({
        ...config,
        eosb: [...config.eosb, { ...eosbForm, id: `eosb_${Date.now()}` }],
      });
      toast.success("تم إضافة ربط نهاية الخدمة بنجاح");
    }
    setEditingEosbId(null);
    setEosbForm({ jobLevel: "", expenseDebitAccount: "", provisionCreditAccount: "" });
  };

  // Generic Export Helpers for Tabular Tabs
  const exportCurrentTable = (format: "csv" | "pdf", titleAr: string, headers: string[], rows: string[][]) => {
    if (rows.length === 0) {
      toast.info("لا توجد بيانات للتصدير في هذا التبويب حالياً");
      return;
    }
    if (format === "csv") {
      const csv =
        "\uFEFF" +
        [headers, ...rows]
          .map((r) => r.map((cell) => `"${String(cell || "").replace(/"/g, '""')}"`).join(","))
          .join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `account_linking_${activeTab}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`تم تصدير «${titleAr}» إلى Excel (CSV) بنجاح`);
      return;
    }
    const win = window.open("", "_blank", "width=1024,height=760");
    if (!win) {
      toast.error("يرجى السماح بفتح النوافذ المنبثقة للطباعة");
      return;
    }
    const container = document.createElement("div");
    container.style.padding = "20px";
    const heading = document.createElement("h2");
    heading.textContent = titleAr;
    heading.style.marginBottom = "6px";
    const sub = document.createElement("p");
    sub.textContent = `${companyNameAr || "Focus HRMS"} — تهيئة ربط الحسابات`;
    sub.style.color = "#64748b";
    sub.style.fontSize = "12px";
    sub.style.marginBottom = "16px";
    const table = document.createElement("table");
    table.style.width = "100%";
    table.style.borderCollapse = "collapse";
    table.style.fontSize = "12px";
    const thead = document.createElement("thead");
    const headTr = document.createElement("tr");
    headTr.style.background = "#f1f5f9";
    for (const h of headers) {
      const th = document.createElement("th");
      th.textContent = h;
      th.style.border = "1px solid #cbd5e1";
      th.style.padding = "8px";
      th.style.textAlign = "right";
      headTr.appendChild(th);
    }
    thead.appendChild(headTr);
    table.appendChild(thead);
    const tbody = document.createElement("tbody");
    for (const r of rows) {
      const tr = document.createElement("tr");
      for (const c of r) {
        const td = document.createElement("td");
        td.textContent = c || "—";
        td.style.border = "1px solid #e2e8f0";
        td.style.padding = "8px";
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    container.appendChild(heading);
    container.appendChild(sub);
    container.appendChild(table);

    renderPrintDocument(win.document, {
      title: buildPrintTitle(titleAr, companyNameAr || "Focus HRMS"),
      css: "@page { size: A4 landscape; margin: 12mm; }",
      body: container,
    });
    win.focus();
    win.print();
  };

  // Filtered + Paginated data helper
  const filterAndPaginate = <T extends object>(items: T[]) => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? items.filter((item) =>
          Object.values(item as Record<string, unknown>)
            .map((v) => String(v ?? "").toLowerCase())
            .join(" ")
            .includes(q),
        )
      : items;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
    return { filtered, paged, totalPages, safePage };
  };

  const renderTableToolbar = (titleAr: string, headers: string[], allRows: string[][]) => (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
      <div className="flex items-center gap-2 flex-wrap">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => exportCurrentTable("pdf", titleAr, headers, allRows)}
          className="rounded-xl text-xs font-bold gap-1.5 h-9 cursor-pointer"
        >
          <FileText className="h-3.5 w-3.5 text-rose-600" />
          PDF
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => exportCurrentTable("csv", titleAr, headers, allRows)}
          className="rounded-xl text-xs font-bold gap-1.5 h-9 cursor-pointer"
        >
          <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
          Excel
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setSearchQuery("");
            setPage(1);
          }}
          className="rounded-xl text-xs font-bold gap-1.5 h-9 cursor-pointer"
          title="إعادة تعيين الفلاتر"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          تحديث
        </Button>
      </div>
      <div className="relative w-full sm:w-64">
        <Search className="h-3.5 w-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2" />
        <Input
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setPage(1);
          }}
          placeholder="ابحث داخل الجدول..."
          className="h-9 rounded-xl pr-9 text-xs"
        />
      </div>
    </div>
  );

  const renderPagination = (totalItems: number, totalPages: number, safePage: number) => (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-2 px-4 py-3 border-t border-border/60 bg-muted/20 text-xs">
      <div className="flex items-center gap-1.5">
        <span className="text-muted-foreground">عرض:</span>
        {([10, 20, 50] as const).map((sz) => (
          <button
            key={sz}
            type="button"
            onClick={() => {
              setPageSize(sz);
              setPage(1);
            }}
            className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
              pageSize === sz
                ? "bg-primary text-primary-foreground"
                : "bg-background border border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {sz}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 text-muted-foreground">
        <span>
          صفحة {safePage} من {totalPages} ({totalItems} سجل)
        </span>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="h-7 w-7 p-0 rounded-lg cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="h-7 w-7 p-0 rounded-lg cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );

  // Sample Balanced Journal Preview rows built dynamically from current config
  const sampleJournalLines = useMemo(() => {
    const basicSalaryAcc =
      config.earnings[0]?.debitAccount || "5.1.1.1.1 - مصروف الرواتب والأجور الأساسية";
    const overtimeAcc =
      config.regulations.overtimeDebitAccount || "5.1.1.1.7 - بدل العمل الإضافي - م تشغيل";
    const eosbExpAcc =
      config.eosb[0]?.expenseDebitAccount || "5.1.1.2.4 - مصروف مكافأة نهاية الخدمة";
    const gosiDedAcc =
      config.deductions[0]?.creditAccount || "2.1.1.1.2 - مستحقات التأمينات الاجتماعية (GOSI)";
    const absenceAcc = config.regulations.absenceCreditAccount || "5.1.1.3.1 - حسم الغياب";
    const loansAcc = config.regulations.loansCreditAccount || "1.1.6.2.1 - سلف وعهد العاملين";
    const netAcc =
      config.regulations.netSalaryCreditAccount || "2.1.1.1.1 - م مستحقة - الرواتب والأجور الشهرية";
    const eosbProvAcc =
      config.eosb[0]?.provisionCreditAccount || "2.2.1.1.1 - مخصص مكافأة نهاية الخدمة";

    return [
      { account: basicSalaryAcc, side: "debit" as const, amount: 120000, note: "إجمالي الاستحقاقات" },
      { account: overtimeAcc, side: "debit" as const, amount: 8500, note: "لائحة الوقت الإضافي" },
      { account: eosbExpAcc, side: "debit" as const, amount: 6500, note: "مصروف مخصص نهاية الخدمة" },
      { account: gosiDedAcc, side: "credit" as const, amount: 11700, note: "الاستقطاعات والتأمينات" },
      { account: absenceAcc, side: "credit" as const, amount: 1800, note: "حسومات اللوائح والجزاءات" },
      { account: loansAcc, side: "credit" as const, amount: 5000, note: "أقساط السلف الشهرية" },
      { account: netAcc, side: "credit" as const, amount: 110000, note: "صافي الرواتب المستحقة" },
      { account: eosbProvAcc, side: "credit" as const, amount: 6500, note: "مخصص نهاية الخدمة" },
    ];
  }, [config]);

  const tabItemCount = (tabId: AccountLinkingTabId): number | null => {
    switch (tabId) {
      case "cost_centers":
        return config.costCenters.length;
      case "gov_expenses":
        return config.govExpenses.length;
      case "leaves":
        return config.leaves.length;
      case "earnings":
        return config.earnings.length;
      case "deductions":
        return config.deductions.length;
      case "penalties":
        return config.penalties.length;
      case "eosb":
        return config.eosb.length;
      default:
        return null;
    }
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Unified Focus HRMS Header & Smart Accounting Readiness Bar */}
      <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Landmark className="h-5 w-5 text-primary" />
              <h3 className="text-base font-black text-foreground">تهيئة ربط الحسابات</h3>
              <Badge
                variant="outline"
                className="rounded-full text-[11px] font-bold bg-primary/10 text-primary border-primary/30"
              >
                اكتمال الربط: {readiness.completedTabs} / {readiness.totalTabs} ({readiness.percent}%)
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              ربط حسابات اللوائح ومراكز التكلفة والمصروفات الحكومية والإجازات والاستحقاقات والاستقطاعات والجزاءات ونهاية الخدمة وأنواع القيود بالحسابات العامة.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPreviewDialogOpen(true)}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
            >
              <Scale className="h-3.5 w-3.5 text-primary" />
              معاينة القيد التجريبي
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setCoaDialogOpen(true)}
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5 text-primary" />
              دليل الحسابات ({config.chartOfAccounts.length})
            </Button>
            {canManage && (
              <Button
                type="button"
                size="sm"
                onClick={handleApplySocpaPreset}
                className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                تعبئة الربط القياسي (SOCPA)
              </Button>
            )}
          </div>
        </div>

        {/* Readiness Progress Bar */}
        <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-300 rounded-full"
            style={{ width: `${readiness.percent}%` }}
          />
        </div>
      </div>

      {/* 9-Tab Navigation Strip (Focus HRMS Unified Identity) */}
      <div className="classera-tabs-strip overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-max">
          {ACCOUNT_LINKING_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const isReady = readiness.tabStatus[tab.id];
            const count = tabItemCount(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabSwitch(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isActive
                      ? "bg-primary-foreground"
                      : isReady
                        ? "bg-emerald-500"
                        : "bg-muted-foreground/40"
                  }`}
                />
                <span>{tab.titleAr}</span>
                {count !== null && count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                      isActive ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-foreground"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ==================== TAB 1: ربط لائحة ==================== */}
      {activeTab === "regulations" && (
        <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-6">
          {/* Debit Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
              <div className="flex items-center gap-2">
                <Badge className="rounded-full bg-blue-500/10 text-blue-700 border border-blue-300 text-[11px] font-bold">
                  الطرف المدين
                </Badge>
                <h4 className="text-sm font-black text-foreground">
                  الطرف المدين في قيد الاستحقاق لمسير الرواتب
                </h4>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <ClearableSelect
                label="لائحة الوقت الإضافي"
                value={regDraft.overtimeDebitAccount}
                options={accountOptions}
                disabled={!canManage}
                onChange={(val) => setRegDraft((p) => ({ ...p, overtimeDebitAccount: val }))}
              />
            </div>
          </div>

          {/* Credit Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/60">
              <div className="flex items-center gap-2">
                <Badge className="rounded-full bg-amber-500/10 text-amber-800 border border-amber-300 text-[11px] font-bold">
                  الطرف الدائن
                </Badge>
                <h4 className="text-sm font-black text-foreground">
                  الطرف الدائن في قيد الاستحقاق لمسير الرواتب
                </h4>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <ClearableSelect
                label="لائحة الغياب"
                value={regDraft.absenceCreditAccount}
                options={accountOptions}
                disabled={!canManage}
                onChange={(val) => setRegDraft((p) => ({ ...p, absenceCreditAccount: val }))}
              />
              <ClearableSelect
                label="لائحة التأخير"
                value={regDraft.latenessCreditAccount}
                options={accountOptions}
                disabled={!canManage}
                onChange={(val) => setRegDraft((p) => ({ ...p, latenessCreditAccount: val }))}
              />
              <ClearableSelect
                label="السلف"
                value={regDraft.loansCreditAccount}
                options={accountOptions}
                disabled={!canManage}
                onChange={(val) => setRegDraft((p) => ({ ...p, loansCreditAccount: val }))}
              />
              <ClearableSelect
                label="لائحة الانصراف المبكر"
                value={regDraft.earlyLeaveCreditAccount}
                options={accountOptions}
                disabled={!canManage}
                onChange={(val) => setRegDraft((p) => ({ ...p, earlyLeaveCreditAccount: val }))}
              />
              <ClearableSelect
                label="الصافي"
                value={regDraft.netSalaryCreditAccount}
                options={accountOptions}
                disabled={!canManage}
                onChange={(val) => setRegDraft((p) => ({ ...p, netSalaryCreditAccount: val }))}
              />
              <ClearableSelect
                label="لائحة البصمة"
                value={regDraft.biometricCreditAccount}
                options={accountOptions}
                disabled={!canManage}
                onChange={(val) => setRegDraft((p) => ({ ...p, biometricCreditAccount: val }))}
              />
            </div>
          </div>

          {canManage && (
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border/60">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRegDraft(createDefaultAccountLinkingConfig().regulations)}
                className="rounded-xl text-xs font-bold gap-1.5 h-10 px-4 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                استعادة الحسابات القياسية
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSaveRegulations}
                className="rounded-xl text-xs font-bold gap-1.5 h-10 px-6 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                حفظ
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: ربط مراكز التكلفة ==================== */}
      {activeTab === "cost_centers" && (() => {
        const { filtered, paged, totalPages, safePage } = filterAndPaginate(config.costCenters);
        const headers = [
          "الفرع",
          "القسم",
          "التخصص",
          "القطاع",
          "القسم الرئيسي",
          "الوظيفة الحالية",
          "المسار",
          "الوحدة الإدارية",
          "مراكز التكلفة",
        ];
        const allRows = filtered.map((r) => [
          r.branch,
          r.department,
          r.specialty,
          r.sector,
          r.mainDepartment,
          r.currentJob,
          r.track,
          r.adminUnit,
          r.costCenter,
        ]);
        const allPageSelected =
          paged.length > 0 && paged.every((r) => selectedCostCenterIds.includes(r.id));

        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <ClearableSelect
                  label="الفرع"
                  value={ccForm.branch}
                  options={branchOptions}
                  disabled={!canManage}
                  onChange={(val) => setCcForm((p) => ({ ...p, branch: val }))}
                />
                <ClearableSelect
                  label="القسم"
                  value={ccForm.department}
                  options={departmentOptions}
                  disabled={!canManage}
                  onChange={(val) => setCcForm((p) => ({ ...p, department: val }))}
                />
                <ClearableSelect
                  label="التخصص"
                  value={ccForm.specialty}
                  options={specialtyOptions}
                  disabled={!canManage}
                  onChange={(val) => setCcForm((p) => ({ ...p, specialty: val }))}
                />
                <ClearableSelect
                  label="القطاع"
                  value={ccForm.sector}
                  options={sectorOptions}
                  disabled={!canManage}
                  onChange={(val) => setCcForm((p) => ({ ...p, sector: val }))}
                />
                <ClearableSelect
                  label="القسم الرئيسي"
                  value={ccForm.mainDepartment}
                  options={mainDeptOptions}
                  disabled={!canManage}
                  onChange={(val) => setCcForm((p) => ({ ...p, mainDepartment: val }))}
                />
                <ClearableSelect
                  label="الوظيفة الحالية"
                  value={ccForm.currentJob}
                  options={currentJobOptions}
                  disabled={!canManage}
                  onChange={(val) => setCcForm((p) => ({ ...p, currentJob: val }))}
                />
                <ClearableSelect
                  label="المسار"
                  value={ccForm.track}
                  options={trackOptions}
                  disabled={!canManage}
                  onChange={(val) => setCcForm((p) => ({ ...p, track: val }))}
                />
                <ClearableSelect
                  label="الوحدة الإدارية"
                  value={ccForm.adminUnit}
                  options={adminUnitOptions}
                  disabled={!canManage}
                  onChange={(val) => setCcForm((p) => ({ ...p, adminUnit: val }))}
                />
                <ClearableSelect
                  label="مراكز التكلفة"
                  value={ccForm.costCenter}
                  options={costCenterOptions}
                  disabled={!canManage}
                  onChange={(val) => setCcForm((p) => ({ ...p, costCenter: val }))}
                />
              </div>

              {canManage && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border/60">
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      ref={csvInputRef}
                      type="file"
                      accept=".csv,.tsv,.txt"
                      onChange={handleImportCostCentersCsv}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => csvInputRef.current?.click()}
                      className="rounded-xl text-xs font-bold gap-1.5 h-10 px-4 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 text-primary" />
                      التحميل من الإكسيل
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleDownloadCostCenterTemplate}
                      className="rounded-xl text-xs font-bold gap-1.5 h-10 px-3 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      تنزيل نموذج CSV
                    </Button>
                    {selectedCostCenterIds.length > 0 && (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          onChange({
                            ...config,
                            costCenters: config.costCenters.filter(
                              (c) => !selectedCostCenterIds.includes(c.id),
                            ),
                          });
                          toast.success(`تم حذف ${selectedCostCenterIds.length} صفوف محددة`);
                          setSelectedCostCenterIds([]);
                        }}
                        className="rounded-xl text-xs font-bold gap-1.5 h-10 px-3 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        حذف المحدد ({selectedCostCenterIds.length})
                      </Button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {editingCostCenterId && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditingCostCenterId(null);
                          setCcForm({
                            branch: "",
                            department: "",
                            specialty: "",
                            sector: "",
                            mainDepartment: "",
                            currentJob: "",
                            track: "",
                            adminUnit: "",
                            costCenter: "",
                          });
                        }}
                        className="rounded-xl text-xs font-bold h-10 px-4 cursor-pointer"
                      >
                        إلغاء التعديل
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSaveCostCenter}
                      className="rounded-xl text-xs font-bold gap-1.5 h-10 px-6 cursor-pointer"
                    >
                      <Save className="h-4 w-4" />
                      {editingCostCenterId ? "تحديث الربط" : "حفظ"}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {renderTableToolbar("ربط مراكز التكلفة", headers, allRows)}

            <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="classera-table-head">
                      <th className="py-3 px-3 text-center w-10">
                        <input
                          type="checkbox"
                          checked={allPageSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedCostCenterIds(uniqueList([...selectedCostCenterIds, ...paged.map((r) => r.id)]));
                            } else {
                              const pageIds = new Set(paged.map((r) => r.id));
                              setSelectedCostCenterIds((prev) => prev.filter((id) => !pageIds.has(id)));
                            }
                          }}
                          className="rounded border-border cursor-pointer"
                        />
                      </th>
                      {headers.map((h) => (
                        <th key={h} className="py-3 px-3 text-start whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                      <th className="py-3 px-3 text-end whitespace-nowrap">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {paged.length === 0 ? (
                      <tr>
                        <td colSpan={headers.length + 2} className="py-10 text-center text-muted-foreground">
                          لا توجد بيانات مضافة في ربط مراكز التكلفة بعد
                        </td>
                      </tr>
                    ) : (
                      paged.map((row) => (
                        <tr key={row.id} className="classera-table-row">
                          <td className="py-3 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={selectedCostCenterIds.includes(row.id)}
                              onChange={(e) =>
                                setSelectedCostCenterIds((prev) =>
                                  e.target.checked
                                    ? [...prev, row.id]
                                    : prev.filter((id) => id !== row.id),
                                )
                              }
                              className="rounded border-border cursor-pointer"
                            />
                          </td>
                          <td className="py-3 px-3 font-bold text-foreground whitespace-nowrap">{row.branch || "—"}</td>
                          <td className="py-3 px-3 whitespace-nowrap">{row.department || "—"}</td>
                          <td className="py-3 px-3 whitespace-nowrap">{row.specialty || "—"}</td>
                          <td className="py-3 px-3 whitespace-nowrap">{row.sector || "—"}</td>
                          <td className="py-3 px-3 whitespace-nowrap">{row.mainDepartment || "—"}</td>
                          <td className="py-3 px-3 whitespace-nowrap">{row.currentJob || "—"}</td>
                          <td className="py-3 px-3 whitespace-nowrap">{row.track || "—"}</td>
                          <td className="py-3 px-3 whitespace-nowrap">{row.adminUnit || "—"}</td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <Badge variant="outline" className="rounded-full text-[11px] font-bold bg-primary/10 text-primary border-primary/30">
                              {row.costCenter}
                            </Badge>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center justify-end gap-1">
                              {canManage && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setEditingCostCenterId(row.id);
                                      setCcForm({
                                        branch: row.branch,
                                        department: row.department,
                                        specialty: row.specialty,
                                        sector: row.sector,
                                        mainDepartment: row.mainDepartment,
                                        currentJob: row.currentJob,
                                        track: row.track,
                                        adminUnit: row.adminUnit,
                                        costCenter: row.costCenter,
                                      });
                                    }}
                                    className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      onChange({
                                        ...config,
                                        costCenters: config.costCenters.filter((c) => c.id !== row.id),
                                      });
                                      toast.success("تم حذف الصف");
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
              {renderPagination(filtered.length, totalPages, safePage)}
            </div>
          </div>
        );
      })()}

      {/* ==================== TAB 3: ربط المصروفات الحكومية ==================== */}
      {activeTab === "gov_expenses" && (() => {
        const { filtered, paged, totalPages, safePage } = filterAndPaginate(config.govExpenses);
        const headers = ["اسم المصروف الحكومي", "المستويات الوظيفية", "حساب المصروف", "حساب الاستحقاق"];
        const allRows = filtered.map((r) => [
          r.expenseName,
          r.jobLevel || "الكل",
          r.expenseDebitAccount,
          r.accrualCreditAccount,
        ]);

        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <ClearableSelect
                  label="المصروفات الحكومية"
                  value={govForm.expenseName}
                  options={[...DEFAULT_GOV_EXPENSE_TYPES]}
                  disabled={!canManage}
                  onChange={(val) => setGovForm((p) => ({ ...p, expenseName: val }))}
                />
                <ClearableSelect
                  label="المستوى الوظيفي"
                  value={govForm.jobLevel}
                  options={jobLevelOptions}
                  disabled={!canManage}
                  onChange={(val) => setGovForm((p) => ({ ...p, jobLevel: val }))}
                />
                <ClearableSelect
                  label="حساب المصروف (الطرف المدين)"
                  value={govForm.expenseDebitAccount}
                  options={accountOptions}
                  disabled={!canManage}
                  onChange={(val) => setGovForm((p) => ({ ...p, expenseDebitAccount: val }))}
                />
                <ClearableSelect
                  label="حساب الاستحقاق (الطرف الدائن)"
                  value={govForm.accrualCreditAccount}
                  options={accountOptions}
                  disabled={!canManage}
                  onChange={(val) => setGovForm((p) => ({ ...p, accrualCreditAccount: val }))}
                />
              </div>
              {canManage && (
                <div className="flex justify-end gap-2 pt-2 border-t border-border/60">
                  {editingGovId && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingGovId(null);
                        setGovForm({
                          expenseName: "",
                          jobLevel: "",
                          expenseDebitAccount: "",
                          accrualCreditAccount: "",
                        });
                      }}
                      className="rounded-xl text-xs font-bold h-10 px-4 cursor-pointer"
                    >
                      إلغاء التعديل
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveGovExpense}
                    className="rounded-xl text-xs font-bold gap-1.5 h-10 px-6 cursor-pointer"
                  >
                    <Save className="h-4 w-4" />
                    {editingGovId ? "تحديث" : "حفظ"}
                  </Button>
                </div>
              )}
            </div>

            {renderTableToolbar("ربط المصروفات الحكومية", headers, allRows)}

            <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="classera-table-head">
                      {headers.map((h) => (
                        <th key={h} className="py-3 px-4 text-start whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                      <th className="py-3 px-4 text-end">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {paged.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-muted-foreground">
                          لا توجد مصروفات حكومية مربوطة بعد
                        </td>
                      </tr>
                    ) : (
                      paged.map((row) => (
                        <tr key={row.id} className="classera-table-row">
                          <td className="py-3 px-4 font-bold text-foreground">{row.expenseName}</td>
                          <td className="py-3 px-4">{row.jobLevel || "الكل"}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-blue-700 dark:text-blue-400">
                            {row.expenseDebitAccount}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-amber-800 dark:text-amber-400">
                            {row.accrualCreditAccount}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1">
                              {canManage && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setEditingGovId(row.id);
                                      setGovForm({
                                        expenseName: row.expenseName,
                                        jobLevel: row.jobLevel,
                                        expenseDebitAccount: row.expenseDebitAccount,
                                        accrualCreditAccount: row.accrualCreditAccount,
                                      });
                                    }}
                                    className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      onChange({
                                        ...config,
                                        govExpenses: config.govExpenses.filter((g) => g.id !== row.id),
                                      });
                                      toast.success("تم حذف الربط");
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
              {renderPagination(filtered.length, totalPages, safePage)}
            </div>
          </div>
        );
      })()}

      {/* ==================== TAB 4: ربط الإجازات ==================== */}
      {activeTab === "leaves" && (() => {
        const { filtered, paged, totalPages, safePage } = filterAndPaginate(config.leaves);
        const headers = ["اسم الإجازة", "المستوى الوظيفي", "حساب المصروف", "حساب الاستحقاق (المخصص)"];
        const allRows = filtered.map((r) => [
          r.leaveName,
          r.jobLevel || "الكل",
          r.expenseDebitAccount,
          r.provisionCreditAccount,
        ]);

        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <ClearableSelect
                  label="اسم الإجازة"
                  value={leaveForm.leaveName}
                  options={leaveOptions}
                  disabled={!canManage}
                  onChange={(val) => setLeaveForm((p) => ({ ...p, leaveName: val }))}
                />
                <ClearableSelect
                  label="المستوى الوظيفي"
                  value={leaveForm.jobLevel}
                  options={jobLevelOptions}
                  disabled={!canManage}
                  onChange={(val) => setLeaveForm((p) => ({ ...p, jobLevel: val }))}
                />
                <ClearableSelect
                  label="حساب مصروف الإجازة"
                  value={leaveForm.expenseDebitAccount}
                  options={accountOptions}
                  disabled={!canManage}
                  onChange={(val) => setLeaveForm((p) => ({ ...p, expenseDebitAccount: val }))}
                />
                <ClearableSelect
                  label="حساب مخصص الإجازة"
                  value={leaveForm.provisionCreditAccount}
                  options={accountOptions}
                  disabled={!canManage}
                  onChange={(val) => setLeaveForm((p) => ({ ...p, provisionCreditAccount: val }))}
                />
              </div>
              {canManage && (
                <div className="flex justify-end gap-2 pt-2 border-t border-border/60">
                  {editingLeaveId && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingLeaveId(null);
                        setLeaveForm({
                          leaveName: "",
                          jobLevel: "",
                          expenseDebitAccount: "",
                          provisionCreditAccount: "",
                        });
                      }}
                      className="rounded-xl text-xs font-bold h-10 px-4 cursor-pointer"
                    >
                      إلغاء التعديل
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveLeaveLink}
                    className="rounded-xl text-xs font-bold gap-1.5 h-10 px-6 cursor-pointer"
                  >
                    <Save className="h-4 w-4" />
                    {editingLeaveId ? "تحديث" : "حفظ"}
                  </Button>
                </div>
              )}
            </div>

            {renderTableToolbar("ربط الإجازات", headers, allRows)}

            <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="classera-table-head">
                      {headers.map((h) => (
                        <th key={h} className="py-3 px-4 text-start whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                      <th className="py-3 px-4 text-end">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {paged.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-muted-foreground">
                          لا توجد إجازات مربوطة بحسابات بعد
                        </td>
                      </tr>
                    ) : (
                      paged.map((row) => (
                        <tr key={row.id} className="classera-table-row">
                          <td className="py-3 px-4 font-bold text-foreground">{row.leaveName}</td>
                          <td className="py-3 px-4">{row.jobLevel || "الكل"}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-blue-700 dark:text-blue-400">
                            {row.expenseDebitAccount}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-amber-800 dark:text-amber-400">
                            {row.provisionCreditAccount}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1">
                              {canManage && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setEditingLeaveId(row.id);
                                      setLeaveForm({
                                        leaveName: row.leaveName,
                                        jobLevel: row.jobLevel,
                                        expenseDebitAccount: row.expenseDebitAccount,
                                        provisionCreditAccount: row.provisionCreditAccount,
                                      });
                                    }}
                                    className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      onChange({
                                        ...config,
                                        leaves: config.leaves.filter((l) => l.id !== row.id),
                                      });
                                      toast.success("تم حذف الربط");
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
              {renderPagination(filtered.length, totalPages, safePage)}
            </div>
          </div>
        );
      })()}

      {/* ==================== TAB 5: ربط الاستحقاقات ==================== */}
      {activeTab === "earnings" && (() => {
        const { filtered, paged, totalPages, safePage } = filterAndPaginate(config.earnings);
        const headers = ["الاستحقاق", "المستوى الوظيفي", "اسم الحساب"];
        const allRows = filtered.map((r) => [r.earningName, r.jobLevel || "الكل", r.debitAccount]);

        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <ClearableSelect
                  label="الاستحقاق"
                  value={earningForm.earningName}
                  options={[...DEFAULT_EARNING_TYPES]}
                  disabled={!canManage}
                  onChange={(val) => setEarningForm((p) => ({ ...p, earningName: val }))}
                />
                <ClearableSelect
                  label="حساب الطرف المدين في قيد الاستحقاق"
                  value={earningForm.debitAccount}
                  options={accountOptions}
                  disabled={!canManage}
                  onChange={(val) => setEarningForm((p) => ({ ...p, debitAccount: val }))}
                />
                <ClearableSelect
                  label="المستوى الوظيفي"
                  value={earningForm.jobLevel}
                  options={jobLevelOptions}
                  disabled={!canManage}
                  onChange={(val) => setEarningForm((p) => ({ ...p, jobLevel: val }))}
                />
              </div>
              {canManage && (
                <div className="flex justify-end gap-2 pt-2 border-t border-border/60">
                  {editingEarningId && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingEarningId(null);
                        setEarningForm({ earningName: "", jobLevel: "", debitAccount: "" });
                      }}
                      className="rounded-xl text-xs font-bold h-10 px-4 cursor-pointer"
                    >
                      إلغاء التعديل
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveEarningLink}
                    className="rounded-xl text-xs font-bold gap-1.5 h-10 px-6 cursor-pointer"
                  >
                    <Save className="h-4 w-4" />
                    {editingEarningId ? "تحديث" : "حفظ"}
                  </Button>
                </div>
              )}
            </div>

            {renderTableToolbar("ربط الاستحقاقات", headers, allRows)}

            <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="classera-table-head">
                      {headers.map((h) => (
                        <th key={h} className="py-3 px-4 text-start whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                      <th className="py-3 px-4 text-end">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {paged.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-10 text-center text-muted-foreground">
                          لا توجد استحقاقات مربوطة بعد
                        </td>
                      </tr>
                    ) : (
                      paged.map((row) => (
                        <tr key={row.id} className="classera-table-row">
                          <td className="py-3 px-4 font-bold text-foreground">{row.earningName}</td>
                          <td className="py-3 px-4">{row.jobLevel || "الكل"}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-blue-700 dark:text-blue-400">
                            {row.debitAccount}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1">
                              {canManage && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setEditingEarningId(row.id);
                                      setEarningForm({
                                        earningName: row.earningName,
                                        jobLevel: row.jobLevel,
                                        debitAccount: row.debitAccount,
                                      });
                                    }}
                                    className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      onChange({
                                        ...config,
                                        earnings: config.earnings.filter((e) => e.id !== row.id),
                                      });
                                      toast.success("تم حذف الربط");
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
              {renderPagination(filtered.length, totalPages, safePage)}
            </div>
          </div>
        );
      })()}

      {/* ==================== TAB 6: ربط الاستقطاعات ==================== */}
      {activeTab === "deductions" && (() => {
        const { filtered, paged, totalPages, safePage } = filterAndPaginate(config.deductions);
        const headers = ["الاستقطاع", "المستوى الوظيفي", "اسم الحساب"];
        const allRows = filtered.map((r) => [r.deductionName, r.jobLevel || "الكل", r.creditAccount]);

        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <ClearableSelect
                  label="الاستقطاع"
                  value={deductionForm.deductionName}
                  options={[...DEFAULT_DEDUCTION_TYPES]}
                  disabled={!canManage}
                  onChange={(val) => setDeductionForm((p) => ({ ...p, deductionName: val }))}
                />
                <ClearableSelect
                  label="حساب الطرف الدائن في الاستحقاق"
                  value={deductionForm.creditAccount}
                  options={accountOptions}
                  disabled={!canManage}
                  onChange={(val) => setDeductionForm((p) => ({ ...p, creditAccount: val }))}
                />
                <ClearableSelect
                  label="المستوى الوظيفي"
                  value={deductionForm.jobLevel}
                  options={jobLevelOptions}
                  disabled={!canManage}
                  onChange={(val) => setDeductionForm((p) => ({ ...p, jobLevel: val }))}
                />
              </div>
              {canManage && (
                <div className="flex justify-end gap-2 pt-2 border-t border-border/60">
                  {editingDeductionId && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingDeductionId(null);
                        setDeductionForm({ deductionName: "", jobLevel: "", creditAccount: "" });
                      }}
                      className="rounded-xl text-xs font-bold h-10 px-4 cursor-pointer"
                    >
                      إلغاء التعديل
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveDeductionLink}
                    className="rounded-xl text-xs font-bold gap-1.5 h-10 px-6 cursor-pointer"
                  >
                    <Save className="h-4 w-4" />
                    {editingDeductionId ? "تحديث" : "حفظ"}
                  </Button>
                </div>
              )}
            </div>

            {renderTableToolbar("ربط الاستقطاعات", headers, allRows)}

            <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="classera-table-head">
                      {headers.map((h) => (
                        <th key={h} className="py-3 px-4 text-start whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                      <th className="py-3 px-4 text-end">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {paged.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-10 text-center text-muted-foreground">
                          لا توجد استقطاعات مربوطة بعد
                        </td>
                      </tr>
                    ) : (
                      paged.map((row) => (
                        <tr key={row.id} className="classera-table-row">
                          <td className="py-3 px-4 font-bold text-foreground">{row.deductionName}</td>
                          <td className="py-3 px-4">{row.jobLevel || "الكل"}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-amber-800 dark:text-amber-400">
                            {row.creditAccount}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1">
                              {canManage && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setEditingDeductionId(row.id);
                                      setDeductionForm({
                                        deductionName: row.deductionName,
                                        jobLevel: row.jobLevel,
                                        creditAccount: row.creditAccount,
                                      });
                                    }}
                                    className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      onChange({
                                        ...config,
                                        deductions: config.deductions.filter((d) => d.id !== row.id),
                                      });
                                      toast.success("تم حذف الربط");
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
              {renderPagination(filtered.length, totalPages, safePage)}
            </div>
          </div>
        );
      })()}

      {/* ==================== TAB 7: ربط الجزاءات ==================== */}
      {activeTab === "penalties" && (() => {
        const { filtered, paged, totalPages, safePage } = filterAndPaginate(config.penalties);
        const headers = ["الجزاء", "المستوى الوظيفي", "اسم الحساب"];
        const allRows = filtered.map((r) => [r.penaltyName, r.jobLevel || "الكل", r.creditAccount]);

        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <ClearableSelect
                  label="الجزاء"
                  value={penaltyForm.penaltyName}
                  options={penaltyOptions}
                  disabled={!canManage}
                  onChange={(val) => setPenaltyForm((p) => ({ ...p, penaltyName: val }))}
                />
                <ClearableSelect
                  label="حساب الطرف الدائن في الاستحقاق"
                  value={penaltyForm.creditAccount}
                  options={accountOptions}
                  disabled={!canManage}
                  onChange={(val) => setPenaltyForm((p) => ({ ...p, creditAccount: val }))}
                />
                <ClearableSelect
                  label="المستوى الوظيفي"
                  value={penaltyForm.jobLevel}
                  options={jobLevelOptions}
                  disabled={!canManage}
                  onChange={(val) => setPenaltyForm((p) => ({ ...p, jobLevel: val }))}
                />
              </div>
              {canManage && (
                <div className="flex justify-end gap-2 pt-2 border-t border-border/60">
                  {editingPenaltyId && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingPenaltyId(null);
                        setPenaltyForm({ penaltyName: "", jobLevel: "", creditAccount: "" });
                      }}
                      className="rounded-xl text-xs font-bold h-10 px-4 cursor-pointer"
                    >
                      إلغاء التعديل
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSavePenaltyLink}
                    className="rounded-xl text-xs font-bold gap-1.5 h-10 px-6 cursor-pointer"
                  >
                    <Save className="h-4 w-4" />
                    {editingPenaltyId ? "تحديث" : "حفظ"}
                  </Button>
                </div>
              )}
            </div>

            {renderTableToolbar("ربط الجزاءات", headers, allRows)}

            <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="classera-table-head">
                      {headers.map((h) => (
                        <th key={h} className="py-3 px-4 text-start whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                      <th className="py-3 px-4 text-end">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {paged.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-10 text-center text-muted-foreground">
                          لا توجد جزاءات مربوطة بعد
                        </td>
                      </tr>
                    ) : (
                      paged.map((row) => (
                        <tr key={row.id} className="classera-table-row">
                          <td className="py-3 px-4 font-bold text-foreground">{row.penaltyName}</td>
                          <td className="py-3 px-4">{row.jobLevel || "الكل"}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-amber-800 dark:text-amber-400">
                            {row.creditAccount}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1">
                              {canManage && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setEditingPenaltyId(row.id);
                                      setPenaltyForm({
                                        penaltyName: row.penaltyName,
                                        jobLevel: row.jobLevel,
                                        creditAccount: row.creditAccount,
                                      });
                                    }}
                                    className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      onChange({
                                        ...config,
                                        penalties: config.penalties.filter((p) => p.id !== row.id),
                                      });
                                      toast.success("تم حذف الربط");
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
              {renderPagination(filtered.length, totalPages, safePage)}
            </div>
          </div>
        );
      })()}

      {/* ==================== TAB 8: ربط نهاية الخدمة ==================== */}
      {activeTab === "eosb" && (() => {
        const { filtered, paged, totalPages, safePage } = filterAndPaginate(config.eosb);
        const headers = ["المستوى الوظيفي", "مصروف نهاية الخدمة", "حساب الاستحقاق (المخصص)"];
        const allRows = filtered.map((r) => [
          r.jobLevel,
          r.expenseDebitAccount,
          r.provisionCreditAccount,
        ]);

        return (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <ClearableSelect
                  label="المستوى الوظيفي"
                  value={eosbForm.jobLevel}
                  options={jobLevelOptions}
                  disabled={!canManage}
                  onChange={(val) => setEosbForm((p) => ({ ...p, jobLevel: val }))}
                />
                <ClearableSelect
                  label="حساب مصروف نهاية الخدمة"
                  value={eosbForm.expenseDebitAccount}
                  options={accountOptions}
                  disabled={!canManage}
                  onChange={(val) => setEosbForm((p) => ({ ...p, expenseDebitAccount: val }))}
                />
                <ClearableSelect
                  label="حساب مخصص نهاية الخدمة"
                  value={eosbForm.provisionCreditAccount}
                  options={accountOptions}
                  disabled={!canManage}
                  onChange={(val) => setEosbForm((p) => ({ ...p, provisionCreditAccount: val }))}
                />
              </div>
              {canManage && (
                <div className="flex justify-end gap-2 pt-2 border-t border-border/60">
                  {editingEosbId && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingEosbId(null);
                        setEosbForm({
                          jobLevel: "",
                          expenseDebitAccount: "",
                          provisionCreditAccount: "",
                        });
                      }}
                      className="rounded-xl text-xs font-bold h-10 px-4 cursor-pointer"
                    >
                      إلغاء التعديل
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveEosbLink}
                    className="rounded-xl text-xs font-bold gap-1.5 h-10 px-6 cursor-pointer"
                  >
                    <Save className="h-4 w-4" />
                    {editingEosbId ? "تحديث" : "حفظ"}
                  </Button>
                </div>
              )}
            </div>

            {renderTableToolbar("ربط نهاية الخدمة", headers, allRows)}

            <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="classera-table-head">
                      {headers.map((h) => (
                        <th key={h} className="py-3 px-4 text-start whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                      <th className="py-3 px-4 text-end">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {paged.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-10 text-center text-muted-foreground">
                          لا توجد حسابات نهاية خدمة مربوطة بعد
                        </td>
                      </tr>
                    ) : (
                      paged.map((row) => (
                        <tr key={row.id} className="classera-table-row">
                          <td className="py-3 px-4 font-bold text-foreground">{row.jobLevel}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-blue-700 dark:text-blue-400">
                            {row.expenseDebitAccount}
                          </td>
                          <td className="py-3 px-4 font-mono text-[11px] text-amber-800 dark:text-amber-400">
                            {row.provisionCreditAccount}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-1">
                              {canManage && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setEditingEosbId(row.id);
                                      setEosbForm({
                                        jobLevel: row.jobLevel,
                                        expenseDebitAccount: row.expenseDebitAccount,
                                        provisionCreditAccount: row.provisionCreditAccount,
                                      });
                                    }}
                                    className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      onChange({
                                        ...config,
                                        eosb: config.eosb.filter((e) => e.id !== row.id),
                                      });
                                      toast.success("تم حذف الربط");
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
              {renderPagination(filtered.length, totalPages, safePage)}
            </div>
          </div>
        );
      })()}

      {/* ==================== TAB 9: ربط نوع العمليات للحسابات العامة ==================== */}
      {activeTab === "journal_ops" && (
        <div className="rounded-2xl border border-border/80 bg-card p-5 space-y-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-border/60">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" />
              <h4 className="text-sm font-black text-foreground">نوع العمليات للحسابات العامة</h4>
            </div>
            <Badge variant="outline" className="rounded-full text-[11px] font-bold">
              10 عمليات ترحيل محاسبي
            </Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <ClearableSelect
              label="سداد أقساط السلف"
              value={opsDraft.loanInstallmentRepayment}
              options={[...JOURNAL_OPERATION_TYPE_OPTIONS]}
              disabled={!canManage}
              onChange={(val) => setOpsDraft((p) => ({ ...p, loanInstallmentRepayment: val }))}
            />
            <ClearableSelect
              label="ترحيل قيد مسير الرواتب"
              value={opsDraft.payrollPosting}
              options={[...JOURNAL_OPERATION_TYPE_OPTIONS]}
              disabled={!canManage}
              onChange={(val) => setOpsDraft((p) => ({ ...p, payrollPosting: val }))}
            />
            <ClearableSelect
              label="ترحيل قيد مسير الرواتب تصفية"
              value={opsDraft.payrollSettlementPosting}
              options={[...JOURNAL_OPERATION_TYPE_OPTIONS]}
              disabled={!canManage}
              onChange={(val) => setOpsDraft((p) => ({ ...p, payrollSettlementPosting: val }))}
            />
            <ClearableSelect
              label="ترحيل قيد مسير الرواتب تسوية"
              value={opsDraft.payrollAdjustmentPosting}
              options={[...JOURNAL_OPERATION_TYPE_OPTIONS]}
              disabled={!canManage}
              onChange={(val) => setOpsDraft((p) => ({ ...p, payrollAdjustmentPosting: val }))}
            />
            <ClearableSelect
              label="قيد نقل الموظف لوحدة إدارية مختلفة"
              value={opsDraft.employeeAdminUnitTransfer}
              options={[...JOURNAL_OPERATION_TYPE_OPTIONS]}
              disabled={!canManage}
              onChange={(val) => setOpsDraft((p) => ({ ...p, employeeAdminUnitTransfer: val }))}
            />
            <ClearableSelect
              label="قيد مكافأة نهاية الخدمة"
              value={opsDraft.eosbPosting}
              options={[...JOURNAL_OPERATION_TYPE_OPTIONS]}
              disabled={!canManage}
              onChange={(val) => setOpsDraft((p) => ({ ...p, eosbPosting: val }))}
            />
            <ClearableSelect
              label="قيد سداد غرامة التأشيرات"
              value={opsDraft.visaFinePayment}
              options={[...JOURNAL_OPERATION_TYPE_OPTIONS]}
              disabled={!canManage}
              onChange={(val) => setOpsDraft((p) => ({ ...p, visaFinePayment: val }))}
            />
            <ClearableSelect
              label="قيد بدلات الإجازات السنوية"
              value={opsDraft.annualLeaveAllowancePosting}
              options={[...JOURNAL_OPERATION_TYPE_OPTIONS]}
              disabled={!canManage}
              onChange={(val) => setOpsDraft((p) => ({ ...p, annualLeaveAllowancePosting: val }))}
            />
            <ClearableSelect
              label="ترحيل قسط السلفة"
              value={opsDraft.loanInstallmentPosting}
              options={[...JOURNAL_OPERATION_TYPE_OPTIONS]}
              disabled={!canManage}
              onChange={(val) => setOpsDraft((p) => ({ ...p, loanInstallmentPosting: val }))}
            />
            <ClearableSelect
              label="ترحيل القيد المجمع للسلف"
              value={opsDraft.consolidatedLoanPosting}
              options={[...JOURNAL_OPERATION_TYPE_OPTIONS]}
              disabled={!canManage}
              onChange={(val) => setOpsDraft((p) => ({ ...p, consolidatedLoanPosting: val }))}
            />
          </div>

          {/* Smart Guardrail Toggle */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/30 p-3.5">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-foreground">
                  حماية الترحيل المحاسبي الآلي (Guardrail)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  منع ترحيل مسير الرواتب أو التصفية للحسابات العامة تلقائياً إذا وُجد بند أو مستوى وظيفي غير مربوط بحساب محاسبي.
                </p>
              </div>
            </div>
            <Switch
              checked={opsDraft.blockPostingIfUnmapped}
              disabled={!canManage}
              onCheckedChange={(checked) =>
                setOpsDraft((p) => ({ ...p, blockPostingIfUnmapped: checked }))
              }
            />
          </div>

          {canManage && (
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border/60">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpsDraft(createDefaultAccountLinkingConfig().journalOperations)}
                className="rounded-xl text-xs font-bold gap-1.5 h-10 px-4 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                استعادة القيم القياسية
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSaveJournalOps}
                className="rounded-xl text-xs font-bold gap-1.5 h-10 px-6 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                حفظ
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ==================== Smart Dialog 1: دليل الحسابات (COA) ==================== */}
      <Dialog open={coaDialogOpen} onOpenChange={setCoaDialogOpen}>
        <DialogContent className="max-w-2xl" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-black">
              <BookOpen className="h-4 w-4 text-primary" />
              دليل الحسابات المتاح للربط ({config.chartOfAccounts.length} حساباً)
            </DialogTitle>
            <DialogDescription className="text-xs">
              أضف أي حساب مخصص من شجرة حسابات منشأتك ليظهر فوراً في قوائم الاختيار بجميع التبويبات التسعة.
            </DialogDescription>
          </DialogHeader>

          {canManage && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-xl border border-border/80 bg-muted/20 p-3">
              <div className="sm:col-span-3 space-y-1">
                <Label className="text-[11px] font-bold">رقم الحساب</Label>
                <Input
                  value={newCoaCode}
                  onChange={(e) => setNewCoaCode(e.target.value)}
                  placeholder="مثال: 5.1.1.9.1"
                  className="h-9 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-5 space-y-1">
                <Label className="text-[11px] font-bold">اسم الحساب بالعربية</Label>
                <Input
                  value={newCoaName}
                  onChange={(e) => setNewCoaName(e.target.value)}
                  placeholder="مثال: مصروف بدلات التدريب"
                  className="h-9 rounded-lg text-xs"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-[11px] font-bold">التصنيف</Label>
                <select
                  value={newCoaCategory}
                  onChange={(e) =>
                    setNewCoaCategory(e.target.value as ChartOfAccountOption["category"])
                  }
                  className="h-9 w-full rounded-lg border border-border bg-background px-2 text-xs"
                >
                  <option value="expense">مصروف</option>
                  <option value="liability">التزام</option>
                  <option value="asset">أصل</option>
                  <option value="revenue">إيراد / حسم</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAddChartAccount}
                  className="w-full h-9 rounded-lg text-xs font-bold gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  إضافة
                </Button>
              </div>
            </div>
          )}

          <div className="max-h-72 overflow-y-auto rounded-xl border border-border/70">
            <table className="w-full text-xs">
              <thead className="sticky top-0">
                <tr className="classera-table-head">
                  <th className="py-2.5 px-3 text-start">رقم الحساب</th>
                  <th className="py-2.5 px-3 text-start">اسم الحساب</th>
                  <th className="py-2.5 px-3 text-start">التصنيف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {config.chartOfAccounts.map((acc) => (
                  <tr key={acc.code} className="classera-table-row">
                    <td className="py-2 px-3 font-mono font-bold text-primary">{acc.code}</td>
                    <td className="py-2 px-3">{acc.nameAr}</td>
                    <td className="py-2 px-3">
                      <Badge variant="outline" className="rounded-full text-[10px]">
                        {acc.category === "expense"
                          ? "مصروف"
                          : acc.category === "liability"
                            ? "التزام / مخصص"
                            : acc.category === "asset"
                              ? "أصل / سلف"
                              : "حسومات"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCoaDialogOpen(false)}
              className="rounded-xl text-xs font-bold cursor-pointer"
            >
              إغلاق
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================== Smart Dialog 2: معاينة القيد التجريبي ==================== */}
      <Dialog open={previewDialogOpen} onOpenChange={setPreviewDialogOpen}>
        <DialogContent className="max-w-3xl" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-black">
              <Scale className="h-4 w-4 text-primary" />
              معاينة القيد المحاسبي التجريبي لمسير الرواتب والمخصصات
            </DialogTitle>
            <DialogDescription className="text-xs">
              محاكاة فورية لتوازن طرفي القيد (المدين والدائن) بناءً على الحسابات المربوطة حالياً في الشاشة.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-xl border border-border/80 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="classera-table-head">
                    <th className="py-2.5 px-3 text-start">الحساب المحاسبي</th>
                    <th className="py-2.5 px-3 text-start">البيان</th>
                    <th className="py-2.5 px-3 text-end">مدين (ر.س)</th>
                    <th className="py-2.5 px-3 text-end">دائن (ر.س)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {sampleJournalLines.map((line, idx) => (
                    <tr key={idx} className="classera-table-row">
                      <td className="py-2.5 px-3 font-mono text-[11px] font-bold text-foreground">
                        {line.account}
                      </td>
                      <td className="py-2.5 px-3 text-muted-foreground">{line.note}</td>
                      <td className="py-2.5 px-3 text-end font-mono font-bold text-blue-700 dark:text-blue-400">
                        {line.side === "debit" ? line.amount.toLocaleString("en-US") : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono font-bold text-amber-800 dark:text-amber-400">
                        {line.side === "credit" ? line.amount.toLocaleString("en-US") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/40 font-black">
                    <td colSpan={2} className="py-3 px-3 flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      القيد متوازن بالكامل (الفرق = 0.00 ر.س) — نوع العملية: {config.journalOperations.payrollPosting || "قيود يومية"}
                    </td>
                    <td className="py-3 px-3 text-end font-mono">135,000</td>
                    <td className="py-3 px-3 text-end font-mono">135,000</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPreviewDialogOpen(false)}
              className="rounded-xl text-xs font-bold cursor-pointer"
            >
              إغلاق
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
