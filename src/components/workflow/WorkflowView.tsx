import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../../lib/auth/AuthContext";
import { supabase } from "../../integrations/supabase/client";
import { eligiblePeer, requestProblem } from "./workflow-form";
import { canSubmitSelection } from "./inbox-selection";
import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { CentralizedSetupRedirectBanner } from "../setup/CentralizedSetupRedirectBanner";
import { useApp } from "../../lib/context/AppContext";
import { canAccessSetup, canManageModule } from "../../lib/auth/permissions";
import type {
  RequestCategory,
  ServiceRequest,
  ApprovalChain,
  ApprovalStep,
  DelegationRule,
} from "../../types";
import { IconSymbol } from "../ui/IconSymbol";
import {
  CheckCircle2,
  XCircle,
  RotateCcw,
  Clock,
  Plus,
  Layers,
  Send,
  FileCheck,
  Trash2,
  Calendar,
  CalendarDays,
  UserCheck,
  Users,
  Search,
  CheckSquare,
  Square,
  ArrowLeftRight,
  AlertCircle,
  FileText,
  Receipt,
  Wallet,
  ClockAlert,
  Laptop,
  UserX,
  Settings,
  HandCoins,
  Sparkles,
  Landmark,
  LayoutGrid,
  ArrowRight,
  ChevronLeft,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../ui/dialog";
import {
  useApprovalInbox,
  useMyRequests,
  useApprovalChains,
  useMyDelegations,
  useWorkflowKpis,
  useWorkflowEngineMutations,
  CANONICAL_REQUEST_CATALOG,
  REQUEST_SERVICE_GROUPS,
  getRequestCatalogItem,
} from "../../lib/domains/workflow";
import { useMyLeaveBalances, findPrimaryAnnualLeaveBalance } from "../../lib/domains/leaves";
import { useLoans } from "../../lib/domains/loans";
import { useAttendancePolicies } from "../../lib/domains/attendance";
import {
  calculateDailyOvertimeFromAttendance,
  calculateBiometricPermissionFromAttendance,
  inspectBiometricDayForCorrection,
  fetchEmployeeDailyAttendanceForOvertime,
} from "../../lib/domains/attendance/overtime-calculator";
import {
  ManagedAttachmentUploader,
  ManagedAttachmentViewerList,
  extractManagedAttachmentsFromPayload,
} from "../shared/ManagedAttachmentUploader";
import { rollbackUploadedFile } from "../../lib/storage/storage-service";
import type { ManagedAttachmentRef } from "../../lib/storage/storage-types";
import { WorkflowEmbeddedLeavesPanel } from "./WorkflowEmbeddedLeavesPanel";
import { WorkflowEmbeddedLoansPanel } from "./WorkflowEmbeddedLoansPanel";

type WorkflowTabKey =
  | "catalog"
  | "inbox"
  | "my_requests"
  | "leaves"
  | "loans"
  | "chains"
  | "delegations";

const PAYLOAD_KEY_LABELS_AR: Record<string, string> = {
  serviceTitleAr: "نوع الخدمة",
  reason: "التفاصيل والمبرر",
  startDate: "تاريخ البداية / الطلب",
  endDate: "تاريخ النهاية",
  days: "المدة (أيام / ساعات)",
  totalDays: "إجمالي الأيام",
  overtimeFormattedAr: "إجمالي العمل الإضافي المحتسب",
  overtimeMinutes: "العمل الإضافي (بالدقائق)",
  overtimeHours: "العمل الإضافي (بالساعات)",
  permissionDurationAr: "المدة المرصودة تلقائياً من البصمة",
  permissionMinutes: "مدة الإذن / المخالفة (بالدقائق)",
  biometricDiagnosisAr: "تشخيص تقرير البصمة",
  lateMinutes: "دقائق التأخير المرصودة",
  earlyDepartureMinutes: "دقائق الانصراف المبكر المرصودة",
  shiftWindowAr: "الوردية المعتمدة",
  actualPunchWindowAr: "الحضور والانصراف الفعلي",
  overtimeRateTypeAr: "فئة المعامل النظامي",
  amount: "المبلغ المطلوب (ر.س)",
  installmentsCount: "عدد الأقساط",
  subtype: "التصنيف الفرعي",
  dependentName: "اسم المرافق",
  dependentRelation: "صلة القرابة",
  dependentIdNumber: "رقم الهوية / الجواز",
  targetAuthority: "الجهة الموجه لها الخطاب",
  includeSalary: "تضمين تفاصيل الراتب",
  certificateLanguage: "لغة الخطاب",
  assetType: "نوع العهدة / الجهاز",
  requestSubject: "عنوان الطلب",
  expenseCategory: "فئة المصروف",
  decisionNote: "ملاحظة القرار",
};

const HIDDEN_PAYLOAD_KEYS = new Set([
  "request_type",
  "approval_chain_id",
  "decidedAt",
  "attachments",
  "attachmentUrls",
  "overtimeRateType",
  "overtimeRateMultiplier",
  "overtimeSource",
]);

export const WorkflowView: React.FC = () => {
  const {
    currentRole,
    currentUser,
    company,
    shifts,
    workLocations,
    attendanceRecords,
    loans: contextLoans,
    t,
    openEmployeeProfile,
    isSaving,
  } = useApp();
  const { policy: activeAttendancePolicy } = useAttendancePolicies();

  const navigate = useNavigate();
  const location = useLocation();
  const canApprove = canManageModule(currentRole, "workflow");
  const isEmployeeSelfMode = !canApprove && currentRole === "employee";

  const [activeTab, setActiveTab] = useState<WorkflowTabKey>(() => {
    const params = new URLSearchParams(
      typeof window !== "undefined" ? window.location.search : "",
    );
    const tabParam = params.get("tab") as WorkflowTabKey | null;
    if (
      tabParam &&
      ["catalog", "inbox", "my_requests", "leaves", "loans", "chains", "delegations"].includes(
        tabParam,
      )
    ) {
      return tabParam;
    }
    return canApprove ? "inbox" : "catalog";
  });

  // Service Catalog Search (clean single search without noisy filter pills)
  const [catalogSearch, setCatalogSearch] = useState("");

  // Personal leave balance & loans summary (for unified employee experience inside Workflows)
  const { balances: myLeaveBalances } = useMyLeaveBalances(undefined, currentUser?.id);
  const annualLeaveBalance = useMemo(
    () => findPrimaryAnnualLeaveBalance(myLeaveBalances),
    [myLeaveBalances],
  );
  const { data: liveLoansRes } = useLoans({ page: 1, pageSize: 30 });
  const myActiveLoans = useMemo(() => {
    const source = liveLoansRes?.data?.length ? liveLoansRes.data : contextLoans;
    if (!currentUser?.id) return [];
    return source.filter(
      (loan) =>
        loan.employeeId === currentUser.id &&
        ["active", "approved", "disbursement_pending", "pending_approval", "submitted"].includes(
          String(loan.status),
        ),
    );
  }, [liveLoansRes?.data, contextLoans, currentUser?.id]);

  // Pagination & Filter States for Inbox
  const [inboxPage, setInboxPage] = useState(1);
  const [inboxSearch, setInboxSearch] = useState("");
  const [inboxCategoryFilter, setInboxCategoryFilter] = useState<string>("all");
  const [selectedRequestIds, setSelectedRequestIds] = useState<string[]>([]);

  // Pagination & Filter States for My Requests
  const [myPage, setMyPage] = useState(1);
  const [mySearch, setMySearch] = useState("");
  const [myCategoryFilter, setMyCategoryFilter] = useState<string>("all");
  const [myStatusFilter, setMyStatusFilter] = useState<string>("all");

  // Server Queries (Authoritative - Item 2 & 3)
  const { data: inboxData, isLoading: isInboxLoading, isError: inboxError, isFetching: inboxFetching, refetch: retryInbox } = useApprovalInbox({
    page: inboxPage,
    pageSize: 15,
    search: inboxSearch,
    type: inboxCategoryFilter,
  });

  const { data: myRequestsData, isLoading: isMyRequestsLoading, isError: myRequestsError, refetch: retryMyRequests } = useMyRequests({
    page: myPage,
    pageSize: 15,
    search: mySearch,
    type: myCategoryFilter,
    status: myStatusFilter,
  });

  const { data: approvalChains = [], isLoading: isChainsLoading, isError: chainsError } = useApprovalChains();
  const { data: delegationRules = [], isLoading: isDelegationsLoading } = useMyDelegations();
  const { data: kpis } = useWorkflowKpis();
  const mutations = useWorkflowEngineMutations();

  const inboxRequests = inboxData?.data || [];
  const myRequests = myRequestsData?.data || [];

  const inboxScope = JSON.stringify([activeTab, inboxPage, inboxSearch, inboxCategoryFilter, inboxRequests.map((r) => r.id)]);
  const [selectionScope, setSelectionScope] = useState(inboxScope);
  if (selectionScope !== inboxScope) {
    setSelectionScope(inboxScope);
    setSelectedRequestIds([]);
  }
  const allowBulk = canApprove && canSubmitSelection(selectedRequestIds, inboxRequests, isSaving || inboxFetching || inboxError);

  // Selected Request for Detail Modal
  const [selectedRequest, setSelectedRequest] = useState<ServiceRequest | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [internalNote, setInternalNote] = useState("");

  // Modals
  const [isNewRequestOpen, setIsNewRequestOpen] = useState(false);
  const [isNewChainOpen, setIsNewChainOpen] = useState(false);
  const [isNewDelegationOpen, setIsNewDelegationOpen] = useState(false);
  const [isResubmitOpen, setIsResubmitOpen] = useState(false);
  const [isWithdrawOpen, setIsWithdrawOpen] = useState(false);
  const [requestToResubmit, setRequestToResubmit] = useState<ServiceRequest | null>(null);
  const [requestToWithdraw, setRequestToWithdraw] = useState<ServiceRequest | null>(null);
  const [withdrawReason, setWithdrawReason] = useState("");

  // New Request Form State
  const [reqType, setReqType] = useState<RequestCategory>("leave");
  const [reqReason, setReqReason] = useState("");
  const [reqStartDate, setReqStartDate] = useState("");
  const [reqEndDate, setReqEndDate] = useState("");
  const [reqDays, setReqDays] = useState<number | "">("");
  const [reqAmount, setReqAmount] = useState<number | "">("");
  const [reqInstallments, setReqInstallments] = useState<number | "">(6);
  const [reqSubtype, setReqSubtype] = useState("");
  const [reqSubject, setReqSubject] = useState("");
  const [reqDependentName, setReqDependentName] = useState("");
  const [reqDependentRelation, setReqDependentRelation] = useState("زوج / زوجة");
  const [reqDependentIdNumber, setReqDependentIdNumber] = useState("");
  const [reqTargetAuthority, setReqTargetAuthority] = useState("");
  const [reqIncludeSalary, setReqIncludeSalary] = useState<"yes" | "no">("yes");
  const [reqCertLanguage, setReqCertLanguage] = useState<"ar" | "en" | "both">("ar");
  const [reqAttachments, setReqAttachments] = useState<ManagedAttachmentRef[]>([]);

  const resetNewRequestFields = () => {
    setReqReason("");
    setReqStartDate("");
    setReqEndDate("");
    setReqDays("");
    setReqAmount("");
    setReqInstallments(6);
    setReqSubtype("");
    setReqSubject("");
    setReqDependentName("");
    setReqDependentRelation("زوج / زوجة");
    setReqDependentIdNumber("");
    setReqTargetAuthority("");
    setReqIncludeSalary("yes");
    setReqCertLanguage("ar");
    setReqAttachments([]);
  };

  const handleCloseNewRequestModal = async (open: boolean) => {
    if (!open && reqAttachments.length > 0 && !isSaving) {
      for (const att of reqAttachments) {
        await rollbackUploadedFile({
          bucket: att.bucket,
          objectPath: att.storagePath,
          fileId: att.fileId || undefined,
          reason: "request_modal_cancelled",
        });
      }
      setReqAttachments([]);
    }
    setIsNewRequestOpen(open);
  };

  const openNewRequestForType = (code: RequestCategory) => {
    setReqType(code);
    resetNewRequestFields();
    setIsNewRequestOpen(true);
  };

  // Sync URL ?tab=... and ?requestType=... query params (e.g. from Dashboard/CommandPalette shortcuts)
  useEffect(() => {
    const searchStr =
      typeof location.searchStr === "string"
        ? location.searchStr
        : typeof window !== "undefined"
          ? window.location.search
          : "";
    const params = new URLSearchParams(searchStr);
    const tabParam = params.get("tab") as WorkflowTabKey | null;
    if (
      tabParam &&
      ["catalog", "inbox", "my_requests", "leaves", "loans", "chains", "delegations"].includes(
        tabParam,
      )
    ) {
      if ((tabParam === "chains" || tabParam === "delegations") && !canApprove) {
        setActiveTab("catalog");
      } else {
        setActiveTab(tabParam);
      }
    }
    const requestTypeParam = params.get("requestType") as RequestCategory | null;
    if (requestTypeParam && CANONICAL_REQUEST_CATALOG.some((c) => c.code === requestTypeParam)) {
      if (requestTypeParam === "leave") {
        setActiveTab("leaves");
      } else if (requestTypeParam === "loan_advance") {
        setActiveTab("loans");
      } else {
        setActiveTab("catalog");
        setReqType(requestTypeParam);
        resetNewRequestFields();
        setIsNewRequestOpen(true);
      }
    }
  }, [location.searchStr, canApprove]);

  // Resubmit Form State
  const [resubmitReason, setResubmitReason] = useState("");
  const [resubmitNote, setResubmitNote] = useState("");
  const [resubmitAttachments, setResubmitAttachments] = useState<ManagedAttachmentRef[]>([]);

  // Live Biometric Attendance & Shift Auto-Calculator for Overtime, Permissions (Late/Early/Remote/Mission), & Punch Corrections
  const isBiometricTimeRequest =
    reqType === "overtime" ||
    reqType === "permission_request" ||
    reqType === "attendance_correction";

  const biometricAttendanceQuery = useQuery({
    queryKey: ["workflow-biometric-attendance", currentUser?.id, reqStartDate],
    enabled: Boolean(isNewRequestOpen && isBiometricTimeRequest && reqStartDate && currentUser?.id),
    queryFn: () =>
      fetchEmployeeDailyAttendanceForOvertime(
        currentUser?.id || "",
        reqStartDate,
        attendanceRecords,
      ),
    staleTime: 15_000,
  });

  const overtimeAnalysis = useMemo(() => {
    if (reqType !== "overtime" || !reqStartDate) return null;
    return calculateDailyOvertimeFromAttendance({
      workDate: reqStartDate,
      employee: currentUser,
      shifts,
      workLocations,
      company,
      attendanceSnapshot: biometricAttendanceQuery.data ?? null,
      attendancePolicy: activeAttendancePolicy,
    });
  }, [
    reqType,
    reqStartDate,
    currentUser,
    shifts,
    workLocations,
    company,
    biometricAttendanceQuery.data,
    activeAttendancePolicy,
  ]);

  const effectivePermissionSubtype = reqSubtype || "استئذان خروج مبكر";

  const permissionAnalysis = useMemo(() => {
    if (reqType !== "permission_request" || !reqStartDate) return null;
    return calculateBiometricPermissionFromAttendance({
      workDate: reqStartDate,
      subtype: effectivePermissionSubtype,
      employee: currentUser,
      shifts,
      workLocations,
      company,
      attendanceSnapshot: biometricAttendanceQuery.data ?? null,
      attendancePolicy: activeAttendancePolicy,
    });
  }, [
    reqType,
    reqStartDate,
    effectivePermissionSubtype,
    currentUser,
    shifts,
    workLocations,
    company,
    biometricAttendanceQuery.data,
    activeAttendancePolicy,
  ]);

  const correctionDiagnosis = useMemo(() => {
    if (reqType !== "attendance_correction" || !reqStartDate) return null;
    return inspectBiometricDayForCorrection({
      workDate: reqStartDate,
      employee: currentUser,
      shifts,
      workLocations,
      company,
      attendanceSnapshot: biometricAttendanceQuery.data ?? null,
      attendancePolicy: activeAttendancePolicy,
    });
  }, [
    reqType,
    reqStartDate,
    currentUser,
    shifts,
    workLocations,
    company,
    biometricAttendanceQuery.data,
    activeAttendancePolicy,
  ]);

  useEffect(() => {
    if (reqType === "overtime") {
      if (!reqStartDate || !overtimeAnalysis) {
        setReqDays("");
        return;
      }
      setReqDays(overtimeAnalysis.overtimeMinutes > 0 ? overtimeAnalysis.overtimeHours : "");
    } else if (reqType === "permission_request") {
      if (!reqStartDate || !permissionAnalysis) {
        setReqDays("");
        return;
      }
      setReqDays(permissionAnalysis.durationMinutes > 0 ? permissionAnalysis.durationMinutes : "");
    } else if (reqType === "attendance_correction") {
      if (!reqStartDate || !correctionDiagnosis) {
        setReqDays("");
        return;
      }
      setReqDays(
        correctionDiagnosis.discrepancyMinutes > 0 ? correctionDiagnosis.discrepancyMinutes : "",
      );
    }
  }, [reqType, reqStartDate, overtimeAnalysis, permissionAnalysis, correctionDiagnosis]);

  // New Chain Designer State
  const [chainNameAr, setChainNameAr] = useState("");
  const [chainCategory, setChainCategory] = useState<RequestCategory>("leave");
  const [chainScope, setChainScope] = useState<ApprovalChain["scopeType"]>("all_employees");
  const [chainPriority, setChainPriority] = useState<number>(100);
  const [chainSteps, setChainSteps] = useState<ApprovalStep[]>([
    {
      sequence: 1,
      stepNameAr: "موافقة المدير المباشر",
      stepNameEn: "Direct Manager Approval",
      resolverType: "direct_manager",
    },
    {
      sequence: 2,
      stepNameAr: "موافقة مدير الموارد البشرية",
      stepNameEn: "HR Manager Approval",
      resolverType: "hr_manager",
    },
  ]);

  // New Delegation State (Dynamic dates, no hardcoded year)
  const [delegateEmpId, setDelegateEmpId] = useState("");
  const [delStartDate, setDelStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [delEndDate, setDelEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [delScope, setDelScope] = useState<DelegationRule["scope"] | "">("");
  const [delReason, setDelReason] = useState("");

  const { session } = useAuth();
  const uid = session?.user.id;
  const routing = useQuery({
    queryKey: ["workflow-routing", uid, isNewDelegationOpen],
    enabled: Boolean(uid && (isNewRequestOpen || isNewDelegationOpen)),
    queryFn: async () => {
      if (!uid) throw new Error("يلزم تسجيل الدخول");
      const owner = await supabase.from("employees").select("id,user_id,company_id,manager_id,status")
        .eq("user_id", uid).maybeSingle();
      if (owner.error) throw owner.error;
      const me = owner.data;
      if (!me?.company_id || me.status !== "active") return null;
      let query = supabase.from("employees").select("id,full_name,user_id,company_id,status")
        .eq("company_id", me.company_id).eq("status", "active").not("user_id", "is", null);
      if (!isNewDelegationOpen) query = query.eq("id", me.manager_id || me.id);
      const result = await query.order("full_name");
      if (result.error) throw result.error;
      const peers = result.data.filter(person => eligiblePeer(person, me));
      return { peers, manager: peers.find(person => person.id === me.manager_id) };
    },
  });
  const peers = routing.data?.peers ?? [];
  const activeChains = approvalChains.filter(chain => chain.status === "active" && chain.steps.length > 0);
  const routes = activeChains.filter(chain => chain.requestType === reqType);
  const routeNotice = routing.isFetching || isChainsLoading ? "جارٍ التحقق من مسار الاعتماد…"
    : routing.isError || chainsError ? "تعذر التحقق من إعدادات الاعتماد"
    : !routes.length ? "لا يوجد مسار اعتماد نشط لهذا النوع. راجع إعدادات مسارات الاعتماد."
    : !routing.data ? "يلزم ربط الحساب بموظف نشط ومنشأة."
    : routes.every(chain => chain.steps.some(step => step.resolverType === "direct_manager")) && !routing.data.manager
      ? "لا يوجد مدير مباشر مؤهل مرتبط بالموظف." : "";
  const validation =
    reqType === "overtime"
      ? !reqStartDate
        ? "حدّد تاريخ يوم العمل الإضافي لحساب الساعات تلقائياً من البصمة"
        : biometricAttendanceQuery.isFetching
          ? "جارٍ فحص سجل الحضور والانصراف والوردية لهذا اليوم..."
          : !overtimeAnalysis || overtimeAnalysis.overtimeMinutes <= 0
            ? overtimeAnalysis?.summaryMessageAr ||
              "لا توجد ساعات عمل إضافي مرصودة من البصمة لهذا التاريخ"
            : ""
      : reqType === "permission_request"
        ? !reqStartDate
          ? "حدّد تاريخ اليوم المعني لاستخراج الدقائق تلقائياً من تقرير البصمة"
          : biometricAttendanceQuery.isFetching
            ? "جارٍ قراءة سجل البصمة ومطابقته مع الوردية المعتمدة..."
            : !permissionAnalysis || !permissionAnalysis.canSubmit
              ? permissionAnalysis?.summaryMessageAr ||
                "لا توجد مخالفة تأخير أو انصراف مبكر مرصودة في تقرير البصمة لهذا التاريخ"
              : ""
        : reqType === "attendance_correction"
          ? !reqStartDate
            ? "حدّد تاريخ اليوم المراد تصحيح بصمته"
            : biometricAttendanceQuery.isFetching
              ? "جارٍ فحص تقرير البصمة لهذا التاريخ..."
              : ""
          : requestProblem(reqType, reqStartDate, reqEndDate, reqAmount, reqDays);
  const delegationNotice = routing.isFetching || isChainsLoading ? "جارٍ التحقق من إعدادات التفويض…"
    : routing.isError || chainsError ? "تعذر التحقق من إعدادات التفويض"
    : !activeChains.length ? "لا يوجد مسار اعتماد نشط للتفويض."
    : !peers.length ? "لا يوجد موظف بديل نشط بحساب مستقل في نفس المنشأة." : "";

  // Bulk Selection Handlers
  const handleToggleSelectAll = () => {
    if (selectedRequestIds.length === inboxRequests.length) {
      setSelectedRequestIds([]);
    } else {
      setSelectedRequestIds(inboxRequests.map((r) => r.id));
    }
  };

  const handleToggleSelectOne = (id: string) => {
    setSelectedRequestIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleBulkApprove = async () => {
    if (!allowBulk) return;
    const res = await mutations.bulkDecide(
      selectedRequestIds,
      "approved",
      "تم الاعتماد السريع ضمن دفعة الاعتمادات المجمعة المعتمدة",
    );
    if (res.ok) {
      setSelectedRequestIds([]);
    }
  };

  const handleApprove = async (id: string) => {
    if (isSaving) return;
    const ok = await mutations.decideRequest(
      id,
      "approved",
      decisionNote || "تمت الموافقة والاعتماد الإلكتروني الموثق",
      internalNote || undefined,
    );
    if (ok) {
      setSelectedRequest(null);
      setDecisionNote("");
      setInternalNote("");
    }
  };

  const handleReject = async (id: string) => {
    if (isSaving) return;
    if (!decisionNote.trim()) {
      toast.error("يرجى كتابة سبب أو مبرر الرفض");
      return;
    }
    const ok = await mutations.decideRequest(
      id,
      "rejected",
      decisionNote,
      internalNote || undefined,
    );
    if (ok) {
      setSelectedRequest(null);
      setDecisionNote("");
      setInternalNote("");
    }
  };

  const handleReturn = async (id: string) => {
    if (isSaving) return;
    if (!decisionNote.trim()) {
      toast.error("يرجى كتابة الملاحظات والمستندات المطلوبة لإعادة الطلب");
      return;
    }
    const ok = await mutations.decideRequest(
      id,
      "returned",
      decisionNote,
      internalNote || undefined,
    );
    if (ok) {
      setSelectedRequest(null);
      setDecisionNote("");
      setInternalNote("");
    }
  };

  const handleCreateNewRequest = async () => {
    if (isSaving || routeNotice || validation) return;
    if (!reqReason.trim()) {
      toast.error("يرجى كتابة تفاصيل ومبررات الطلب");
      return;
    }

    const catalogItem = getRequestCatalogItem(reqType);
    const payload: Record<string, unknown> = {
      serviceTitleAr: catalogItem.nameAr,
      reason: reqReason.trim(),
    };

    if (
      ["leave", "attendance_correction", "overtime", "permission_request", "dependents_request", "resignation"].includes(
        reqType,
      ) &&
      reqStartDate
    ) {
      payload.startDate = reqStartDate;
    }
    if (reqType === "leave" && reqEndDate) payload.endDate = reqEndDate;
    if (reqType === "overtime" && overtimeAnalysis && overtimeAnalysis.overtimeMinutes > 0) {
      payload.days = overtimeAnalysis.overtimeHours;
      payload.overtimeMinutes = overtimeAnalysis.overtimeMinutes;
      payload.overtimeHours = overtimeAnalysis.overtimeHours;
      payload.overtimeFormattedAr = overtimeAnalysis.overtimeFormattedAr;
      payload.shiftWindowAr = overtimeAnalysis.isRestDay
        ? "يوم راحة أسبوعية"
        : `${overtimeAnalysis.shiftStartFormatted} – ${overtimeAnalysis.shiftEndFormatted}`;
      if (overtimeAnalysis.actualInFormatted || overtimeAnalysis.actualOutFormatted) {
        payload.actualPunchWindowAr = `${overtimeAnalysis.actualInFormatted || "—"} – ${overtimeAnalysis.actualOutFormatted || "—"}`;
      }
      payload.overtimeRateType = overtimeAnalysis.rateType;
      payload.overtimeRateMultiplier = overtimeAnalysis.rateMultiplier;
      payload.overtimeRateTypeAr =
        overtimeAnalysis.rateType === "holiday_200"
          ? `عطلة / راحة أسبوعية (${Math.round(overtimeAnalysis.rateMultiplier * 100)}%)`
          : `يوم عمل عادي (${Math.round(overtimeAnalysis.rateMultiplier * 100)}%)`;
      payload.overtimeSource = overtimeAnalysis.source;
    } else if (reqType === "permission_request" && permissionAnalysis && permissionAnalysis.canSubmit) {
      payload.subtype = permissionAnalysis.subtype;
      payload.days = permissionAnalysis.durationHours;
      payload.permissionMinutes = permissionAnalysis.durationMinutes;
      payload.permissionDurationAr = permissionAnalysis.durationFormattedAr;
      payload.shiftWindowAr = `${permissionAnalysis.shiftStartFormatted} – ${permissionAnalysis.shiftEndFormatted}`;
      if (permissionAnalysis.actualInFormatted || permissionAnalysis.actualOutFormatted) {
        payload.actualPunchWindowAr = `${permissionAnalysis.actualInFormatted || "—"} – ${permissionAnalysis.actualOutFormatted || "—"}`;
      }
      payload.overtimeSource = permissionAnalysis.source;
    } else if (reqType === "attendance_correction" && correctionDiagnosis) {
      payload.biometricDiagnosisAr = correctionDiagnosis.diagnosisBadgeAr;
      payload.shiftWindowAr = correctionDiagnosis.isRestDay
        ? "يوم راحة أسبوعية"
        : `${correctionDiagnosis.shiftStartFormatted} – ${correctionDiagnosis.shiftEndFormatted}`;
      payload.actualPunchWindowAr =
        correctionDiagnosis.actualInFormatted || correctionDiagnosis.actualOutFormatted
          ? `${correctionDiagnosis.actualInFormatted || "غير مسجلة"} – ${correctionDiagnosis.actualOutFormatted || "غير مسجلة"}`
          : "لم تُسجّل بصمات";
      if (correctionDiagnosis.lateMinutes > 0) {
        payload.lateMinutes = correctionDiagnosis.lateMinutes;
      }
      if (correctionDiagnosis.earlyDepartureMinutes > 0) {
        payload.earlyDepartureMinutes = correctionDiagnosis.earlyDepartureMinutes;
      }
      payload.overtimeSource = correctionDiagnosis.source;
    }
    if (
      ["expense_claim", "loan_advance", "aid_allowance"].includes(reqType) &&
      reqAmount !== ""
    ) {
      payload.amount = Number(reqAmount);
    }
    if (reqType === "loan_advance" && reqInstallments !== "") {
      payload.installmentsCount = Number(reqInstallments);
    }
    if (reqSubtype.trim()) {
      if (reqType === "asset_request") payload.assetType = reqSubtype.trim();
      else if (reqType === "expense_claim") payload.expenseCategory = reqSubtype.trim();
      else payload.subtype = reqSubtype.trim();
    }
    if (reqType === "general" && reqSubject.trim()) {
      payload.requestSubject = reqSubject.trim();
    }
    if (reqType === "dependents_request") {
      if (reqDependentName.trim()) payload.dependentName = reqDependentName.trim();
      if (reqDependentRelation.trim()) payload.dependentRelation = reqDependentRelation.trim();
      if (reqDependentIdNumber.trim()) payload.dependentIdNumber = reqDependentIdNumber.trim();
    }
    if (reqType === "salary_certificate") {
      if (reqTargetAuthority.trim()) payload.targetAuthority = reqTargetAuthority.trim();
      payload.includeSalary = reqIncludeSalary === "yes" ? "نعم — مع تفاصيل الراتب" : "لا — بدون تفاصيل الراتب";
      payload.certificateLanguage =
        reqCertLanguage === "both"
          ? "عربي + إنجليزي"
          : reqCertLanguage === "en"
            ? "إنجليزي"
            : "عربي";
    }
    if (reqAttachments.length > 0) {
      payload.attachments = reqAttachments;
      payload.attachmentUrls = reqAttachments.map((a) => a.storagePath);
    }

    const ok = await mutations.submitRequest({
      type: reqType,
      payload,
    });

    if (ok) {
      setIsNewRequestOpen(false);
      resetNewRequestFields();
      if (activeTab === "catalog") {
        setActiveTab("my_requests");
      }
    }
  };

  const handleOpenResubmit = (req: ServiceRequest) => {
    setRequestToResubmit(req);
    setResubmitReason(String(req.payload.reason || ""));
    setResubmitNote("");
    setResubmitAttachments(extractManagedAttachmentsFromPayload(req.payload).managed);
    setIsResubmitOpen(true);
  };

  const handleConfirmResubmit = async () => {
    if (!requestToResubmit || isSaving) return;
    if (!resubmitReason.trim()) {
      toast.error("يرجى إدخال تفاصيل ومبررات الطلب بعد التعديل");
      return;
    }

    const updatedPayload: Record<string, unknown> = {
      ...requestToResubmit.payload,
      reason: resubmitReason.trim(),
    };
    if (resubmitAttachments.length > 0) {
      updatedPayload.attachments = resubmitAttachments;
      updatedPayload.attachmentUrls = resubmitAttachments.map((a) => a.storagePath);
    } else {
      delete updatedPayload.attachments;
      delete updatedPayload.attachmentUrls;
    }

    const ok = await mutations.resubmitRequest(
      requestToResubmit.id,
      updatedPayload,
      resubmitNote.trim() || undefined,
    );

    if (ok) {
      setIsResubmitOpen(false);
      setRequestToResubmit(null);
      setResubmitReason("");
      setResubmitNote("");
      setResubmitAttachments([]);
    }
  };

  const handleOpenWithdraw = (req: ServiceRequest) => {
    setRequestToWithdraw(req);
    setWithdrawReason("");
    setIsWithdrawOpen(true);
  };

  const handleConfirmWithdraw = async () => {
    if (!requestToWithdraw || isSaving) return;
    if (!withdrawReason.trim()) {
      toast.error("يرجى تحديد سبب سحب الطلب");
      return;
    }

    const ok = await mutations.withdrawRequest(requestToWithdraw.id, withdrawReason.trim());
    if (ok) {
      setIsWithdrawOpen(false);
      setRequestToWithdraw(null);
      setWithdrawReason("");
    }
  };

  const handleAddStepToChain = () => {
    const nextSeq = chainSteps.length + 1;
    setChainSteps((prev) => [
      ...prev,
      {
        sequence: nextSeq,
        stepNameAr: `المستوى ${nextSeq}: موافقة الإدارة`,
        stepNameEn: `Level ${nextSeq} Approval`,
        resolverType: "department_head",
      },
    ]);
  };

  const handleRemoveStepFromChain = (index: number) => {
    if (chainSteps.length <= 1) {
      toast.error("يجب أن يحتوي مسار الاعتماد على خطوة واحدة على الأقل");
      return;
    }
    const updated = chainSteps.filter((_, idx) => idx !== index);
    setChainSteps(updated.map((s, idx) => ({ ...s, sequence: idx + 1 })));
  };

  const handleCreateNewChain = async () => {
    if (!chainNameAr.trim()) {
      toast.error("يرجى كتابة اسم مسار الاعتماد");
      return;
    }

    const ok = await mutations.saveChain({
      name_ar: chainNameAr.trim(),
      name_en: chainNameAr.trim(),
      request_type: chainCategory,
      scope_type: chainScope,
      priority: chainPriority,
      steps: chainSteps,
      is_default: false,
    });

    if (ok) {
      setIsNewChainOpen(false);
      setChainNameAr("");
      setChainPriority(100);
      setChainSteps([
        {
          sequence: 1,
          stepNameAr: "موافقة المدير المباشر",
          stepNameEn: "Direct Manager Approval",
          resolverType: "direct_manager",
        },
        {
          sequence: 2,
          stepNameAr: "موافقة مدير الموارد البشرية",
          stepNameEn: "HR Manager Approval",
          resolverType: "hr_manager",
        },
      ]);
    }
  };

  const handleCreateDelegation = async () => {
    if (isSaving || delegationNotice || !delScope || !delStartDate || !delEndDate || !peers.some(p => p.id === delegateEmpId)) return;
    if (!delReason.trim()) {
      toast.error("يرجى كتابة سبب ومبرر التفويض");
      return;
    }
    if (!delegateEmpId) {
      toast.error("يرجى اختيار الموظف المفوض له");
      return;
    }
    if (delEndDate < delStartDate) {
      toast.error("تاريخ نهاية التفويض يجب أن يكون بعد تاريخ البدء");
      return;
    }

    const ok = await mutations.createDelegation({
      delegateId: delegateEmpId,
      startDate: delStartDate,
      endDate: delEndDate,
      scope: delScope,
      reason: delReason.trim(),
    });

    if (ok) {
      setIsNewDelegationOpen(false);
      setDelReason("");
    }
  };

  // Helper for rendering catalog icons
  const renderCatalogIcon = (iconName: string) => {
    switch (iconName) {
      case "Calendar":
        return <Calendar className="h-4 w-4" />;
      case "Clock":
        return <Clock className="h-4 w-4" />;
      case "ClockAlert":
        return <ClockAlert className="h-4 w-4" />;
      case "Receipt":
        return <Receipt className="h-4 w-4" />;
      case "Wallet":
        return <Wallet className="h-4 w-4" />;
      case "HandCoins":
        return <HandCoins className="h-4 w-4" />;
      case "Users":
        return <Users className="h-4 w-4" />;
      case "FileText":
        return <FileText className="h-4 w-4" />;
      case "UserX":
        return <UserX className="h-4 w-4" />;
      case "Laptop":
        return <Laptop className="h-4 w-4" />;
      case "ArrowLeftRight":
        return <ArrowLeftRight className="h-4 w-4" />;
      case "Sparkles":
        return <Sparkles className="h-4 w-4" />;
      default:
        return <FileCheck className="h-4 w-4" />;
    }
  };

  const filteredCatalogGroups = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return REQUEST_SERVICE_GROUPS.map((grp) => ({
      group: grp,
      items: CANONICAL_REQUEST_CATALOG.filter((item) => {
        if (!item.active) return false;
        if (item.serviceGroup !== grp.id) return false;
        if (!q) return true;
        return (
          item.nameAr.toLowerCase().includes(q) ||
          item.nameEn.toLowerCase().includes(q) ||
          item.descriptionAr.toLowerCase().includes(q) ||
          item.shortTagAr.toLowerCase().includes(q)
        );
      }),
    })).filter((entry) => entry.items.length > 0);
  }, [catalogSearch]);

  const showInboxTab = canApprove || inboxRequests.length > 0;
  const canManageChains = canAccessSetup(currentRole);
  const showGovernanceTabs = canManageChains;

  return (
    <div className="space-y-5" dir="rtl" data-testid="workflow-view">
      {/* Clean Page Header (Zero badge clutter) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-3xl border border-border/80 bg-card px-5 py-4 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 shrink-0 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
            <IconSymbol name="approval" source="material" filled size={22} className="text-primary" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-foreground truncate">
              {isEmployeeSelfMode ? "الطلبات والاعتمادات" : "محرك الطلبات ومسارات الاعتماد"}
            </h1>
            <p className="text-xs text-muted-foreground font-medium truncate mt-0.5">
              {isEmployeeSelfMode
                ? "اختر الخدمة المطلوبة لتقديم طلبك أو تابع حالة طلباتك من مكان واحد"
                : "إدارة صندوق الاعتمادات اليومي، دليل الخدمات، مسارات الموافقة والتفويض"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(isEmployeeSelfMode || currentRole === "line_manager") && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab("leaves")}
                data-testid="workflow-kpi-my-leaves"
                className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/25 bg-teal-500/8 px-3 py-1.5 text-[11px] font-bold text-teal-700 dark:text-teal-300 hover:bg-teal-500/15 transition-colors cursor-pointer"
              >
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                رصيد الإجازة:{" "}
                <span className="font-mono font-black">
                  {annualLeaveBalance ? Number(annualLeaveBalance.availableBalance ?? 0) : 0} يوم
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("loans")}
                data-testid="workflow-kpi-my-loans"
                className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/25 bg-indigo-500/8 px-3 py-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/15 transition-colors cursor-pointer"
              >
                <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
                سلفي النشطة:{" "}
                <span className="font-mono font-black">{myActiveLoans.length}</span>
              </button>
            </>
          )}

          {canAccessSetup(currentRole) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate({ to: "/regulations-setup" as any, search: { screen: "approval_chains_setup" } as any })}
              data-testid="workflow-setup-link-btn"
              className="rounded-full font-bold text-xs gap-1.5 border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 h-9 px-3.5 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              تهيئة المسارات
            </Button>
          )}

          {!isEmployeeSelfMode && (
            <Button
              onClick={() => setIsNewRequestOpen(true)}
              data-testid="workflow-new-request-btn"
              className="classera-btn-primary rounded-full font-bold text-xs gap-1.5 shadow-xs h-9 px-4 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              تقديم طلب جديد
            </Button>
          )}
        </div>
      </div>
      <CentralizedSetupRedirectBanner moduleId="workflow" compact />

      {/* Governance KPI Strip (Shown ONLY for Approvers/Managers/HR — hidden for Employees to keep workspace clean & focused) */}
      {!isEmployeeSelfMode && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div
          className="classera-kpi-card p-4 shadow-2xs flex items-center justify-between"
          data-testid="workflow-kpi-inbox"
        >
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">بانتظار قرارك</span>
            <p className="text-xl font-black text-amber-600 mt-0.5 font-tabular-nums font-mono">
              {kpis?.inboxPending ?? inboxRequests.length}
            </p>
          </div>
          <div className="h-9 w-9 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-600" aria-hidden="true">
            <Clock className="h-5 w-5" />
          </div>
        </div>

        <div
          className="classera-kpi-card p-4 shadow-2xs flex items-center justify-between"
          data-testid="workflow-kpi-my-requests"
        >
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">طلباتي الجارية</span>
            <p className="text-xl font-black text-foreground mt-0.5 font-tabular-nums font-mono">
              {kpis?.myPending ?? myRequests.filter((r) => r.status === "pending_approval").length}
            </p>
          </div>
          <div className="h-9 w-9 rounded-xl bg-primary/10 flex items-center justify-center text-primary" aria-hidden="true">
            <Send className="h-5 w-5" />
          </div>
        </div>

        {canManageChains && (
        <div
          className="classera-kpi-card p-4 shadow-2xs flex items-center justify-between"
          data-testid="workflow-kpi-chains"
        >
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">سلاسل الاعتماد</span>
            <p className="text-xl font-black text-primary mt-0.5 font-tabular-nums font-mono">
              {approvalChains.filter((c) => c.status === "active").length}
            </p>
          </div>
          <div className="h-9 w-9 rounded-xl bg-primary/10 flex items-center justify-center text-primary" aria-hidden="true">
            <Layers className="h-5 w-5" />
          </div>
        </div>
        )}

        <div
          className="classera-kpi-card p-4 shadow-2xs flex items-center justify-between"
          data-testid="workflow-kpi-delegations"
        >
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">التفويضات النشطة</span>
            <p className="text-xl font-black text-emerald-600 mt-0.5 font-tabular-nums font-mono">
              {delegationRules.filter((d) => d.status === "active").length}
            </p>
          </div>
          <div className="h-9 w-9 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-600" aria-hidden="true">
            <UserCheck className="h-5 w-5" />
          </div>
        </div>
      </div>
      )}

      {/* Clean Minimal Tabs: Only 2 primary tabs for Employees (الخدمات والطلبات | طلباتي), clean drill-down for Leaves & Loans */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as WorkflowTabKey)} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList className="classera-tabs-strip flex-wrap" data-testid="workflow-tabs">
            {showInboxTab && (
              <TabsTrigger
                value="inbox"
                data-testid="workflow-tab-inbox"
                className="rounded-xl text-xs font-bold gap-1.5 py-2"
              >
                <Clock className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                صندوق الاعتمادات
                {(kpis?.inboxPending || inboxRequests.length) > 0 && (
                  <Badge className="ms-1 bg-amber-500 text-white rounded-full text-[10px] h-4 px-1.5 font-mono">
                    {kpis?.inboxPending ?? inboxRequests.length}
                  </Badge>
                )}
              </TabsTrigger>
            )}
            <TabsTrigger
              value="catalog"
              data-testid="workflow-tab-catalog"
              className="rounded-xl text-xs font-bold gap-1.5 py-2"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              الخدمات والطلبات
            </TabsTrigger>
            <TabsTrigger
              value="my_requests"
              data-testid="workflow-tab-my-requests"
              className="rounded-xl text-xs font-bold gap-1.5 py-2"
            >
              <Send className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              طلباتي
              <Badge className="ms-1 bg-muted text-foreground border border-border rounded-full text-[10px] h-4 px-1.5 font-mono">
                {myRequestsData?.totalCount ?? myRequests.length}
              </Badge>
            </TabsTrigger>
            {showGovernanceTabs && (
              <TabsTrigger
                value="chains"
                data-testid="workflow-tab-chains"
                className="rounded-xl text-xs font-bold gap-1.5 py-2"
              >
                <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                مسارات الاعتماد
              </TabsTrigger>
            )}
            {canApprove && (
              <TabsTrigger
                value="delegations"
                data-testid="workflow-tab-delegations"
                className="rounded-xl text-xs font-bold gap-1.5 py-2"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                التفويضات
              </TabsTrigger>
            )}
          </TabsList>

          {activeTab === "catalog" && (
            <div className="relative w-full sm:w-72">
              <Search
                className="absolute start-3 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                data-testid="workflow-catalog-search"
                aria-label="ابحث عن خدمة أو طلب"
                placeholder="ابحث: إجازة، سلفة، مرافقين، إعانة..."
                className="w-full h-9 rounded-full border border-border/80 bg-card ps-9 pe-4 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          )}

          {(activeTab === "leaves" || activeTab === "loans") && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setActiveTab("catalog")}
              data-testid="workflow-back-to-catalog-btn"
              className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
            >
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              العودة إلى قائمة الطلبات
            </Button>
          )}
        </div>

        {/* TAB 0: Calm 2×2 Categorized Services Directory (Fits cleanly on 1 screen!) */}
        <TabsContent value="catalog" className="space-y-4" data-testid="workflow-service-catalog-panel">
          {filteredCatalogGroups.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border/80 bg-card py-12 text-center text-xs text-muted-foreground">
              لا توجد خدمات تطابق «{catalogSearch}»
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredCatalogGroups.map(({ group, items }) => (
                <section
                  key={group.id}
                  data-testid={`workflow-group-card-${group.id}`}
                  className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-2xs flex flex-col justify-between space-y-3"
                >
                  {/* Group Header */}
                  <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                          group.id === "leaves_time"
                            ? "bg-teal-500"
                            : group.id === "finance_loans"
                              ? "bg-indigo-500"
                              : group.id === "dependents_letters"
                                ? "bg-sky-500"
                                : "bg-amber-500"
                        }`}
                        aria-hidden="true"
                      />
                      <h2 className="text-sm font-black text-foreground truncate">
                        {group.titleAr}
                      </h2>
                    </div>

                    {group.id === "leaves_time" && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("leaves")}
                        className="text-[11px] font-bold text-teal-600 hover:underline shrink-0 cursor-pointer"
                      >
                        أرصدتي ({annualLeaveBalance ? Number(annualLeaveBalance.availableBalance ?? 0) : 0} يوم)
                      </button>
                    )}
                    {group.id === "finance_loans" && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("loans")}
                        className="text-[11px] font-bold text-indigo-600 hover:underline shrink-0 cursor-pointer"
                      >
                        سجل سلفي ({myActiveLoans.length})
                      </button>
                    )}
                  </div>

                  {/* Crisp Single-Click Service Rows */}
                  <div className="divide-y divide-border/45">
                    {items.map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        data-testid={`workflow-catalog-card-${item.code}`}
                        onClick={() => {
                          if (item.embeddedTab) {
                            setActiveTab(item.embeddedTab);
                          } else {
                            openNewRequestForType(item.code);
                          }
                        }}
                        className="group w-full flex items-center justify-between gap-3 py-2.5 px-2.5 -mx-2.5 rounded-2xl hover:bg-muted/50 transition-colors text-start cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${group.accentBg} ${group.accentText} group-hover:scale-105 transition-transform`}
                          >
                            {renderCatalogIcon(item.icon)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-[13px] font-bold text-foreground group-hover:text-primary transition-colors truncate">
                              {item.nameAr}
                            </p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {item.descriptionAr}
                            </p>
                          </div>
                        </div>

                        <ChevronLeft
                          className="h-4 w-4 shrink-0 text-muted-foreground/60 group-hover:text-primary group-hover:-translate-x-0.5 transition-all"
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Embedded Leaves & Balances Sub-View (Unified inside Workflows) */}
        <TabsContent value="leaves" className="space-y-4">
          <WorkflowEmbeddedLeavesPanel />
        </TabsContent>

        {/* Embedded Loans & Installments Sub-View (Unified inside Workflows) */}
        <TabsContent value="loans" className="space-y-4">
          <WorkflowEmbeddedLoansPanel />
        </TabsContent>

        {/* TAB 1: Inbox */}
        <TabsContent value="inbox" className="space-y-4" data-testid="workflow-inbox-panel">
          <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3 border-b border-border/60 pb-4">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search
                    className="absolute start-3 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={inboxSearch}
                    onChange={(e) => {
                      setInboxSearch(e.target.value);
                      setInboxPage(1);
                    }}
                    aria-label="البحث في صندوق الوارد"
                    data-testid="workflow-inbox-search"
                    placeholder="بحث برقم الطلب، اسم الموظف، المبرر..."
                    className="w-full h-9 rounded-full border border-border/80 bg-muted/40 ps-9 pe-4 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <select
                  value={inboxCategoryFilter}
                  onChange={(e) => {
                    setInboxCategoryFilter(e.target.value);
                    setInboxPage(1);
                  }}
                  aria-label="تصفية صندوق الوارد حسب نوع المعاملة"
                  data-testid="workflow-inbox-category-filter"
                  className="h-9 rounded-full border border-border/80 bg-muted/40 px-3 text-xs font-medium focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="all">كافة أنواع المعاملات</option>
                  {CANONICAL_REQUEST_CATALOG.map((cat) => (
                    <option key={cat.code} value={cat.code}>
                      {cat.nameAr}
                    </option>
                  ))}
                </select>
              </div>

              {/* Bulk Actions */}
              {canApprove && selectedRequestIds.length > 0 && (
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    disabled={isSaving || !allowBulk}
                    onClick={handleBulkApprove}
                    data-testid="workflow-inbox-bulk-approve-btn"
                    className="rounded-full h-9 text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    اعتماد محدد ({selectedRequestIds.length})
                  </Button>
                </div>
              )}
            </div>

            {/* Inbox Table */}
            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs" data-testid="workflow-inbox-table">
                <thead className="border-b border-border/60 bg-muted/40 font-bold text-muted-foreground">
                  <tr>
                    {canApprove && (
                      <th className="py-3 px-4 w-10 text-center">
                        <button
                          type="button"
                          onClick={handleToggleSelectAll}
                          aria-label={
                            selectedRequestIds.length === inboxRequests.length &&
                            inboxRequests.length > 0
                              ? "إلغاء تحديد جميع الطلبات"
                              : "تحديد جميع الطلبات"
                          }
                          aria-pressed={
                            selectedRequestIds.length === inboxRequests.length &&
                            inboxRequests.length > 0
                          }
                          data-testid="workflow-inbox-select-all"
                          className="text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          {selectedRequestIds.length === inboxRequests.length &&
                          inboxRequests.length > 0 ? (
                            <CheckSquare className="h-4 w-4 text-primary" aria-hidden="true" />
                          ) : (
                            <Square className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </th>
                    )}
                    <th className="py-3 px-4 text-start">رقم المرجع والنوع</th>
                    <th className="py-3 px-4 text-start">مقدم الطلب</th>
                    <th className="py-3 px-4 text-start">تفاصيل ومبرر الطلب</th>
                    <th className="py-3 px-4 text-center">المرحلة الحالية</th>
                    <th className="py-3 px-4 text-center">تاريخ التقديم</th>
                    <th className="py-3 px-4 text-center">المهلة (SLA)</th>
                    <th className="py-3 px-4 text-center">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {inboxError ? (
                    <tr><td colSpan={8} className="py-8 text-center" role="alert">
                      تعذر تحميل صندوق الوارد
                      <Button type="button" variant="outline" onClick={() => void retryInbox()}>إعادة المحاولة</Button>
                    </td></tr>
                  ) : isInboxLoading ? (
                    <tr>
                      <td
                        colSpan={canApprove ? 8 : 7}
                        role="status"
                        aria-live="polite"
                        className="text-center py-10 text-muted-foreground"
                      >
                        جاري تحميل صندوق الوارد...
                      </td>
                    </tr>
                  ) : inboxRequests.map((req) => {
                    const catalogItem = getRequestCatalogItem(req.type);
                    const isSelected = selectedRequestIds.includes(req.id);
                    return (
                      <tr
                        key={req.id}
                        data-testid={`workflow-inbox-row-${req.id}`}
                        className="hover:bg-muted/20 transition-colors"
                      >
                        {canApprove && (
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleSelectOne(req.id)}
                              aria-label={`تحديد الطلب ${req.referenceNo}`}
                              aria-pressed={isSelected}
                              className="text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              {isSelected ? (
                                <CheckSquare className="h-4 w-4 text-primary" aria-hidden="true" />
                              ) : (
                                <Square className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </td>
                        )}
                        <td className="py-3 px-4">
                          <span className="font-mono font-bold text-primary block">
                            {req.referenceNo}
                          </span>
                          <Badge
                            variant="outline"
                            className="text-[10px] rounded-full border-border/80 flex items-center gap-1 w-fit mt-0.5"
                          >
                            {renderCatalogIcon(catalogItem.icon)}
                            {catalogItem.nameAr}
                          </Badge>
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => openEmployeeProfile(req.requesterId)}
                            className="font-bold text-foreground hover:text-primary hover:underline transition-colors block text-start"
                          >
                            {req.requesterName}
                          </button>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {req.departmentName || req.requesterJobTitle || "موظف"}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-sm truncate text-muted-foreground font-medium">
                          {String(req.payload.reason || req.payload.notes || "لا توجد تفاصيل إضافية")}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Badge className="bg-amber-500/10 text-amber-700 border-amber-300 rounded-full font-bold text-[10px]">
                              المرحلة {req.currentStepIndex} من {req.totalSteps}
                            </Badge>
                          </div>
                          <span className="text-[10px] text-muted-foreground block mt-0.5">
                            {req.currentApproverRole || "المعتمد الحالي"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-[10px] text-muted-foreground">
                          {req.submittedAt ? req.submittedAt.slice(0, 10) : "—"}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {req.dueAt ? (
                            <span className="text-[10px] font-mono text-muted-foreground block">
                              {req.dueAt.slice(0, 10)}
                            </span>
                          ) : (
                            <span className="text-[10px] text-muted-foreground">معياري (48س)</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              size="sm"
                              onClick={() => setSelectedRequest(req)}
                              data-testid={`workflow-decide-btn-${req.id}`}
                              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold h-7 px-3 cursor-pointer"
                            >
                              اتخاذ قرار
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!inboxError && !isInboxLoading && inboxRequests.length === 0 && (
                    <tr>
                      <td
                        colSpan={canApprove ? 8 : 7}
                        data-testid="workflow-inbox-empty"
                        className="text-center py-12 px-4"
                      >
                        <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                          <CheckCircle2 className="h-8 w-8 text-emerald-500/70" aria-hidden="true" />
                          {inboxSearch.trim() || inboxCategoryFilter !== "all" ? (
                            <>
                              <p className="text-sm font-bold text-foreground">
                                لا توجد طلبات تطابق معايير البحث أو التصفية الحالية
                              </p>
                              <p className="text-xs">
                                جرّب تعديل نص البحث أو إعادة ضبط فلاتر نوع المعاملة
                              </p>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setInboxSearch("");
                                  setInboxCategoryFilter("all");
                                  setInboxPage(1);
                                }}
                                data-testid="workflow-inbox-reset-filters"
                                className="mt-1 rounded-full text-xs font-bold h-8 px-4 cursor-pointer"
                              >
                                مسح البحث والفلاتر
                              </Button>
                            </>
                          ) : (
                            <>
                              <p className="text-sm font-bold text-foreground">
                                لا توجد طلبات معلقة بانتظار قرارك حالياً
                              </p>
                              <p className="text-xs">
                                كافة معاملات صندوق الوارد تمت معالجتها بالكامل
                              </p>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {(inboxData?.totalCount || 0) > 15 && (
              <div className="flex justify-between items-center pt-2 text-xs text-muted-foreground">
                <span>إجمالي الطلبات: {inboxData?.totalCount}</span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={inboxPage <= 1}
                    onClick={() => setInboxPage((p) => Math.max(p - 1, 1))}
                    className="h-8 rounded-full px-3"
                  >
                    السابق
                  </Button>
                  <span className="font-mono">صفحة {inboxPage}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={inboxPage * 15 >= (inboxData?.totalCount || 0)}
                    onClick={() => setInboxPage((p) => p + 1)}
                    className="h-8 rounded-full px-3"
                  >
                    التالي
                  </Button>
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        {/* TAB 2: My Requests */}
        <TabsContent value="my_requests" className="space-y-4" data-testid="workflow-my-requests-panel">
          <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-border/60 pb-4">
              <div>
                <h2 className="text-base font-black text-foreground flex items-center gap-2">
                  <Send className="h-5 w-5 text-primary" aria-hidden="true" />
                  سجل طلباتي ومتابعة مسار الاعتمادات
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  تتبع تقدم طلباتك، التعديل على الطلبات المعادة، أو سحب الطلبات قبل الاعتماد
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setActiveTab("catalog")}
                  className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  دليل الخدمات
                </Button>
                <Button
                  size="sm"
                  onClick={() => setIsNewRequestOpen(true)}
                  data-testid="workflow-my-requests-new-btn"
                  className="rounded-full text-xs font-bold gap-1.5 bg-primary text-primary-foreground h-9 px-4 cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  طلب جديد
                </Button>
              </div>
            </div>

            {/* Search & Filters for My Requests */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search
                  className="absolute start-3 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={mySearch}
                  onChange={(e) => {
                    setMySearch(e.target.value);
                    setMyPage(1);
                  }}
                  aria-label="البحث في طلباتي"
                  placeholder="بحث برقم الطلب أو التفاصيل..."
                  className="w-full h-9 rounded-full border border-border/80 bg-muted/40 ps-9 pe-4 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <select
                value={myCategoryFilter}
                onChange={(e) => {
                  setMyCategoryFilter(e.target.value);
                  setMyPage(1);
                }}
                aria-label="تصفية طلباتي حسب نوع المعاملة"
                className="h-9 rounded-full border border-border/80 bg-muted/40 px-3 text-xs font-medium focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كافة أنواع الطلبات</option>
                {CANONICAL_REQUEST_CATALOG.map((cat) => (
                  <option key={cat.code} value={cat.code}>
                    {cat.nameAr}
                  </option>
                ))}
              </select>

              <select
                value={myStatusFilter}
                onChange={(e) => {
                  setMyStatusFilter(e.target.value);
                  setMyPage(1);
                }}
                aria-label="تصفية طلباتي حسب الحالة"
                className="h-9 rounded-full border border-border/80 bg-muted/40 px-3 text-xs font-medium focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كافة الحالات</option>
                <option value="pending">قيد المراجعة</option>
                <option value="approved">معتمد نهائياً</option>
                <option value="returned">معاد للاستكمال</option>
                <option value="rejected">مرفوض</option>
                <option value="cancelled">مسحوب</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs" data-testid="workflow-my-requests-table">
                <thead className="border-b border-border/60 bg-muted/40 font-bold text-muted-foreground">
                  <tr>
                    <th className="py-3 px-4 text-start">رقم الطلب</th>
                    <th className="py-3 px-4 text-start">نوع المعاملة</th>
                    <th className="py-3 px-4 text-start">المبررات والتفاصيل</th>
                    <th className="py-3 px-4 text-center">تقدم المسار</th>
                    <th className="py-3 px-4 text-center">تاريخ التقديم</th>
                    <th className="py-3 px-4 text-center">الحالة الحالية</th>
                    <th className="py-3 px-4 text-center">الإجراءات والتتبع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {myRequestsError ? (
                    <tr><td colSpan={7} className="py-8 text-center" role="alert">
                      تعذر تحميل طلباتي
                      <Button type="button" variant="outline" onClick={() => void retryMyRequests()}>إعادة المحاولة</Button>
                    </td></tr>
                  ) : isMyRequestsLoading ? (
                    <tr>
                      <td
                        colSpan={7}
                        role="status"
                        aria-live="polite"
                        className="text-center py-10 text-muted-foreground"
                      >
                        جاري تحميل طلباتك...
                      </td>
                    </tr>
                  ) : myRequests.map((req) => {
                    const catalogItem = getRequestCatalogItem(req.type);
                    return (
                      <tr
                        key={req.id}
                        data-testid={`workflow-my-request-row-${req.id}`}
                        className="hover:bg-muted/20 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-primary">
                          {req.referenceNo}
                          {((req as any).revisionNumber || 1) > 1 && (
                            <span className="ms-1 text-[9px] text-muted-foreground">
                              (تعديل {(req as any).revisionNumber})
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-bold text-foreground">
                          <span className="flex items-center gap-1.5">
                            {renderCatalogIcon(catalogItem.icon)}
                            {catalogItem.nameAr}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-xs truncate text-muted-foreground font-medium">
                          {String(req.payload.reason || "—")}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className="font-mono font-bold text-foreground">
                            {req.currentStepIndex} / {req.totalSteps}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center font-mono text-[10px] text-muted-foreground">
                          {req.submittedAt ? req.submittedAt.slice(0, 10) : "—"}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <Badge
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              req.status === "approved"
                                ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                                : req.status === "rejected"
                                  ? "bg-destructive/10 text-destructive border-destructive/30"
                                  : req.status === "returned"
                                    ? "bg-purple-500/10 text-purple-700 border-purple-300"
                                    : req.status === "cancelled"
                                      ? "bg-muted text-muted-foreground border-border"
                                      : "bg-amber-500/10 text-amber-700 border-amber-300"
                            }`}
                          >
                            {req.status === "approved"
                              ? "معتمد نهائياً"
                              : req.status === "rejected"
                                ? "مرفوض"
                                : req.status === "returned"
                                  ? "معاد للاستكمال"
                                  : req.status === "cancelled"
                                    ? "مسحوب"
                                    : "قيد المراجعة"}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setSelectedRequest(req)}
                              className="h-7 text-xs font-bold text-primary hover:bg-secondary rounded-full px-2.5 cursor-pointer"
                            >
                              التفاصيل
                            </Button>
                            {req.status === "returned" && (
                              <Button
                                size="sm"
                                onClick={() => handleOpenResubmit(req)}
                                className="h-7 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-full px-2.5 gap-1 cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                تعديل وإعادة تقديم
                              </Button>
                            )}
                            {(req.status === "pending" || req.status === "pending_approval") && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleOpenWithdraw(req)}
                                className="h-7 text-[11px] font-bold text-destructive hover:bg-destructive/10 rounded-full px-2.5 border-destructive/30 cursor-pointer"
                              >
                                سحب الطلب
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!myRequestsError && !isMyRequestsLoading && myRequests.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        data-testid="workflow-my-requests-empty"
                        className="text-center py-12 px-4"
                      >
                        <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                          <Send className="h-8 w-8 text-primary/50" aria-hidden="true" />
                          <p className="text-sm font-bold text-foreground">
                            {mySearch.trim() || myStatusFilter !== "all" || myCategoryFilter !== "all"
                              ? "لا توجد طلبات مطابقة للبحث والفلاتر"
                              : "لم تقم بتقديم أي طلبات حتى الآن"}
                          </p>
                          <p className="text-xs">
                            يمكنك تقديم طلب إجازة أو سلفة أو شهادة أو مطالبة مصروفات ومتابعة اعتماده مباشرة
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setIsNewRequestOpen(true)}
                            className="mt-1 rounded-full text-xs font-bold gap-1.5 bg-primary text-primary-foreground h-8 px-4 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            تقديم أول طلب
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {(myRequestsData?.totalCount || 0) > 15 && (
              <div className="flex justify-between items-center pt-2 text-xs text-muted-foreground">
                <span>إجمالي طلباتي: {myRequestsData?.totalCount}</span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={myPage <= 1}
                    onClick={() => setMyPage((p) => Math.max(p - 1, 1))}
                    className="h-8 rounded-full px-3"
                  >
                    السابق
                  </Button>
                  <span className="font-mono">صفحة {myPage}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={myPage * 15 >= (myRequestsData?.totalCount || 0)}
                    onClick={() => setMyPage((p) => p + 1)}
                    className="h-8 rounded-full px-3"
                  >
                    التالي
                  </Button>
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        {/* TAB 3: Approval Chains Designer */}
        <TabsContent value="chains" className="space-y-4" data-testid="workflow-chains-panel">
          {canAccessSetup(currentRole) && (
            <div className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
                  <Settings className="h-4.5 w-4.5 text-amber-600" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-foreground">إدارة وتهيئة سلاسل الموافقات وقواعد التفويض المركزية</h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                    لضبط مسارات الاعتماد متعددة المستويات وقواعد التفويض ضمن مركز التهيئة الموحد للمنشأة:
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate({ to: "/regulations-setup" as any, search: { screen: "approval_chains_setup" } as any })}
                className="h-8 text-[11px] font-bold rounded-xl gap-1.5 border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 shrink-0"
              >
                <Settings className="h-3.5 w-3.5" />
                فتح شاشة تهيئة مسارات الاعتماد
              </Button>
            </div>
          )}
          <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-border/60 pb-4">
              <div>
                <h2 className="text-base font-black text-foreground flex items-center gap-2">
                  <Layers className="h-5 w-5 text-indigo-600" />
                  مصمم سلاسل ومسارات الاعتماد المؤسسية
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  بناء وتخصيص مستويات الموافقة لكل نوع خدمة مع دعم التعيين المحدد والأولويات والتاريخ الساري
                </p>
              </div>

              {canManageChains && (
                <Button
                  size="sm"
                  onClick={() => setIsNewChainOpen(true)}
                  data-testid="workflow-new-chain-btn"
                  className="rounded-full text-xs font-bold gap-1.5 bg-primary text-primary-foreground h-9 px-4 cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  تصميم مسار جديد
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {isChainsLoading ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="col-span-full text-center py-10 text-muted-foreground"
                >
                  جاري تحميل مسارات الاعتماد...
                </div>
              ) : approvalChains.length === 0 ? (
                <div
                  data-testid="workflow-chains-empty"
                  className="col-span-full rounded-2xl border border-dashed border-border/80 bg-muted/20 py-12 px-4 text-center flex flex-col items-center justify-center gap-2 text-muted-foreground"
                >
                  <Layers className="h-8 w-8 text-indigo-500/60" aria-hidden="true" />
                  <p className="text-sm font-bold text-foreground">
                    لا توجد سلاسل اعتماد مفعّلة حالياً
                  </p>
                  <p className="text-xs max-w-md">
                    قم بتصميم مسار اعتماد متعدد المستويات لربط أنواع الطلبات بالمديرين وأصحاب الصلاحية
                  </p>
                  {canManageChains && (
                    <Button
                      size="sm"
                      onClick={() => setIsNewChainOpen(true)}
                      className="mt-1 rounded-full text-xs font-bold gap-1.5 bg-primary text-primary-foreground h-8 px-4 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      تصميم مسار جديد
                    </Button>
                  )}
                </div>
              ) : approvalChains.map((chain) => {
                const catalogItem = getRequestCatalogItem(chain.requestType);
                return (
                  <div
                    key={chain.id}
                    data-testid={`workflow-chain-card-${chain.id}`}
                    className="rounded-2xl border border-border/70 bg-card p-5 shadow-xs space-y-3 hover:border-primary/40 transition-colors"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-black text-sm text-foreground">{chain.nameAr}</span>
                          {chain.isDefault && (
                            <Badge className="bg-primary/10 text-primary border-primary/20 text-[10px] rounded-full">
                              افتراضي
                            </Badge>
                          )}
                          <Badge variant="outline" className="text-[9px] rounded-full font-mono">
                            v{(chain as any).version || 1}
                          </Badge>
                        </div>
                        <span className="text-[11px] text-muted-foreground font-medium block mt-0.5">
                          نوع المعاملة: {catalogItem.nameAr} • النطاق:{" "}
                          {chain.scopeType === "all_employees" ? "كافة الموظفين" : chain.scopeType}
                        </span>
                      </div>

                      {!chain.isDefault && canManageChains && (
                        <button
                          type="button"
                          onClick={() => mutations.archiveChain(chain.id)}
                          className="text-muted-foreground hover:text-destructive transition-colors p-1 cursor-pointer"
                          title="أرشفة المسار"
                          aria-label={`أرشفة المسار ${chain.nameAr}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {/* Visual Steps Chain */}
                    <div className="pt-2 space-y-2">
                      <span className="text-[11px] font-bold text-muted-foreground block">
                        مستويات الاعتماد ({chain.steps.length} خطوات):
                      </span>
                      <div className="space-y-1.5">
                        {chain.steps.map((step, idx) => (
                          <div
                            key={step.sequence}
                            className="flex items-center gap-2 p-2 rounded-xl bg-muted/40 border border-border/60 text-xs"
                          >
                            <span className="h-5 w-5 rounded-full bg-primary/15 text-primary font-mono font-bold flex items-center justify-center text-[10px] shrink-0">
                              {idx + 1}
                            </span>
                            <span className="font-bold text-foreground flex-1 truncate">
                              {step.stepNameAr}
                            </span>
                            <Badge
                              variant="outline"
                              className="text-[9px] font-mono rounded-full shrink-0"
                            >
                              {step.resolverType === "direct_manager"
                                ? "المدير المباشر"
                                : step.resolverType === "hr_manager"
                                  ? "مدير الموارد البشرية"
                                  : step.resolverType === "finance_manager"
                                    ? "المدير المالي"
                                    : step.resolverType === "specific_employee"
                                      ? "موظف محدد"
                                      : "مدير الإدارة"}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </TabsContent>

        {/* TAB 4: Delegation of Authority */}
        <TabsContent value="delegations" className="space-y-4" data-testid="workflow-delegations-panel">
          {canAccessSetup(currentRole) && (
            <div className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
                  <Settings className="h-4.5 w-4.5 text-amber-600" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-foreground">إدارة قواعد التفويض في مركز التهيئة</h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                    يمكنك أيضاً مراجعة وإدارة تفويض الصلاحيات وسلاسل الموافقات مباشرة من مركز التهيئة:
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate({ to: "/regulations-setup" as any, search: { screen: "approval_chains_setup" } as any })}
                className="h-8 text-[11px] font-bold rounded-xl gap-1.5 border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 shrink-0"
              >
                <Settings className="h-3.5 w-3.5" />
                فتح شاشة تهيئة مسارات الاعتماد
              </Button>
            </div>
          )}
          <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-border/60 pb-4">
              <div>
                <h2 className="text-base font-black text-foreground flex items-center gap-2">
                  <ArrowLeftRight className="h-5 w-5 text-emerald-600" />
                  قواعد تفويض الصلاحيات (Delegation of Authority & Out of Office)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  تفويض صلاحيات اتخاذ القرار والاعتماد لموظف بديل أثناء الإجازات والانتدابات مع التوثيق الكامل
                </p>
              </div>

              <Button
                size="sm"
                onClick={() => {
                  setDelegateEmpId("");
                  setDelScope("");
                  setDelReason("");
                  setIsNewDelegationOpen(true);
                }}
                data-testid="workflow-new-delegation-btn"
                className="rounded-full text-xs font-bold gap-1.5 bg-primary text-primary-foreground h-9 px-4 cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                تفعيل تفويض جديد
              </Button>
            </div>

            {/* Delegation Rules Table */}
            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs" data-testid="workflow-delegations-table">
                <thead className="border-b border-border/60 bg-muted/40 font-bold text-muted-foreground">
                  <tr>
                    <th className="py-3 px-4 text-start">المفوض (الأصيل)</th>
                    <th className="py-3 px-4 text-start">المفوض له (البديل)</th>
                    <th className="py-3 px-4 text-center">فترة التفويض</th>
                    <th className="py-3 px-4 text-center">نطاق الصلاحيات</th>
                    <th className="py-3 px-4 text-start">سبب ومبرر التفويض</th>
                    <th className="py-3 px-4 text-center">الحالة</th>
                    <th className="py-3 px-4 text-center">الإجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {isDelegationsLoading ? (
                    <tr>
                      <td
                        colSpan={7}
                        role="status"
                        aria-live="polite"
                        className="text-center py-10 text-muted-foreground"
                      >
                        جاري تحميل التفويضات...
                      </td>
                    </tr>
                  ) : delegationRules.map((del) => (
                    <tr
                      key={del.id}
                      data-testid={`workflow-delegation-row-${del.id}`}
                      className="hover:bg-muted/20 transition-colors"
                    >
                      <td className="py-3 px-4 font-bold text-foreground">{del.delegatorName}</td>
                      <td className="py-3 px-4 font-bold text-primary">{del.delegateName}</td>
                      <td className="py-3 px-4 text-center font-mono text-[11px]">
                        <span dir="ltr" className="inline-block">
                          {del.startDate} — {del.endDate}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Badge
                          className={`rounded-full text-[10px] font-bold ${
                            del.scope === "all_requests"
                              ? "bg-primary/10 text-primary border-primary/20"
                              : "bg-secondary text-secondary-foreground"
                          }`}
                        >
                          {del.scope === "all_requests" ? "كافة الطلبات والمعاملات" : del.scope}
                        </Badge>
                      </td>
                      <td
                        className="py-3 px-4 max-w-xs truncate text-muted-foreground font-medium"
                        title={del.reason}
                      >
                        {del.reason || "—"}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Badge
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            del.status === "active"
                              ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                              : del.status === "revoked"
                                ? "bg-destructive/10 text-destructive border-destructive/30"
                                : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {del.status === "active"
                            ? "ساري المفعول"
                            : del.status === "revoked"
                              ? "ملغى يدوياً"
                              : "منتهي"}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {del.status === "active" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => mutations.revokeDelegation(del.id)}
                            className="h-7 text-[11px] font-bold text-destructive hover:bg-destructive/10 rounded-full px-2.5 border-destructive/30 cursor-pointer"
                          >
                            إلغاء التفويض
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!isDelegationsLoading && delegationRules.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        data-testid="workflow-delegations-empty"
                        className="text-center py-12 px-4"
                      >
                        <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                          <ArrowLeftRight className="h-8 w-8 text-emerald-500/60" aria-hidden="true" />
                          <p className="text-sm font-bold text-foreground">
                            لا توجد قواعد تفويض مسجلة حالياً
                          </p>
                          <p className="text-xs">
                            يمكنك تفويض صلاحيات الاعتماد لموظف بديل أثناء الإجازات أو الانتدابات الرسمية
                          </p>
                          <Button
                            size="sm"
                            onClick={() => setIsNewDelegationOpen(true)}
                            className="mt-1 rounded-full text-xs font-bold gap-1.5 bg-primary text-primary-foreground h-8 px-4 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            تفعيل تفويض جديد
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* MODAL: Request Details & Timeline with Decision Actions */}
      <Dialog open={!!selectedRequest} onOpenChange={(open) => !open && setSelectedRequest(null)}>
        <DialogContent className="max-w-xl rounded-3xl p-6" dir="rtl" data-testid="workflow-decision-dialog">
          <DialogHeader className="text-start">
            <div className="flex justify-between items-start gap-2">
              <div>
                <DialogTitle className="text-base font-black flex items-center gap-2">
                  <FileCheck className="h-5 w-5 text-primary" aria-hidden="true" />
                  تفاصيل الطلب: {selectedRequest?.referenceNo}
                </DialogTitle>
                <DialogDescription className="text-xs font-medium mt-0.5">
                  مقدم من: {selectedRequest?.requesterName} • {selectedRequest?.departmentName || selectedRequest?.requesterJobTitle || "موظف"}
                </DialogDescription>
              </div>
              <Badge variant="outline" className="rounded-full text-xs font-mono">
                {selectedRequest ? getRequestCatalogItem(selectedRequest.type).nameAr : ""}
              </Badge>
            </div>
          </DialogHeader>

          {selectedRequest && (
            <div className="space-y-4 text-xs py-2">
              {/* Payload Data (Clean Arabic Labels) */}
              <div className="p-3.5 rounded-2xl bg-muted/40 border border-border/60 space-y-2">
                <span className="font-bold text-foreground block">بيانات ومحتوى الطلب:</span>
                {Object.entries(selectedRequest.payload).filter(
                  ([k, v]) => !HIDDEN_PAYLOAD_KEYS.has(k) && v !== null && v !== undefined && String(v).trim() !== "",
                ).length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-medium text-muted-foreground">
                    {Object.entries(selectedRequest.payload)
                      .filter(
                        ([k, v]) =>
                          !HIDDEN_PAYLOAD_KEYS.has(k) &&
                          v !== null &&
                          v !== undefined &&
                          String(v).trim() !== "",
                      )
                      .map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-2 border-b border-border/40 pb-1">
                          <span>{PAYLOAD_KEY_LABELS_AR[k] || k}:</span>
                          <span className="font-bold text-foreground text-end break-words">
                            {Array.isArray(v) ? v.join("، ") : String(v)}
                          </span>
                        </div>
                      ))}
                  </div>
                ) : (
                  <p className="text-muted-foreground">لا توجد تفاصيل إضافية مسجلة لهذا الطلب</p>
                )}
              </div>

              {/* Managed Attachments Viewer (Preview, Download, Delete inside system) */}
              {(() => {
                const extracted = extractManagedAttachmentsFromPayload(selectedRequest.payload);
                const canDeleteAttachments =
                  canApprove ||
                  (selectedRequest.requesterId === currentUser?.id &&
                    ["pending", "pending_approval", "returned"].includes(selectedRequest.status));
                return (
                  <ManagedAttachmentViewerList
                    attachments={extracted.managed}
                    legacyPaths={extracted.legacyPaths}
                    canDelete={canDeleteAttachments}
                    onDeleted={(deleted) => {
                      const remaining = extracted.managed.filter(
                        (a) => a.storagePath !== deleted.storagePath,
                      );
                      setSelectedRequest((prev) =>
                        prev
                          ? {
                              ...prev,
                              payload: {
                                ...prev.payload,
                                attachments: remaining,
                                attachmentUrls: remaining.map((a) => a.storagePath),
                              } as unknown as ServiceRequest["payload"],
                            }
                          : null,
                      );
                    }}
                  />
                );
              })()}

              {/* Approval Timeline Stepper */}
              <div className="space-y-2">
                <span className="font-bold text-foreground block">
                  المسار الزمني وسجل الموافقات الإلكترونية:
                </span>
                <div className="border-s-2 border-primary/30 ps-4 space-y-3 ms-2">
                  <div className="relative">
                    <div className="absolute -start-[23px] top-0.5 h-3 w-3 rounded-full bg-emerald-500" aria-hidden="true" />
                    <span className="font-bold text-foreground block">
                      تقديم الطلب بواسطة {selectedRequest.requesterName}
                    </span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {selectedRequest.submittedAt}
                    </span>
                  </div>

                  {selectedRequest.timeline && selectedRequest.timeline.length > 0 ? (
                    selectedRequest.timeline.map((evt) => (
                      <div key={evt.id} className="relative">
                        <div
                          aria-hidden="true"
                          className={`absolute -start-[23px] top-0.5 h-3 w-3 rounded-full ${
                            evt.action === "approved"
                              ? "bg-emerald-500"
                              : evt.action === "rejected"
                                ? "bg-destructive"
                                : "bg-amber-500"
                          }`}
                        />
                        <span className="font-bold text-foreground block">
                          المرحلة {evt.stepNumber}:{" "}
                          {evt.action === "approved"
                            ? "موافقة"
                            : evt.action === "rejected"
                              ? "رفض"
                              : evt.action === "returned"
                                ? "إعادة للاستكمال"
                                : evt.action} • {evt.actorName} ({evt.actorRole})
                        </span>
                        {evt.note && (
                          <p className="text-[11px] text-muted-foreground italic mt-0.5">
                            "{evt.note}"
                          </p>
                        )}
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {evt.timestamp}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-[11px] text-muted-foreground">
                      بانتظار تسجيل أول قرار اعتماد في المسار
                    </p>
                  )}
                </div>
              </div>

              {/* Decision Input & Actions (if pending) */}
              {(selectedRequest.status === "pending" || selectedRequest.status === "pending_approval") && canApprove && (
                <div className="space-y-2 pt-2 border-t border-border/60">
                  <label htmlFor="workflow-decision-note" className="font-bold text-foreground block">
                    ملاحظات وتوجيهات القرار:
                  </label>
                  <textarea
                    id="workflow-decision-note"
                    data-testid="workflow-decision-note"
                    rows={2}
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                    placeholder="اكتب التوجيهات أو الملاحظات التي ستظهر لمقدم الطلب..."
                    className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button
                      size="sm"
                      disabled={isSaving}
                      onClick={() => handleApprove(selectedRequest.id)}
                      data-testid="workflow-approve-btn"
                      className="rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4 me-1" aria-hidden="true" />
                      موافقة واعتماد الطلب
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isSaving}
                      onClick={() => handleReturn(selectedRequest.id)}
                      data-testid="workflow-return-btn"
                      className="rounded-full text-xs font-bold text-amber-700 border-amber-300 hover:bg-amber-50 px-4 cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4 me-1" aria-hidden="true" />
                      إعادة للتعديل
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isSaving}
                      onClick={() => handleReject(selectedRequest.id)}
                      data-testid="workflow-reject-btn"
                      className="rounded-full text-xs font-bold text-destructive border-destructive/30 hover:bg-destructive/10 px-4 cursor-pointer"
                    >
                      <XCircle className="h-4 w-4 me-1" aria-hidden="true" />
                      رفض
                    </Button>
                  </div>
                </div>
              )}

              <DialogFooter className="mt-2 gap-2.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedRequest(null)}
                  className="rounded-full text-xs font-bold px-5 h-9"
                >
                  إغلاق
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL: Create New Request (Smart Context-Aware Form with Approval Path Preview) */}
      <Dialog open={isNewRequestOpen} onOpenChange={(open) => void handleCloseNewRequestModal(open)}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-6" dir="rtl" data-testid="workflow-new-request-dialog">
          <DialogHeader className="text-start">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
                {renderCatalogIcon(getRequestCatalogItem(reqType).icon)}
              </span>
              تقديم: {getRequestCatalogItem(reqType).nameAr}
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              {routeNotice || getRequestCatalogItem(reqType).descriptionAr}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            {/* Live Approval Path Preview */}
            {routes.length > 0 && routes[0].steps.length > 0 && (
              <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-1.5">
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 block">
                  مسار الاعتماد الآلي ({routes[0].nameAr}):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {routes[0].steps.map((step, idx) => (
                    <React.Fragment key={step.sequence ?? idx}>
                      <Badge
                        variant="outline"
                        className="rounded-full text-[10px] font-bold bg-card border-emerald-500/30 text-foreground"
                      >
                        {idx + 1}. {step.stepNameAr}
                      </Badge>
                      {idx < routes[0].steps.length - 1 && (
                        <span className="text-muted-foreground font-bold">←</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}

            {validation && (
              <p role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                {validation}
              </p>
            )}

            <div className="space-y-1.5">
              <label htmlFor="workflow-new-request-type" className="block font-bold">
                نوع الخدمة المطلوبة *
              </label>
              <select
                id="workflow-new-request-type"
                data-testid="workflow-new-request-type"
                value={reqType}
                onChange={(e) => {
                  setReqType(e.target.value as RequestCategory);
                  resetNewRequestFields();
                }}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {REQUEST_SERVICE_GROUPS.map((grp) => (
                  <optgroup key={grp.id} label={grp.titleAr}>
                    {CANONICAL_REQUEST_CATALOG.filter(
                      (c) => c.active && c.serviceGroup === grp.id,
                    ).map((cat) => (
                      <option key={cat.code} value={cat.code}>
                        {cat.nameAr}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            {/* Dynamic Fields: Leave / Attendance / Overtime / Permission */}
            {(reqType === "leave" ||
              reqType === "attendance_correction" ||
              reqType === "overtime" ||
              reqType === "permission_request") && (
              <div className="space-y-3">
                {reqType === "permission_request" && (
                  <div className="space-y-1.5">
                    <label htmlFor="workflow-permission-subtype" className="block font-bold">
                      نوع الاستئذان / التصريح *
                    </label>
                    <select
                      id="workflow-permission-subtype"
                      value={reqSubtype || "استئذان خروج مبكر"}
                      onChange={(e) => setReqSubtype(e.target.value)}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="استئذان خروج مبكر">استئذان خروج مبكر</option>
                      <option value="تأخر صباحي بعذر">تأخر صباحي بعذر</option>
                      <option value="طلب عمل عن بُعد">طلب عمل عن بُعد</option>
                      <option value="مهمة خارجية أثناء الدوام">مهمة خارجية أثناء الدوام</option>
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="workflow-new-request-start-date" className="block font-bold">
                      {reqType === "leave" ? "تاريخ البدء *" : "تاريخ اليوم المعني *"}
                    </label>
                    <input
                      id="workflow-new-request-start-date"
                      type="date"
                      value={reqStartDate}
                      onChange={(e) => setReqStartDate(e.target.value)}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  {reqType === "leave" ? (
                    <div className="space-y-1.5">
                      <label htmlFor="workflow-new-request-end-date" className="block font-bold">
                        تاريخ الانتهاء *
                      </label>
                      <input
                        id="workflow-new-request-end-date"
                        type="date"
                        value={reqEndDate}
                        onChange={(e) => setReqEndDate(e.target.value)}
                        className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                    </div>
                  ) : reqType === "overtime" ? (
                    <div className="space-y-1.5">
                      <label htmlFor="workflow-overtime-auto-duration" className="block font-bold">
                        العمل الإضافي المحسوب تلقائياً من البصمة
                      </label>
                      <div
                        id="workflow-overtime-auto-duration"
                        data-testid="workflow-overtime-auto-duration"
                        className={`w-full h-10 rounded-2xl border px-3 flex items-center justify-between text-xs font-black ${
                          overtimeAnalysis?.status === "detected"
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-border/80 bg-muted/50 text-muted-foreground"
                        }`}
                      >
                        <span>
                          {!reqStartDate
                            ? "اختر التاريخ أولاً..."
                            : biometricAttendanceQuery.isFetching
                              ? "جارٍ الاحتساب..."
                              : overtimeAnalysis?.overtimeFormattedAr || "0 دقيقة"}
                        </span>
                        {overtimeAnalysis?.status === "detected" && (
                          <Badge className="rounded-full bg-emerald-600 text-white text-[10px] font-mono px-2">
                            {overtimeAnalysis.overtimeHours} س
                          </Badge>
                        )}
                      </div>
                    </div>
                  ) : reqType === "permission_request" ? (
                    <div className="space-y-1.5">
                      <label htmlFor="workflow-permission-auto-duration" className="block font-bold">
                        {permissionAnalysis?.durationLabelAr || "المدة المرصودة تلقائياً من البصمة"}
                      </label>
                      <div
                        id="workflow-permission-auto-duration"
                        data-testid="workflow-permission-auto-duration"
                        className={`w-full h-10 rounded-2xl border px-3 flex items-center justify-between text-xs font-black ${
                          permissionAnalysis?.canSubmit
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-border/80 bg-muted/50 text-muted-foreground"
                        }`}
                      >
                        <span className="truncate">
                          {!reqStartDate
                            ? "اختر التاريخ أولاً..."
                            : biometricAttendanceQuery.isFetching
                              ? "جارٍ القراءة من البصمة..."
                              : permissionAnalysis?.durationFormattedAr || "0 دقيقة"}
                        </span>
                        {permissionAnalysis?.canSubmit && permissionAnalysis.durationMinutes > 0 && (
                          <Badge className="rounded-full bg-emerald-600 text-white text-[10px] font-mono px-2 shrink-0">
                            {permissionAnalysis.durationMinutes} د
                          </Badge>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label htmlFor="workflow-correction-auto-summary" className="block font-bold">
                        حالة تقرير البصمة (تلقائي)
                      </label>
                      <div
                        id="workflow-correction-auto-summary"
                        data-testid="workflow-correction-auto-summary"
                        className={`w-full h-10 rounded-2xl border px-3 flex items-center justify-between text-xs font-black ${
                          correctionDiagnosis && correctionDiagnosis.status !== "complete_ok"
                            ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                            : "border-border/80 bg-muted/50 text-muted-foreground"
                        }`}
                      >
                        <span className="truncate">
                          {!reqStartDate
                            ? "اختر التاريخ أولاً..."
                            : biometricAttendanceQuery.isFetching
                              ? "جارٍ فحص البصمة..."
                              : correctionDiagnosis?.diagnosisBadgeAr || "—"}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Live Biometric Breakdown Card for Permission Requests (Late Arrival / Early Departure / Remote / Mission) */}
                {reqType === "permission_request" && reqStartDate && permissionAnalysis && (
                  <div
                    data-testid="workflow-permission-breakdown-card"
                    className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${
                      permissionAnalysis.canSubmit
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-amber-500/30 bg-amber-500/5"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black text-foreground flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        تقرير البصمة والوردية ليوم {reqStartDate}
                      </span>
                      <Badge variant="outline" className="rounded-full text-[10px] font-bold bg-card">
                        {permissionAnalysis.subtype} — مقفول من البصمة
                      </Badge>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl bg-card border border-border/60 p-2 text-center">
                        <span className="text-[10px] text-muted-foreground block">
                          الوردية المعتمدة
                        </span>
                        <span className="font-mono font-bold text-foreground block mt-0.5">
                          {permissionAnalysis.isRestDay
                            ? "راحة أسبوعية"
                            : `${permissionAnalysis.shiftStartFormatted} – ${permissionAnalysis.shiftEndFormatted}`}
                        </span>
                      </div>
                      <div className="rounded-xl bg-card border border-border/60 p-2 text-center">
                        <span className="text-[10px] text-muted-foreground block">
                          البصمة الفعلية
                        </span>
                        <span className="font-mono font-bold text-foreground block mt-0.5">
                          {permissionAnalysis.actualInFormatted || permissionAnalysis.actualOutFormatted
                            ? `${permissionAnalysis.actualInFormatted || "—"} – ${permissionAnalysis.actualOutFormatted || "—"}`
                            : "غير مسجلة"}
                        </span>
                      </div>
                      <div className="rounded-xl bg-card border border-border/60 p-2 text-center">
                        <span className="text-[10px] text-muted-foreground block">
                          {permissionAnalysis.kind === "late_arrival"
                            ? "التأخير المرصود"
                            : permissionAnalysis.kind === "early_departure"
                              ? "الانصراف المبكر"
                              : "مدة الوردية"}
                        </span>
                        <span
                          className={`font-mono font-black block mt-0.5 ${
                            permissionAnalysis.canSubmit
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-muted-foreground"
                          }`}
                        >
                          {permissionAnalysis.durationFormattedAr}
                        </span>
                      </div>
                    </div>

                    <p
                      className={`text-[11px] font-semibold leading-relaxed ${
                        permissionAnalysis.canSubmit
                          ? "text-emerald-800 dark:text-emerald-300"
                          : "text-amber-800 dark:text-amber-300"
                      }`}
                    >
                      {permissionAnalysis.summaryMessageAr}
                    </p>

                    {(permissionAnalysis.status === "no_attendance" ||
                      permissionAnalysis.status === "missing_punch") && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const keptDate = reqStartDate;
                            setReqType("attendance_correction");
                            setReqStartDate(keptDate);
                            setReqDays("");
                          }}
                          className="h-7 rounded-full text-[11px] font-bold px-3 cursor-pointer"
                        >
                          تقديم طلب تصحيح بصمة لهذا اليوم
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setIsNewRequestOpen(false);
                            navigate({ to: "/attendance" as any });
                          }}
                          className="h-7 rounded-full text-[11px] font-bold px-3 text-primary cursor-pointer"
                        >
                          فتح سجل الحضور والانصراف
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {/* Live Biometric Diagnosis Card for Attendance Correction Requests */}
                {reqType === "attendance_correction" && reqStartDate && correctionDiagnosis && (
                  <div
                    data-testid="workflow-correction-breakdown-card"
                    className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${
                      correctionDiagnosis.status === "complete_ok"
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-amber-500/30 bg-amber-500/5"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black text-foreground flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        فحص سجل البصمة الفعلي ليوم {reqStartDate}
                      </span>
                      <Badge variant="outline" className="rounded-full text-[10px] font-bold bg-card">
                        {correctionDiagnosis.diagnosisBadgeAr}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl bg-card border border-border/60 p-2 text-center">
                        <span className="text-[10px] text-muted-foreground block">
                          الوردية المعتمدة
                        </span>
                        <span className="font-mono font-bold text-foreground block mt-0.5">
                          {correctionDiagnosis.isRestDay
                            ? "راحة أسبوعية"
                            : `${correctionDiagnosis.shiftStartFormatted} – ${correctionDiagnosis.shiftEndFormatted}`}
                        </span>
                      </div>
                      <div className="rounded-xl bg-card border border-border/60 p-2 text-center">
                        <span className="text-[10px] text-muted-foreground block">
                          دخول البصمة
                        </span>
                        <span className="font-mono font-bold text-foreground block mt-0.5">
                          {correctionDiagnosis.actualInFormatted || "مفقودة"}
                        </span>
                      </div>
                      <div className="rounded-xl bg-card border border-border/60 p-2 text-center">
                        <span className="text-[10px] text-muted-foreground block">
                          انصراف البصمة
                        </span>
                        <span className="font-mono font-bold text-foreground block mt-0.5">
                          {correctionDiagnosis.actualOutFormatted || "مفقودة"}
                        </span>
                      </div>
                    </div>

                    <p className="text-[11px] font-semibold leading-relaxed text-foreground/85">
                      {correctionDiagnosis.summaryMessageAr}
                    </p>
                  </div>
                )}

                {/* Live Shift vs. Actual Punch Overtime Breakdown Card */}
                {reqType === "overtime" && reqStartDate && overtimeAnalysis && (
                  <div
                    data-testid="workflow-overtime-breakdown-card"
                    className={`rounded-2xl border p-3.5 space-y-2.5 text-xs ${
                      overtimeAnalysis.status === "detected"
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-amber-500/30 bg-amber-500/5"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black text-foreground flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        تفاصيل الدوام والبصمة ليوم {reqStartDate}
                      </span>
                      <Badge
                        variant="outline"
                        className="rounded-full text-[10px] font-bold bg-card"
                      >
                        {overtimeAnalysis.isRestDay
                          ? `يوم راحة (${Math.round(overtimeAnalysis.rateMultiplier * 100)}%)`
                          : `${overtimeAnalysis.schedule.shiftNameAr} (${Math.round(overtimeAnalysis.rateMultiplier * 100)}%)`}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl bg-card border border-border/60 p-2 text-center">
                        <span className="text-[10px] text-muted-foreground block">
                          الوردية المعتمدة
                        </span>
                        <span className="font-mono font-bold text-foreground block mt-0.5">
                          {overtimeAnalysis.isRestDay
                            ? "راحة أسبوعية"
                            : `${overtimeAnalysis.shiftStartFormatted} – ${overtimeAnalysis.shiftEndFormatted}`}
                        </span>
                      </div>
                      <div className="rounded-xl bg-card border border-border/60 p-2 text-center">
                        <span className="text-[10px] text-muted-foreground block">
                          البصمة الفعلية
                        </span>
                        <span className="font-mono font-bold text-foreground block mt-0.5">
                          {overtimeAnalysis.actualInFormatted || overtimeAnalysis.actualOutFormatted
                            ? `${overtimeAnalysis.actualInFormatted || "—"} – ${overtimeAnalysis.actualOutFormatted || "—"}`
                            : "غير مسجلة"}
                        </span>
                      </div>
                      <div className="rounded-xl bg-card border border-border/60 p-2 text-center">
                        <span className="text-[10px] text-muted-foreground block">
                          الإضافي المرصود
                        </span>
                        <span
                          className={`font-mono font-black block mt-0.5 ${
                            overtimeAnalysis.overtimeMinutes > 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-muted-foreground"
                          }`}
                        >
                          {overtimeAnalysis.overtimeFormattedAr}
                        </span>
                      </div>
                    </div>

                    <p
                      className={`text-[11px] font-semibold leading-relaxed ${
                        overtimeAnalysis.status === "detected"
                          ? "text-emerald-800 dark:text-emerald-300"
                          : "text-amber-800 dark:text-amber-300"
                      }`}
                    >
                      {overtimeAnalysis.summaryMessageAr}
                    </p>

                    {(overtimeAnalysis.status === "no_attendance" ||
                      overtimeAnalysis.status === "missing_checkout") && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const keptDate = reqStartDate;
                            setReqType("attendance_correction");
                            setReqStartDate(keptDate);
                            setReqDays("");
                          }}
                          className="h-7 rounded-full text-[11px] font-bold px-3 cursor-pointer"
                        >
                          تقديم طلب تصحيح بصمة لهذا اليوم
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setIsNewRequestOpen(false);
                            navigate({ to: "/attendance" as any });
                          }}
                          className="h-7 rounded-full text-[11px] font-bold px-3 text-primary cursor-pointer"
                        >
                          فتح سجل الحضور والانصراف
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Dynamic Fields: Loans / Expenses / Aid & Allowances */}
            {(reqType === "expense_claim" ||
              reqType === "loan_advance" ||
              reqType === "aid_allowance") && (
              <div className="space-y-3">
                {reqType === "aid_allowance" && (
                  <div className="space-y-1.5">
                    <label htmlFor="workflow-aid-subtype" className="block font-bold">
                      نوع الإعانة أو البدل المطلوب *
                    </label>
                    <select
                      id="workflow-aid-subtype"
                      value={reqSubtype || "إعانة اجتماعية"}
                      onChange={(e) => setReqSubtype(e.target.value)}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="إعانة اجتماعية">إعانة اجتماعية</option>
                      <option value="إعانة طبية / علاجية">إعانة طبية / علاجية</option>
                      <option value="بدل تعليم أبناء">بدل تعليم أبناء</option>
                      <option value="إعانة زواج / مولود جديد">إعانة زواج / مولود جديد</option>
                      <option value="بدل سكن / نقل استثنائي">بدل سكن / نقل استثنائي</option>
                      <option value="إعانة مالية أخرى">إعانة مالية أخرى</option>
                    </select>
                  </div>
                )}

                {reqType === "expense_claim" && (
                  <div className="space-y-1.5">
                    <label htmlFor="workflow-expense-subtype" className="block font-bold">
                      تصنيف المصروف *
                    </label>
                    <select
                      id="workflow-expense-subtype"
                      value={reqSubtype || "نقل ومواصلات"}
                      onChange={(e) => setReqSubtype(e.target.value)}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="نقل ومواصلات">نقل ومواصلات</option>
                      <option value="سفر وانتداب رسمي">سفر وانتداب رسمي</option>
                      <option value="ضيافة واجتماعات عمل">ضيافة واجتماعات عمل</option>
                      <option value="مشتريات مكتبية وتقنية">مشتريات مكتبية وتقنية</option>
                      <option value="مصروفات تشغيلية أخرى">مصروفات تشغيلية أخرى</option>
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="workflow-new-request-amount" className="block font-bold">
                      المبلغ المطلوب ({t.currency}) *
                    </label>
                    <input
                      id="workflow-new-request-amount"
                      type="number"
                      value={reqAmount}
                      onChange={(e) => setReqAmount(e.target.value ? Number(e.target.value) : "")}
                      placeholder="0.00"
                      className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  {reqType === "loan_advance" && (
                    <div className="space-y-1.5">
                      <label htmlFor="workflow-loan-inst" className="block font-bold">
                        عدد الأقساط الشهرية
                      </label>
                      <input
                        id="workflow-loan-inst"
                        type="number"
                        min={1}
                        max={24}
                        value={reqInstallments}
                        onChange={(e) =>
                          setReqInstallments(e.target.value ? Number(e.target.value) : "")
                        }
                        className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Dynamic Fields: Dependents / Companions Request (طلب مرافقين) */}
            {reqType === "dependents_request" && (
              <div className="space-y-3 rounded-2xl border border-sky-500/20 bg-sky-500/5 p-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="workflow-dependent-subtype" className="block font-bold">
                    نوع معاملة المرافقين *
                  </label>
                  <select
                    id="workflow-dependent-subtype"
                    value={reqSubtype || "تأشيرة زيارة عائلية"}
                    onChange={(e) => setReqSubtype(e.target.value)}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    <option value="تأشيرة زيارة عائلية">تأشيرة زيارة عائلية</option>
                    <option value="استقدام عائلي">استقدام عائلي</option>
                    <option value="تجديد إقامة مرافق">تجديد إقامة مرافق</option>
                    <option value="تأشيرة خروج وعودة لمرافق">تأشيرة خروج وعودة لمرافق</option>
                    <option value="إضافة مرافق للتأمين الطبي">إضافة مرافق للتأمين الطبي</option>
                    <option value="تذاكر سفر مرافقين">تذاكر سفر مرافقين</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="workflow-dependent-name" className="block font-bold">
                      اسم المرافق الكامل
                    </label>
                    <input
                      id="workflow-dependent-name"
                      type="text"
                      value={reqDependentName}
                      onChange={(e) => setReqDependentName(e.target.value)}
                      placeholder="الاسم كما هو في الجواز / الإقامة"
                      className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="workflow-dependent-relation" className="block font-bold">
                      صلة القرابة
                    </label>
                    <select
                      id="workflow-dependent-relation"
                      value={reqDependentRelation}
                      onChange={(e) => setReqDependentRelation(e.target.value)}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="زوج / زوجة">زوج / زوجة</option>
                      <option value="ابن / ابنة">ابن / ابنة</option>
                      <option value="والد / والدة">والد / والدة</option>
                      <option value="مرافق آخر">مرافق آخر</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="workflow-dependent-id" className="block font-bold">
                      رقم الإقامة أو جواز السفر (اختياري)
                    </label>
                    <input
                      id="workflow-dependent-id"
                      type="text"
                      dir="ltr"
                      value={reqDependentIdNumber}
                      onChange={(e) => setReqDependentIdNumber(e.target.value)}
                      placeholder="2XXXXXXXXX / Passport No"
                      className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="workflow-dependent-date" className="block font-bold">
                      التاريخ المطلوب للتنفيذ (اختياري)
                    </label>
                    <input
                      id="workflow-dependent-date"
                      type="date"
                      value={reqStartDate}
                      onChange={(e) => setReqStartDate(e.target.value)}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Dynamic Fields: Salary Certificate / Official Letter */}
            {reqType === "salary_certificate" && (
              <div className="space-y-3 rounded-2xl border border-blue-500/20 bg-blue-500/5 p-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="workflow-letter-authority" className="block font-bold">
                    الجهة الموجه لها الخطاب
                  </label>
                  <input
                    id="workflow-letter-authority"
                    type="text"
                    value={reqTargetAuthority}
                    onChange={(e) => setReqTargetAuthority(e.target.value)}
                    placeholder="مثال: مصرف الراجحي، السفارة، أو جهة حكومية..."
                    className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="workflow-letter-salary" className="block font-bold">
                      إظهار تفاصيل الراتب
                    </label>
                    <select
                      id="workflow-letter-salary"
                      value={reqIncludeSalary}
                      onChange={(e) => setReqIncludeSalary(e.target.value as "yes" | "no")}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="yes">نعم — تعريف بتفاصيل الراتب</option>
                      <option value="no">لا — تعريف بالعمل بدون راتب</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="workflow-letter-lang" className="block font-bold">
                      لغة الخطاب
                    </label>
                    <select
                      id="workflow-letter-lang"
                      value={reqCertLanguage}
                      onChange={(e) => setReqCertLanguage(e.target.value as "ar" | "en" | "both")}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="ar">العربية</option>
                      <option value="en">الإنجليزية</option>
                      <option value="both">ثنائي اللغة (عربي + إنجليزي)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Dynamic Fields: Document Request / Asset Request / General */}
            {reqType === "document_request" && (
              <div className="space-y-1.5">
                <label htmlFor="workflow-doc-subtype" className="block font-bold">
                  نوع الوثيقة أو المستند المطلوب
                </label>
                <select
                  id="workflow-doc-subtype"
                  value={reqSubtype || "تجديد إقامة"}
                  onChange={(e) => setReqSubtype(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="تجديد إقامة">تجديد إقامة</option>
                  <option value="إصدار / تجديد بطاقة عمل">إصدار / تجديد بطاقة عمل</option>
                  <option value="شهادة خبرة">شهادة خبرة</option>
                  <option value="شهادة تأمينات اجتماعية (GOSI)">شهادة تأمينات اجتماعية (GOSI)</option>
                  <option value="تحديث مستندات الملف الوظيفي">تحديث مستندات الملف الوظيفي</option>
                </select>
              </div>
            )}

            {reqType === "asset_request" && (
              <div className="space-y-1.5">
                <label htmlFor="workflow-asset-subtype" className="block font-bold">
                  نوع العهدة أو الجهاز المطلوب
                </label>
                <select
                  id="workflow-asset-subtype"
                  value={reqSubtype || "حاسوب محمول (Laptop)"}
                  onChange={(e) => setReqSubtype(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="حاسوب محمول (Laptop)">حاسوب محمول (Laptop)</option>
                  <option value="هاتف عمل">هاتف عمل</option>
                  <option value="شريحة بيانات / اتصال">شريحة بيانات / اتصال</option>
                  <option value="مستلزمات مكتبية أو تعليمية">مستلزمات مكتبية أو تعليمية</option>
                  <option value="عهدة أخرى">عهدة أخرى</option>
                </select>
              </div>
            )}

            {reqType === "general" && (
              <div className="space-y-1.5">
                <label htmlFor="workflow-general-subject" className="block font-bold">
                  موضوع الطلب المتنوع
                </label>
                <input
                  id="workflow-general-subject"
                  type="text"
                  value={reqSubject}
                  onChange={(e) => setReqSubject(e.target.value)}
                  placeholder="مثال: طلب نقل فرع، تعديل موعد دوام، طلب مواقف، أو أي طلب إداري آخر..."
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            )}

            {reqType === "resignation" && (
              <div className="space-y-1.5">
                <label htmlFor="workflow-resignation-date" className="block font-bold">
                  تاريخ آخر يوم عمل مقترح (فترة الإنذار)
                </label>
                <input
                  id="workflow-resignation-date"
                  type="date"
                  value={reqStartDate}
                  onChange={(e) => setReqStartDate(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="workflow-new-request-reason" className="block font-bold">
                تفاصيل ومبررات الطلب *
              </label>
              <textarea
                id="workflow-new-request-reason"
                data-testid="workflow-new-request-reason"
                rows={3}
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder="اكتب الغرض من الطلب وكافة الملاحظات التوضيحية اللازمة لاعتماده..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <ManagedAttachmentUploader
              bucket="request-attachments"
              entityType="workflow_request"
              employeeId={currentUser?.id}
              companyId={company?.id}
              requestType={reqType}
              attachments={reqAttachments}
              onChange={setReqAttachments}
              multiple
              maxFiles={5}
              label="المرفقات والمستندات الداعمة (اختياري)"
              disabled={isSaving}
              testId="workflow-request-attachments-uploader"
            />
          </div>

          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={() => void handleCloseNewRequestModal(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={isSaving || !!routeNotice || !!validation || !reqReason.trim()}
              onClick={handleCreateNewRequest}
              data-testid="workflow-submit-request-btn"
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-9 cursor-pointer"
            >
              إرسال الطلب للاعتماد
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: Return and Resubmit (Item 10) */}
      <Dialog open={isResubmitOpen} onOpenChange={setIsResubmitOpen}>
        <DialogContent className="max-w-lg rounded-3xl p-6" dir="rtl" data-testid="workflow-resubmit-dialog">
          <DialogHeader className="text-start">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <RotateCcw className="h-5 w-5 text-purple-600" aria-hidden="true" />
              تعديل وإعادة تقديم الطلب: {requestToResubmit?.referenceNo}
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              سيتم تحديث الطلب وإعادة إرساله لمسار الاعتماد مع حفظ تسلسل المراجعات
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="p-3 rounded-2xl bg-purple-500/10 border border-purple-200 text-purple-900 dark:text-purple-200 space-y-1">
              <span className="font-bold block">ملاحظة المعتمد السابقة:</span>
              <p className="text-[11px] italic">
                "{String(requestToResubmit?.decisionNote || "يرجى استكمال البيانات")}"
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="workflow-resubmit-reason" className="block font-bold">
                المبررات والتفاصيل بعد التعديل *
              </label>
              <textarea
                id="workflow-resubmit-reason"
                rows={3}
                value={resubmitReason}
                onChange={(e) => setResubmitReason(e.target.value)}
                placeholder="اكتب التعديلات التي قمت بها وفق ملاحظات المعتمد..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="workflow-resubmit-note" className="block font-bold text-muted-foreground">
                ملاحظة توضيحية للمعتمد (اختياري)
              </label>
              <input
                id="workflow-resubmit-note"
                type="text"
                value={resubmitNote}
                onChange={(e) => setResubmitNote(e.target.value)}
                placeholder="تم إرفاق المستندات المطلوبة وتعديل التواريخ..."
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <ManagedAttachmentUploader
              bucket="request-attachments"
              entityType="workflow_request"
              entityId={requestToResubmit?.id}
              employeeId={currentUser?.id}
              companyId={company?.id}
              requestType={requestToResubmit?.type || "general"}
              attachments={resubmitAttachments}
              onChange={setResubmitAttachments}
              multiple
              maxFiles={5}
              label="تحديث أو إضافة مرفقات داعمة (اختياري)"
              disabled={isSaving}
              testId="workflow-resubmit-attachments-uploader"
            />
          </div>

          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={() => setIsResubmitOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={isSaving}
              onClick={handleConfirmResubmit}
              data-testid="workflow-confirm-resubmit-btn"
              className="rounded-full text-xs bg-purple-600 hover:bg-purple-700 text-white font-bold px-6 h-9 cursor-pointer"
            >
              إعادة التقديم
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: Withdraw Request (Item 11) */}
      <Dialog open={isWithdrawOpen} onOpenChange={setIsWithdrawOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6" dir="rtl" data-testid="workflow-withdraw-dialog">
          <DialogHeader className="text-start">
            <DialogTitle className="text-base font-black flex items-center gap-2 text-destructive">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
              تأكيد سحب الطلب: {requestToWithdraw?.referenceNo}
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              سيتم إلغاء متابعة الطلب نهائياً وتحرير أي أرصدة محجوزة مرتبطة به
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="space-y-1.5">
              <label htmlFor="workflow-withdraw-reason" className="block font-bold">
                سبب سحب الطلب *
              </label>
              <textarea
                id="workflow-withdraw-reason"
                rows={2}
                value={withdrawReason}
                onChange={(e) => setWithdrawReason(e.target.value)}
                placeholder="اذكر سبب الرغبة في إلغاء وسحب هذا الطلب..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsWithdrawOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={isSaving}
              onClick={handleConfirmWithdraw}
              data-testid="workflow-confirm-withdraw-btn"
              className="rounded-full text-xs bg-destructive hover:bg-destructive/90 text-white font-bold px-5 h-9 cursor-pointer"
            >
              تأكيد السحب
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: Multi-level Chain Designer */}
      <Dialog open={isNewChainOpen} onOpenChange={setIsNewChainOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-6" dir="rtl" data-testid="workflow-new-chain-dialog">
          <DialogHeader className="text-start">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Layers className="h-5 w-5 text-indigo-600" aria-hidden="true" />
              تصميم مسار موافقات متعدد المستويات
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              تحديد تسلسل مستويات الاعتماد مع ضبط جهات التعيين والأولويات
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="space-y-1.5">
              <label htmlFor="workflow-chain-name" className="block font-bold">
                اسم مسار الاعتماد *
              </label>
              <input
                id="workflow-chain-name"
                type="text"
                value={chainNameAr}
                onChange={(e) => setChainNameAr(e.target.value)}
                placeholder="مثال: مسار اعتمادات المصروفات التشغيلية والمشاريع"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="workflow-chain-category" className="block font-bold">
                  نوع المعاملة
                </label>
                <select
                  id="workflow-chain-category"
                  value={chainCategory}
                  onChange={(e) => setChainCategory(e.target.value as any)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  {CANONICAL_REQUEST_CATALOG.map((cat) => (
                    <option key={cat.code} value={cat.code}>
                      {cat.nameAr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="workflow-chain-scope" className="block font-bold">
                  نطاق التطبيق
                </label>
                <select
                  id="workflow-chain-scope"
                  value={chainScope}
                  onChange={(e) => setChainScope(e.target.value as any)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="all_employees">كافة الموظفين</option>
                  <option value="department">إدارة محددة</option>
                  <option value="subsidiary">شركة تابعة محددة</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="workflow-chain-priority" className="block font-bold">
                  الأولوية (Priority)
                </label>
                <input
                  id="workflow-chain-priority"
                  type="number"
                  value={chainPriority}
                  onChange={(e) => setChainPriority(Number(e.target.value) || 100)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            {/* Dynamic Step Builder */}
            <div className="space-y-2 pt-2 border-t border-border/60">
              <div className="flex justify-between items-center">
                <span className="font-bold">
                  مستويات الاعتماد المتسلسلة ({chainSteps.length}):
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddStepToChain}
                  className="h-7 text-[11px] rounded-full px-2.5 font-bold gap-1 cursor-pointer"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  إضافة مستوى
                </Button>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto pe-1">
                {chainSteps.map((step, idx) => (
                  <div
                    key={step.sequence}
                    className="flex items-center gap-2 p-2.5 rounded-2xl bg-muted/40 border border-border/60 text-xs"
                  >
                    <span className="h-6 w-6 rounded-full bg-primary/20 text-primary font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      aria-label={`اسم المستوى ${idx + 1}`}
                      value={step.stepNameAr}
                      onChange={(e) => {
                        const val = e.target.value;
                        setChainSteps((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, stepNameAr: val } : s)),
                        );
                      }}
                      className="flex-1 h-8 rounded-xl border border-border/80 bg-card px-2 text-xs"
                    />
                    <select
                      aria-label={`جهة الاعتماد للمستوى ${idx + 1}`}
                      value={step.resolverType}
                      onChange={(e) => {
                        const val = e.target.value as any;
                        setChainSteps((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, resolverType: val } : s)),
                        );
                      }}
                      className="h-8 rounded-xl border border-border/80 bg-card px-2 text-xs"
                    >
                      <option value="direct_manager">المدير المباشر</option>
                      <option value="department_head">مدير الإدارة</option>
                      <option value="hr_manager">مدير الموارد البشرية</option>
                      <option value="finance_manager">المدير المالي</option>
                      <option value="specific_employee">موظف محدد</option>
                    </select>
                    {chainSteps.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveStepFromChain(idx)}
                        title="حذف المستوى"
                        aria-label={`حذف المستوى ${idx + 1}`}
                        className="text-muted-foreground hover:text-destructive p-1 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={() => setIsNewChainOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={isSaving}
              onClick={handleCreateNewChain}
              data-testid="workflow-save-chain-btn"
              className="rounded-full text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-6 h-9 cursor-pointer"
            >
              حفظ وتفعيل المسار
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: New Delegation */}
      <Dialog open={isNewDelegationOpen} onOpenChange={setIsNewDelegationOpen}>
        <DialogContent className="max-w-lg rounded-3xl p-6" dir="rtl" data-testid="workflow-new-delegation-dialog">
          <DialogHeader className="text-start">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <ArrowLeftRight className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              تفعيل تفويض صلاحيات جديد (Out of Office)
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              {delegationNotice || "اختر موظفًا بديلًا ونطاق التفويض وفترة الغياب."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="space-y-1.5">
              <label htmlFor="workflow-delegation-delegate" className="block font-bold">
                الموظف المفوض له (البديل) *
              </label>
              <select
                id="workflow-delegation-delegate"
                value={delegateEmpId}
                onChange={(e) => setDelegateEmpId(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="">اختر الموظف البديل...</option>
                {peers.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="workflow-delegation-start" className="block font-bold">
                  من تاريخ *
                </label>
                <input
                  id="workflow-delegation-start"
                  type="date"
                  value={delStartDate}
                  onChange={(e) => setDelStartDate(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="workflow-delegation-end" className="block font-bold">
                  إلى تاريخ *
                </label>
                <input
                  id="workflow-delegation-end"
                  type="date"
                  value={delEndDate}
                  onChange={(e) => setDelEndDate(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="workflow-delegation-scope" className="block font-bold">
                نطاق الصلاحيات المفوضة
              </label>
              <select
                id="workflow-delegation-scope"
                value={delScope}
                onChange={(e) => setDelScope(e.target.value as any)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="">اختر نطاق التفويض...</option>
                <option value="all_requests">كافة الطلبات والمعاملات</option>
                <option value="leave">طلبات الإجازات فقط</option>
                <option value="expense_claim">مطالبات المصروفات فقط</option>
                <option value="loan_advance">السلف المالية فقط</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="workflow-delegation-reason" className="block font-bold">
                مبرر وسبب التفويض *
              </label>
              <textarea
                id="workflow-delegation-reason"
                rows={2}
                value={delReason}
                onChange={(e) => setDelReason(e.target.value)}
                placeholder="مثال: إجازة سنوية، انتداب لمهمة عمل رسمية..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={() => setIsNewDelegationOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={isSaving || !!delegationNotice || !delScope || !peers.some(p => p.id === delegateEmpId) || !delStartDate || !delEndDate || delEndDate < delStartDate || !delReason.trim()}
              onClick={handleCreateDelegation}
              data-testid="workflow-create-delegation-btn"
              className="rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 h-9 cursor-pointer"
            >
              تفعيل التفويض
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
