import React, { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Banknote,
  Building2,
  Calculator,
  Edit3,
  GitBranch,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../lib/context/AppContext";
import { usePayroll } from "../../lib/domains/payroll";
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
  BRANCH_LOAN_BUDGET_STATUS_LABELS_AR,
  DEFAULT_LOAN_APPROVAL_STAGE_PRESETS,
  DEFAULT_LOAN_POLICY_PRESETS,
  DEFAULT_LOAN_TYPE_PRESETS,
  LOAN_APPROVAL_STAGE_TYPE_LABELS_AR,
  LOAN_CATEGORY_LABELS_AR,
  LOAN_MAX_AMOUNT_TYPE_LABELS_AR,
  computeBranchLoanBudgetSummary,
  computeLoanMaxPreviewAmount,
  type BasicDataSetupState,
  type BranchLoanBudgetRule,
  type BranchLoanBudgetStatus,
  type LoanApprovalStageRule,
  type LoanApprovalStageType,
  type LoanCategory,
  type LoanMaxAmountType,
  type LoanPolicyRule,
  type LoanStageAssignedUser,
  type LoanTypeDefinition,
} from "../../lib/domains/setup/basic-data-setup-store";

interface LoanSetupSuitePanelProps {
  state: BasicDataSetupState;
  updateState: (updater: (prev: BasicDataSetupState) => BasicDataSetupState) => void;
  canManage: boolean;
}

const fmtNum = (n: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Number.isFinite(n) ? n : 0);

type LoanSetupSubTab = "policies" | "types" | "approval_stages" | "branch_budgets";

