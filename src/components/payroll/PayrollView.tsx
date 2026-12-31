import { validMoney } from "../../lib/utils/entry-checks";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../../integrations/supabase/client";
import { previewPayrollServer } from "../../lib/business/payroll.functions";
import { CountryPayrollPolicyPanel } from "./CountryPayrollPolicyPanel";
import { COUNTRY_PACK_CATALOG, payrollCountry, isNationalOf, formatPayrollMoney, resolveCountryPayrollPolicy, type CountryPolicyRecord } from "../../lib/business/payroll-country";
import React, { useEffect, useState, useMemo, useRef } from "react";
import { useApp } from "../../lib/context/AppContext";
import { generateWPSSIFFile } from "../../lib/utils/export-helpers";
import {
  computePayrollVariance,
  evaluateArticle93DeductionCap,
} from "../../lib/utils/payroll-calculator";
import type { EmployeePayrollDetail, FinalSettlementRecord } from "../../types";
import type { SeparationType, SettlementCalculationPreview } from "../../lib/business/settlement.functions";
import { useAuth } from "../../lib/auth/AuthContext";

import { usePayroll, usePayrollMutations } from "../../lib/domains/payroll";
import { useEmployees } from "../../lib/domains/employees";
import {
  usePayrollExceptions,
  usePayrollRunEmployees,
  useCompanyBankAccounts,
} from "../../lib/data/payroll-repository";
import { IconSymbol } from "../ui/IconSymbol";
import { SalaryFilesPanel } from "./SalaryFilesPanel";
import { AppLogo } from "../common/AppLogo";
import { PayrollPaymentsPanel } from "./PayrollPaymentsPanel";
import { LoansTreasuryPanel } from "./LoansTreasuryPanel";
import { BankTransferPanel } from "./BankTransferPanel";
import { PayrollLifecycleStepper } from "./PayrollLifecycleStepper";
import { PayrollRunWizardChrome } from "./PayrollRunWizardChrome";
import { PayrollStudioAuditPanel } from "./PayrollStudioAuditPanel";
import { SaudiBankWpsExportModal } from "./SaudiBankWpsExportModal";
import { buildPayrollStudioExecutiveAudit } from "../../lib/domains/payroll/payroll-studio-audit";
import { PayrollRegulationsLiveCard } from "./PayrollRegulationsLiveCard";
import { BranchLoanBudgetsStrip } from "./BranchLoanBudgetsStrip";
import { PayrollHoldSummaryBanner } from "./PayrollHoldSummaryBanner";
import { PayrollAttendanceLeaveBridgeBanner } from "./PayrollAttendanceLeaveBridgeBanner";
import { SettlementClearanceLetterModal } from "./SettlementClearanceLetterModal";
import { CentralizedSetupRedirectBanner } from "../setup/CentralizedSetupRedirectBanner";
import { evaluatePayrollRunEligibilityAndAdjustments } from "../../lib/domains/payroll/payroll-hold-and-adjustments";
import { evaluateAttendanceLeavePayrollSync } from "../../lib/domains/attendance/attendance-leave-payroll-bridge";
import { canManageModule } from "../../lib/auth/permissions";
import {
  LOAN_CATEGORY_LABELS_AR,
  computeBranchLoanBudgetSummary,
  evaluateEmployeeLoanAgainstPolicy,
  useBasicDataSetup,
} from "../../lib/domains/setup/basic-data-setup-store";
import {
  Wallet,
  DollarSign,
  Download,
  Lock,
  CheckCircle2,
  FileSpreadsheet,
  AlertCircle,
  Eye,
  Plus,
  ArrowDownRight,
  TrendingUp,
  Receipt,
  Building,
  CreditCard,
  FileCheck,
  Printer,
  ShieldCheck,
  Search,
  Filter,
  Info,
  Calendar,
  UserCheck,
  UserX,
  Coins,
  ListOrdered,
  QrCode,
  RotateCcw,
  Settings,
  CheckSquare,
  Square,
  Users,
  MapPin,
  Briefcase,
  Clock,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Landmark,
  Trash2,
  GitBranch,
  ArrowLeft,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { toast } from "sonner";
import {
  useEmployeeSeparations,
  useClearanceItems,
  useSeparationMutations,
  type EmployeeSeparation,
  SEPARATION_TYPE_LABELS,
  CLEARANCE_CATEGORY_LABELS,
  CLEARANCE_STATUS_LABELS,
} from "../../lib/domains/separation";
import {
  useLoanInstallments,
  useLoanMutations,
  LOAN_STATUS_LABELS,
  LOAN_TYPE_LABELS,
} from "../../lib/domains/loans";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../ui/dialog";

interface PayrollViewProps {
  section?: "payroll" | "loans";
  initialRunId?: string;
}

export const PayrollView: React.FC<PayrollViewProps> = ({
  section = "payroll",
  initialRunId,
}) => {
  const { session, isDemo } = useAuth();
  const navigate = useNavigate();
  const isLive = Boolean(session && !isDemo);

  // 1. Production Domain & Repository Data Hooks
  const {
    payrollRuns,
    payrollGroups,
    loans,
    settlements,
    kpis,
    isLoading: isPayrollLoading,
    refetch: refetchPayroll,
  } = usePayroll();
  const { employees } = useEmployees();
  const { data: bankAccounts = [] } = useCompanyBankAccounts();


  const {
    orgUnits,
    workLocations,
    company,
    requests,
    attendanceRecords,
    assets,
    currentUser,
    currentRole,
    language,
    t,
  } = useApp();

  const companyCountry = useMemo(() => {
    try { return payrollCountry(company.country); } catch { return null; }
  }, [company.country]);
  const countryPack = companyCountry ? COUNTRY_PACK_CATALOG[companyCountry] : null;
  const [countryPolicyOpen, setCountryPolicyOpen] = useState(false);
  const [schemeOverrides, setSchemeOverrides] = useState<Record<string, string>>({});
  const [registeredWages, setRegisteredWages] = useState<Record<string, number>>({});
  const [runPreview, setRunPreview] = useState<Awaited<ReturnType<typeof previewPayrollServer>> | null>(null);
  const [previewPending, setPreviewPending] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const countryPolicies = useQuery({ queryKey: ["payroll-country-policies", company.id, companyCountry],
    enabled: Boolean(isLive && company.id && companyCountry), queryFn: async () => {
      const { data, error } = await (supabase as any).from("payroll_country_policies").select("*")
        .eq("company_id", company.id).eq("country_code", companyCountry);
      if (error) throw new Error(error.message);
      return data as CountryPolicyRecord[];
    } });

  const payrollMutations = usePayrollMutations();
  const {
    processPayrollRun,
    approvePayrollRun,
    lockAndConfirmPayrollRun,
    reopenPayrollRun,
    createLoan,
    calculateSettlement,
    createSettlement,
  } = payrollMutations;

  const [activeTab, setActiveTab] = useState(section === "payroll" ? "runs" : "loans");
  const [selectedRunId, setSelectedRunId] = useState(
    initialRunId || payrollRuns[0]?.id || "",
  );
  const [selectedSettlementForClearance, setSelectedSettlementForClearance] =
    useState<FinalSettlementRecord | null>(null);

  const today = new Date();
  const [isRunModalOpen, setIsRunModalOpen] = useState(false);
  const [runWizardStep, setRunWizardStep] = useState<1 | 2 | 3>(1);
  const [runGroupId, setRunGroupId] = useState(payrollGroups[0]?.id || "all");
  const [runBasis, setRunBasis] = useState<"fixed_30_days" | "calendar_days">("fixed_30_days");
  const [runYear, setRunYear] = useState(today.getFullYear());
  const [runMonth, setRunMonth] = useState(today.getMonth() + 1);
  const [runBranchId, setRunBranchId] = useState<string>("all");
  const [runPeriodMode, setRunPeriodMode] = useState<"full_month" | "custom_end_date" | "custom_days">("full_month");
  const [runCustomEndDate, setRunCustomEndDate] = useState<string>("");
  const [runCustomDays, setRunCustomDays] = useState<number>(30);
  const [runDeptFilter, setRunDeptFilter] = useState<string>("all");
  const [runCategoryFilter, setRunCategoryFilter] = useState<string>("all");
  const [runEmpSearch, setRunEmpSearch] = useState<string>("");
  const [runEmpPage, setRunEmpPage] = useState<number>(1);
  const [selectedRunEmpIds, setSelectedRunEmpIds] = useState<string[]>([]);
  const [replaceRunDraft, setReplaceRunDraft] = useState(false);
  const [runNotes, setRunNotes] = useState<string>("");
  const RUN_STUDIO_PAGE_SIZE = 25;

  const previewKey = JSON.stringify([runGroupId, runBasis, runYear, runMonth, runBranchId, runDeptFilter,
    runCategoryFilter, runPeriodMode, runCustomEndDate, runCustomDays, selectedRunEmpIds, schemeOverrides, registeredWages, replaceRunDraft,
    company.id, companyCountry, countryPolicies.data]);
  const latestPreviewKey = useRef(previewKey);
  latestPreviewKey.current = previewKey;
  useEffect(() => { setRunPreview(null); setPreviewError(""); }, [previewKey]);
  const countryPolicyState = useMemo(() => {
    if (!companyCountry) {
      return { policy: null, error: "دولة المنشأة غير محددة أو غير مدعومة ضمن حزم الرواتب." };
    }
    const start = `${runYear}-${String(runMonth).padStart(2, "0")}-01`;
    const end = new Date(Date.UTC(runYear, runMonth, 0)).toISOString().slice(0, 10);
    try {
      const policy = resolveCountryPayrollPolicy(countryPolicies.data ?? [], companyCountry, start, end);
      if (!policy && companyCountry !== "SA") {
        return { policy: null, error: "لا توجد سياسة رواتب معتمدة تغطي الفترة المختارة لهذه الدولة." };
      }
      return { policy, error: null };
    } catch (cause) {
      return {
        policy: null,
        error: cause instanceof Error ? cause.message : "تعذر التحقق من سياسة رواتب الدولة.",
      };
    }
  }, [companyCountry, countryPolicies.data, runYear, runMonth]);
  const activeCountryPolicy = countryPolicyState.policy;
  const countryPolicyReady = Boolean(countryPack) &&
    !countryPolicies.isLoading &&
    !countryPolicies.isError &&
    !countryPolicyState.error &&
    (companyCountry === "SA" || Boolean(activeCountryPolicy));

  // Loan Modal State (Synced live with Regulations Setup -> Loan Policies)
  const canManageRegulations = canManageModule(currentRole, "regulations_setup");
  const { state: basicDataSetupState, refresh: refreshBasicDataSetup } = useBasicDataSetup(
    company?.id || "default",
    company?.legalNameAr,
    company?.crNumber,
  );
  const configuredLoanPolicies = useMemo(
    () => basicDataSetupState.loanPolicies.filter((p) => p.isActive),
    [basicDataSetupState.loanPolicies],
  );
  const isSelfOnlyLoanRequester = currentRole === "employee";
  const [isLoanModalOpen, setIsLoanModalOpen] = useState(false);
  const [loanEmpId, setLoanEmpId] = useState(
    currentRole === "employee" ? currentUser?.id || "" : "",
  );
  const [selectedLoanPolicyId, setSelectedLoanPolicyId] = useState<string>("");
  const [loanGuarantorEmpId, setLoanGuarantorEmpId] = useState<string>("");
  const [loanAmount, setLoanAmount] = useState("");
  const [installmentsCount, setInstallmentsCount] = useState(1);
  const [loanReason, setLoanReason] = useState("");

  // Loans Register Organization & Deletion State
  const [loansSubView, setLoansSubView] = useState<"register" | "treasury">("register");
  const [loanSearch, setLoanSearch] = useState("");
  const [loanStatusFilter, setLoanStatusFilter] = useState<string>("all");
  const [selectedLoanIds, setSelectedLoanIds] = useState<string[]>([]);
  const [pendingDeleteLoanIds, setPendingDeleteLoanIds] = useState<string[] | null>(null);
  const dismissedDemoStorageKey = `focus_hrms_deleted_demo_loans:${company?.id || "default"}`;
  const [dismissedDemoLoanIds, setDismissedDemoLoanIds] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(dismissedDemoStorageKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(dismissedDemoStorageKey);
      setDismissedDemoLoanIds(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      setDismissedDemoLoanIds([]);
    }
  }, [dismissedDemoStorageKey]);

  const visibleLoans = useMemo(
    () => loans.filter((l) => !dismissedDemoLoanIds.includes(l.id)),
    [loans, dismissedDemoLoanIds],
  );

  const filteredLoans = useMemo(() => {
    const q = loanSearch.trim().toLowerCase();
    return visibleLoans.filter((l) => {
      if (loanStatusFilter !== "all" && String(l.status || "") !== loanStatusFilter) return false;
      if (!q) return true;
      return [
        l.employeeName,
        l.reason,
        l.loanType,
        LOAN_TYPE_LABELS[l.loanType || ""] || "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [visibleLoans, loanSearch, loanStatusFilter]);

  const activeLoanApprovalStages = useMemo(
    () =>
      [...(basicDataSetupState.loanApprovalStages ?? [])]
        .filter((s) => s.isActive)
        .sort((a, b) => a.order - b.order),
    [basicDataSetupState.loanApprovalStages],
  );

  useEffect(() => {
    if (isLoanModalOpen) {
      refreshBasicDataSetup();
    }
  }, [isLoanModalOpen, refreshBasicDataSetup]);

  const selectedLoanPolicy = useMemo(() => {
    if (configuredLoanPolicies.length === 0) return null;
    return (
      configuredLoanPolicies.find((p) => p.id === selectedLoanPolicyId) ??
      configuredLoanPolicies[0]
    );
  }, [configuredLoanPolicies, selectedLoanPolicyId]);

  useEffect(() => {
    if (!selectedLoanPolicy) return;
    if (selectedLoanPolicyId !== selectedLoanPolicy.id) {
      setSelectedLoanPolicyId(selectedLoanPolicy.id);
    }
    if (installmentsCount > selectedLoanPolicy.maxInstallments) {
      setInstallmentsCount(selectedLoanPolicy.maxInstallments);
    }
  }, [selectedLoanPolicy, selectedLoanPolicyId, installmentsCount]);

  useEffect(() => {
    if (isSelfOnlyLoanRequester) {
      setLoanEmpId(currentUser?.id || "");
    } else if (!loanEmpId && employees[0]?.id) {
      setLoanEmpId(employees[0].id);
    }
  }, [isSelfOnlyLoanRequester, currentUser?.id, employees, isLoanModalOpen, loanEmpId]);

  const targetLoanEmployee = useMemo(() => {
    const targetId = isSelfOnlyLoanRequester ? currentUser?.id || "" : loanEmpId;
    return employees.find((e) => e.id === targetId) ?? null;
  }, [isSelfOnlyLoanRequester, currentUser?.id, loanEmpId, employees]);

  const targetEmployeeActiveLoansCount = useMemo(() => {
    if (!targetLoanEmployee) return 0;
    return visibleLoans.filter(
      (l) =>
        l.employeeId === targetLoanEmployee.id &&
        !["closed", "cancelled", "rejected"].includes(String(l.status || "").toLowerCase()),
    ).length;
  }, [visibleLoans, targetLoanEmployee]);

  const targetEmployeeBranchBudget = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const summaries = computeBranchLoanBudgetSummary(
      (basicDataSetupState.branchLoanBudgets ?? []).filter(
        (b) => b.fiscalYear === currentYear && b.status === "open",
      ),
      visibleLoans,
      employees,
    );
    const empBranchId = targetLoanEmployee?.workLocationId || "company_hq";
    return (
      summaries.find((r) => r.budget.branchId === empBranchId) ??
      summaries.find((r) => r.budget.branchId === "all_branches") ??
      null
    );
  }, [basicDataSetupState.branchLoanBudgets, visibleLoans, employees, targetLoanEmployee]);

  const loanPolicyEvaluation = useMemo(() => {
    if (!selectedLoanPolicy) return null;
    const basicSalary = Number(targetLoanEmployee?.basicSalary ?? 0);
    const grossSalary = Number(
      targetLoanEmployee?.totalSalary ??
        basicSalary +
          Number(targetLoanEmployee?.housingAllowance ?? 0) +
          Number(targetLoanEmployee?.transportAllowance ?? 0) +
          Number(targetLoanEmployee?.otherAllowances ?? 0),
    );
    const baseEval = evaluateEmployeeLoanAgainstPolicy({
      policy: selectedLoanPolicy,
      employeeBasicSalary: basicSalary,
      employeeGrossSalary: grossSalary,
      hireDate: targetLoanEmployee?.hireDate,
      activeLoansCount: targetEmployeeActiveLoansCount,
      requestedAmount: Number(loanAmount) || 0,
      requestedInstallments: installmentsCount,
      employeeId: targetLoanEmployee?.id,
      guarantorEmployeeId: loanGuarantorEmpId,
    });
    const reqAmt = Math.max(0, Number(loanAmount) || 0);
    if (
      targetEmployeeBranchBudget &&
      targetEmployeeBranchBudget.budget.enforceHardStop &&
      reqAmt > 0 &&
      reqAmt > targetEmployeeBranchBudget.remainingAmount
    ) {
      return {
        ...baseEval,
        isEligible: false,
        blockers: [
          ...baseEval.blockers,
          `المبلغ المطلوب (${reqAmt.toLocaleString("en-US")} ر.س) يتجاوز الرصيد المتبقي من اعتماد السلف للفرع «${targetEmployeeBranchBudget.budget.branchNameAr}» (${Math.max(0, targetEmployeeBranchBudget.remainingAmount).toLocaleString("en-US")} ر.س).`,
        ],
      };
    }
    return baseEval;
  }, [
    selectedLoanPolicy,
    targetLoanEmployee,
    targetEmployeeActiveLoansCount,
    targetEmployeeBranchBudget,
    loanAmount,
    installmentsCount,
    loanGuarantorEmpId,
  ]);

  // Separation & Offboarding Hooks & State
  const { data: separations = [] } = useEmployeeSeparations();
  const { initiateSeparation, updateClearanceItem, finalizeOffboarding, isFinalizingOffboarding } =
    useSeparationMutations();
  const { submitLoan, settleEarly, isSettlingEarly, deleteLoan, isDeletingLoan } = useLoanMutations();

  const handleConfirmDeleteLoans = async () => {
    if (!pendingDeleteLoanIds || pendingDeleteLoanIds.length === 0) return;
    const idsToDelete = [...pendingDeleteLoanIds];
    try {
      if (isLive) {
        await deleteLoan(idsToDelete);
        await refetchPayroll();
      } else {
        const nextDismissed = Array.from(new Set([...dismissedDemoLoanIds, ...idsToDelete]));
        setDismissedDemoLoanIds(nextDismissed);
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(dismissedDemoStorageKey, JSON.stringify(nextDismissed));
          } catch {
            // ignore storage errors
          }
        }
        toast.success(
          idsToDelete.length === 1
            ? "تم حذف السلفة التجريبية بنجاح"
            : `تم حذف ${idsToDelete.length} سلف تجريبية بنجاح`,
        );
      }
      setSelectedLoanIds((prev) => prev.filter((id) => !idsToDelete.includes(id)));
      setPendingDeleteLoanIds(null);
    } catch {
      // toast handled by mutation
    }
  };

  const [selectedLoanForSchedule, setSelectedLoanForSchedule] = useState<string | null>(null);
  const { data: loanInstallments = [], isLoading: isLoadingInstallments } =
    useLoanInstallments(selectedLoanForSchedule);

  const [selectedSeparationForDetail, setSelectedSeparationForDetail] =
    useState<EmployeeSeparation | null>(null);
  const { data: clearanceItems = [] } = useClearanceItems(selectedSeparationForDetail?.id);

  const [isSeparationModalOpen, setIsSeparationModalOpen] = useState(false);
  const [sepEmpId, setSepEmpId] = useState("");
  const [sepType, setSepType] = useState<string>("");
  const [sepLastWorkingDay, setSepLastWorkingDay] = useState("");
  const [sepReason, setSepReason] = useState("");
  const [sepNoticeServed, setSepNoticeServed] = useState(true);
  const [isInitiatingSep, setIsInitiatingSep] = useState(false);

  // EOSB Settlement Wizard State (Server-Authoritative Preview)
  const [isSettlementModalOpen, setIsSettlementModalOpen] = useState(false);
  const [settlementEmpId, setSettlementEmpId] = useState(employees[0]?.id || "");
  const [terminationDate, setTerminationDate] = useState("2026-08-31");
  const [separationType, setSeparationType] = useState<SeparationType>("contract_expiration");
  const [settlementPreview, setSettlementPreview] = useState<SettlementCalculationPreview | null>(null);
  const [isCalculatingSettlement, setIsCalculatingSettlement] = useState(false);
  const [settlementCalcError, setSettlementCalcError] = useState<string | null>(null);

  const settlementUnreturnedAssets = useMemo(() => {
    if (!settlementEmpId) return [];
    return (assets ?? []).filter(
      (asset) =>
        asset.assignedToEmployeeId === settlementEmpId &&
        asset.status !== "available" &&
        asset.status !== "retired",
    );
  }, [assets, settlementEmpId]);

  const isSettlementAssetClearanceComplete = settlementUnreturnedAssets.length === 0;

  const selectedRun = payrollRuns.find((r) => r.id === selectedRunId) || payrollRuns[0];
  const [isVarianceExpanded, setIsVarianceExpanded] = useState(false);

  const previousRun = useMemo(() => {
    if (!selectedRun || payrollRuns.length < 2) return null;
    const sorted = [...payrollRuns].sort((a, b) => {
      const periodDiff = (b.periodYear * 12 + b.periodMonth) - (a.periodYear * 12 + a.periodMonth);
      return periodDiff !== 0 ? periodDiff : b.id.localeCompare(a.id);
    });
    const idx = sorted.findIndex((r) => r.id === selectedRun.id);
    if (idx >= 0 && idx + 1 < sorted.length) return sorted[idx + 1];
    return sorted.find((r) => r.id !== selectedRun.id) || null;
  }, [payrollRuns, selectedRun]);

  const money = (amount: number) => formatPayrollMoney(amount, selectedRun?.currency || company.currency || countryPack?.currencyCode || "SAR");
  const runEmployeesQuery = usePayrollRunEmployees(selectedRun?.id);
  const previousRunEmployeesQuery = usePayrollRunEmployees(previousRun?.id);
  const exceptionsQuery = usePayrollExceptions(selectedRun?.id);
  const exceptions = exceptionsQuery.data || [];
  const blockingExceptions = exceptions.filter((e) => e.severity === "blocking" && !e.isResolved);
  const warningExceptions = exceptions.filter((e) => e.severity === "warning" && !e.isResolved);

  const selectedRunDetails: EmployeePayrollDetail[] = useMemo(() => {
    if (!selectedRun) return [];
    if (isLive && runEmployeesQuery.data && runEmployeesQuery.data.length > 0) {
      return runEmployeesQuery.data.map((re) => ({
        id: re.id,
        payrollRunId: re.payrollRunId,
        employeeId: re.employeeId,
        employeeNo: re.employeeNo,
        employeeName: re.employeeName,
        jobTitle: "",
        departmentName: re.departmentName || "",
        bankName: re.bankName || "",
        iban: re.iban || "",
        basicSalary: re.basicSalary,
        housingAllowance: re.housingAllowance,
        transportAllowance: re.transportAllowance,
        otherAllowances: 0,
        overtimeHours: re.overtimeHours,
        overtimeAmount: re.overtimeAmount,
        retroAdjustments: 0,
        bonusAmount: re.bonusAmount,
        grossSalary: re.grossSalary,
        unpaidLeaveDeduction: re.unpaidLeaveDeduction,
        absenceLateDeduction: re.absenceDeduction,
        loanInstallmentDeduction: re.loanDeduction,
        gosiEmployeeDeduction: re.gosiEmployee,
        gosiEmployerContribution: re.gosiEmployer,
        otherDeductions: re.otherDeductions - (re.incomeTax || 0),
        incomeTax: re.incomeTax,
        totalDeductions: re.totalDeductions,
        netSalary: re.netSalary,
        unpaidLeaveDays: re.unpaidLeaveDays,
        absenceDays: re.absenceDays,
      }));
    }
    return [];
  }, [selectedRun, isLive, runEmployeesQuery.data]);

  const previousRunDetails = useMemo(() => {
    if (!previousRun || !isLive || !previousRunEmployeesQuery.data) return [];
    return previousRunEmployeesQuery.data.map((re) => ({
      employeeId: re.employeeId,
      employeeNo: re.employeeNo,
      employeeName: re.employeeName,
      netSalary: re.netSalary,
      grossSalary: re.grossSalary,
    }));
  }, [previousRun, isLive, previousRunEmployeesQuery.data]);

  const payrollVariance = useMemo(() => {
    if (!selectedRun || !previousRun) return null;
    const computed = computePayrollVariance(selectedRunDetails, previousRunDetails, 10);
    // Fall back gracefully to run-level aggregates when employee detail rows are still empty
    const hasDetails = selectedRunDetails.length > 0 && previousRunDetails.length > 0;
    if (hasDetails) return computed;
    const currentTotalNet = Number(selectedRun.totalNetSalary ?? 0);
    const previousTotalNet = Number(previousRun.totalNetSalary ?? 0);
    const totalNetDelta = Number((currentTotalNet - previousTotalNet).toFixed(2));
    const totalNetDeltaPercent =
      previousTotalNet > 0
        ? Number(((totalNetDelta / previousTotalNet) * 100).toFixed(2))
        : currentTotalNet === 0
          ? 0
          : null;
    const currentHeadcount = Number(selectedRun.totalEmployees ?? 0);
    const previousHeadcount = Number(previousRun.totalEmployees ?? 0);
    return {
      ...computed,
      currentTotalNet,
      previousTotalNet,
      totalNetDelta,
      totalNetDeltaPercent,
      currentHeadcount,
      previousHeadcount,
      headcountDelta: currentHeadcount - previousHeadcount,
    };
  }, [selectedRun, previousRun, selectedRunDetails, previousRunDetails]);

  const article93Blockers = useMemo(() => {
    if (companyCountry && companyCountry !== "SA") return [];
    return selectedRunDetails
      .map((detail) => ({
        detail,
        check: evaluateArticle93DeductionCap(detail.grossSalary, detail.totalDeductions),
      }))
      .filter((entry) => entry.check.exceedsStatutoryCap);
  }, [companyCountry, selectedRunDetails]);

  // Authoritative server calculation preview effect for Final Settlement
  useEffect(() => {
    if (!isSettlementModalOpen || !settlementEmpId || !terminationDate) {
      setSettlementPreview(null);
      setSettlementCalcError(null);
      return;
    }
    let isCancelled = false;
    setIsCalculatingSettlement(true);
    setSettlementCalcError(null);

    calculateSettlement({
      employeeId: settlementEmpId,
      terminationDate,
      separationType,
    })
      .then((preview) => {
        if (!isCancelled) {
          setSettlementPreview(preview);
          setSettlementCalcError(null);
        }
      })
      .catch((err: any) => {
        if (!isCancelled) {
          setSettlementPreview(null);
          setSettlementCalcError(err?.message || "تعذر احتساب مخالصة نهاية الخدمة من المحرك المالي");
        }
      })
      .finally(() => {
        if (!isCancelled) setIsCalculatingSettlement(false);
      });

    return () => {
      isCancelled = true;
    };
  }, [isSettlementModalOpen, settlementEmpId, terminationDate, separationType, calculateSettlement]);

  const canManagePayroll = ["super_admin", "org_admin", "hr_manager", "payroll_officer", "finance_officer"].includes(currentRole);
  const canApprovePayroll = ["super_admin", "org_admin", "hr_manager", "finance_officer"].includes(currentRole);
  const canManageSettlements = [
    "super_admin",
    "hr_manager",
    "payroll_officer",
    "finance_officer",
  ].includes(currentRole);
  const canRequestLoan = currentRole !== "auditor";

  useEffect(() => {
    setActiveTab(section === "payroll" ? "runs" : "loans");
  }, [section]);

  useEffect(() => {
    if (selectedRun && selectedRun.id !== selectedRunId) setSelectedRunId(selectedRun.id);
  }, [selectedRun, selectedRunId]);

  const [isRunningPayroll, setIsRunningPayroll] = useState(false);
  const [isCreatingLoan, setIsCreatingLoan] = useState(false);
  const [isSavingSettlement, setIsSavingSettlement] = useState(false);
  const [isLockingRun, setIsLockingRun] = useState(false);
  const [isApprovingRun, setIsApprovingRun] = useState(false);
  const [isReopenModalOpen, setIsReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [isReopeningRun, setIsReopeningRun] = useState(false);
  const [isBankWpsModalOpen, setIsBankWpsModalOpen] = useState(false);

  const primaryBankAccount = bankAccounts.find((a) => a.isPrimary) || bankAccounts[0];
  const companyEstablishmentId = (
    company.crNumber ||
    company.taxNumber ||
    company.unifiedNumber ||
    company.laborOfficeNumber ||
    ""
  ).trim();
  const companyEmployerBankCode = (
    primaryBankAccount?.bankCode ||
    primaryBankAccount?.swiftCode ||
    ""
  ).trim();
  const activeRunLabel = selectedRun
    ? `${String(selectedRun.periodMonth).padStart(2, "0")}/${selectedRun.periodYear} — ${selectedRun.payrollGroupName}`
    : undefined;
  const selectedRunGroupLabel =
    runGroupId === "all"
      ? "جميع موظفي المنشأة"
      : payrollGroups.find((g) => g.id === runGroupId)?.nameAr || "مجموعة محددة";
  const selectedRunBranchLabel =
    runBranchId === "all"
      ? "جميع الفروع"
      : workLocations.find((loc) => loc.id === runBranchId)?.nameAr;

  const isSelectedRunApprovalReady = selectedRun
    ? ["calculated", "under_review"].includes(selectedRun.status) ||
      ["ready_for_review", "pending_approval"].includes(selectedRun.status)
    : false;
  const isSelectedRunLockReady = selectedRun
    ? selectedRun.status === "approved"
    : false;

  const handleApproveSelectedRun = async () => {
    if (!selectedRun || !isSelectedRunApprovalReady) return;
    if (blockingExceptions.length > 0 || article93Blockers.length > 0) {
      toast.error("لا يمكن اعتماد المسير مع وجود استثناءات مانعة للاعتماد");
      return;
    }
    setIsApprovingRun(true);
    try {
      await approvePayrollRun(selectedRun.id);
    } finally {
      setIsApprovingRun(false);
    }
  };

  const handleLockSelectedRun = async () => {
    if (!selectedRun || !isSelectedRunLockReady) return;
    if (blockingExceptions.length > 0 || article93Blockers.length > 0) {
      toast.error("لا يمكن قفل المسير مع وجود استثناءات مانعة للاعتماد");
      return;
    }
    setIsLockingRun(true);
    try {
      await lockAndConfirmPayrollRun(selectedRun.id);
    } finally {
      setIsLockingRun(false);
    }
  };

  // Available job categories derived from employee records
  const availableJobCategories = useMemo(() => {
    const cats = new Set<string>();
    employees.forEach((emp) => {
      const cat = (emp as any).jobCategory;
      if (cat && typeof cat === "string" && cat.trim()) {
        cats.add(cat.trim());
      }
    });
    if (cats.size === 0) {
      return ["إدارية / تخصصية", "تشغيلية / دعم", "قيادية / إشرافية", "فنية / مهنية"];
    }
    return Array.from(cats);
  }, [employees]);

  // Printable EOSB Clearance Letter Modal state
  const [printableSettlement, setPrintableSettlement] = useState<FinalSettlementRecord | null>(null);

  // Evaluate payroll-hold exclusions & Excel-uploaded earnings/deductions for the active period
  const activePayrollPeriodMonth = useMemo(() => {
    if (selectedRun?.periodYear && selectedRun?.periodMonth) {
      return `${selectedRun.periodYear}-${String(selectedRun.periodMonth).padStart(2, "0")}`;
    }
    return `${runYear}-${String(runMonth).padStart(2, "0")}`;
  }, [selectedRun?.periodYear, selectedRun?.periodMonth, runYear, runMonth]);

  const payrollHoldReport = useMemo(
    () => evaluatePayrollRunEligibilityAndAdjustments(employees, activePayrollPeriodMonth),
    [employees, activePayrollPeriodMonth],
  );

  const attendanceLeaveSyncReport = useMemo(
    () =>
      evaluateAttendanceLeavePayrollSync({
        periodMonth: activePayrollPeriodMonth,
        employees: employees.map((e) => ({
          id: e.id,
          employeeNo: e.employeeNo,
          firstNameAr: e.firstNameAr,
          lastNameAr: e.lastNameAr,
          basicSalary: e.basicSalary,
          totalSalary: e.totalSalary,
          payrollHold: e.payrollHold,
        })),
        attendanceRecords: attendanceRecords.map((r) => ({
          id: r.id,
          employeeId: r.employeeId,
          workDate: r.workDate,
          status: r.status,
          checkIn: r.actualIn ?? null,
          checkOut: r.actualOut ?? null,
          lateMinutes: r.lateMinutes,
          overtimeMinutes: Math.round((r.overtimeHours || 0) * 60),
        })),
        leaveRequests: requests
          .filter((req) => req.type === "leave")
          .map((req) => ({
            id: req.id,
            employeeId: req.employeeId ?? req.requesterId,
            startDate: String(req.payload?.startDate ?? ""),
            endDate: String(req.payload?.endDate ?? req.payload?.startDate ?? ""),
            status: req.status,
            isPaid: req.payload?.isPaid === false ? false : true,
            chargeableDays:
              req.payload?.chargeableDays != null
                ? Number(req.payload.chargeableDays)
                : req.payload?.days != null
                  ? Number(req.payload.days)
                  : undefined,
            leaveTypeName: req.payload?.leaveTypeName ? String(req.payload.leaveTypeName) : undefined,
          }))
          .filter((req) => Boolean(req.startDate && req.endDate)),
      }),
    [activePayrollPeriodMonth, employees, attendanceRecords, requests],
  );

  const unpaidLeaveByEmployeePayload = useMemo(() => {
    const map: Record<string, number> = {};
    for (const row of attendanceLeaveSyncReport.employeeSummaries) {
      if (row.unpaidLeaveDays > 0) {
        map[row.employeeId] = row.unpaidLeaveDays;
      }
    }
    return Object.keys(map).length > 0 ? map : undefined;
  }, [attendanceLeaveSyncReport]);

  // Candidates for payroll run based on current modal filters
  const eligibleRunEmployees = useMemo(() => {
    return employees.filter((emp) => {
      // 0. Exclude employees explicitly flagged as payroll_hold (موقوف من المسير)
      if (emp.payrollHold) return false;
      // 1. Status: active or on_leave
      const status = emp.status || "active";
      if (status !== "active" && status !== "on_leave" && status !== "terminated") return false;

      // 2. Payroll group (if defined on employee)
      if (emp.payrollGroupId && runGroupId && runGroupId !== "all" && emp.payrollGroupId !== runGroupId) {
        return false;
      }

      // 3. Branch / Work Location filter
      if (runBranchId !== "all") {
        const matchesBranch =
          emp.workLocationId === runBranchId ||
          (emp as any).locationId === runBranchId;
        if (!matchesBranch) return false;
      }

      // 4. Department filter
      if (runDeptFilter !== "all" && emp.departmentId !== runDeptFilter) {
        return false;
      }

      // 5. Job category filter
      if (runCategoryFilter !== "all") {
        const empCat = (emp as any).jobCategory;
        if (empCat !== runCategoryFilter) return false;
      }

      // 6. Search query (name or employee number or national ID)
      if (runEmpSearch.trim()) {
        const q = runEmpSearch.toLowerCase().trim();
        const fullName = `${emp.firstNameAr || ""} ${emp.lastNameAr || ""} ${emp.fullName || ""} ${emp.firstNameEn || ""} ${emp.lastNameEn || ""}`.toLowerCase();
        const empNo = (emp.employeeNo || "").toLowerCase();
        const nid = (emp.nationalIdOrIqama || "").toLowerCase();
        if (!fullName.includes(q) && !empNo.includes(q) && !nid.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [employees, runGroupId, runBranchId, runDeptFilter, runCategoryFilter, runEmpSearch]);

  // Sync selected employees when opening modal or changing primary scope
  useEffect(() => {
    if (isRunModalOpen) {
      setSelectedRunEmpIds(eligibleRunEmployees.map((e) => e.id));
    }
  }, [isRunModalOpen, runGroupId, runBranchId, runDeptFilter, runCategoryFilter]);

  // Multi-select toggle handlers
  const handleToggleSelectAll = () => {
    const eligibleIds = eligibleRunEmployees.map((e) => e.id);
    const allSelected = eligibleIds.length > 0 && eligibleIds.every((id) => selectedRunEmpIds.includes(id));
    if (allSelected) {
      const eligibleSet = new Set(eligibleIds);
      setSelectedRunEmpIds(selectedRunEmpIds.filter((id) => !eligibleSet.has(id)));
    } else {
      const combined = new Set([...selectedRunEmpIds, ...eligibleIds]);
      setSelectedRunEmpIds(Array.from(combined));
    }
  };

  const handleToggleEmployee = (empId: string) => {
    setSelectedRunEmpIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const handleSelectOnlySaudis = () => {
    const saudiIds = eligibleRunEmployees
      .filter((e) => Boolean(e.nationality && companyCountry && isNationalOf(e.nationality, companyCountry)))
      .map((e) => e.id);
    setSelectedRunEmpIds(saudiIds);
  };

  const handleSelectOnlyExpats = () => {
    const expatIds = eligibleRunEmployees
      .filter((e) => !(e.nationality && companyCountry && isNationalOf(e.nationality, companyCountry)))
      .map((e) => e.id);
    setSelectedRunEmpIds(expatIds);
  };

  // Count-only summary keeps employee salary details in the Reports module.
  const selectedRunStats = useMemo(() => {
    const selectedEmps = employees.filter((e) => selectedRunEmpIds.includes(e.id));
    const saudiCount = selectedEmps.filter((e) => Boolean(e.nationality && companyCountry && isNationalOf(e.nationality, companyCountry))).length;
    return { count: selectedEmps.length, saudiCount, expatCount: selectedEmps.length - saudiCount };
  }, [employees, selectedRunEmpIds, companyCountry]);

  const totalRunEmpPages = Math.max(1, Math.ceil(eligibleRunEmployees.length / RUN_STUDIO_PAGE_SIZE));
  const safeRunEmpPage = Math.min(runEmpPage, totalRunEmpPages);
  const paginatedEligibleRunEmployees = useMemo(() => {
    const start = (safeRunEmpPage - 1) * RUN_STUDIO_PAGE_SIZE;
    return eligibleRunEmployees.slice(start, start + RUN_STUDIO_PAGE_SIZE);
  }, [eligibleRunEmployees, safeRunEmpPage]);

  useEffect(() => {
    setRunEmpPage(1);
  }, [runEmpSearch, runGroupId, runBranchId, runDeptFilter, runCategoryFilter, isRunModalOpen]);

  const studioExecutiveAudit = useMemo(() => {
    const selectedSet = new Set(selectedRunEmpIds);
    const chosenEmployees = employees.filter((e) => selectedSet.has(e.id));
    const payrollDateIso = `${runYear}-${String(runMonth).padStart(2, "0")}-${String(
      new Date(Date.UTC(runYear, runMonth, 0)).getUTCDate(),
    ).padStart(2, "0")}`;
    return buildPayrollStudioExecutiveAudit({
      selectedEmployees: chosenEmployees,
      workLocations,
      loans,
      bankAccounts,
      setupState: basicDataSetupState,
      payrollDateIso,
      schemeOverrides,
    });
  }, [
    employees,
    selectedRunEmpIds,
    workLocations,
    loans,
    bankAccounts,
    basicDataSetupState,
    runYear,
    runMonth,
    schemeOverrides,
  ]);

  const openQuickCompanyRunStudio = () => {
    setRunGroupId("all");
    setRunBranchId("all");
    setRunDeptFilter("all");
    setRunCategoryFilter("all");
    setRunEmpSearch("");
    setRunPeriodMode("full_month");
    setRunPreview(null);
    setRunWizardStep(3);
    setIsRunModalOpen(true);
  };

  const previewNewPayroll = async () => {
    const requestedKey = latestPreviewKey.current;
    setPreviewPending(true); setPreviewError(""); setRunPreview(null);
    try {
      const result = await previewPayrollServer({ data: { companyId: company.id, payrollGroupId: runGroupId || "all", replaceAll: replaceRunDraft, calculationBasis: runGroupId === "all" ? runBasis : undefined,
        year: runYear, month: runMonth, branchId: runBranchId !== "all" ? runBranchId : undefined,
        departmentId: runDeptFilter !== "all" ? runDeptFilter : undefined,
        jobCategory: runCategoryFilter !== "all" ? runCategoryFilter : undefined,
        periodCalculationMode: runPeriodMode, periodEndDate: runCustomEndDate, customDaysCount: runCustomDays,
        selectedEmployeeIds: selectedRunEmpIds, schemeOverrides, registeredWages, unpaidLeaveByEmployee: unpaidLeaveByEmployeePayload } });
      if (requestedKey === latestPreviewKey.current) setRunPreview(result);
    } catch (cause) { if (requestedKey === latestPreviewKey.current) setPreviewError(cause instanceof Error ? cause.message : "تعذر فحص المسير"); }
    finally { setPreviewPending(false); }
  };

  const handleRunNewPayroll = async () => {
    const groupId = runGroupId === "all" || payrollGroups.length === 0 ? "all" :
      payrollGroups.some(group => group.id === runGroupId) ? runGroupId : payrollGroups[0].id;

    if (selectedRunEmpIds.length === 0) {
      toast.error("يرجى اختيار موظف واحد على الأقل لتشغيل المسير");
      return;
    }

    if (runPeriodMode === "custom_end_date" && !runCustomEndDate) {
      toast.error("يرجى تحديد تاريخ نهاية الفترة المخصص");
      return;
    }

    if (runPeriodMode === "custom_days" && (!runCustomDays || runCustomDays < 1 || runCustomDays > 31)) {
      toast.error("يرجى إدخال عدد أيام صحيح (بين 1 و 31 يوماً)");
      return;
    }

    if (!runPreview) { toast.error("راجع نتيجة فحص المسير قبل التشغيل"); return; }
    setIsRunningPayroll(true);
    try {
      const ok = await processPayrollRun(groupId, runYear, runMonth, {
        companyId: company.id, schemeOverrides, registeredWages, replaceAll: replaceRunDraft, calculationBasis: groupId === "all" ? runBasis : undefined,
        branchId: runBranchId !== "all" ? runBranchId : undefined,
        departmentId: runDeptFilter !== "all" ? runDeptFilter : undefined,
        jobCategory: runCategoryFilter !== "all" ? runCategoryFilter : undefined,
        periodCalculationMode: runPeriodMode,
        periodEndDate: runPeriodMode === "custom_end_date" ? runCustomEndDate : undefined,
        customDaysCount: runPeriodMode === "custom_days" ? runCustomDays : undefined,
        selectedEmployeeIds: selectedRunEmpIds,
        unpaidLeaveByEmployee: unpaidLeaveByEmployeePayload,
        runNotes: runNotes.trim() || undefined,
      });
      if (ok) {
        setSelectedRunId("");
        setActiveTab("runs");
        setIsRunModalOpen(false);
      }
    } finally {
      setIsRunningPayroll(false);
    }
  };

  const handleExportWPS = () => {
    if ((selectedRun?.countryCode || companyCountry) !== "SA") {
      toast.error("ملف التحويل لهذه الدولة يحتاج قالب البنك المعتمد من شاشة حزم الدول"); return;
    }
    if (!selectedRun) {
      toast.error("يرجى اختيار مسير رواتب أولاً");
      return;
    }

    // 1. Status Check: Must be approved, locked, or paid
    if (!["approved", "locked", "confirmed_locked", "paid"].includes(selectedRun.status)) {
      toast.error(
        `لا يمكن تصدير ملف حماية الأجور (WPS) إلا بعد اعتماد أو إقفال المسير رسمياً. (الحالة الحالية: ${selectedRun.status})`
      );
      return;
    }

    // 2. Company Establishment ID check (NO fake fallbacks)
    const establishmentId = (
      company.crNumber ||
      company.taxNumber ||
      company.unifiedNumber ||
      company.laborOfficeNumber ||
      ""
    ).trim();
    if (!establishmentId) {
      toast.error(
        "رقم المنشأة / السجل التجاري غير محدد في إعدادات المنشأة. يرجى ضبط السجل التجاري المعتمد أولاً قبل تصدير ملف WPS."
      );
      return;
    }

    // 3. Bank Code check (NO fake fallbacks)
    const primaryAccount = bankAccounts.find((a) => a.isPrimary) || bankAccounts[0];
    const employerBankCode = (
      primaryAccount?.bankCode ||
      primaryAccount?.swiftCode ||
      ""
    ).trim();
    if (!employerBankCode) {
      toast.error(
        "رمز البنك للمنشأة غير محدد في الحساب البنكي المعتمد. يرجى تهيئة رمز البنك للحساب البنكي الرئيسي قبل تصدير ملف WPS."
      );
      return;
    }

    // 4. Employee records & IBAN check
    if (selectedRunDetails.length === 0) {
      toast.error("لا توجد تفاصيل موظفين في المسير المختار جاهزة للصرف");
      return;
    }

    const invalidEmployees = selectedRunDetails.filter((d) => {
      const iban = (d.iban || "").trim().toUpperCase();
      return !iban || iban.length < 15 || /^SA0{6,}/.test(iban) || /^SA0+$/.test(iban);
    });

    if (invalidEmployees.length > 0) {
      const sampleNames = invalidEmployees
        .slice(0, 3)
        .map((e) => `${e.employeeName} (${e.employeeNo})`)
        .join("، ");
      toast.error(
        `يوجد ${invalidEmployees.length} موظف ليس لديهم آيبان بنكي معتمد أو لديهم آيبان غير صالح (${sampleNames}). تم إيقاف تصدير WPS للامتثال لحماية الأجور.`
      );
      return;
    }

    // 5. Accurate timestamps & SIF generation
    const now = new Date();
    const fileCreationDate = now.toISOString().split("T")[0];
    const hours = String(now.getHours()).padStart(2, "0");
    const minutes = String(now.getMinutes()).padStart(2, "0");
    const fileCreationTime = `${hours}${minutes}`;

    const wpsRecords = selectedRunDetails.map((d) => ({
      employeeId: d.employeeNo,
      employeeName: d.employeeName,
      iban: (d.iban || "").trim().toUpperCase(),
      basicSalary: d.basicSalary,
      housingAllowance: d.housingAllowance,
      otherEarnings: (d.transportAllowance || 0) + (d.overtimeAmount || 0),
      deductions: d.totalDeductions,
      netSalary: d.netSalary,
    }));

    generateWPSSIFFile({
      establishmentId,
      employerBankCode,
      fileCreationDate,
      fileCreationTime,
      salaryYearMonth: `${selectedRun.periodYear}${String(selectedRun.periodMonth).padStart(2, "0")}`,
      records: wpsRecords,
    });

    toast.success(
      "تم تصدير ملف حماية الأجور (WPS SIF) المعتمد بنجاح. حالة الملف: تم التوليد وبانتظار الإرسال والاعتماد البنكي (awaiting_submission)."
    );
  };

  const loanPolicyCompliant = !loanPolicyEvaluation || loanPolicyEvaluation.isEligible;
  const loanReady =
    employees.some((e) => e.id === loanEmpId) &&
    validMoney(Number(loanAmount)) &&
    Math.round(Number(loanAmount) * 100) >= installmentsCount &&
    !!loanReason.trim() &&
    loanPolicyCompliant;
  const separationReady = employees.some(e => e.id === sepEmpId) && !!sepType && !!sepLastWorkingDay && !!sepReason.trim();
  const handleCreateLoan = async () => {
    const targetEmployeeId = isSelfOnlyLoanRequester ? currentUser?.id || "" : loanEmpId;
    if (!targetEmployeeId) {
      toast.error("يرجى تحديد الموظف صاحب الطلب");
      return;
    }
    if (loanPolicyEvaluation && !loanPolicyEvaluation.isEligible) {
      toast.error(loanPolicyEvaluation.blockers[0] || "طلب السلفة مخالف لضوابط لائحة السلف المهيّأة");
      return;
    }
    if ((!isSelfOnlyLoanRequester && !loanReady) || isCreatingLoan) return;
    if (!loanReason) {
      toast.error("يرجى كتابة سبب طلب السلفة");
      return;
    }
    const guarantorEmp = loanGuarantorEmpId
      ? employees.find((e) => e.id === loanGuarantorEmpId)
      : null;
    const policyTag = selectedLoanPolicy
      ? `[${selectedLoanPolicy.code} - ${selectedLoanPolicy.nameAr}]`
      : "";
    const guarantorTag = guarantorEmp
      ? ` | الكفيل: ${guarantorEmp.firstNameAr} ${guarantorEmp.lastNameAr} (${guarantorEmp.employeeNo})`
      : "";
    const enrichedReason = [policyTag, loanReason.trim()].filter(Boolean).join(" ") + guarantorTag;

    setIsCreatingLoan(true);
    try {
      await submitLoan({
        loanType: loanPolicyEvaluation?.backendLoanType || "personal_advance",
        amount: Number(loanAmount),
        installments: installmentsCount,
        reason: enrichedReason,
        employeeId: targetEmployeeId,
      });
      setIsLoanModalOpen(false);
      setLoanReason("");
      setLoanGuarantorEmpId("");
    } catch {
      // toast shown by mutation
    } finally {
      setIsCreatingLoan(false);
    }
  };

  const handleInitiateSeparation = async () => {
    if (!separationReady || isInitiatingSep) return;
    if (!sepReason) {
      toast.error("يرجى كتابة سبب ومبرر إنهاء الخدمة");
      return;
    }
    setIsInitiatingSep(true);
    try {
      await initiateSeparation({
        employeeId: sepEmpId,
        separationType: sepType,
        lastWorkingDay: sepLastWorkingDay,
        reason: sepReason,
        noticeServed: sepNoticeServed,
      });
      setIsSeparationModalOpen(false);
      setSepReason("");
    } catch {
      // toast shown by mutation
    } finally {
      setIsInitiatingSep(false);
    }
  };

  const handleSettleLoanEarly = async (loanId: string) => {
    try {
      await settleEarly({ loanId, notes: "سداد مبكر معتمد من لوحة التحكم" });
    } catch {
      // toast shown by mutation
    }
  };

  const handleFinalizeOffboarding = async (separationId: string) => {
    try {
      await finalizeOffboarding({ separationId });
      setSelectedSeparationForDetail(null);
    } catch {
      // toast shown by mutation
    }
  };

  const handleSaveSettlement = async () => {
    if (!settlementEmpId || !terminationDate) {
      toast.error("يرجى اختيار الموظف وتحديد تاريخ نهاية الخدمة");
      return;
    }
    if (!settlementPreview) {
      toast.error("يرجى الانتظار حتى اكتمال احتساب المعاينة من المحرك المالي");
      return;
    }
    setIsSavingSettlement(true);
    try {
      const ok = await createSettlement({
        employeeId: settlementEmpId,
        terminationDate,
        separationType,
        noticePeriodServed: true,
        assetClearanceComplete: isSettlementAssetClearanceComplete,
        notes: `مخالصة نهاية خدمة - سبب الإنهاء: ${separationType}`,
      });
      if (ok) {
        setIsSettlementModalOpen(false);
        setSettlementPreview(null);
      }
    } finally {
      setIsSavingSettlement(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      {/* Executive Page Header */}
      <div className="classera-page-header">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary shadow-xs">
              <IconSymbol name="account_balance_wallet" source="material" filled size={24} className="text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-black text-foreground">
                  {section === "payroll"
                    ? "مسيرات الرواتب"
                    : "إدارة السلف ومكافأة نهاية الخدمة والمخالصات"}
                </h1>

              </div>
              <p className="text-xs text-muted-foreground font-medium mt-0.5">
                {section === "payroll"
                  ? "احتساب الرواتب وفق دولة المنشأة وسياسة الاشتراك والضريبة، مع مراجعة النتيجة قبل إنشاء المسير"
                  : "إدارة السلف الشهرية، وجدولة الأقساط، ومخالصات نهاية الخدمة (EOSB) المتوافقة مع قوى ونظام العمل"}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {section === "payroll" && canManagePayroll && countryPack && <Button variant="outline" size="sm" disabled={!isLive} onClick={() => setCountryPolicyOpen(true)}>سياسة رواتب الدولة</Button>}
          {section === "payroll" && canManagePayroll && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate({ to: "/setup?tab=payroll_statutory" as any })}
              className="rounded-full font-bold text-xs gap-1.5 border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 h-10 px-4 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" />
              تهيئة مجموعات الرواتب والحزم النظامية
            </Button>
          )}
          {section === "payroll" && canManagePayroll && (
            <>
              <Button
                onClick={openQuickCompanyRunStudio}
                data-testid="payroll-quick-run-btn"
                size="sm"
                variant="outline"
                className="rounded-full font-bold text-xs gap-1.5 border-emerald-400/60 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 h-10 px-4 shadow-xs cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-emerald-600" />
                مسير سريع لكامل المنشأة ({employees.filter((e) => e.status === "active").length})
              </Button>
              <Button
                onClick={() => {
                  setRunGroupId("all");
                  setRunWizardStep(1);
                  setRunPreview(null);
                  setIsRunModalOpen(true);
                }}
                size="sm"
                className="classera-btn-primary rounded-full font-bold text-xs gap-1.5 shadow-xs h-10 px-5 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                تشغيل مسير رواتب جديد
              </Button>
            </>
          )}
          {section === "loans" && canManageSettlements && (
            <Button
              onClick={() => { setSepEmpId(""); setSepType(""); setSepLastWorkingDay(""); setSepReason(""); setIsSeparationModalOpen(true); }}
              variant="outline"
              size="sm"
              className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-10 px-4 shadow-xs cursor-pointer"
            >
              <UserX className="h-4 w-4 text-primary" />
              إجراء إنهاء خدمة / استقالة
            </Button>
          )}
          {section === "loans" && canManageSettlements && (
            <Button
              onClick={() => setIsSettlementModalOpen(true)}
              variant="outline"
              size="sm"
              className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-10 px-4 shadow-xs cursor-pointer"
            >
              <FileCheck className="h-4 w-4 text-primary" />
              احتساب مخالصة نهاية الخدمة
            </Button>
          )}
          {section === "loans" && canManageRegulations && (
            <Button
              type="button"
              onClick={() =>
                navigate({
                  to: "/regulations-setup" as never,
                  search: { screen: "loans_setup" } as never,
                })
              }
              variant="outline"
              size="sm"
              data-testid="loans-jump-to-policy-setup"
              className="rounded-full font-bold text-xs gap-1.5 border-primary/30 text-primary hover:bg-primary/5 h-10 px-4 shadow-xs cursor-pointer"
            >
              <SlidersHorizontal className="h-4 w-4" />
              تهيئة لائحة السلف
            </Button>
          )}
          {section === "loans" && canRequestLoan && (
            <Button
              onClick={() => {
                const defaultPolicy = configuredLoanPolicies[0] ?? null;
                setLoanEmpId(isSelfOnlyLoanRequester ? currentUser?.id || "" : "");
                setSelectedLoanPolicyId(defaultPolicy?.id || "");
                setLoanGuarantorEmpId("");
                setLoanReason("");
                setLoanAmount("");
                setInstallmentsCount(
                  defaultPolicy ? Math.min(3, defaultPolicy.maxInstallments) : 3,
                );
                setIsLoanModalOpen(true);
              }}
              variant="secondary"
              size="sm"
              className="rounded-full font-bold text-xs gap-1.5 bg-secondary text-secondary-foreground hover:bg-secondary/80 h-10 px-4 shadow-xs cursor-pointer"
            >
              <DollarSign className="h-4 w-4 text-primary" />
              طلب سلفة مالية جديدة
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="classera-tabs-strip">
          {section === "payroll" ? (
            <>
              <TabsTrigger value="runs" className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-3.5">
                مسيرات الرواتب الشهرية ({payrollRuns.length})
              </TabsTrigger>
              <TabsTrigger value="salaryFiles" className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-3.5">
                ملفات الرواتب
              </TabsTrigger>
              <TabsTrigger value="payments" className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-3.5">
                دفع الرواتب
              </TabsTrigger>
              <TabsTrigger value="bank" className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-3.5">
                التحويل البنكي
              </TabsTrigger>
            </>
          ) : (
            <>
              <TabsTrigger value="loans" className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-3.5">
                سجل السلف والأقساط ({visibleLoans.length})
              </TabsTrigger>
              <TabsTrigger value="separations" className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-3.5">
                حالات إنهاء الخدمة وإخلاء الطرف ({separations.length})
              </TabsTrigger>
              <TabsTrigger value="settlements" className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-3.5">
                مخالصات نهاية الخدمة ({settlements.length})
              </TabsTrigger>
            </>
          )}
        </TabsList>

        {/* Tab 1: Payroll Runs */}
        <TabsContent value="runs" className="space-y-4 pt-4">
          <PayrollRegulationsLiveCard
            employees={employees}
            basicDataSetupState={basicDataSetupState}
            payrollDateIso={
              selectedRun
                ? `${selectedRun.periodYear}-${String(selectedRun.periodMonth).padStart(2, "0")}-28`
                : new Date().toISOString().slice(0, 10)
            }
            currency={company?.currency || "SAR"}
          />
          {selectedRun ? (
            <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-base font-black text-foreground">
                      مسير رواتب {selectedRun.periodMonth} / {selectedRun.periodYear} (
                      {selectedRun.payrollGroupName})
                    </h2>
                    <Badge
                      variant="outline"
                      className={`text-xs rounded-full px-3 py-0.5 font-bold ${
                        selectedRun.status === "paid"
                          ? "bg-purple-500/10 text-purple-700 border-purple-200"
                          : selectedRun.status === "locked" || selectedRun.status === "confirmed_locked"
                            ? "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                            : selectedRun.status === "approved"
                              ? "bg-blue-500/10 text-blue-700 border-blue-200"
                              : selectedRun.status === "calculated"
                                ? "bg-cyan-500/10 text-cyan-700 border-cyan-200"
                                : "bg-amber-500/10 text-amber-700 border-amber-200"
                      }`}
                    >
                      {selectedRun.status === "paid"
                        ? "تم الصرف بنجاح"
                        : selectedRun.status === "locked" || selectedRun.status === "confirmed_locked"
                          ? "مغلق ومؤكد"
                          : selectedRun.status === "approved"
                            ? "معتمد وجاهز للصرف"
                            : selectedRun.status === "calculated"
                              ? "تم الاحتساب بنجاح"
                              : selectedRun.status === "under_review" || selectedRun.status === "ready_for_review"
                                ? "جاهز للمراجعة"
                                : "مسودة عمل"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground font-medium mt-1">
                    طريقة الاحتساب: {selectedRun.calculationBasis === "calendar_days" ? "أيام الشهر الفعلية" : selectedRun.calculationBasis === "working_days" ? "أيام العمل" : selectedRun.calculationBasis === "fixed_30_days" ? "ثابت 30 يوم" : "غير محدد"} • التغطية: {selectedRun.totalEmployees} موظف مسجل
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {payrollRuns.length > 1 && (
                    <select
                      aria-label="اختيار مسير الرواتب"
                      value={selectedRun.id}
                      onChange={(event) => setSelectedRunId(event.target.value)}
                      className="h-9 rounded-full border border-border/80 bg-background px-3 text-xs font-bold"
                    >
                      {payrollRuns.map((run) => (
                        <option key={run.id} value={run.id}>
                          {run.periodMonth}/{run.periodYear} — {run.payrollGroupName}
                        </option>
                      ))}
                    </select>
                  )}
                  <Button
                    onClick={handleExportWPS}
                    variant="outline"
                    size="sm"
                    className="rounded-full text-xs font-bold gap-1.5 text-primary border-primary/30 hover:bg-secondary h-9 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    تحميل ملف حماية الأجور (SIF)
                  </Button>
                  {canManagePayroll && (selectedRun.countryCode || companyCountry || "SA") === "SA" && (
                    <Button
                      type="button"
                      onClick={() => setIsBankWpsModalOpen(true)}
                      variant="outline"
                      size="sm"
                      data-testid="open-saudi-bank-wps-btn"
                      className="rounded-full text-xs font-bold gap-1.5 border-emerald-500/35 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 h-9 cursor-pointer"
                    >
                      <Landmark className="h-3.5 w-3.5" />
                      بنوك السعودية (7 WPS)
                    </Button>
                  )}
                  {canApprovePayroll && ["locked", "confirmed_locked"].includes(selectedRun.status) && (
                    <Button
                      onClick={() => {
                        setReopenReason("");
                        setIsReopenModalOpen(true);
                      }}
                      variant="outline"
                      size="sm"
                      className="rounded-full text-xs font-bold gap-1.5 border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 h-9 px-3 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      إعادة فتح المسير
                    </Button>
                  )}
                </div>
              </div>

              {/* Payroll-Hold & Excel Adjustments Executive Banner */}
              <PayrollHoldSummaryBanner
                periodMonth={activePayrollPeriodMonth}
                heldEmployees={payrollHoldReport.heldEmployees}
                totalExcelEarnings={payrollHoldReport.totalExcelEarnings}
                totalExcelDeductions={payrollHoldReport.totalExcelDeductions}
                adjustmentSummaries={payrollHoldReport.adjustmentSummaries}
              />

              {/* Live Attendance & Leaves Cross-Module Sync Banner */}
              <PayrollAttendanceLeaveBridgeBanner
                periodMonth={activePayrollPeriodMonth}
                totalRecords={attendanceLeaveSyncReport.totalRecords}
                absentDays={attendanceLeaveSyncReport.totalAbsentDays}
                lateMinutes={attendanceLeaveSyncReport.totalLateMinutes}
                approvedOvertimeHours={attendanceLeaveSyncReport.totalApprovedOvertimeHours}
                unpaidLeaveDays={attendanceLeaveSyncReport.totalUnpaidLeaveDays}
                estimatedUnpaidLeaveDeduction={attendanceLeaveSyncReport.totalEstimatedUnpaidLeaveDeduction}
                anomaliesCount={attendanceLeaveSyncReport.anomalies.length}
              />

              {/* Centralized Setup Notice (Unified in /setup) */}
              <CentralizedSetupRedirectBanner moduleId="payroll" compact />

              {/* 5-Stage Guided Payroll Lifecycle Pipeline */}
              <PayrollLifecycleStepper
                status={selectedRun.status}
                blockingExceptionsCount={blockingExceptions.length}
                article93BlockersCount={article93Blockers.length}
                warningExceptionsCount={warningExceptions.length}
                canApprovePayroll={canApprovePayroll}
                canManagePayroll={canManagePayroll}
                isApproving={isApprovingRun}
                isLocking={isLockingRun}
                onApprove={handleApproveSelectedRun}
                onLock={handleLockSelectedRun}
                onGoToPayments={() => setActiveTab("payments")}
                onOpenBankWps={() => setIsBankWpsModalOpen(true)}
                onGoToBankTransfer={() => setActiveTab("bank")}
              />

              {/* Exceptions Alert Banner */}
              {blockingExceptions.length > 0 && (
                <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3.5 flex items-start gap-2.5 text-xs text-destructive">
                  <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">استثناءات مانعة للاعتماد (Blocking Exceptions - {blockingExceptions.length}):</span>
                    <ul className="list-disc list-inside mt-1 space-y-0.5 font-medium">
                      {blockingExceptions.map((ex) => (
                        <li key={ex.id}>
                          <span className="font-bold">{ex.titleAr}:</span> {ex.messageAr}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
              {warningExceptions.length > 0 && blockingExceptions.length === 0 && (
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">تنبيهات احتساب المسير ({warningExceptions.length}):</span>
                    <span className="mr-1">{warningExceptions[0]?.messageAr}</span>
                  </div>
                </div>
              )}

              {/* Saudi Labor Law Article 93 Pre-Approval Compliance Check */}
              {article93Blockers.length > 0 && (
                <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-3.5 flex items-start gap-2.5 text-xs text-destructive">
                  <ShieldCheck className="h-5 w-5 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="font-black block">
                      فحص الامتثال قبل الاعتماد — مخالفة المادة 93 (تجاوز سقف الاستقطاع 50%) ({article93Blockers.length})
                    </span>
                    <ul className="list-disc list-inside space-y-0.5 font-medium">
                      {article93Blockers.slice(0, 5).map(({ detail, check }) => (
                        <li key={detail.id}>
                          <span className="font-bold">{detail.employeeName} ({detail.employeeNo}):</span> {check.messageAr}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Collapsible Monthly Payroll Variance Summary Card (2+ runs) */}
              {payrollRuns.length >= 2 && previousRun && payrollVariance && (
                <div className="rounded-2xl border border-border/80 bg-muted/20 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setIsVarianceExpanded((prev) => !prev)}
                    className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-right hover:bg-muted/40 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <TrendingUp className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="text-xs font-black text-foreground block">
                          تحليل التباين الشهري مقارنة بالمسير السابق (Payroll Variance)
                        </span>
                        <span className="text-[11px] text-muted-foreground font-medium">
                          مقارنة مسير {selectedRun.periodMonth}/{selectedRun.periodYear} بمسير {previousRun.periodMonth}/{previousRun.periodYear}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge
                        variant="outline"
                        className={`rounded-full font-mono font-bold px-2.5 py-0.5 ${
                          payrollVariance.totalNetDelta > 0
                            ? "border-emerald-300 bg-emerald-500/10 text-emerald-700"
                            : payrollVariance.totalNetDelta < 0
                              ? "border-rose-300 bg-rose-500/10 text-rose-700"
                              : "border-border bg-muted text-muted-foreground"
                        }`}
                      >
                        صافي الفارق: {payrollVariance.totalNetDelta >= 0 ? "+" : ""}
                        {money(payrollVariance.totalNetDelta)}
                        {payrollVariance.totalNetDeltaPercent !== null
                          ? ` (${payrollVariance.totalNetDeltaPercent >= 0 ? "+" : ""}${payrollVariance.totalNetDeltaPercent}%)`
                          : ""}
                      </Badge>
                      <Badge variant="outline" className="rounded-full font-mono font-bold px-2.5 py-0.5">
                        تغير العدد: {payrollVariance.headcountDelta >= 0 ? "+" : ""}
                        {payrollVariance.headcountDelta} موظف
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`rounded-full font-bold px-2.5 py-0.5 ${
                          payrollVariance.flaggedEmployees.length > 0
                            ? "border-amber-300 bg-amber-500/10 text-amber-700"
                            : "border-emerald-300 bg-emerald-500/10 text-emerald-700"
                        }`}
                      >
                        تذبذب ≥ 10%: {payrollVariance.flaggedEmployees.length} موظف
                      </Badge>
                      <span className="text-muted-foreground mr-1">
                        {isVarianceExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </span>
                    </div>
                  </button>

                  {isVarianceExpanded && (
                    <div className="border-t border-border/60 p-4 space-y-3 bg-card/70">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div className="p-3 rounded-xl border border-border/60 bg-background">
                          <span className="text-muted-foreground block">صافي المسير الحالي</span>
                          <span className="font-mono font-black text-sm text-foreground mt-0.5 block">
                            {money(payrollVariance.currentTotalNet)}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl border border-border/60 bg-background">
                          <span className="text-muted-foreground block">صافي المسير السابق</span>
                          <span className="font-mono font-black text-sm text-foreground mt-0.5 block">
                            {money(payrollVariance.previousTotalNet)}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl border border-border/60 bg-background">
                          <span className="text-muted-foreground block">عدد الموظفين (الحالي / السابق)</span>
                          <span className="font-mono font-black text-sm text-foreground mt-0.5 block">
                            {payrollVariance.currentHeadcount} / {payrollVariance.previousHeadcount}
                          </span>
                        </div>
                      </div>

                      {payrollVariance.flaggedEmployees.length > 0 ? (
                        <div className="overflow-x-auto rounded-xl border border-border/60">
                          <table className="w-full text-xs text-right">
                            <thead className="bg-muted/50 text-muted-foreground font-bold border-b border-border/60">
                              <tr>
                                <th className="py-2 px-3">الموظف</th>
                                <th className="py-2 px-3 font-mono">الصافي السابق</th>
                                <th className="py-2 px-3 font-mono">الصافي الحالي</th>
                                <th className="py-2 px-3 font-mono">الفارق</th>
                                <th className="py-2 px-3 font-mono">نسبة التغير</th>
                                <th className="py-2 px-3 text-center">التصنيف</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/50">
                              {payrollVariance.flaggedEmployees.map((emp) => (
                                <tr key={emp.employeeId} className="hover:bg-muted/20">
                                  <td className="py-2 px-3 font-bold text-foreground">
                                    {emp.employeeName}
                                    {emp.employeeNo ? (
                                      <span className="text-[10px] text-muted-foreground font-mono mr-1">
                                        ({emp.employeeNo})
                                      </span>
                                    ) : null}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-muted-foreground">
                                    {money(emp.previousNet)}
                                  </td>
                                  <td className="py-2 px-3 font-mono font-bold text-foreground">
                                    {money(emp.currentNet)}
                                  </td>
                                  <td
                                    className={`py-2 px-3 font-mono font-bold ${
                                      emp.deltaAmount >= 0 ? "text-emerald-600" : "text-rose-600"
                                    }`}
                                  >
                                    {emp.deltaAmount >= 0 ? "+" : ""}
                                    {money(emp.deltaAmount)}
                                  </td>
                                  <td className="py-2 px-3 font-mono font-bold">
                                    {emp.deltaPercent >= 0 ? "+" : ""}
                                    {emp.deltaPercent}%
                                  </td>
                                  <td className="py-2 px-3 text-center">
                                    <Badge variant="outline" className="text-[10px] rounded-full">
                                      {emp.changeType === "new_hire"
                                        ? "انضمام جديد"
                                        : emp.changeType === "exited"
                                          ? "خروج / انتهاء"
                                          : emp.changeType === "increase"
                                            ? "زيادة ≥ 10%"
                                            : "انخفاض ≥ 10%"}
                                    </Badge>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground text-center py-2">
                          لا توجد تغيّرات فردية في صافي الرواتب بنسبة 10% فأكثر بين المسيرين.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-2xl border border-dashed border-primary/30 bg-primary/5 p-4 text-sm">
                <p className="font-bold text-foreground">اكتمل تجهيز شاشة المسير وإجراءاته.</p>
                <p className="mt-1 text-xs text-muted-foreground">تفاصيل الموظفين والرواتب والقسائم والتوزيع الإداري متاحة في قسم التقارير.</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <a href="/reports?tab=payroll" className="inline-flex items-center rounded-lg border border-border px-3 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">فتح تقارير الرواتب</a>
                  {canManagePayroll && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setActiveTab("payments")}
                      className="h-8 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      شاشة دفع الرواتب
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-border/80 bg-card/60 p-12 text-center shadow-xs flex flex-col items-center justify-center gap-4 my-4">
              <div className="h-16 w-16 rounded-3xl bg-primary/10 border border-primary/20 flex items-center justify-center shadow-xs">
                <FileSpreadsheet className="h-8 w-8 text-primary" />
              </div>
              <div className="max-w-md space-y-1.5">
                <h3 className="text-base font-black text-foreground">
                  لم يتم تشغيل أي مسير رواتب بعد
                </h3>
                <p className="text-xs text-muted-foreground font-medium leading-relaxed">
                  اختر الفترة والموظفين، ثم راجع الاستحقاقات والخصومات وسياسة دولة المنشأة قبل إنشاء المسير.
                </p>
              </div>
              {canManagePayroll && (
                <Button
                  onClick={() => {
                    setRunGroupId(payrollGroups[0]?.id || "all");
                    setRunWizardStep(1);
                    setRunPreview(null);
                    setIsRunModalOpen(true);
                  }}
                  className="classera-btn-primary rounded-full font-bold text-xs h-11 px-8 gap-2 shadow-sm cursor-pointer mt-2"
                >
                  <Plus className="h-4 w-4" />
                  تشغيل مسير رواتب جديد الآن
                </Button>
              )}
            </div>
          )}
        </TabsContent>

        {/* Tab: Real salary files per employee */}
        <TabsContent value="salaryFiles" className="space-y-4 pt-4">
          <SalaryFilesPanel
            initialRunId={selectedRun?.id}
            activeRunLabel={activeRunLabel}
            activeRunStatus={selectedRun?.status}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onOpenBankWps={() => setIsBankWpsModalOpen(true)}
          />
        </TabsContent>

        <TabsContent value="bank" className="space-y-4 pt-4">
          <BankTransferPanel
            initialRunId={selectedRun?.id}
            activeRunLabel={activeRunLabel}
            activeRunStatus={selectedRun?.status}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onOpenBankWps={() => setIsBankWpsModalOpen(true)}
          />
        </TabsContent>

        {/* Tab: Monthly salary disbursement */}
        <TabsContent value="payments" className="space-y-4 pt-4">
          <PayrollPaymentsPanel
            initialRunId={selectedRun?.id}
            activeRunLabel={activeRunLabel}
            activeRunStatus={selectedRun?.status}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onOpenBankWps={() => setIsBankWpsModalOpen(true)}
          />
        </TabsContent>


        {/* Tab 2: Organized Loans & Installments Register + Treasury Sub-view */}
        <TabsContent value="loans" className="space-y-4 pt-4">
          {/* Sub-view Switcher: Register vs Treasury Disbursement */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center rounded-2xl border border-border/80 bg-muted/35 p-1 gap-1">
              <button
                type="button"
                onClick={() => setLoansSubView("register")}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  loansSubView === "register"
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                سجل السلف والأقساط ({visibleLoans.length})
              </button>
              <button
                type="button"
                onClick={() => setLoansSubView("treasury")}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  loansSubView === "treasury"
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                صرف السلف من الخزينة والبنك
              </button>
            </div>

            {activeLoanApprovalStages.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] bg-muted/25 border border-border/70 rounded-full px-3 py-1">
                <GitBranch className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="font-bold text-muted-foreground">مسار الاعتماد:</span>
                {activeLoanApprovalStages.map((stg, idx) => (
                  <React.Fragment key={stg.id}>
                    <span className="font-bold text-foreground">
                      {idx + 1}. {stg.nameAr}
                    </span>
                    {idx < activeLoanApprovalStages.length - 1 && (
                      <ArrowLeft className="h-3 w-3 text-muted-foreground" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          {loansSubView === "treasury" ? (
            <LoansTreasuryPanel />
          ) : (
            <div data-testid="loans-organized-register" className="space-y-4">
              {/* Compact 4-Card KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-border/80 bg-card p-3.5">
                  <div className="text-[11px] font-bold text-muted-foreground">إجمالي السلف المسجلة</div>
                  <div className="text-lg font-black font-mono text-foreground mt-1">
                    {visibleLoans.length}
                  </div>
                </div>
                <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3.5">
                  <div className="text-[11px] font-bold text-primary">سلف سارية / قيد الاسترداد</div>
                  <div className="text-lg font-black font-mono text-primary mt-1">
                    {visibleLoans.filter((l) => l.status === "active").length}
                  </div>
                </div>
                <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-3.5">
                  <div className="text-[11px] font-bold text-amber-800">إجمالي الأقساط الشهرية</div>
                  <div className="text-lg font-black font-mono text-amber-800 mt-1">
                    {money(
                      visibleLoans
                        .filter((l) => l.status === "active")
                        .reduce((acc, l) => acc + (Number(l.monthlyInstallment) || 0), 0),
                    )}
                  </div>
                </div>
                <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-3.5">
                  <div className="text-[11px] font-bold text-rose-700">إجمالي الرصيد المتبقي</div>
                  <div className="text-lg font-black font-mono text-rose-700 mt-1">
                    {money(
                      visibleLoans
                        .filter((l) => !["closed", "completed", "cancelled", "rejected"].includes(String(l.status || "").toLowerCase()))
                        .reduce((acc, l) => acc + (Number(l.remainingBalance) || 0), 0),
                    )}
                  </div>
                </div>
              </div>

              <BranchLoanBudgetsStrip
                branchLoanBudgets={basicDataSetupState.branchLoanBudgets ?? []}
                loanApprovalStages={basicDataSetupState.loanApprovalStages ?? []}
                loans={visibleLoans}
                employees={employees}
                currency={company?.currency || "SAR"}
              />

              {/* Search, Filter & Cleanup Toolbar */}
              <div className="rounded-2xl border border-border/80 bg-card p-3 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={loanSearch}
                      onChange={(e) => setLoanSearch(e.target.value)}
                      placeholder="بحث باسم الموظف أو نوع السلفة..."
                      className="rounded-full border border-border bg-background ps-8 pe-3 py-1.5 text-xs w-60"
                    />
                  </div>
                  <select
                    value={loanStatusFilter}
                    onChange={(e) => setLoanStatusFilter(e.target.value)}
                    className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-bold"
                  >
                    <option value="all">جميع الحالات</option>
                    <option value="active">سارية (قيد الاسترداد)</option>
                    <option value="pending_approval">قيد الاعتماد</option>
                    <option value="approved">معتمدة (بانتظار الصرف)</option>
                    <option value="closed">مسددة بالكامل</option>
                  </select>
                </div>

                {canManageSettlements && (
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedLoanIds.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={isDeletingLoan}
                        onClick={() => setPendingDeleteLoanIds(selectedLoanIds)}
                        data-testid="loans-bulk-delete-btn"
                        className="rounded-full text-xs font-bold h-8 px-3.5 gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        حذف المحدد ({selectedLoanIds.length})
                      </Button>
                    )}
                    {visibleLoans.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isDeletingLoan}
                        onClick={() => {
                          const testCandidates = visibleLoans.filter(
                            (l) =>
                              l.paidInstallments === 0 ||
                              l.id.startsWith("loan-") ||
                              ["draft", "submitted", "pending_approval", "rejected", "cancelled"].includes(
                                String(l.status || ""),
                              ),
                          );
                          const targets =
                            testCandidates.length > 0
                              ? testCandidates.map((l) => l.id)
                              : visibleLoans.map((l) => l.id);
                          setPendingDeleteLoanIds(targets);
                        }}
                        data-testid="loans-delete-demo-btn"
                        className="rounded-full text-xs font-bold h-8 px-3.5 gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/5 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        حذف السلف التجريبية
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {/* Clean Structured RTL Loans Table */}
              <div className="rounded-2xl border border-border/80 bg-card overflow-hidden shadow-2xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="classera-table-head">
                        {canManageSettlements && (
                          <th className="py-3 px-3 w-10 text-center">
                            <input
                              type="checkbox"
                              aria-label="تحديد جميع السلف"
                              checked={
                                filteredLoans.length > 0 &&
                                filteredLoans.every((l) => selectedLoanIds.includes(l.id))
                              }
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedLoanIds(filteredLoans.map((l) => l.id));
                                } else {
                                  setSelectedLoanIds([]);
                                }
                              }}
                              className="h-3.5 w-3.5 rounded accent-primary cursor-pointer"
                            />
                          </th>
                        )}
                        <th className="py-3 px-4 text-start">الموظف والسبب</th>
                        <th className="py-3 px-3 text-start">النوع</th>
                        <th className="py-3 px-3 text-start">مبلغ السلفة</th>
                        <th className="py-3 px-3 text-start">القسط الشهري</th>
                        <th className="py-3 px-3 text-start">تقدم السداد</th>
                        <th className="py-3 px-3 text-start">المتبقي</th>
                        <th className="py-3 px-3 text-start">الحالة</th>
                        <th className="py-3 px-4 text-end">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {filteredLoans.length === 0 ? (
                        <tr>
                          <td
                            colSpan={canManageSettlements ? 9 : 8}
                            className="py-12 text-center text-muted-foreground"
                          >
                            <DollarSign className="h-7 w-7 mx-auto mb-2 opacity-30" />
                            <div className="font-bold text-foreground">لا توجد سلف مسجلة حالياً</div>
                            <div className="text-[11px] mt-0.5">
                              يمكنك إضافة سلفة جديدة من زر «طلب سلفة مالية جديدة» وفق لوائح تهيئة السلف.
                            </div>
                          </td>
                        </tr>
                      ) : (
                        filteredLoans.map((l) => {
                          const totalInst = Math.max(1, Number(l.totalInstallments) || 1);
                          const paidInst = Math.max(0, Number(l.paidInstallments) || 0);
                          const progressPercent = Math.min(100, Math.round((paidInst / totalInst) * 100));
                          const statusMeta = LOAN_STATUS_LABELS[l.status] ?? {
                            label: l.status === "active" ? "سارية" : l.status,
                            color: "bg-muted text-muted-foreground",
                          };
                          const isChecked = selectedLoanIds.includes(l.id);
                          return (
                            <tr
                              key={l.id}
                              className={`classera-table-row ${isChecked ? "bg-primary/5" : ""}`}
                            >
                              {canManageSettlements && (
                                <td className="py-3 px-3 text-center">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={(e) => {
                                      setSelectedLoanIds((prev) =>
                                        e.target.checked
                                          ? [...prev, l.id]
                                          : prev.filter((id) => id !== l.id),
                                      );
                                    }}
                                    className="h-3.5 w-3.5 rounded accent-primary cursor-pointer"
                                  />
                                </td>
                              )}
                              <td className="py-3 px-4">
                                <div className="font-bold text-foreground">{l.employeeName}</div>
                                <div className="text-[10px] text-muted-foreground truncate max-w-[220px]">
                                  {l.reason || "سلفة مستقطعة من الراتب"}
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <Badge variant="outline" className="rounded-full text-[10px] font-bold">
                                  {LOAN_TYPE_LABELS[l.loanType || ""] || l.loanType || "سلفة شخصية"}
                                </Badge>
                              </td>
                              <td className="py-3 px-3 font-mono font-bold text-foreground">
                                {money(l.principalAmount)}
                              </td>
                              <td className="py-3 px-3 font-mono font-semibold">
                                {money(l.monthlyInstallment)}
                              </td>
                              <td className="py-3 px-3">
                                <div className="min-w-[115px] space-y-1">
                                  <div className="flex items-center justify-between text-[10px] font-mono">
                                    <span className="font-bold text-emerald-700">
                                      {paidInst} / {totalInst}
                                    </span>
                                    <span className="text-muted-foreground">{progressPercent}%</span>
                                  </div>
                                  <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                    <div
                                      className="h-full bg-emerald-600 rounded-full"
                                      style={{ width: `${progressPercent}%` }}
                                    />
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3 font-mono font-black text-rose-700">
                                {money(l.remainingBalance)}
                              </td>
                              <td className="py-3 px-3">
                                <span
                                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold ${statusMeta.color}`}
                                >
                                  {statusMeta.label}
                                </span>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center justify-end gap-1">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setSelectedLoanForSchedule(l.id)}
                                    className="h-7 px-2 rounded-lg text-[11px] font-bold gap-1 cursor-pointer"
                                    title="عرض جدول الأقساط"
                                  >
                                    <ListOrdered className="h-3.5 w-3.5 text-primary" />
                                    الأقساط
                                  </Button>
                                  {l.status === "active" && canManageSettlements && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => handleSettleLoanEarly(l.id)}
                                      disabled={isSettlingEarly}
                                      className="h-7 px-2 rounded-lg text-[11px] font-bold text-amber-800 hover:bg-amber-500/10 gap-1 cursor-pointer"
                                      title="سداد مبكر وإغلاق السلفة"
                                    >
                                      <Coins className="h-3.5 w-3.5 text-amber-600" />
                                      سداد مبكر
                                    </Button>
                                  )}
                                  {canManageSettlements && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setPendingDeleteLoanIds([l.id])}
                                      disabled={isDeletingLoan}
                                      data-testid={`loan-delete-btn-${l.id}`}
                                      className="h-7 w-7 p-0 rounded-lg text-destructive hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                                      title="حذف السلفة"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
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

          {/* Delete Loan(s) Confirmation Dialog */}
          <Dialog
            open={Boolean(pendingDeleteLoanIds && pendingDeleteLoanIds.length > 0)}
            onOpenChange={(open) => {
              if (!open) setPendingDeleteLoanIds(null);
            }}
          >
            <DialogContent dir="rtl" className="max-w-md rounded-3xl p-6">
              <DialogHeader>
                <DialogTitle className="text-base font-black text-destructive flex items-center gap-2">
                  <Trash2 className="h-5 w-5" />
                  تأكيد حذف السلف
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {pendingDeleteLoanIds && pendingDeleteLoanIds.length > 1
                    ? `سيتم حذف عدد (${pendingDeleteLoanIds.length}) سلف تجريبية/محددة مع جدول أقساطها نهائياً. هل تريد المتابعة؟`
                    : "سيتم حذف هذه السلفة وجدول أقساطها نهائياً من السجل. هل تريد المتابعة؟"}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPendingDeleteLoanIds(null)}
                  disabled={isDeletingLoan}
                  className="rounded-full text-xs font-bold px-4"
                >
                  إلغاء
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => void handleConfirmDeleteLoans()}
                  disabled={isDeletingLoan}
                  className="rounded-full text-xs font-bold px-5 cursor-pointer"
                >
                  {isDeletingLoan ? "جاري الحذف..." : "تأكيد الحذف"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </TabsContent>

        {/* Tab: Employee Separation Cases & Clearance Checklist */}
        <TabsContent value="separations" className="space-y-4 pt-4">
          <div className="flex flex-col lg:flex-row gap-6">
            {/* List of Separations */}
            <div className="w-full lg:w-1/2 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-border/60">
                <h3 className="text-sm font-black text-foreground">حالات إنهاء الخدمة والاستقالة ({separations.length})</h3>
                <span className="text-xs text-muted-foreground font-medium">اختر حالة لعرض بنود إخلاء الطرف</span>
              </div>
              {separations.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-dashed border-border/80 text-muted-foreground text-xs">
                  لا توجد طلبات استقالة أو حالات إنهاء خدمة مسجلة حالياً
                </div>
              ) : (
                <div className="space-y-3">
                  {separations.map((sep) => {
                    const isSelected = selectedSeparationForDetail?.id === sep.id;
                    const typeLabel = SEPARATION_TYPE_LABELS[sep.separationType] || sep.separationType;
                    const clearanceBadge = CLEARANCE_STATUS_LABELS[sep.clearanceStatus] || { label: sep.clearanceStatus, color: "bg-muted text-muted-foreground" };
                    return (
                      <div
                        key={sep.id}
                        onClick={() => setSelectedSeparationForDetail(sep)}
                        className={`rounded-2xl border p-4 cursor-pointer transition-all ${
                          isSelected
                            ? "border-primary bg-primary/5 shadow-xs ring-1 ring-primary/30"
                            : "border-border/80 bg-card hover:border-primary/40"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="font-black text-sm text-foreground block">{sep.employeeName}</span>
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {sep.employeeNo} • آخر يوم عمل: {sep.lastWorkingDay}
                            </span>
                          </div>
                          <Badge variant="outline" className={`text-[10px] rounded-full px-2.5 font-bold ${clearanceBadge.color}`}>
                            إخلاء الطرف: {clearanceBadge.label}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between text-xs text-muted-foreground pt-2.5 mt-2 border-t border-border/60">
                          <span className="font-semibold text-foreground/80">{typeLabel}</span>
                          <span className="text-[10px] font-mono">الحالة: {sep.status === "finalized" ? "منتهية الخدمة" : sep.status}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Clearance Checklist Detail Panel */}
            <div className="w-full lg:w-1/2 rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
              {selectedSeparationForDetail ? (
                <>
                  <div className="border-b border-border/60 pb-3 flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-black text-foreground">
                        قائمة إخلاء الطرف: {selectedSeparationForDetail.employeeName}
                      </h4>
                      <p className="text-[11px] text-muted-foreground">
                        {SEPARATION_TYPE_LABELS[selectedSeparationForDetail.separationType]} • ينتهي العمل في: {selectedSeparationForDetail.lastWorkingDay}
                      </p>
                    </div>
                    {selectedSeparationForDetail.clearanceStatus === "completed" && selectedSeparationForDetail.status !== "finalized" && canManageSettlements && (
                      <Button
                        size="sm"
                        className="rounded-full text-xs font-bold bg-destructive text-destructive-foreground hover:bg-destructive/90 h-9 px-4 gap-1.5 cursor-pointer shadow-xs"
                        onClick={() => handleFinalizeOffboarding(selectedSeparationForDetail.id)}
                        disabled={isFinalizingOffboarding}
                      >
                        <UserCheck className="h-4 w-4" />
                        إنهاء الخدمة رسمياً وإغلاق الملف
                      </Button>
                    )}
                  </div>

                  <div className="space-y-2.5 max-h-[450px] overflow-y-auto pr-1">
                    {clearanceItems.length === 0 ? (
                      <div className="p-6 text-center text-xs text-muted-foreground">
                        جاري تهيئة بنود إخلاء الطرف أو لا توجد بنود مطلوبة...
                      </div>
                    ) : (
                      clearanceItems.map((item) => {
                        const catLabel = CLEARANCE_CATEGORY_LABELS[item.category] || item.category;
                        const isCleared = item.status === "cleared";
                        return (
                          <div
                            key={item.id}
                            className="rounded-2xl border border-border/70 bg-muted/20 p-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground">
                                  {catLabel}
                                </span>
                                <span className="text-xs font-bold text-foreground">{item.titleAr}</span>
                              </div>
                              {item.notes && <p className="text-[11px] text-muted-foreground font-mono">{item.notes}</p>}
                            </div>

                            <div className="flex items-center gap-2">
                              <Badge
                                variant="outline"
                                className={`text-[10px] rounded-full px-2 font-bold ${
                                  isCleared ? "bg-emerald-100 text-emerald-800 border-emerald-300" : "bg-amber-100 text-amber-800 border-amber-300"
                                }`}
                              >
                                {isCleared ? "تم الإخلاء" : "معلق"}
                              </Badge>
                              {!isCleared && canManageSettlements && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px] rounded-xl font-bold cursor-pointer hover:bg-emerald-50 hover:text-emerald-700"
                                  onClick={() => updateClearanceItem({ itemId: item.id, status: "cleared" })}
                                >
                                  اعتماد
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                <div className="py-16 text-center space-y-2">
                  <UserX className="h-10 w-10 text-muted-foreground/40 mx-auto" />
                  <p className="text-xs font-bold text-muted-foreground">
                    اختر حالة إنهاء خدمة من القائمة لمتابعة بنود إخلاء الطرف والأصول والسلف
                  </p>
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        {/* Tab 3: Final Settlements & Clearance Certificate */}
        <TabsContent value="settlements" className="space-y-4 pt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {settlements.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-3 hover:border-primary/40 transition-all"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-black text-sm text-foreground block">{s.employeeName}</span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      تاريخ نهاية الخدمة: {s.terminationDate}
                    </span>
                  </div>
                  <Badge
                    variant="outline"
                    className="text-emerald-700 bg-emerald-50 text-[10px] rounded-full px-2.5 font-bold"
                  >
                    معتمدة ومصادقة
                  </Badge>
                </div>

                <div className="space-y-2 text-xs text-muted-foreground border-t border-border/60 pt-3 font-medium">
                  <div className="flex justify-between">
                    <span>مدة الخدمة النظامية:</span>
                    <span className="font-bold text-foreground font-mono">
                      {s.serviceYears} سنوات و {s.serviceMonths} أشهر
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>مكافأة نهاية الخدمة (EOSB):</span>
                    <span className="font-bold text-emerald-600 font-mono">
                      {money(s.eosbAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>تصفية رصيد الإجازات:</span>
                    <span className="font-bold text-foreground font-mono">
                      {money(s.leaveBalancePayoutAmount)} ({s.leaveBalancePayoutDays} يوم)
                    </span>
                  </div>
                  <div className="flex justify-between font-black text-primary border-t border-border/60 pt-2 text-sm">
                    <span>صافي الشيك النهائي:</span>
                    <span className="font-mono">{money(s.netSettlementAmount)}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-border/60 flex flex-wrap justify-end gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPrintableSettlement(s)}
                    className="h-8 text-xs font-bold gap-1.5 rounded-full border-primary/30 text-primary hover:bg-primary/10 px-3"
                  >
                    <FileCheck className="h-3.5 w-3.5" />
                    شهادة مخالصة رسمية (PDF)
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedSettlementForClearance(s)}
                    className="h-8 text-xs font-bold gap-1.5 rounded-full border-border/80 hover:bg-secondary px-3"
                  >
                    <Printer className="h-3.5 w-3.5 text-primary" />
                    طباعة مخالصة وإبراء ذمة
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* MODAL 1: Run Payroll Setup */}
      {companyCountry && <Dialog open={countryPolicyOpen} onOpenChange={setCountryPolicyOpen}>
        <DialogContent dir="rtl" className="max-w-4xl rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>سياسة الرواتب — {countryPack?.nameAr}</DialogTitle><DialogDescription>إصدارات مؤرخة لقواعد الاشتراك والضريبة. تبقى نسخة القواعد محفوظة مع كل مسير.</DialogDescription></DialogHeader>
          <CountryPayrollPolicyPanel key={`${company.id}-${companyCountry}`} companyId={company.id} country={companyCountry} initialEffectiveFrom={`${runYear}-${String(runMonth).padStart(2, "0")}-01`}
            onSaved={() => { void countryPolicies.refetch(); setRunPreview(null); toast.success("تم حفظ إصدار السياسة"); }} />
        </DialogContent>
      </Dialog>}

      <Dialog open={isRunModalOpen} onOpenChange={setIsRunModalOpen}>
        <DialogContent
          dir="rtl"
          data-testid="payroll-run-studio-dialog"
          className="max-w-[96vw] sm:max-w-[95vw] xl:max-w-[1380px] w-[96vw] rounded-3xl p-5 md:p-7 overflow-y-auto max-h-[94vh] border border-border/80 shadow-2xl space-y-5"
        >
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />

          <DialogHeader className="pt-2 border-b border-border/60 pb-3">
            <div className="flex items-center justify-between">
              <DialogTitle className="text-lg font-black flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                إعداد وتشغيل مسير الرواتب المالي
              </DialogTitle>
              <Badge variant="outline" className="text-xs px-3 py-1 bg-primary/5 text-primary border-primary/20 font-bold">
                محرك الأجور والامتثال المعتمد
              </Badge>
            </div>
            <DialogDescription className="text-xs font-medium text-muted-foreground mt-1">
              اختر دورة الرواتب والموظفين المطلوبين، ثم راجع المعاينة قبل الإنشاء. خيارات الفترة والفلاتر المتقدمة اختيارية.
            </DialogDescription>
            <PayrollRunWizardChrome
              currentStep={runWizardStep}
              onStepSelect={setRunWizardStep}
              disabled={isRunningPayroll}
              periodMonth={runMonth}
              periodYear={runYear}
              countryLabel={countryPack?.nameAr || company.country || "المملكة العربية السعودية"}
              currencyCode={countryPack?.currencyCode || company.currency || "SAR"}
              groupLabel={selectedRunGroupLabel}
              branchLabel={selectedRunBranchLabel}
              selectedEmployeesCount={selectedRunStats.count}
              totalEligibleCount={eligibleRunEmployees.length}
              className="pt-2"
            />
          </DialogHeader>

          {runWizardStep === 1 && (
            <div className="space-y-4">
          {/* Quick-Run Scope Presets Bar (Full-Screen Payroll Studio) */}
          <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-black text-foreground flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-primary" />
                قوالب التشغيل السريع — استوديو الرواتب ({workLocations.length} فرعاً)
              </span>
              <span className="text-[11px] text-muted-foreground">
                اختر النطاق بنقرة واحدة أو خصّص الفرع والفترة أدناه
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setRunGroupId("all");
                  setRunBranchId("all");
                  setRunDeptFilter("all");
                }}
                className={`rounded-xl border p-3 text-right transition-all cursor-pointer ${
                  runGroupId === "all" && runBranchId === "all"
                    ? "border-primary bg-card shadow-xs ring-1 ring-primary/30"
                    : "border-border/70 bg-card/70 hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-black text-xs text-foreground">كامل المنشأة (الكل)</span>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {employees.filter((e) => e.status === "active" || e.status === "on_leave").length} موظف
                  </Badge>
                </div>
                <p className="text-[10px] text-muted-foreground mt-1">
                  جميع الفروع الأربعين والمجموعات في مسير موحّد
                </p>
              </button>
              {payrollGroups.slice(0, 2).map((grp) => {
                const grpCount = employees.filter(
                  (e) =>
                    (e.status === "active" || e.status === "on_leave") &&
                    (e as any).payrollGroupId === grp.id,
                ).length;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => {
                      setRunGroupId(grp.id);
                      setRunBranchId("all");
                      setRunDeptFilter("all");
                    }}
                    className={`rounded-xl border p-3 text-right transition-all cursor-pointer ${
                      runGroupId === grp.id
                        ? "border-primary bg-card shadow-xs ring-1 ring-primary/30"
                        : "border-border/70 bg-card/70 hover:border-primary/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-black text-xs text-foreground truncate">{grp.nameAr}</span>
                      <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                        {grpCount > 0 ? `${grpCount} موظف` : grp.code || "مجموعة"}
                      </Badge>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      أساس: {grp.calculationBasis === "fixed_30_days" ? "ثابت 30 يوماً" : "أيام الشهر"} • الصرف يوم {grp.payday}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 1: الدورة والفرع */}
          <div className="rounded-2xl border border-border/80 bg-muted/20 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-black text-foreground">
              <Building className="h-4 w-4 text-primary" />
              <span>1. محددات الدورة ومقر العمل (الفرع)</span>
            </div>

            <div className="rounded-xl border bg-card p-3 text-sm space-y-2">
              <div className="flex flex-wrap justify-between gap-2"><span>دولة المنشأة — {countryPack?.nameAr || "تحتاج تهيئة"}</span><span>العملة — {countryPack?.currencyCode || company.currency}</span></div>
              {countryPolicies.isLoading ? (
                <p className="text-xs text-muted-foreground">جارٍ التحقق من سياسة الدولة للفترة المختارة...</p>
              ) : countryPolicies.isError ? (
                <p role="alert" className="text-xs text-destructive">تعذر قراءة سياسة الدولة؛ أعد المحاولة قبل متابعة إنشاء المسير.</p>
              ) : countryPolicyState.error ? (
                <p role="alert" className="text-xs text-destructive">{countryPolicyState.error}</p>
              ) : activeCountryPolicy ? (
                <p role="status" className="text-xs text-emerald-700">السياسة المعتمدة: {activeCountryPolicy.policy.name} — تغطي الفترة المختارة.</p>
              ) : (
                <p role="status" className="text-xs text-muted-foreground">السعودية — سيُستخدم إعداد التأمينات الحالي.</p>
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => setCountryPolicyOpen(true)}>إعداد سياسة الدولة</Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="space-y-1.5">
                <label className="font-bold text-foreground" htmlFor="payroll-group">
                  مجموعة الرواتب *
                </label>
                <select
                  id="payroll-group"
                  value={runGroupId}
                  onChange={(event) => setRunGroupId(event.target.value)}
                  className="h-10 w-full rounded-xl border border-border/80 bg-card px-3 font-bold text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                >
                  <option value="all">جميع موظفي المنشأة</option>
                  {payrollGroups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.nameAr}
                    </option>
                  ))}
                </select>
                {runGroupId === "all" && <label className="block space-y-1.5">أساس الحساب
                  <select aria-label="أساس حساب مسير المنشأة" className="h-10 w-full rounded-xl border bg-card px-3" value={runBasis} onChange={event => setRunBasis(event.target.value as typeof runBasis)}>
                    <option value="fixed_30_days">ثابت 30 يومًا</option><option value="calendar_days">الأيام الفعلية للشهر</option>
                  </select>
                </label>}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-foreground" htmlFor="payroll-branch">
                  الفرع / مقر العمل *
                </label>
                <select
                  id="payroll-branch"
                  value={runBranchId}
                  onChange={(event) => setRunBranchId(event.target.value)}
                  className="h-10 w-full rounded-xl border border-border/80 bg-card px-3 font-bold text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                >
                  <option value="all">🏢 جميع الفروع والمقرات (الكل)</option>
                  {workLocations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      📍 {loc.nameAr} {loc.code ? `(${loc.code})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-foreground" htmlFor="payroll-month">
                  الشهر المستحق *
                </label>
                <select
                  id="payroll-month"
                  value={runMonth}
                  onChange={(event) => setRunMonth(Number(event.target.value))}
                  className="h-10 w-full rounded-xl border border-border/80 bg-card px-3 font-bold text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                >
                  {[
                    { m: 1, name: "يناير (01)" },
                    { m: 2, name: "فبراير (02)" },
                    { m: 3, name: "مارس (03)" },
                    { m: 4, name: "أبريل (04)" },
                    { m: 5, name: "مايو (05)" },
                    { m: 6, name: "يونيو (06)" },
                    { m: 7, name: "يوليو (07)" },
                    { m: 8, name: "أغسطس (08)" },
                    { m: 9, name: "سبتمبر (09)" },
                    { m: 10, name: "أكتوبر (10)" },
                    { m: 11, name: "نوفمبر (11)" },
                    { m: 12, name: "ديسمبر (12)" },
                  ].map(({ m, name }) => (
                    <option key={m} value={m}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-foreground" htmlFor="payroll-year">
                  السنة المالية *
                </label>
                <select
                  id="payroll-year"
                  value={runYear}
                  onChange={(event) => setRunYear(Number(event.target.value))}
                  className="h-10 w-full rounded-xl border border-border/80 bg-card px-3 font-bold text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                >
                  {[today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1].map(
                    (year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ),
                  )}
                </select>
              </div>
            </div>
          </div>

          <details className="rounded-2xl border border-border/80 bg-muted/20 p-4">
            <summary className="cursor-pointer text-xs font-black text-foreground">خيارات متقدمة: تخصيص فترة الاحتساب</summary>
            <div className="mt-3 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 font-black text-foreground">
                <Calendar className="h-4 w-4 text-primary" />
                <span>فترة احتساب مخصصة (اختياري)</span>
              </div>
              <span className="text-[11px] text-muted-foreground font-medium">
                احتساب تناسبي تلقائي وفق نظام العمل
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <button
                type="button"
                onClick={() => setRunPeriodMode("full_month")}
                className={`p-3 rounded-2xl border text-right transition-all flex flex-col justify-between gap-2 cursor-pointer ${
                  runPeriodMode === "full_month"
                    ? "border-primary bg-primary/10 shadow-sm ring-1 ring-primary/30"
                    : "border-border/70 bg-card hover:border-border"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-black text-foreground">كامل الشهر التعاقدي</span>
                  <div className={`h-4 w-4 rounded-full border flex items-center justify-center ${runPeriodMode === "full_month" ? "border-primary bg-primary" : "border-muted-foreground/40"}`}>
                    {runPeriodMode === "full_month" && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  شهر كامل وفق أساس الحساب المحدد في مجموعة الرواتب
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRunPeriodMode("custom_end_date");
                  if (!runCustomEndDate) {
                    setRunCustomEndDate(`${runYear}-${String(runMonth).padStart(2, "0")}-20`);
                  }
                }}
                className={`p-3 rounded-2xl border text-right transition-all flex flex-col justify-between gap-2 cursor-pointer ${
                  runPeriodMode === "custom_end_date"
                    ? "border-primary bg-primary/10 shadow-sm ring-1 ring-primary/30"
                    : "border-border/70 bg-card hover:border-border"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-black text-foreground">تاريخ نهاية مخصص</span>
                  <div className={`h-4 w-4 rounded-full border flex items-center justify-center ${runPeriodMode === "custom_end_date" ? "border-primary bg-primary" : "border-muted-foreground/40"}`}>
                    {runPeriodMode === "custom_end_date" && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  احتساب حتى يوم محدد بالشهر (صرف مبكر أو مسير مجتزأ)
                </p>
              </button>

              <button
                type="button"
                onClick={() => setRunPeriodMode("custom_days")}
                className={`p-3 rounded-2xl border text-right transition-all flex flex-col justify-between gap-2 cursor-pointer ${
                  runPeriodMode === "custom_days"
                    ? "border-primary bg-primary/10 shadow-sm ring-1 ring-primary/30"
                    : "border-border/70 bg-card hover:border-border"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-black text-foreground">عدد أيام محدد</span>
                  <div className={`h-4 w-4 rounded-full border flex items-center justify-center ${runPeriodMode === "custom_days" ? "border-primary bg-primary" : "border-muted-foreground/40"}`}>
                    {runPeriodMode === "custom_days" && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  تحديد عدد الأيام بدقة (مثل 15 يوماً لنصف شهر أو فترة خاصة)
                </p>
              </button>
            </div>

            {/* Sub-inputs for custom period */}
            {runPeriodMode === "custom_end_date" && (
              <div className="p-3 rounded-xl bg-card border border-primary/20 space-y-1.5 animate-in fade-in-50 duration-200">
                <label className="text-xs font-bold text-foreground flex items-center gap-1.5" htmlFor="run-custom-end-date">
                  <Clock className="h-3.5 w-3.5 text-primary" />
                  تاريخ نهاية فترة الاحتساب *
                </label>
                <input
                  id="run-custom-end-date"
                  type="date"
                  value={runCustomEndDate}
                  onChange={(e) => setRunCustomEndDate(e.target.value)}
                  className="h-10 w-full sm:w-64 rounded-xl border border-border/80 bg-background px-3 font-mono font-bold text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                />
                <p className="text-[11px] text-muted-foreground">
                  سيتم احتساب استحقاقات الموظفين من بداية الشهر وحتى هذا التاريخ مع تطبيق التناسب النظامي.
                </p>
              </div>
            )}

            {runPeriodMode === "custom_days" && (
              <div className="p-3 rounded-xl bg-card border border-primary/20 space-y-1.5 animate-in fade-in-50 duration-200">
                <label className="text-xs font-bold text-foreground flex items-center gap-1.5" htmlFor="run-custom-days-input">
                  <Clock className="h-3.5 w-3.5 text-primary" />
                  عدد الأيام المستحقة للاحتساب (1 إلى 31) *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="run-custom-days-input"
                    type="number"
                    min={1}
                    max={31}
                    value={runCustomDays}
                    onChange={(e) => setRunCustomDays(Math.max(1, Math.min(31, Number(e.target.value) || 1)))}
                    className="h-10 w-32 rounded-xl border border-border/80 bg-background px-3 font-mono font-bold text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs text-center"
                  />
                  <span className="text-xs font-bold text-foreground">يوماً</span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  سيتم احتساب الفترة من أول الشهر إلى اليوم {runCustomDays} وفق سياسة المجموعة وتواريخ استحقاق كل موظف.
                </p>
              </div>
            )}
            </div>
          </details>

            </div>
          )}

          {runWizardStep === 2 && (
            <div className="space-y-4">
          <details className="rounded-2xl border border-border/80 bg-muted/20 p-4">
            <summary className="cursor-pointer text-xs font-black text-foreground">خيارات متقدمة: فرز الموظفين حسب الإدارة والفئة والبحث</summary>
            <div className="mt-3 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 font-black text-foreground">
                <SlidersHorizontal className="h-4 w-4 text-primary" />
                <span>فلاتر اختيارية لتحديد الموظفين</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="space-y-1.5">
                <label className="font-bold text-foreground" htmlFor="filter-run-dept">
                  الإدارة / القسم
                </label>
                <select
                  id="filter-run-dept"
                  value={runDeptFilter}
                  onChange={(e) => setRunDeptFilter(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border/80 bg-card px-3 font-bold text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                >
                  <option value="all">جميع الإدارات والأقسام (الكل)</option>
                  {orgUnits.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.nameAr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-foreground" htmlFor="filter-run-cat">
                  الفئة الوظيفية / الدرجة
                </label>
                <select
                  id="filter-run-cat"
                  value={runCategoryFilter}
                  onChange={(e) => setRunCategoryFilter(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border/80 bg-card px-3 font-bold text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                >
                  <option value="all">جميع الفئات الوظيفية (الكل)</option>
                  {availableJobCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-foreground" htmlFor="filter-run-search">
                  بحث بالاسم أو الرقم الوظيفي
                </label>
                <div className="relative">
                  <Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
                  <input
                    id="filter-run-search"
                    type="text"
                    value={runEmpSearch}
                    onChange={(e) => setRunEmpSearch(e.target.value)}
                    placeholder="ابحث بالاسم أو الرقم..."
                    className="h-10 w-full rounded-xl border border-border/80 bg-card pr-9 pl-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                  />
                  {runEmpSearch && (
                    <button
                      type="button"
                      onClick={() => setRunEmpSearch("")}
                      className="absolute left-2.5 top-2.5 text-xs text-muted-foreground hover:text-foreground p-0.5"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            </div>
            </div>
          </details>

          {/* Section 4: جدول الموظفين المشمولين وتحديد المالت سلكت */}
          <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                <span className="text-xs font-black text-foreground">
                  اختيار الموظفين المشمولين في المسير
                </span>
                <Badge variant="secondary" className="text-[11px] font-bold px-2 py-0.5">
                  تم تحديد {selectedRunStats.count} من أصل {eligibleRunEmployees.length}
                </Badge>
              </div>

              {/* Action buttons */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleToggleSelectAll}
                  className="h-7 text-[11px] font-bold rounded-lg px-2.5 gap-1 border-border/70 cursor-pointer"
                >
                  {eligibleRunEmployees.length > 0 && eligibleRunEmployees.every((e) => selectedRunEmpIds.includes(e.id)) ? (
                    <>
                      <Square className="h-3 w-3 text-muted-foreground" />
                      إلغاء تحديد المعروض
                    </>
                  ) : (
                    <>
                      <CheckSquare className="h-3 w-3 text-primary" />
                      تحديد كل المعروض ({eligibleRunEmployees.length})
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={handleSelectOnlySaudis}
                  className="h-7 text-[11px] font-bold rounded-lg px-2 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                >
                  مواطنو دولة المنشأة
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={handleSelectOnlyExpats}
                  className="h-7 text-[11px] font-bold rounded-lg px-2 text-blue-700 dark:text-blue-400 hover:bg-blue-500/10 cursor-pointer"
                >
                  🌐 مقيمون فقط
                </Button>
              </div>
            </div>

            {/* Employees Table container (Paginated 25/page for zero-lag 500-employee Studio) */}
            <div className="border border-border/70 rounded-xl overflow-hidden max-h-[46vh] overflow-y-auto">
              <table className="w-full text-xs text-right border-collapse">
                <thead className="bg-muted/60 sticky top-0 z-10 border-b border-border/80 text-muted-foreground font-bold text-[11px]">
                  <tr>
                    <th className="p-2.5 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={
                          eligibleRunEmployees.length > 0 &&
                          eligibleRunEmployees.every((e) => selectedRunEmpIds.includes(e.id))
                        }
                        onChange={handleToggleSelectAll}
                        className="rounded border-border h-4 w-4 text-primary focus:ring-primary cursor-pointer"
                      />
                    </th>
                    <th className="p-2.5">الموظف</th>
                    <th className="p-2.5">الإدارة / الوظيفة</th>
                    <th className="p-2.5">الفرع / الموقع</th>
                    <th className="p-2.5">إجمالي الراتب</th>
                    <th className="p-2.5">نظام الاشتراك</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {eligibleRunEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-muted-foreground text-xs font-medium">
                        لا يوجد موظفون مطابقون للفلاتر المحددة حالياً. جرّب تغيير الفرع أو القسم أو مسح حقل البحث.
                      </td>
                    </tr>
                  ) : (
                    paginatedEligibleRunEmployees.map((emp) => {
                      const isSelected = selectedRunEmpIds.includes(emp.id);
                      const isSaudi = Boolean(emp.nationality && companyCountry && isNationalOf(emp.nationality, companyCountry));
                      const branch = workLocations.find((l) => l.id === emp.workLocationId || l.id === (emp as any).locationId);
                      const dept = orgUnits.find((u) => u.id === emp.departmentId);
                      const empGross =
                        Number(emp.basicSalary || 0) +
                        Number(emp.housingAllowance || 0) +
                        Number(emp.transportAllowance || 0) +
                        Number(emp.otherAllowances || 0);
                      const isNew1445 = isSaudi && Boolean(emp.hireDate && emp.hireDate.slice(0, 10) >= "2024-07-03");

                      return (
                        <tr
                          key={emp.id}
                          onClick={() => handleToggleEmployee(emp.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-primary/5 hover:bg-primary/10"
                              : "hover:bg-muted/40 opacity-70"
                          }`}
                        >
                          <td className="p-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleEmployee(emp.id)}
                              className="rounded border-border h-4 w-4 text-primary focus:ring-primary cursor-pointer"
                            />
                          </td>
                          <td className="p-2.5">
                            <div className="font-bold text-foreground flex items-center gap-1.5 flex-wrap">
                              <span>{emp.fullName || `${emp.firstNameAr || ""} ${emp.lastNameAr || ""}`}</span>
                              <Badge variant="outline" className={`text-[10px] px-1.5 py-0 font-bold ${isSaudi ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" : "bg-blue-500/10 text-blue-600 border-blue-500/20"}`}>
                                {isSaudi ? (isNew1445 ? "سعودي • تدرج 1445هـ" : "سعودي • قديم") : "غير مواطن"}
                              </Badge>
                            </div>
                            <span className="text-[10px] font-mono text-muted-foreground">
                              {emp.employeeNo} {emp.bankName ? `• ${emp.bankName}` : ""}
                            </span>
                          </td>
                          <td className="p-2.5">
                            <div className="font-medium text-foreground">{dept?.nameAr || emp.departmentName || "عام"}</div>
                            <div className="text-[10px] text-muted-foreground">{emp.jobTitleAr || "موظف"}</div>
                          </td>
                          <td className="p-2.5">
                            <span className="text-[11px] font-medium text-foreground">
                              {branch ? branch.nameAr : "المقر الرئيسي"}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono">
                            <div className="font-bold text-foreground">
                              {formatPayrollMoney(empGross, countryPack?.currencyCode || company.currency || "SAR")}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              أساسي {Number(emp.basicSalary || 0).toLocaleString("en-US")}
                            </div>
                          </td>
                          <td className="p-2.5 space-y-1" onClick={event => event.stopPropagation()}>
                            <select aria-label={`نظام الاشتراك ${emp.employeeNo}`} className="w-full rounded-lg border bg-card p-2 text-xs"
                              value={schemeOverrides[emp.id] ?? ""} onChange={event => setSchemeOverrides(current => ({ ...current, [emp.id]: event.target.value }))}>
                              <option value="">من ملف الموظف أو حسب الفئة</option>
                              {activeCountryPolicy ? activeCountryPolicy.policy.schemes.map(scheme => <option key={scheme.code} value={scheme.code}>{scheme.name}</option>) :
                                companyCountry === "SA" && <><option value="legacy">التأمينات — النظام القديم</option><option value="new_1445">التأمينات — نظام 1445هـ</option></>}
                            </select>
                            {activeCountryPolicy?.policy.schemes.some(scheme => scheme.contributions.some(component => component.basis === "registered")) &&
                              <input aria-label={`أجر الاشتراك ${emp.employeeNo}`} type="number" min="0" step="0.001" placeholder="أجر الاشتراك المسجل"
                                className="w-full rounded-lg border bg-card p-2 text-xs" value={registeredWages[emp.id] ?? ""}
                                onChange={event => setRegisteredWages(current => { const next = { ...current }; if (event.target.value === "") delete next[emp.id]; else next[emp.id] = Number(event.target.value); return next; })} />}
                          </td>

                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {totalRunEmpPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-xs">
                <span className="text-muted-foreground font-mono">
                  عرض {(safeRunEmpPage - 1) * RUN_STUDIO_PAGE_SIZE + 1}–{Math.min(safeRunEmpPage * RUN_STUDIO_PAGE_SIZE, eligibleRunEmployees.length)} من {eligibleRunEmployees.length} موظف (صفحة {safeRunEmpPage}/{totalRunEmpPages})
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safeRunEmpPage <= 1}
                    onClick={() => setRunEmpPage((p) => Math.max(1, p - 1))}
                    className="h-7 rounded-lg px-2.5 text-[11px] font-bold gap-1 cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                    السابق
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safeRunEmpPage >= totalRunEmpPages}
                    onClick={() => setRunEmpPage((p) => Math.min(totalRunEmpPages, p + 1))}
                    className="h-7 rounded-lg px-2.5 text-[11px] font-bold gap-1 cursor-pointer"
                  >
                    التالي
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </div>

            </div>
          )}

          {runWizardStep === 3 && (
            <div className="space-y-4">
          {/* Executive 40-Branch, GOSI 2024–2028, Bank Commissions & Readiness Audit */}
          <PayrollStudioAuditPanel
            audit={studioExecutiveAudit}
            currency={countryPack?.currencyCode || company.currency || "SAR"}
          />

          {/* ملاحظات المسير وموجز الإحصاءات */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2 space-y-1.5">
              <label className="text-xs font-bold text-foreground" htmlFor="run-notes-field">
                ملاحظات تشغيل المسير (اختياري)
              </label>
              <input
                id="run-notes-field"
                type="text"
                value={runNotes}
                onChange={(e) => setRunNotes(e.target.value)}
                placeholder="مثال: مسير رواتب دوري مع دفعة إجازة / خاص بفرع الرياض..."
                className="h-10 w-full rounded-xl border border-border/80 bg-muted/30 px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
              />
            </div>

            <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs">
              <span className="font-bold text-foreground">الموظفون المحددون:</span>{" "}
              <span className="text-muted-foreground">{selectedRunStats.count} موظف ({selectedRunStats.saudiCount} مواطن / {selectedRunStats.expatCount} غير مواطن)</span>
            </div>
          </div>

          <div className="rounded-xl border p-4 space-y-3">
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={replaceRunDraft} onChange={event => setReplaceRunDraft(event.target.checked)} />إعادة بناء مسودة المسير بالاختيارات الحالية. يستبدل الموظفون والتفاصيل السابقة في المسودة بنتيجة هذه الاختيارات.</label>
            <Button type="button" variant="outline" onClick={previewNewPayroll} disabled={!isLive || previewPending || selectedRunStats.count === 0}>{previewPending ? "جارٍ فحص الجاهزية والاحتساب..." : "مراجعة المسير قبل الإنشاء"}</Button>
            {previewError && <p role="alert" className="text-sm text-destructive">{previewError}</p>}
            {runPreview && <div role="status" className="text-sm space-y-1">
              <p>{runPreview.policyVersion} — {runPreview.employees} موظف</p>
              {runPreview.excludedEmployees > 0 && <p>المستبعدون وفق الأهلية والفترة — {runPreview.excludedEmployees}</p>}
              <p>صافي المسير {formatPayrollMoney(runPreview.totalNet, runPreview.currency)}</p>
              <p>الاستقطاعات {formatPayrollMoney(runPreview.totalDeductions, runPreview.currency)}، منها ضريبة الدخل {formatPayrollMoney(runPreview.totalTax, runPreview.currency)}</p>
              <p>اشتراكات المنشأة {formatPayrollMoney(runPreview.totalEmployerGosi, runPreview.currency)}</p>
              <p className="text-xs text-muted-foreground">معاينة للفترة والموظفين المختارين. يعاد التحقق والاحتساب عند الحفظ.</p>
            </div>}
          </div>
              </div>
          )}

          <DialogFooter className="mt-4 flex flex-col-reverse sm:flex-row items-center justify-between gap-2.5 border-t border-border/60 pt-4">
            <Button type="button" variant="outline" size="sm" onClick={() => setIsRunModalOpen(false)} disabled={isRunningPayroll}
              className="h-10 w-full rounded-full text-xs font-bold sm:w-auto">إلغاء</Button>
            <div className="flex w-full gap-2.5 sm:w-auto">
              {runWizardStep > 1 && (
                <Button type="button" variant="outline" size="sm" onClick={() => setRunWizardStep(runWizardStep === 3 ? 2 : 1)} disabled={isRunningPayroll}
                  className="h-10 flex-1 rounded-full text-xs font-bold sm:flex-none">السابق</Button>
              )}
              {runWizardStep < 3 ? (
                <Button type="button" size="sm" onClick={() => setRunWizardStep(runWizardStep === 1 ? 2 : 3)}
                  disabled={(isLive && runWizardStep === 1 && !countryPolicyReady) ||
                    (runWizardStep === 2 && selectedRunStats.count === 0)}
                  className="h-10 flex-1 rounded-full bg-primary px-6 text-xs font-bold text-primary-foreground sm:flex-none">
                  {runWizardStep === 1 ? "التالي: اختيار الموظفين" : "التالي: مراجعة المسير"}
                </Button>
              ) : (
                <Button type="button" size="sm" onClick={handleRunNewPayroll}
                  disabled={isRunningPayroll || selectedRunStats.count === 0 || !runPreview || previewPending}
                  className="h-10 flex-1 rounded-full bg-primary px-6 text-xs font-bold text-primary-foreground sm:flex-none">
                  {isRunningPayroll ? "جارٍ إنشاء المسير..." : `إنشاء المسير — ${selectedRunStats.count} موظف`}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: Loan Request Modal */}
      <Dialog open={isLoanModalOpen} onOpenChange={setIsLoanModalOpen}>
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-primary" />
              طلب سلفة مالية جديدة
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              تخضع السلف لسياسة المنشأة وتستقطع شهرياً عبر مسير الرواتب
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">الموظف صاحب الطلب *</label>
              <select
                value={isSelfOnlyLoanRequester ? currentUser?.id || "" : loanEmpId}
                onChange={(e) => {
                  if (!isSelfOnlyLoanRequester) setLoanEmpId(e.target.value);
                }}
                disabled={isSelfOnlyLoanRequester}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold disabled:opacity-75 disabled:cursor-not-allowed"
              >
                {isSelfOnlyLoanRequester ? (
                  currentUser?.id ? (
                    <option value={currentUser.id}>
                      {currentUser.firstNameAr} {currentUser.lastNameAr} ({currentUser.employeeNo}) — {currentUser.jobTitleAr}
                    </option>
                  ) : null
                ) : (
                  <>
                    <option value="">اختر الموظف...</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.firstNameAr} {emp.lastNameAr} ({emp.employeeNo}) — {emp.jobTitleAr}
                      </option>
                    ))}
                  </>
                )}
              </select>
              {isSelfOnlyLoanRequester && (
                <p className="text-[11px] text-muted-foreground">
                  يتم تقديم طلب السلفة باسم حسابك الوظيفي المسجل فقط.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block font-bold text-foreground">نوع / سياسة السلفة (من تهيئة اللوائح) *</label>
                {canManageRegulations && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsLoanModalOpen(false);
                      navigate({
                        to: "/regulations-setup" as never,
                        search: { screen: "loans_setup" } as never,
                      });
                    }}
                    className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
                  >
                    تعديل السياسات
                  </button>
                )}
              </div>
              <select
                data-testid="loan-policy-select"
                value={selectedLoanPolicy?.id || ""}
                onChange={(e) => {
                  const next = configuredLoanPolicies.find((p) => p.id === e.target.value);
                  setSelectedLoanPolicyId(e.target.value);
                  if (next) {
                    setInstallmentsCount((prev) =>
                      Math.min(Math.max(1, prev), next.maxInstallments),
                    );
                    if (!next.requireGuarantor) setLoanGuarantorEmpId("");
                  }
                }}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {configuredLoanPolicies.length === 0 ? (
                  <option value="">لا توجد سياسات سلف مفعّلة في تهيئة اللوائح</option>
                ) : (
                  configuredLoanPolicies.map((pol) => (
                    <option key={pol.id} value={pol.id}>
                      {pol.code} — {pol.nameAr} ({LOAN_CATEGORY_LABELS_AR[pol.loanCategory]})
                    </option>
                  ))
                )}
              </select>
            </div>

            {selectedLoanPolicy && loanPolicyEvaluation && (
              <div
                data-testid="loan-policy-summary-card"
                className="rounded-2xl border border-primary/20 bg-primary/5 p-3 space-y-2"
              >
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="text-[10px] text-muted-foreground">السقف المتاح للموظف</div>
                    <div className="text-xs font-black font-mono text-primary mt-0.5">
                      {loanPolicyEvaluation.maxAllowedAmount.toLocaleString("en-US")} ر.س
                    </div>
                  </div>
                  <div className="border-x border-primary/15">
                    <div className="text-[10px] text-muted-foreground">أقصى أقساط</div>
                    <div className="text-xs font-black font-mono text-foreground mt-0.5">
                      {loanPolicyEvaluation.maxInstallments} شهر
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">سقف الاستقطاع</div>
                    <div className="text-xs font-black font-mono text-amber-700 mt-0.5">
                      {selectedLoanPolicy.maxSalaryDeductionPercent}%
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground pt-1 border-t border-primary/10">
                  <span>
                    أقل مدة خدمة:{" "}
                    <strong className="text-foreground">
                      {selectedLoanPolicy.minServiceMonths === 0
                        ? "فوري"
                        : `${selectedLoanPolicy.minServiceMonths} أشهر`}
                    </strong>
                    {targetLoanEmployee?.hireDate
                      ? ` (خدمة الموظف: ${loanPolicyEvaluation.serviceMonths} شهر)`
                      : ""}
                  </span>
                  {loanPolicyEvaluation.monthlyInstallment > 0 && (
                    <span className="font-mono font-bold text-foreground">
                      القسط: {loanPolicyEvaluation.monthlyInstallment.toLocaleString("en-US")} ر.س (
                      {loanPolicyEvaluation.salaryDeductionPercent}%)
                    </span>
                  )}
                </div>
                {targetEmployeeBranchBudget && (
                  <div className="flex items-center justify-between gap-2 text-[10px] pt-1 border-t border-primary/10">
                    <span className="text-muted-foreground">
                      اعتماد السلف ({targetEmployeeBranchBudget.budget.branchNameAr} —{" "}
                      {targetEmployeeBranchBudget.budget.fiscalYear}):
                    </span>
                    <span
                      className={`font-mono font-black ${
                        targetEmployeeBranchBudget.remainingAmount <= 0
                          ? "text-rose-600"
                          : "text-emerald-700"
                      }`}
                    >
                      متبقي {targetEmployeeBranchBudget.remainingAmount.toLocaleString("en-US")} ر.س
                    </span>
                  </div>
                )}
                {activeLoanApprovalStages.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 text-[10px] pt-1 border-t border-primary/10 text-muted-foreground">
                    <span className="font-bold text-foreground">مراحل الاعتماد:</span>
                    {activeLoanApprovalStages.map((stg, idx) => (
                      <React.Fragment key={stg.id}>
                        <span className="rounded bg-card px-1.5 py-0.5 border border-border/60 font-semibold text-foreground">
                          {idx + 1}. {stg.nameAr}
                        </span>
                        {idx < activeLoanApprovalStages.length - 1 && <span>←</span>}
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">المبلغ المطلوب (ر.س) *</label>
              <input
                type="number"
                value={loanAmount}
                min="0.01"
                max={loanPolicyEvaluation?.maxAllowedAmount || undefined}
                step="0.01"
                placeholder={
                  loanPolicyEvaluation?.maxAllowedAmount
                    ? `حتى ${loanPolicyEvaluation.maxAllowedAmount.toLocaleString("en-US")} ر.س`
                    : "0.00"
                }
                onChange={(e) => setLoanAmount(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-bold"
              />
            </div>
            <div className="space-y-1.5">
              {loanAmount && (!validMoney(Number(loanAmount)) || Math.round(Number(loanAmount) * 100) < installmentsCount) && (
                <p role="alert" className="text-destructive">أدخل مبلغًا موجبًا بمنزلتين عشريتين كحد أقصى، وبما لا يقل عن هللة لكل قسط.</p>
              )}
              <label className="block font-bold text-foreground">عدد أشهر السداد (الأقساط) *</label>
              <select
                data-testid="loan-installments-select"
                value={installmentsCount}
                onChange={(e) => setInstallmentsCount(Number(e.target.value))}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {(loanPolicyEvaluation?.installmentOptions ?? [1, 3, 6, 12]).map((months) => (
                  <option key={months} value={months}>
                    {months === 1 ? "قسط واحد (نفس الشهر)" : `${months} أشهر`}
                    {validMoney(Number(loanAmount))
                      ? ` (تقريبًا ${(Number(loanAmount) / months).toFixed(2)} ر.س شهريًا)`
                      : ""}
                  </option>
                ))}
              </select>
            </div>

            {selectedLoanPolicy?.requireGuarantor && (
              <div className="space-y-1.5">
                <label className="block font-bold text-foreground">الموظف الكفيل / الضامن *</label>
                <select
                  data-testid="loan-guarantor-select"
                  value={loanGuarantorEmpId}
                  onChange={(e) => setLoanGuarantorEmpId(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="">اختر الموظف الكفيل...</option>
                  {employees
                    .filter((emp) => emp.id !== (targetLoanEmployee?.id || ""))
                    .map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.firstNameAr} {emp.lastNameAr} ({emp.employeeNo}) — {emp.jobTitleAr}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {loanPolicyEvaluation && loanPolicyEvaluation.blockers.length > 0 && (
              <div
                role="alert"
                data-testid="loan-policy-blockers"
                className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 space-y-1 text-rose-800"
              >
                <div className="font-black flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  ضوابط لائحة السلف تمنع الإرسال حالياً:
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] font-semibold">
                  {loanPolicyEvaluation.blockers.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            {loanPolicyEvaluation &&
              loanPolicyEvaluation.blockers.length === 0 &&
              loanPolicyEvaluation.warnings.length > 0 && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-800 font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{loanPolicyEvaluation.warnings[0]}</span>
                </div>
              )}

            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">سبب ومبرر طلب السلفة *</label>
              <textarea
                rows={2}
                value={loanReason}
                onChange={(e) => setLoanReason(e.target.value)}
                placeholder="اكتب سبب طلب السلفة..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isCreatingLoan}
              onClick={() => setIsLoanModalOpen(false)}
              className="rounded-full text-xs font-bold px-5 h-10"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              onClick={handleCreateLoan}
              disabled={isCreatingLoan || !loanReady}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-10 shadow-xs cursor-pointer"
            >
              {isCreatingLoan ? "جاري الإرسال..." : "تأكيد وإرسال طلب السلفة"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: Final Settlement & Clearance Certificate */}
      {selectedSettlementForClearance && (
        <Dialog
          open={!!selectedSettlementForClearance}
          onOpenChange={() => setSelectedSettlementForClearance(null)}
        >
          <DialogContent dir="rtl" className="max-w-xl rounded-3xl p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
            <div className="border-b border-border/60 pb-4 text-center space-y-2 pt-1">
              <div className="flex justify-center mb-1">
                <AppLogo height={38} />
              </div>
              <h2 className="text-base font-black text-foreground">
                مخالصة نهائية وإبراء ذمة مالية وقانونية
              </h2>
              <p className="text-xs text-muted-foreground font-medium">
                {company.legalNameAr} • س.ت: {company.crNumber || "—"}
              </p>
            </div>

            <div className="space-y-3.5 text-xs py-2">
              <div className="grid grid-cols-2 gap-2 p-3.5 rounded-2xl bg-muted/30 border border-border/60 font-medium">
                <div>
                  <span className="text-muted-foreground block text-[10px]">اسم الموظف:</span>
                  <span className="font-bold text-foreground">
                    {selectedSettlementForClearance.employeeName}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px]">تاريخ نهاية الخدمة:</span>
                  <span className="font-mono font-bold">
                    {selectedSettlementForClearance.terminationDate}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px]">مدة الخدمة الفعلية:</span>
                  <span className="font-bold text-foreground">
                    {selectedSettlementForClearance.serviceYears} سنوات و{" "}
                    {selectedSettlementForClearance.serviceMonths} أشهر
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px]">حالة الصرف:</span>
                  <span className="font-bold text-emerald-600">معتمدة للصرف البنكي</span>
                </div>
              </div>

              {/* Financial Breakdown */}
              <div className="rounded-2xl border border-border/80 bg-muted/20 p-4 space-y-2 font-mono">
                <div className="flex justify-between">
                  <span>مكافأة نهاية الخدمة النظامية (EOSB):</span>
                  <span className="font-bold text-emerald-600">
                    +{selectedSettlementForClearance.eosbAmount.toLocaleString()} ر.س
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>
                    بدل رصيد الإجازات المتبقي ({selectedSettlementForClearance.leaveBalancePayoutDays} يوم):
                  </span>
                  <span className="font-bold text-emerald-600">
                    +{selectedSettlementForClearance.leaveBalancePayoutAmount.toLocaleString()} ر.س
                  </span>
                </div>
                <div className="border-t border-border/60 pt-2.5 flex justify-between font-black text-sm text-primary">
                  <span>صافي المبلغ المستحق النهائي:</span>
                  <span>{selectedSettlementForClearance.netSettlementAmount.toLocaleString()} ر.س</span>
                </div>
              </div>

              {/* Legal Acknowledgment Statement */}
              <div className="p-3.5 rounded-2xl bg-secondary/40 border border-primary/20 text-[11px] leading-relaxed text-muted-foreground">
                <span className="font-bold text-foreground block mb-1">إقرار وإبراء ذمة:</span>
                أقر أنا الموظف الموقع أدناه بأنني استلمت كافة مستحقاتي المالية والنظامية والتعاقدية الناتجة عن عقد عملي وكامل فترة خدمتي لدى المنشأة، وليس لي لدى المنشأة أي حقوق أو مطالبات حالية أو مستقبلية، وتعتبر هذه مخالصة نهائية وإبراء ذمة شاملاً مانعاً للجهالة.
              </div>

              {/* Signatures */}
              <div className="grid grid-cols-2 gap-4 pt-3 border-t border-border/60 text-center text-xs">
                <div>
                  <span className="text-muted-foreground block text-[10px]">توقيع الموظف (المقر بما فيه):</span>
                  <span className="font-bold block mt-3 text-foreground">
                    {selectedSettlementForClearance.employeeName}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px]">
                    مصادقة إدارة الموارد البشرية والمالية:
                  </span>
                  <div className="flex items-center justify-center gap-1 mt-2 text-emerald-600 font-bold">
                    <ShieldCheck className="h-4 w-4" />
                    <span>معتمد ومختوم إلكترونياً</span>
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter className="mt-2 gap-2.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setSelectedSettlementForClearance(null)}
                className="rounded-full text-xs font-bold px-5 h-10"
              >
                إغلاق
              </Button>
              <Button
                size="sm"
                onClick={() => window.print()}
                className="rounded-full text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground px-6 h-10 shadow-xs cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                طباعة سند المخالصة الرسمي
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL 5: EOSB Settlement Calculator Modal */}
      <Dialog open={isSettlementModalOpen} onOpenChange={setIsSettlementModalOpen}>
        <DialogContent dir="rtl" className="max-w-xl rounded-3xl p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <FileCheck className="h-5 w-5 text-primary" />
              حاسبة ومخالصة مكافأة نهاية الخدمة (EOSB)
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              وفق المواد 80 و 84 و 85 من نظام العمل السعودي
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">الموظف المنتهية خدماته *</label>
              <select
                value={settlementEmpId}
                onChange={(e) => setSettlementEmpId(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstNameAr} {emp.lastNameAr} ({emp.employeeNo}) — {emp.jobTitleAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">تاريخ نهاية الخدمة *</label>
              <input
                type="date"
                value={terminationDate}
                onChange={(e) => setTerminationDate(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">سبب انتهاء العلاقة العمالية *</label>
              <select
                value={separationType}
                onChange={(e) => setSeparationType(e.target.value as SeparationType)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
              >
                <option value="contract_expiration">انتهاء مدة العقد المحدد (مكافأة كاملة)</option>
                <option value="termination_by_employer">إنهاء من صاحب العمل بموجب م77 (مكافأة كاملة)</option>
                <option value="resignation">استقالة العامل (م85 - متدرجة حسب مدة الخدمة)</option>
                <option value="termination_with_cause">فصل بموجب المادة 80 (فسخ العقد لسبب مشروع — 0% مكافأة)</option>
                <option value="force_majeure">قوة قاهرة أو ترك العمل لظروف استثنائية (كاملة)</option>
              </select>
            </div>
            {/* Server-Authoritative Settlement Preview */}
            {settlementCalcError && (
              <div className="p-3.5 rounded-2xl bg-destructive/10 border border-destructive/20 text-destructive text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-4 w-4" />
                  <span>تعذر احتساب المخالصة (استثناء مانع - Blocking Exception)</span>
                </div>
                <p className="text-[11px] font-medium leading-relaxed">{settlementCalcError}</p>
              </div>
            )}

            {isCalculatingSettlement && (
              <div className="p-4 rounded-2xl bg-muted/40 border border-border text-center text-xs font-semibold text-muted-foreground animate-pulse">
                جاري احتساب مستحقات نهاية الخدمة بدقة وفق نظام العمل وقواعد المنشأة...
              </div>
            )}

            {settlementPreview && !isCalculatingSettlement && (
              <div className="p-3.5 rounded-2xl bg-muted/30 border border-border/80 space-y-2.5">
                <div className="flex justify-between items-center text-xs pb-1.5 border-b border-border/50">
                  <span className="text-muted-foreground font-medium">مدة الخدمة المحتسبة:</span>
                  <span className="font-bold text-foreground font-mono">
                    {settlementPreview.serviceYears} سنة و {settlementPreview.serviceMonths} شهر ({settlementPreview.totalServiceYearsDecimal} سنة)
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs pb-1.5 border-b border-border/50">
                  <span className="text-muted-foreground font-medium">الأجر الشهري المعتمد (الأساس: {settlementPreview.calculationBasis}):</span>
                  <span className="font-bold text-foreground font-mono">
                    {Math.round(settlementPreview.totalMonthlyWage).toLocaleString("ar-SA")} ر.س
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs pb-1.5 border-b border-border/50">
                  <span className="text-muted-foreground font-medium">
                    {separationType === "termination_with_cause"
                      ? "مكافأة نهاية الخدمة (المادة 80 — فصل لسبب مشروع):"
                      : "مكافأة نهاية الخدمة (م84 وم85):"}
                  </span>
                  <span className={`font-bold font-mono ${separationType === "termination_with_cause" ? "text-amber-700" : "text-emerald-600"}`}>
                    {Math.round(settlementPreview.eosbAmount).toLocaleString("ar-SA")} ر.س ({settlementPreview.resignationMultiplier}%)
                  </span>
                </div>
                {separationType === "termination_with_cause" && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    {settlementPreview.legalCitationAr || "المادة 80 من نظام العمل السعودي — لا يستحق مكافأة نهاية خدمة عند الفسخ لسبب مشروع"}
                  </div>
                )}
                {settlementPreview.pendingSalaryAmount > 0 && (
                  <div className="flex justify-between items-center text-xs pb-1.5 border-b border-border/50">
                    <span className="text-muted-foreground font-medium">أجر أيام العمل المستحقة في شهر الخروج:</span>
                    <span className="font-bold text-emerald-600 font-mono">
                      +{Math.round(settlementPreview.pendingSalaryAmount).toLocaleString("ar-SA")} ر.س
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center text-xs pb-1.5 border-b border-border/50">
                  <span className="text-muted-foreground font-medium">حالة إخلاء العهد والأصول:</span>
                  <span className={`font-bold ${isSettlementAssetClearanceComplete ? "text-emerald-600" : "text-amber-700"}`}>
                    {isSettlementAssetClearanceComplete
                      ? "مكتمل (لا توجد عهد غير مُعادة)"
                      : `معلق (${settlementUnreturnedAssets.length} عهدة غير مُعادة)`}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs pb-1.5 border-b border-border/50">
                  <span className="text-muted-foreground font-medium">بدل رصيد الإجازات المستحق ({settlementPreview.leaveBalancePayoutDays} يوم):</span>
                  <span className="font-bold text-emerald-600 font-mono">
                    +{Math.round(settlementPreview.leavePayoutAmount).toLocaleString("ar-SA")} ر.س
                  </span>
                </div>
                {settlementPreview.loanDeductionAmount > 0 && (
                  <div className="flex justify-between items-center text-xs pb-1.5 border-b border-border/50">
                    <span className="text-muted-foreground font-medium">استقطاع السلف القائمة:</span>
                    <span className="font-bold text-destructive font-mono">
                      -{Math.round(settlementPreview.loanDeductionAmount).toLocaleString("ar-SA")} ر.س
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center text-xs pt-1">
                  <span className="font-black text-foreground">صافي المستحق النهائي للمخالصة:</span>
                  <span className="text-sm font-black text-primary font-mono">
                    {Math.round(settlementPreview.netSettlementAmount).toLocaleString("ar-SA")} ر.س
                  </span>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSavingSettlement}
              onClick={() => setIsSettlementModalOpen(false)}
              className="rounded-full text-xs font-bold px-5 h-10"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              onClick={handleSaveSettlement}
              disabled={isSavingSettlement || isCalculatingSettlement || !settlementPreview || Boolean(settlementCalcError)}
              className="rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 h-10 shadow-xs cursor-pointer disabled:opacity-50"
            >
              {isSavingSettlement ? "جاري الاعتماد والترحيل..." : "اعتماد وحفظ المخالصة رسمياً"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 6: Reopen Locked Payroll Run Modal */}
      <Dialog open={isReopenModalOpen} onOpenChange={setIsReopenModalOpen}>
        <DialogContent dir="rtl" className="max-w-md rounded-3xl p-6 border border-border/80 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2 text-foreground">
              <RotateCcw className="h-5 w-5 text-amber-600" />
              إعادة فتح مسير رواتب مقفل
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              وفق ضوابط الحوكمة، يتطلب فتح المسير المقفل توضيح سبب رسمي للتسجيل في سجل التدقيق
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">سبب إعادة الفتح (10 أحرف على الأقل) *</label>
              <textarea
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                rows={3}
                placeholder="مثال: تصحيح ساعات العمل الإضافي لقسم التشغيل بناءً على اعتماد إدارة الموارد البشرية..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-medium"
              />
            </div>
          </div>

          <DialogFooter className="mt-2 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isReopeningRun}
              onClick={() => setIsReopenModalOpen(false)}
              className="rounded-full text-xs font-bold px-5 h-10"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              onClick={async () => {
                if (reopenReason.trim().length < 10) {
                  toast.error("يرجى كتابة سبب واضح لإعادة فتح المسير (10 أحرف على الأقل)");
                  return;
                }
                setIsReopeningRun(true);
                try {
                  const ok = await payrollMutations.reopenPayrollRun(selectedRun.id, reopenReason);
                  if (ok) {
                    setIsReopenModalOpen(false);
                    setReopenReason("");
                  }
                } finally {
                  setIsReopeningRun(false);
                }
              }}
              disabled={isReopeningRun || reopenReason.trim().length < 10}
              className="rounded-full text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white px-6 h-10 shadow-xs cursor-pointer"
            >
              {isReopeningRun ? "جاري الفتح..." : "تأكيد إعادة فتح المسير"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 7: Authoritative Installment Schedule Dialog */}
      {selectedLoanForSchedule && (
        <Dialog open={!!selectedLoanForSchedule} onOpenChange={() => setSelectedLoanForSchedule(null)}>
          <DialogContent dir="rtl" className="max-w-2xl rounded-3xl p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
            <DialogHeader className="pt-1">
              <DialogTitle className="text-base font-black flex items-center gap-2">
                <ListOrdered className="h-5 w-5 text-primary" />
                جدول أقساط السلفة المعتمد والموثق
              </DialogTitle>
              <DialogDescription className="text-xs font-medium text-muted-foreground">
                جدول استقطاع معتمد خادميًا يستقطع تلقائيًا عند اعتماد كل مسيّر شهري
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-xs">
              {isLoadingInstallments ? (
                <div className="p-8 text-center text-muted-foreground">جاري تحميل جدول الأقساط...</div>
              ) : loanInstallments.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground">
                  لا يوجد جدول أقساط بعد (يتم إنشاء الجدول تلقائيًا فور الصرف المالي الفعلي للسلفة)
                </div>
              ) : (
                <div className="rounded-2xl border border-border/80 overflow-x-auto">
                  <table className="w-full text-start text-xs">
                    <thead className="bg-muted/50 border-b border-border/60 text-muted-foreground font-bold">
                      <tr>
                        <th className="p-3">رقم القسط</th>
                        <th className="p-3">فترة الاستحقاق</th>
                        <th className="p-3">تاريخ الاستحقاق</th>
                        <th className="p-3">المبلغ</th>
                        <th className="p-3">المستقطع</th>
                        <th className="p-3">المتبقي</th>
                        <th className="p-3">الحالة</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40 font-mono">
                      {loanInstallments.map((inst) => {
                        const statusBadge =
                          inst.status === "deducted"
                            ? { label: "تم الاستقطاع", color: "bg-emerald-100 text-emerald-800" }
                            : inst.status === "early_settled"
                            ? { label: "سداد مبكر", color: "bg-blue-100 text-blue-800" }
                            : { label: "معلق", color: "bg-amber-100 text-amber-800" };
                        return (
                          <tr key={inst.id} className="hover:bg-muted/20">
                            <td className="p-3 font-bold">#{inst.installmentNumber}</td>
                            <td className="p-3">{inst.duePayrollPeriod}</td>
                            <td className="p-3">{inst.dueDate}</td>
                            <td className="p-3 font-bold">{inst.principalAmount.toLocaleString()} ر.س</td>
                            <td className="p-3 text-emerald-600">{inst.deductedAmount.toLocaleString()} ر.س</td>
                            <td className="p-3 text-destructive">{inst.remainingBalance.toLocaleString()} ر.س</td>
                            <td className="p-3">
                              <Badge variant="outline" className={`text-[10px] rounded-full px-2 font-bold ${statusBadge.color}`}>
                                {statusBadge.label}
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

            <DialogFooter className="mt-2 gap-2.5">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedLoanForSchedule(null)}
                className="rounded-full text-xs font-bold px-6 h-9"
              >
                إغلاق
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL 8: Separation / Resignation Initiation Dialog */}
      <Dialog open={isSeparationModalOpen} onOpenChange={setIsSeparationModalOpen}>
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <UserX className="h-5 w-5 text-primary" />
              بدء إجراء إنهاء خدمة / استقالة
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              يبدأ هذا الإجراء دورة إخلاء الطرف وحصر العهد والأصول وحساب المستحقات
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">الموظف المعني *</label>
              <select
                value={sepEmpId}
                onChange={(e) => setSepEmpId(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
              >
                <option value="">اختر الموظف...</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstNameAr} {emp.lastNameAr} ({emp.employeeNo}) — {emp.jobTitleAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">نوع إنهاء الخدمة / السبب النظامي *</label>
              <select
                value={sepType}
                onChange={(e) => setSepType(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="">اختر سبب إنهاء الخدمة...</option>
                <option value="contract_expiration">انتهاء مدة العقد (مادة 84 - استحقاق كامل)</option>
                <option value="resignation">استقالة اختيارية (مادة 85 - سلم الاستقالة)</option>
                <option value="termination">إنهاء خدمات من طرف المنشأة</option>
                <option value="termination_with_cause">فسخ العقد لسبب مشروع (مادة 80 - بدون مكافأة)</option>
                <option value="retirement">تقاعد نظامي</option>
                <option value="other">أسباب أخرى</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">آخر يوم عمل فعلي *</label>
              <input
                type="date"
                value={sepLastWorkingDay}
                onChange={(e) => setSepLastWorkingDay(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-bold"
              >
              </input>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="sepNoticeServed"
                checked={sepNoticeServed}
                onChange={(e) => setSepNoticeServed(e.target.checked)}
                className="rounded border-border"
              />
              <label htmlFor="sepNoticeServed" className="font-semibold text-foreground cursor-pointer">
                تم قضاء فترة الإشعار النظامية كاملة
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">سبب ومبررات إنهاء الخدمة *</label>
              <textarea
                rows={3}
                value={sepReason}
                onChange={(e) => setSepReason(e.target.value)}
                placeholder="اكتب أسباب ومبررات إنهاء الخدمة بالتفصيل..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isInitiatingSep}
              onClick={() => setIsSeparationModalOpen(false)}
              className="rounded-full text-xs font-bold px-5 h-10"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              onClick={handleInitiateSeparation}
              disabled={isInitiatingSep || !separationReady}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-10 shadow-xs cursor-pointer"
            >
              {isInitiatingSep ? "جاري البدء..." : "تأكيد وبدء إجراءات إنهاء الخدمة"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 9: Saudi 7-Bank WPS & Mudad Export Modal */}
      <SaudiBankWpsExportModal
        open={isBankWpsModalOpen}
        onOpenChange={setIsBankWpsModalOpen}
        run={selectedRun}
        details={selectedRunDetails}
        employees={employees}
        establishmentId={companyEstablishmentId}
        employerBankCode={companyEmployerBankCode}
      />

      {/* MODAL 10: Printable Saudi Labor Law EOSB Settlement & Clearance Letter */}
      <SettlementClearanceLetterModal
        open={Boolean(printableSettlement)}
        onOpenChange={(open) => {
          if (!open) setPrintableSettlement(null);
        }}
        settlement={printableSettlement}
        companyNameAr={company.legalNameAr}
        companyNameEn={company.legalNameEn}
        crNumber={company.crNumber}
        currency={company.currency || "SAR"}
      />
    </div>
  );
};