const emptyPolicyForm: Omit<LoanPolicyRule, "id"> = {
  code: "",
  nameAr: "",
  nameEn: "",
  loanCategory: "personal_loan",
  loanTypeId: "",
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

const emptyTypeForm: Omit<LoanTypeDefinition, "id"> = {
  code: "",
  nameAr: "",
  nameEn: "",
  baseCategory: "personal_loan",
  linkedGlAccountCode: "110501",
  isActive: true,
  notes: "",
};

const emptyStageForm: Omit<LoanApprovalStageRule, "id" | "order"> = {
  nameAr: "",
  stageType: "financial_approval",
  assignedUsers: [],
  minAmountThreshold: 0,
  slaHours: 24,
  isMandatory: true,
  autoPostToGl: false,
  isActive: true,
  notes: "",
};

const emptyBudgetForm: Omit<BranchLoanBudgetRule, "id"> = {
  fiscalYear: new Date().getFullYear(),
  branchId: "company_hq",
  branchNameAr: "المقر الرئيسي للشركة",
  allocatedBudget: 200000,
  alertThresholdPercent: 80,
  enforceHardStop: false,
  status: "open",
  notes: "",
};

export const LoanSetupSuitePanel: React.FC<LoanSetupSuitePanelProps> = ({
  state,
  updateState,
  canManage,
}) => {
  const { employees, workLocations } = useApp();
  const { loans } = usePayroll();
  const [subTab, setSubTab] = useState<LoanSetupSubTab>("policies");
  const [sampleBasic, setSampleBasic] = useState(10000);

  // Policy Modal
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [editingPolicyId, setEditingPolicyId] = useState<string | null>(null);
  const [policyForm, setPolicyForm] = useState<Omit<LoanPolicyRule, "id">>({ ...emptyPolicyForm });

  // Custom Loan Type Modal
  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [editingTypeId, setEditingTypeId] = useState<string | null>(null);
  const [typeForm, setTypeForm] = useState<Omit<LoanTypeDefinition, "id">>({ ...emptyTypeForm });

  // Approval Stage Modal
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const [stageForm, setStageForm] = useState<Omit<LoanApprovalStageRule, "id" | "order">>({
    ...emptyStageForm,
  });
  const [stageEmpPickerId, setStageEmpPickerId] = useState("");
  const [customApproverName, setCustomApproverName] = useState("");
  const [customApproverRole, setCustomApproverRole] = useState("");

  // Branch Budget Modal
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [budgetForm, setBudgetForm] = useState<Omit<BranchLoanBudgetRule, "id">>({
    ...emptyBudgetForm,
  });
  const [budgetYearFilter, setBudgetYearFilter] = useState<number | "all">("all");

  const glAccounts = state.accountLinking.chartOfAccounts;

  const branchOptions = useMemo(() => {
    const base = [
      { id: "all_branches", nameAr: "جميع الفروع (اعتماد موحّد)" },
      { id: "company_hq", nameAr: "المقر الرئيسي للشركة" },
    ];
    for (const loc of workLocations) {
      base.push({
        id: loc.id,
        nameAr: loc.nameAr || loc.nameEn || loc.code || "فرع",
      });
    }
    return base;
  }, [workLocations]);

  const fiscalYearOptions = useMemo(() => {
    const set = new Set<number>([new Date().getFullYear(), new Date().getFullYear() + 1]);
    state.fiscalYears.forEach((fy) => set.add(fy.year));
    state.branchLoanBudgets.forEach((b) => set.add(b.fiscalYear));
    return Array.from(set).sort((a, b) => b - a);
  }, [state.fiscalYears, state.branchLoanBudgets]);

  const sortedStages = useMemo(
    () => [...state.loanApprovalStages].sort((a, b) => a.order - b.order),
    [state.loanApprovalStages],
  );

  const budgetRows = useMemo(() => {
    const filtered =
      budgetYearFilter === "all"
        ? state.branchLoanBudgets
        : state.branchLoanBudgets.filter((b) => b.fiscalYear === budgetYearFilter);
    return computeBranchLoanBudgetSummary(filtered, loans, employees);
  }, [state.branchLoanBudgets, budgetYearFilter, loans, employees]);

  // =================== Handlers: Policies ===================
  const openAddPolicy = () => {
    const nextNum = state.loanPolicies.length + 1;
    setEditingPolicyId(null);
    setPolicyForm({
      ...emptyPolicyForm,
      code: `LN-${String(nextNum).padStart(3, "0")}`,
      loanTypeId: state.loanTypes[0]?.id ?? "",
    });
    setPolicyModalOpen(true);
  };

  const openEditPolicy = (item: LoanPolicyRule) => {
    setEditingPolicyId(item.id);
    setPolicyForm({
      code: item.code,
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      loanCategory: item.loanCategory,
      loanTypeId: item.loanTypeId ?? "",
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
    setPolicyModalOpen(true);
  };

  const handleSavePolicy = () => {
    if (!canManage) return;
    if (!policyForm.nameAr.trim()) {
      toast.error("يرجى إدخال اسم سياسة السلفة");
      return;
    }
    const payload: Omit<LoanPolicyRule, "id"> = {
      ...policyForm,
      code: policyForm.code.trim() || `LN-${String(state.loanPolicies.length + 1).padStart(3, "0")}`,
      nameAr: policyForm.nameAr.trim(),
      nameEn: policyForm.nameEn.trim(),
      maxAmountValue: Math.max(0, Number(policyForm.maxAmountValue) || 0),
      maxInstallments: Math.max(1, Math.min(60, Math.floor(Number(policyForm.maxInstallments) || 1))),
      maxSalaryDeductionPercent: Math.max(
        5,
        Math.min(50, Number(policyForm.maxSalaryDeductionPercent) || 25),
      ),
      minServiceMonths: Math.max(0, Math.floor(Number(policyForm.minServiceMonths) || 0)),
    };

    if (editingPolicyId) {
      updateState((prev) => ({
        ...prev,
        loanPolicies: prev.loanPolicies.map((p) =>
          p.id === editingPolicyId ? { ...payload, id: editingPolicyId } : p,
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
    setPolicyModalOpen(false);
  };

  // =================== Handlers: Custom Loan Types ===================
  const openAddType = () => {
    const nextNum = state.loanTypes.length + 1;
    setEditingTypeId(null);
    setTypeForm({
      ...emptyTypeForm,
      code: `LT-${String(nextNum).padStart(3, "0")}`,
    });
    setTypeModalOpen(true);
  };

  const openEditType = (t: LoanTypeDefinition) => {
    setEditingTypeId(t.id);
    setTypeForm({
      code: t.code,
      nameAr: t.nameAr,
      nameEn: t.nameEn,
      baseCategory: t.baseCategory,
      linkedGlAccountCode: t.linkedGlAccountCode,
      isActive: t.isActive,
      notes: t.notes ?? "",
    });
    setTypeModalOpen(true);
  };

  const handleSaveType = () => {
    if (!canManage) return;
    if (!typeForm.nameAr.trim()) {
      toast.error("يرجى إدخال اسم نوع السلفة بالعربية");
      return;
    }
    const payload: Omit<LoanTypeDefinition, "id"> = {
      ...typeForm,
      code: typeForm.code.trim() || `LT-${String(state.loanTypes.length + 1).padStart(3, "0")}`,
      nameAr: typeForm.nameAr.trim(),
      nameEn: typeForm.nameEn.trim(),
    };
    if (editingTypeId) {
      updateState((prev) => ({
        ...prev,
        loanTypes: prev.loanTypes.map((t) =>
          t.id === editingTypeId ? { ...payload, id: editingTypeId } : t,
        ),
      }));
      toast.success("تم تحديث نوع السلفة بنجاح");
    } else {
      updateState((prev) => ({
        ...prev,
        loanTypes: [...prev.loanTypes, { ...payload, id: `lt_${Date.now()}` }],
      }));
      toast.success("تمت إضافة نوع السلفة بنجاح");
    }
    setTypeModalOpen(false);
  };

  // =================== Handlers: Approval Stages & Users ===================
  const openAddStage = () => {
    setEditingStageId(null);
    setStageForm({ ...emptyStageForm, assignedUsers: [] });
    setStageEmpPickerId("");
    setCustomApproverName("");
    setCustomApproverRole("");
    setStageModalOpen(true);
  };

  const openEditStage = (stage: LoanApprovalStageRule) => {
    setEditingStageId(stage.id);
    setStageForm({
      nameAr: stage.nameAr,
      stageType: stage.stageType,
      assignedUsers: stage.assignedUsers.map((u) => ({ ...u })),
      minAmountThreshold: stage.minAmountThreshold,
      slaHours: stage.slaHours,
      isMandatory: stage.isMandatory,
      autoPostToGl: stage.autoPostToGl,
      isActive: stage.isActive,
      notes: stage.notes ?? "",
    });
    setStageEmpPickerId("");
    setCustomApproverName("");
    setCustomApproverRole("");
    setStageModalOpen(true);
  };

  const handleAddEmployeeToStage = () => {
    if (!stageEmpPickerId) return;
    const emp = employees.find((e) => e.id === stageEmpPickerId);
    if (!emp) return;
    if (stageForm.assignedUsers.some((u) => u.userId === emp.id)) {
      toast.info("هذا المستخدم مضاف بالفعل لهذه المرحلة");
      return;
    }
    const nextUser: LoanStageAssignedUser = {
      userId: emp.id,
      nameAr: `${emp.firstNameAr} ${emp.lastNameAr}`.trim(),
      employeeNo: emp.employeeNo,
      roleLabelAr: emp.jobTitleAr || "معتمد",
    };
    setStageForm((prev) => ({
      ...prev,
      assignedUsers: [...prev.assignedUsers, nextUser],
    }));
    setStageEmpPickerId("");
  };

  const handleAddCustomApproverToStage = () => {
    const name = customApproverName.trim();
    if (!name) return;
    const nextUser: LoanStageAssignedUser = {
      userId: `usr_${Date.now()}`,
      nameAr: name,
      roleLabelAr: customApproverRole.trim() || "معتمد مخصص",
    };
    setStageForm((prev) => ({
      ...prev,
      assignedUsers: [...prev.assignedUsers, nextUser],
    }));
    setCustomApproverName("");
    setCustomApproverRole("");
  };

  const handleSaveStage = () => {
    if (!canManage) return;
    if (!stageForm.nameAr.trim()) {
      toast.error("يرجى إدخال اسم مرحلة الاعتماد");
      return;
    }
    if (editingStageId) {
      updateState((prev) => ({
        ...prev,
        loanApprovalStages: prev.loanApprovalStages.map((s) =>
          s.id === editingStageId
            ? {
                ...s,
                ...stageForm,
                nameAr: stageForm.nameAr.trim(),
                minAmountThreshold: Math.max(0, Number(stageForm.minAmountThreshold) || 0),
                slaHours: Math.max(1, Math.floor(Number(stageForm.slaHours) || 24)),
              }
            : s,
        ),
      }));
      toast.success("تم تحديث مرحلة الاعتماد والمستخدمين بنجاح");
    } else {
      const nextOrder = sortedStages.length + 1;
      updateState((prev) => ({
        ...prev,
        loanApprovalStages: [
          ...prev.loanApprovalStages,
          {
            ...stageForm,
            id: `lstg_${Date.now()}`,
            order: nextOrder,
            nameAr: stageForm.nameAr.trim(),
            minAmountThreshold: Math.max(0, Number(stageForm.minAmountThreshold) || 0),
            slaHours: Math.max(1, Math.floor(Number(stageForm.slaHours) || 24)),
          },
        ],
      }));
      toast.success("تمت إضافة مرحلة اعتماد جديدة بنجاح");
    }
    setStageModalOpen(false);
  };

  const handleMoveStage = (stageId: string, direction: -1 | 1) => {
    if (!canManage) return;
    const list = [...sortedStages];
    const idx = list.findIndex((s) => s.id === stageId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(idx, 1);
    list.splice(targetIdx, 0, moved);
    const reordered = list.map((s, i) => ({ ...s, order: i + 1 }));
    updateState((prev) => ({ ...prev, loanApprovalStages: reordered }));
  };

  // =================== Handlers: Branch Fiscal Loan Budgets ===================
  const openAddBudget = () => {
    setEditingBudgetId(null);
    setBudgetForm({
      ...emptyBudgetForm,
      fiscalYear: fiscalYearOptions[0] ?? new Date().getFullYear(),
    });
    setBudgetModalOpen(true);
  };

  const openEditBudget = (b: BranchLoanBudgetRule) => {
    setEditingBudgetId(b.id);
    setBudgetForm({
      fiscalYear: b.fiscalYear,
      branchId: b.branchId,
      branchNameAr: b.branchNameAr,
      allocatedBudget: b.allocatedBudget,
      alertThresholdPercent: b.alertThresholdPercent,
      enforceHardStop: b.enforceHardStop,
      status: b.status,
      notes: b.notes ?? "",
    });
    setBudgetModalOpen(true);
  };

  const handleSaveBudget = () => {
    if (!canManage) return;
    const yr = Math.floor(Number(budgetForm.fiscalYear) || new Date().getFullYear());
    const allocated = Math.max(0, Number(budgetForm.allocatedBudget) || 0);
    if (allocated <= 0) {
      toast.error("يرجى إدخال قيمة اعتماد مالي أكبر من صفر");
      return;
    }
    const resolvedBranch =
      branchOptions.find((b) => b.id === budgetForm.branchId)?.nameAr ||
      budgetForm.branchNameAr ||
      "المقر الرئيسي للشركة";

    const duplicate = state.branchLoanBudgets.some(
      (b) =>
        b.id !== editingBudgetId &&
        b.fiscalYear === yr &&
        b.branchId === budgetForm.branchId,
    );
    if (duplicate) {
      toast.error(`يوجد اعتماد سلف مفتوح مسبقاً للفرع «${resolvedBranch}» في السنة المالية ${yr}`);
      return;
    }

    const payload: Omit<BranchLoanBudgetRule, "id"> = {
      ...budgetForm,
      fiscalYear: yr,
      branchNameAr: resolvedBranch,
      allocatedBudget: allocated,
      alertThresholdPercent: Math.max(10, Math.min(100, Number(budgetForm.alertThresholdPercent) || 80)),
    };

    if (editingBudgetId) {
      updateState((prev) => ({
        ...prev,
        branchLoanBudgets: prev.branchLoanBudgets.map((b) =>
          b.id === editingBudgetId ? { ...payload, id: editingBudgetId } : b,
        ),
      }));
      toast.success("تم تحديث اعتماد السلف للفرع بنجاح");
    } else {
      updateState((prev) => ({
        ...prev,
        branchLoanBudgets: [...prev.branchLoanBudgets, { ...payload, id: `blb_${Date.now()}` }],
      }));
      toast.success(`تم فتح اعتماد السلف للفرع «${resolvedBranch}» لسنة ${yr}`);
    }
    setBudgetModalOpen(false);
  };

  return (
    <div data-testid="loan-policies-setup-panel" className="space-y-4">
      {/* Compact Header + 4 Clean Sub-Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-border/70">
        <div>
          <h3 className="text-base font-black text-foreground flex items-center gap-2">
            <Banknote className="h-5 w-5 text-primary" />
            تهيئة السلف والقروض
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            إدارة سياسات وسقوف السلف، أنواع السلف المخصصة، مراحل الاعتماد والمستخدمين المعتمدين، واعتمادات السلف السنوية للفروع.
          </p>
        </div>

        <div
          data-testid="loan-setup-subtabs"
          className="inline-flex flex-wrap items-center rounded-2xl border border-border/80 bg-muted/35 p-1 gap-1 self-start"
        >
          {(
            [
              { id: "policies", label: "سياسات السلف", count: state.loanPolicies.length, Icon: Banknote },
              { id: "types", label: "أنواع السلف", count: state.loanTypes.length, Icon: Tag },
              { id: "approval_stages", label: "مراحل الاعتماد", count: sortedStages.length, Icon: GitBranch },
              { id: "branch_budgets", label: "اعتمادات الفروع", count: state.branchLoanBudgets.length, Icon: Building2 },
            ] as const
          ).map(({ id, label, count, Icon }) => (
            <button
              key={id}
              type="button"
              data-testid={`loan-setup-tab-${id}`}
              onClick={() => setSubTab(id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                subTab === id
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/60"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                  subTab === id ? "bg-white/20 text-white" : "bg-background text-muted-foreground"
                }`}
              >
                {count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: Compact Loan Policies Cards (3-column dense grid)            */}
      {/* =================================================================== */}
      {subTab === "policies" && (
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 rounded-full border border-border/80 bg-muted/25 px-3 py-1 text-[11px]">
              <Calculator className="h-3.5 w-3.5 text-primary" />
              <span className="font-bold text-muted-foreground">محاكاة على أساسي:</span>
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

            {canManage && (
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    updateState((prev) => {
                      const existing = new Set(prev.loanPolicies.map((p) => p.nameAr.trim()));
                      const missing = DEFAULT_LOAN_POLICY_PRESETS.filter(
                        (p) => !existing.has(p.nameAr.trim()),
                      );
                      if (missing.length === 0) {
                        toast.info("جميع السياسات القياسية مضافة بالفعل");
                        return prev;
                      }
                      toast.success(`تمت إضافة ${missing.length} سياسات قياسية`);
                      return { ...prev, loanPolicies: [...prev.loanPolicies, ...missing.map((m) => ({ ...m }))] };
                    });
                  }}
                  className="rounded-full text-xs font-bold gap-1.5 h-8 px-3 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  القوالب القياسية
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={openAddPolicy}
                  className="rounded-full text-xs font-bold gap-1.5 h-8 px-3.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  إضافة سياسة سلفة
                </Button>
              </div>
            )}
          </div>

          <div
            data-testid="loan-policies-compact-grid"
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3"
          >
            {state.loanPolicies.map((policy) => {
              const preview = computeLoanMaxPreviewAmount(
                policy,
                sampleBasic,
                Math.round(sampleBasic * 1.35),
              );
              const linkedType = state.loanTypes.find((t) => t.id === policy.loanTypeId);
              return (
                <div
                  key={policy.id}
                  className="rounded-2xl border border-border/80 bg-card p-3.5 space-y-2.5 hover:border-primary/40 transition-colors flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                            {policy.code}
                          </span>
                          <h4 className="text-xs font-black text-foreground truncate">
                            {policy.nameAr}
                          </h4>
                        </div>
                        <div className="text-[10px] text-muted-foreground mt-0.5 truncate">
                          {linkedType?.nameAr || LOAN_CATEGORY_LABELS_AR[policy.loanCategory]}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <span
                          className={`h-2 w-2 rounded-full me-1 ${
                            policy.isActive ? "bg-emerald-500" : "bg-muted-foreground/40"
                          }`}
                          title={policy.isActive ? "مفعّلة" : "موقوفة"}
                        />
                        {canManage && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => openEditPolicy(policy)}
                              className="h-6 w-6 p-0 rounded-md cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" />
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
                              className="h-6 w-6 p-0 rounded-md text-destructive hover:text-destructive cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-muted/25 px-2 py-1.5 text-center">
                      <div>
                        <div className="text-[9px] text-muted-foreground">السقف</div>
                        <div className="text-[11px] font-black font-mono text-primary">
                          {fmtNum(preview.maxLoanAmount)}
                        </div>
                      </div>
                      <div className="border-x border-border/60">
                        <div className="text-[9px] text-muted-foreground">الأقساط</div>
                        <div className="text-[11px] font-black font-mono text-foreground">
                          {policy.maxInstallments} ش
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] text-muted-foreground">الاستقطاع</div>
                        <div className="text-[11px] font-black font-mono text-amber-700">
                          {policy.maxSalaryDeductionPercent}%
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-border/50 text-[10px]">
                    <span className="rounded-full bg-muted/50 px-2 py-0.5 text-muted-foreground font-semibold">
                      خدمة: {policy.minServiceMonths === 0 ? "فوري" : `${policy.minServiceMonths}ش`}
                    </span>
                    {policy.requireGuarantor && (
                      <span className="rounded-full bg-amber-500/10 text-amber-800 px-2 py-0.5 font-semibold">
                        بكفيل
                      </span>
                    )}
                    {policy.deductFromEosbOnExit && (
                      <span className="rounded-full bg-emerald-500/10 text-emerald-700 px-2 py-0.5 font-semibold">
                        تسوية EOSB
                      </span>
                    )}
                    {!policy.allowMultipleActive && (
                      <span className="rounded-full bg-blue-500/10 text-blue-700 px-2 py-0.5 font-semibold">
                        سلفة واحدة
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: Custom Loan Types Setup (تهيئة أنواع السلف)                  */}
      {/* =================================================================== */}
      {subTab === "types" && (
        <div data-testid="loan-types-setup-section" className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              عرّف أنواع السلف بحرية تامة (مثل: سلفة شخصية، سلفة حساب الطلاب / رسوم دراسية، سلفة سكن، سلفة طوارئ...) واربط كل نوع بالحساب المحاسبي.
            </p>
            {canManage && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    updateState((prev) => {
                      const existing = new Set(prev.loanTypes.map((t) => t.nameAr.trim()));
                      const missing = DEFAULT_LOAN_TYPE_PRESETS.filter(
                        (p) => !existing.has(p.nameAr.trim()),
                      );
                      if (missing.length === 0) {
                        toast.info("جميع أنواع السلف القياسية مضافة بالفعل");
                        return prev;
                      }
                      toast.success(`تمت إضافة ${missing.length} أنواع سلف قياسية`);
                      return { ...prev, loanTypes: [...prev.loanTypes, ...missing.map((m) => ({ ...m }))] };
                    });
                  }}
                  className="rounded-full text-xs font-bold gap-1.5 h-8 px-3 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  استعادة الأنواع القياسية
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={openAddType}
                  className="rounded-full text-xs font-bold gap-1.5 h-8 px-3.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  إضافة نوع سلفة
                </Button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="classera-table-head">
                    <th className="py-2.5 px-4 text-start">الرمز</th>
                    <th className="py-2.5 px-4 text-start">اسم نوع السلفة</th>
                    <th className="py-2.5 px-4 text-start">الفئة الأساسية</th>
                    <th className="py-2.5 px-4 text-start">الحساب المحاسبي (GL)</th>
                    <th className="py-2.5 px-4 text-start">الحالة</th>
                    <th className="py-2.5 px-4 text-end">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {state.loanTypes.map((lt) => {
                    const gl = glAccounts.find((a) => a.code === lt.linkedGlAccountCode);
                    return (
                      <tr key={lt.id} className="classera-table-row">
                        <td className="py-2.5 px-4 font-mono font-bold text-primary">{lt.code}</td>
                        <td className="py-2.5 px-4">
                          <div className="font-bold text-foreground">{lt.nameAr}</div>
                          {lt.notes && (
                            <div className="text-[10px] text-muted-foreground">{lt.notes}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-muted-foreground font-semibold">
                          {LOAN_CATEGORY_LABELS_AR[lt.baseCategory]}
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="font-mono font-bold text-foreground">
                            {lt.linkedGlAccountCode || "—"}
                          </span>
                          {gl && (
                            <span className="text-[10px] text-muted-foreground ms-1.5">
                              {gl.nameAr}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4">
                          <Badge
                            variant="outline"
                            className={`rounded-full text-[10px] font-bold ${
                              lt.isActive
                                ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {lt.isActive ? "مفعّل" : "موقوف"}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center justify-end gap-1">
                            {canManage && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openEditType(lt)}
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
                                      loanTypes: prev.loanTypes.filter((x) => x.id !== lt.id),
                                    }));
                                    toast.success("تم حذف نوع السلفة");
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
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: Custom Loan Approval Stages & Assigned Users                 */}
      {/* =================================================================== */}
      {subTab === "approval_stages" && (
        <div data-testid="loan-approval-stages-section" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              صمّم مراحل اعتماد السلف بالترتيب الذي يناسب شركتك (مثال: الاعتماد المالي ← الأقساط ← الصرف والترحيل للحسابات) وحدد المستخدمين المخولين داخل كل مرحلة.
            </p>
            {canManage && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    updateState((prev) => ({
                      ...prev,
                      loanApprovalStages: DEFAULT_LOAN_APPROVAL_STAGE_PRESETS.map((s) => ({
                        ...s,
                        assignedUsers: s.assignedUsers.map((u) => ({ ...u })),
                      })),
                    }));
                    toast.success("تمت استعادة مسار المراحل الثلاث الافتراضي بنجاح");
                  }}
                  className="rounded-full text-xs font-bold gap-1.5 h-8 px-3 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  استعادة المسار القياسي (3 مراحل)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={openAddStage}
                  className="rounded-full text-xs font-bold gap-1.5 h-8 px-3.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  إضافة مرحلة اعتماد
                </Button>
              </div>
            )}
          </div>

          {/* Visual Flow Strip */}
          {sortedStages.length > 0 && (
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3 flex flex-wrap items-center gap-2 text-xs">
              {sortedStages
                .filter((s) => s.isActive)
                .map((stage, idx, arr) => (
                  <React.Fragment key={stage.id}>
                    <div className="inline-flex items-center gap-2 rounded-xl bg-card border border-primary/25 px-3 py-1.5 shadow-2xs">
                      <span className="h-5 w-5 rounded-full bg-primary text-primary-foreground text-[10px] font-black flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <span className="font-bold text-foreground">{stage.nameAr}</span>
                      <span className="text-[10px] text-muted-foreground font-mono">
                        ({stage.assignedUsers.length} مستخدم)
                      </span>
                    </div>
                    {idx < arr.length - 1 && (
                      <ArrowLeft className="h-3.5 w-3.5 text-primary shrink-0" />
                    )}
                  </React.Fragment>
                ))}
            </div>
          )}

          {/* Stages List */}
          <div className="space-y-2.5">
            {sortedStages.map((stage, idx) => (
              <div
                key={stage.id}
                className="rounded-2xl border border-border/80 bg-card p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary font-mono font-black text-sm flex items-center justify-center shrink-0">
                    {idx + 1}
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-black text-foreground">{stage.nameAr}</span>
                      <Badge variant="outline" className="rounded-full text-[10px] font-bold">
                        {LOAN_APPROVAL_STAGE_TYPE_LABELS_AR[stage.stageType]}
                      </Badge>
                      {stage.autoPostToGl && (
                        <Badge
                          variant="outline"
                          className="rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-300"
                        >
                          ترحيل تلقائي للحسابات GL
                        </Badge>
                      )}
                      <span className="text-[10px] text-muted-foreground font-mono">
                        SLA: {stage.slaHours} ساعة
                      </span>
                      {stage.minAmountThreshold > 0 && (
                        <span className="text-[10px] text-amber-700 font-mono font-bold">
                          فوق {fmtNum(stage.minAmountThreshold)} ر.س
                        </span>
                      )}
                    </div>

                    {/* Assigned Users Pills */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold text-muted-foreground flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        المستخدمون المخوّلون:
                      </span>
                      {stage.assignedUsers.length === 0 ? (
                        <span className="text-[10px] text-amber-700 font-semibold">
                          لم يُعيَّن مستخدمون بعد — اضغط تعديل لإضافة المعتمدين
                        </span>
                      ) : (
                        stage.assignedUsers.map((u) => (
                          <span
                            key={u.userId}
                            className="inline-flex items-center gap-1 rounded-full bg-muted/60 border border-border/60 px-2.5 py-0.5 text-[10px] font-bold text-foreground"
                          >
                            {u.nameAr}
                            {u.roleLabelAr && (
                              <span className="text-muted-foreground font-normal">
                                ({u.roleLabelAr})
                              </span>
                            )}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {canManage && (
                  <div className="flex items-center gap-1 shrink-0 self-end md:self-center">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={idx === 0}
                      onClick={() => handleMoveStage(stage.id, -1)}
                      className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                      title="تحريك للأعلى"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={idx === sortedStages.length - 1}
                      onClick={() => handleMoveStage(stage.id, 1)}
                      className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                      title="تحريك للأسفل"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditStage(stage)}
                      className="h-7 px-2.5 rounded-lg text-[11px] font-bold gap-1 cursor-pointer"
                    >
                      <UserPlus className="h-3 w-3 text-primary" />
                      المستخدمون / تعديل
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        updateState((prev) => ({
                          ...prev,
                          loanApprovalStages: prev.loanApprovalStages
                            .filter((s) => s.id !== stage.id)
                            .map((s, i) => ({ ...s, order: i + 1 })),
                        }));
                        toast.success("تم حذف مرحلة الاعتماد");
                      }}
                      className="h-7 w-7 p-0 rounded-lg text-destructive hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: Branch Fiscal-Year Loan Budgets (تهيئة اعتمادات السلف للفروع) */}
      {/* =================================================================== */}
      {subTab === "branch_budgets" && (
        <div data-testid="branch-loan-budgets-section" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-muted-foreground">السنة المالية:</span>
              <select
                value={budgetYearFilter}
                onChange={(e) =>
                  setBudgetYearFilter(
                    e.target.value === "all" ? "all" : Number(e.target.value),
                  )
                }
                className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-bold font-mono"
              >
                <option value="all">جميع السنوات</option>
                {fiscalYearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            {canManage && (
              <Button
                type="button"
                size="sm"
                onClick={openAddBudget}
                className="rounded-full text-xs font-bold gap-1.5 h-8 px-4 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                فتح اعتماد سلف لفرع / سنة مالية
              </Button>
            )}
          </div>

          <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="classera-table-head">
                    <th className="py-2.5 px-4 text-start">السنة</th>
                    <th className="py-2.5 px-4 text-start">الفرع / النطاق</th>
                    <th className="py-2.5 px-4 text-start">الاعتماد المخصص</th>
                    <th className="py-2.5 px-4 text-start">المصروف / المستخدم</th>
                    <th className="py-2.5 px-4 text-start">المتبقي</th>
                    <th className="py-2.5 px-4 text-start">نسبة الاستهلاك</th>
                    <th className="py-2.5 px-4 text-start">الحالة والضوابط</th>
                    <th className="py-2.5 px-4 text-end">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {budgetRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-muted-foreground">
                        لا توجد اعتمادات سلف مفتوحة للفروع بعد. اضغط «فتح اعتماد سلف لفرع / سنة مالية».
                      </td>
                    </tr>
                  ) : (
                    budgetRows.map((row) => {
                      const b = row.budget;
                      return (
                        <tr key={b.id} className="classera-table-row">
                          <td className="py-2.5 px-4 font-mono font-black text-primary">
                            {b.fiscalYear}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-bold text-foreground">{b.branchNameAr}</div>
                            {b.notes && (
                              <div className="text-[10px] text-muted-foreground">{b.notes}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 font-mono font-bold">
                            {fmtNum(b.allocatedBudget)} ر.س
                          </td>
                          <td className="py-2.5 px-4 font-mono text-amber-700 font-bold">
                            {fmtNum(row.usedAmount)} ر.س
                          </td>
                          <td
                            className={`py-2.5 px-4 font-mono font-black ${
                              row.remainingAmount < 0 ? "text-rose-600" : "text-emerald-700"
                            }`}
                          >
                            {fmtNum(row.remainingAmount)} ر.س
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center gap-2 min-w-[110px]">
                              <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    row.isOverBudget
                                      ? "bg-rose-500"
                                      : row.isNearLimit
                                        ? "bg-amber-500"
                                        : "bg-emerald-500"
                                  }`}
                                  style={{ width: `${Math.min(100, row.utilizationPercent)}%` }}
                                />
                              </div>
                              <span className="font-mono text-[10px] font-bold">
                                {row.utilizationPercent}%
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex flex-wrap gap-1">
                              <Badge
                                variant="outline"
                                className={`rounded-full text-[10px] font-bold ${
                                  b.status === "open"
                                    ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                                    : b.status === "frozen"
                                      ? "bg-amber-500/10 text-amber-800 border-amber-300"
                                      : "bg-muted text-muted-foreground"
                                }`}
                              >
                                {BRANCH_LOAN_BUDGET_STATUS_LABELS_AR[b.status]}
                              </Badge>
                              {b.enforceHardStop && (
                                <Badge
                                  variant="outline"
                                  className="rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-700 border-rose-300"
                                >
                                  إيقاف عند النفاد
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="flex items-center justify-end gap-1">
                              {canManage && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => openEditBudget(b)}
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
                                        branchLoanBudgets: prev.branchLoanBudgets.filter(
                                          (x) => x.id !== b.id,
                                        ),
                                      }));
                                      toast.success("تم حذف اعتماد السلف للفرع");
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
        </div>
      )}

      {/* =================== DIALOG 1: Policy Add / Edit =================== */}
      <Dialog open={policyModalOpen} onOpenChange={setPolicyModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingPolicyId ? "تعديل سياسة سلفة" : "إضافة سياسة سلفة جديدة"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              اربط السياسة بأحد أنواع السلف المعرّفة واضبط السقف والأقساط وسقف الاستقطاع الشهري.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">رمز السياسة</label>
              <input
                type="text"
                value={policyForm.code}
                onChange={(e) => setPolicyForm({ ...policyForm, code: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">نوع السلفة (من تهيئة أنواع السلف)</label>
              <select
                value={policyForm.loanTypeId || ""}
                onChange={(e) => {
                  const found = state.loanTypes.find((t) => t.id === e.target.value);
                  setPolicyForm({
                    ...policyForm,
                    loanTypeId: e.target.value,
                    loanCategory: found?.baseCategory ?? policyForm.loanCategory,
                    linkedGlAccountCode: found?.linkedGlAccountCode || policyForm.linkedGlAccountCode,
                  });
                }}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                <option value="">— اختيار من الفئات الأساسية —</option>
                {state.loanTypes.map((lt) => (
                  <option key={lt.id} value={lt.id}>
                    {lt.code} — {lt.nameAr}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="font-bold">اسم السياسة (عربي) *</label>
              <input
                type="text"
                value={policyForm.nameAr}
                onChange={(e) => setPolicyForm({ ...policyForm, nameAr: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">طريقة السقف الأعلى</label>
              <select
                value={policyForm.maxAmountType}
                onChange={(e) =>
                  setPolicyForm({ ...policyForm, maxAmountType: e.target.value as LoanMaxAmountType })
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
                {policyForm.maxAmountType === "fixed" ? "السقف المقطوع (ر.س)" : "عدد الرواتب (مضاعف)"}
              </label>
              <input
                type="number"
                min={0}
                step={policyForm.maxAmountType === "fixed" ? 500 : 0.5}
                value={policyForm.maxAmountValue}
                onChange={(e) =>
                  setPolicyForm({ ...policyForm, maxAmountValue: Number(e.target.value) || 0 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">أقصى عدد أقساط (أشهر)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={policyForm.maxInstallments}
                onChange={(e) =>
                  setPolicyForm({ ...policyForm, maxInstallments: Number(e.target.value) || 1 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">سقف الاستقطاع الشهري (%)</label>
              <input
                type="number"
                min={5}
                max={50}
                value={policyForm.maxSalaryDeductionPercent}
                onChange={(e) =>
                  setPolicyForm({
                    ...policyForm,
                    maxSalaryDeductionPercent: Number(e.target.value) || 25,
                  })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">أقل مدة خدمة (أشهر)</label>
              <input
                type="number"
                min={0}
                value={policyForm.minServiceMonths}
                onChange={(e) =>
                  setPolicyForm({ ...policyForm, minServiceMonths: Number(e.target.value) || 0 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">حساب ذمم السلف (GL)</label>
              <select
                value={policyForm.linkedGlAccountCode}
                onChange={(e) =>
                  setPolicyForm({ ...policyForm, linkedGlAccountCode: e.target.value })
                }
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
            <div className="sm:col-span-2 grid grid-cols-2 gap-2 pt-1">
              {[
                { key: "deductFromEosbOnExit", label: "خصم المتبقي من نهاية الخدمة" },
                { key: "requireGuarantor", label: "اشتراط كفيل / ضامن" },
                { key: "allowMultipleActive", label: "السماح بتعدد السلف النشطة" },
                { key: "isActive", label: "السياسة مفعّلة" },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(policyForm[opt.key as keyof typeof policyForm])}
                    onChange={(e) => setPolicyForm({ ...policyForm, [opt.key]: e.target.checked })}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  <span className="font-semibold">{opt.label}</span>
                </label>
              ))}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setPolicyModalOpen(false)} className="rounded-full text-xs font-bold px-4">
              إلغاء
            </Button>
            <Button type="button" onClick={handleSavePolicy} className="rounded-full text-xs font-bold px-5">
              حفظ السياسة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =================== DIALOG 2: Custom Loan Type Add / Edit =================== */}
      <Dialog open={typeModalOpen} onOpenChange={setTypeModalOpen}>
        <DialogContent className="max-w-lg rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingTypeId ? "تعديل نوع سلفة" : "إضافة نوع سلفة جديد"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              أضف أي نوع سلفة تحتاجه المنشأة (مثل: سلفة شخصية، سلفة حساب الطلاب، سلفة سيارة، إلخ).
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">الرمز</label>
              <input
                type="text"
                value={typeForm.code}
                onChange={(e) => setTypeForm({ ...typeForm, code: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">التصنيف الأساسي</label>
              <select
                value={typeForm.baseCategory}
                onChange={(e) =>
                  setTypeForm({ ...typeForm, baseCategory: e.target.value as LoanCategory })
                }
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
              <label className="font-bold">اسم نوع السلفة (عربي) *</label>
              <input
                type="text"
                value={typeForm.nameAr}
                onChange={(e) => setTypeForm({ ...typeForm, nameAr: e.target.value })}
                placeholder="مثال: سلفة حساب الطلاب / سلفة شخصية"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">الاسم بالإنجليزية</label>
              <input
                type="text"
                value={typeForm.nameEn}
                onChange={(e) => setTypeForm({ ...typeForm, nameEn: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
                dir="ltr"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">الحساب المحاسبي (GL)</label>
              <select
                value={typeForm.linkedGlAccountCode}
                onChange={(e) => setTypeForm({ ...typeForm, linkedGlAccountCode: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                <option value="">بدون ربط</option>
                {glAccounts.map((acc) => (
                  <option key={acc.code} value={acc.code}>
                    {acc.code} — {acc.nameAr}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="font-bold">ملاحظات</label>
              <input
                type="text"
                value={typeForm.notes ?? ""}
                onChange={(e) => setTypeForm({ ...typeForm, notes: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setTypeModalOpen(false)} className="rounded-full text-xs font-bold px-4">
              إلغاء
            </Button>
            <Button type="button" onClick={handleSaveType} className="rounded-full text-xs font-bold px-5">
              حفظ نوع السلفة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =================== DIALOG 3: Approval Stage + Assigned Users =================== */}
      <Dialog open={stageModalOpen} onOpenChange={setStageModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-6 max-h-[90vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingStageId ? "تعديل مرحلة الاعتماد والمستخدمين" : "إضافة مرحلة اعتماد جديدة للسلف"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              حدد اسم المرحلة ونوعها وأضف المستخدمين المخولين بالاعتماد أو التنفيذ داخل هذه المرحلة.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2 text-xs">
            <div className="space-y-1 sm:col-span-2">
              <label className="font-bold">اسم المرحلة *</label>
              <input
                type="text"
                value={stageForm.nameAr}
                onChange={(e) => setStageForm({ ...stageForm, nameAr: e.target.value })}
                placeholder="مثال: مرحلة الاعتماد المالي / مرحلة الأقساط / مرحلة الصرف والترحيل"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">نوع المرحلة</label>
              <select
                value={stageForm.stageType}
                onChange={(e) =>
                  setStageForm({
                    ...stageForm,
                    stageType: e.target.value as LoanApprovalStageType,
                  })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(LOAN_APPROVAL_STAGE_TYPE_LABELS_AR) as LoanApprovalStageType[]).map(
                  (k) => (
                    <option key={k} value={k}>
                      {LOAN_APPROVAL_STAGE_TYPE_LABELS_AR[k]}
                    </option>
                  ),
                )}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold">مهلة التنفيذ SLA (بالساعات)</label>
              <input
                type="number"
                min={1}
                value={stageForm.slaHours}
                onChange={(e) => setStageForm({ ...stageForm, slaHours: Number(e.target.value) || 24 })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">تُفعَّل فوق مبلغ (0 = جميع السلف)</label>
              <input
                type="number"
                min={0}
                step={500}
                value={stageForm.minAmountThreshold}
                onChange={(e) =>
                  setStageForm({ ...stageForm, minAmountThreshold: Number(e.target.value) || 0 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="flex items-end gap-2">
              <label className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 cursor-pointer w-full">
                <input
                  type="checkbox"
                  checked={stageForm.autoPostToGl}
                  onChange={(e) => setStageForm({ ...stageForm, autoPostToGl: e.target.checked })}
                  className="h-4 w-4 rounded accent-primary"
                />
                <span className="font-semibold">ترحيل قيد للحسابات (GL)</span>
              </label>
            </div>

            {/* Assigned Users Manager */}
            <div className="sm:col-span-2 rounded-2xl border border-border/80 bg-muted/20 p-3.5 space-y-3">
              <div className="font-black text-foreground flex items-center gap-1.5">
                <Users className="h-4 w-4 text-primary" />
                المستخدمون المخوّلون داخل هذه المرحلة ({stageForm.assignedUsers.length})
              </div>

              {/* Pick from system employees/users */}
              <div className="flex items-center gap-2">
                <select
                  value={stageEmpPickerId}
                  onChange={(e) => setStageEmpPickerId(e.target.value)}
                  className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs"
                >
                  <option value="">اختر مستخدماً / موظفاً من النظام...</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.firstNameAr} {emp.lastNameAr} ({emp.employeeNo}) — {emp.jobTitleAr}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleAddEmployeeToStage}
                  disabled={!stageEmpPickerId}
                  className="rounded-xl h-9 px-3 text-xs font-bold shrink-0 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5 me-1" />
                  إضافة
                </Button>
              </div>

              {/* Or add custom user/role name */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                <input
                  type="text"
                  value={customApproverName}
                  onChange={(e) => setCustomApproverName(e.target.value)}
                  placeholder="أو اكتب اسم مستخدم / معتمد..."
                  className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={customApproverRole}
                  onChange={(e) => setCustomApproverRole(e.target.value)}
                  placeholder="الصفة (مثال: المدير المالي)"
                  className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddCustomApproverToStage}
                  disabled={!customApproverName.trim()}
                  className="rounded-xl h-8 px-3 text-xs font-bold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>

              {/* Current Assigned Users Chips */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {stageForm.assignedUsers.length === 0 ? (
                  <span className="text-[11px] text-muted-foreground">
                    لم يتم إضافة مستخدمين لهذه المرحلة بعد.
                  </span>
                ) : (
                  stageForm.assignedUsers.map((u) => (
                    <span
                      key={u.userId}
                      className="inline-flex items-center gap-1.5 rounded-full bg-card border border-border px-2.5 py-1 text-[11px] font-bold"
                    >
                      <span>{u.nameAr}</span>
                      {u.roleLabelAr && (
                        <span className="text-[10px] text-muted-foreground font-normal">
                          ({u.roleLabelAr})
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setStageForm((prev) => ({
                            ...prev,
                            assignedUsers: prev.assignedUsers.filter((x) => x.userId !== u.userId),
                          }))
                        }
                        className="text-muted-foreground hover:text-destructive cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setStageModalOpen(false)} className="rounded-full text-xs font-bold px-4">
              إلغاء
            </Button>
            <Button type="button" onClick={handleSaveStage} className="rounded-full text-xs font-bold px-5">
              حفظ المرحلة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* =================== DIALOG 4: Branch Fiscal Loan Budget =================== */}
      <Dialog open={budgetModalOpen} onOpenChange={setBudgetModalOpen}>
        <DialogContent className="max-w-lg rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingBudgetId ? "تعديل اعتماد السلف للفرع" : "فتح اعتماد سلف سنوي لفرع"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              حدد السنة المالية والفرع وقيمة الاعتماد المالي المخصص للسلف خلال السنة.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">السنة المالية *</label>
              <input
                type="number"
                min={2020}
                max={2099}
                value={budgetForm.fiscalYear}
                onChange={(e) =>
                  setBudgetForm({ ...budgetForm, fiscalYear: Number(e.target.value) || 2026 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">الفرع / النطاق *</label>
              <select
                value={budgetForm.branchId}
                onChange={(e) => {
                  const found = branchOptions.find((b) => b.id === e.target.value);
                  setBudgetForm({
                    ...budgetForm,
                    branchId: e.target.value,
                    branchNameAr: found?.nameAr || budgetForm.branchNameAr,
                  });
                }}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {branchOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nameAr}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold">قيمة الاعتماد المالي (ر.س) *</label>
              <input
                type="number"
                min={0}
                step={5000}
                value={budgetForm.allocatedBudget}
                onChange={(e) =>
                  setBudgetForm({ ...budgetForm, allocatedBudget: Number(e.target.value) || 0 })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">نسبة التنبيه المبكر (%)</label>
              <input
                type="number"
                min={10}
                max={100}
                value={budgetForm.alertThresholdPercent}
                onChange={(e) =>
                  setBudgetForm({
                    ...budgetForm,
                    alertThresholdPercent: Number(e.target.value) || 80,
                  })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">حالة الاعتماد</label>
              <select
                value={budgetForm.status}
                onChange={(e) =>
                  setBudgetForm({ ...budgetForm, status: e.target.value as BranchLoanBudgetStatus })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(BRANCH_LOAN_BUDGET_STATUS_LABELS_AR) as BranchLoanBudgetStatus[]).map(
                  (k) => (
                    <option key={k} value={k}>
                      {BRANCH_LOAN_BUDGET_STATUS_LABELS_AR[k]}
                    </option>
                  ),
                )}
              </select>
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2 cursor-pointer w-full">
                <input
                  type="checkbox"
                  checked={budgetForm.enforceHardStop}
                  onChange={(e) =>
                    setBudgetForm({ ...budgetForm, enforceHardStop: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-primary"
                />
                <span className="font-semibold">منع الصرف عند نفاد الاعتماد</span>
              </label>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="font-bold">ملاحظات</label>
              <input
                type="text"
                value={budgetForm.notes ?? ""}
                onChange={(e) => setBudgetForm({ ...budgetForm, notes: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setBudgetModalOpen(false)} className="rounded-full text-xs font-bold px-4">
              إلغاء
            </Button>
            <Button type="button" onClick={handleSaveBudget} className="rounded-full text-xs font-bold px-5">
              حفظ الاعتماد
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export const LoanPoliciesSetupPanel = LoanSetupSuitePanel;
