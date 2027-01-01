import React, { useState, useMemo, useCallback, useEffect } from "react";
import { useApp } from "../../lib/context/AppContext";
import {
  Clock,
  CalendarDays,
  FileText,
  DollarSign,
  MapPin,
  CheckCircle2,
  AlertCircle,
  ChevronRight,
  Shield,
  QrCode,
  Download,
  Plus,
  Printer,
  ShieldCheck,
  Eye,
  EyeOff,
  Edit3,
  Check,
  X,
  Briefcase,
  Phone,
  Mail,
  Building2,
  Sparkles,
  Users,
  UserCheck,
  Home,
  Layers,
  User,
  Filter,
  ArrowRight,
  RefreshCw,
  Wallet,
  AlertTriangle,
  GitBranch,
  GraduationCap,
  Award,
  Upload,
  Trash2,
  Loader2,
  Globe,
  Laptop,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../ui/dialog";
import { toast } from "sonner";
import { latestEmployeePayroll, employeeLeaveBalances } from "../../lib/utils/ess-records";
import { renderPrintDocument, buildPrintTitle } from "../../lib/utils/print-window";
import {
  useAttendancePolicies,
  useAttendanceRecords,
  useAttendanceMutations,
} from "../../lib/domains/attendance";
import { useApprovalInbox, useMyRequests } from "../../lib/domains/workflow";
import { useMyLeaveBalances, findPrimaryAnnualLeaveBalance } from "../../lib/domains/leaves";
import type {
  AttendanceCorrectionRequest,
  Employee,
  EmployeeCertificationRecord,
  EmployeeEducationRecord,
  EmployeePayrollDetail,
  PayrollRun,
  ServiceRequest,
} from "../../types";
import { resolveEmployeeWorkSchedule } from "../../lib/domains/shifts/employee-schedule-resolver";
import { resolveEmployeeApprovalPaths } from "../../lib/domains/employees/employee-regulations-binding";
import { EmployeeWorkScheduleCard } from "../shifts/EmployeeWorkScheduleCard";
import {
  isStorageInDemoMode,
  uploadSecureFile,
  createSignedDownloadUrl,
} from "../../lib/storage/storage-service";
import {
  PROFILE_CHANGE_FIELDS_CATALOG,
  type ProfileChangeRequest,
  type AuthenticatedEmployeeContext,
  type EmployeeSelfProfile,
  useAuthenticatedEmployeeContext,
  useMyProfileChangeRequests,
  useManagerTeamSummary,
  useManagerTeamMembers,
  useSubmitProfileChangeRequest,
  useUpdateMyDirectProfileFields,
  useReviewProfileChangeRequest,
} from "../../lib/domains/ess";
import { PdplPrivacyPanel } from "../compliance/PdplPrivacyPanel";
import {
  useBasicDataSetup,
  evaluateEmployeeLoanAgainstPolicy,
  computeBranchLoanBudgetSummary,
  LOAN_CATEGORY_LABELS_AR,
  BRANCH_LOAN_BUDGET_STATUS_LABELS_AR,
} from "../../lib/domains/setup/basic-data-setup-store";
import { useLoanMutations } from "../../lib/domains/loans";

export type EssActiveTab = "overview" | "requests" | "services" | "profile" | "team";
export type MssSubTab = "team_overview" | "team_approvals" | "team_attendance";

const EARTH_RADIUS_METERS = 6_371_000;
export const GPS_LOW_ACCURACY_WARNING_METERS = 150;
const DEFAULT_ALLOWED_RADIUS_METERS = 200;

/**
 * Computes great-circle distance in meters between two WGS-84 coordinates
 * using the Haversine formula. Returns rounded integer meters (or NaN on invalid input).
 */
export function computeHaversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2)
  ) {
    return Number.NaN;
  }

  const toRadians = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));

  return Math.round(EARTH_RADIUS_METERS * c);
}

const ARABIC_MONTH_NAMES = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];

function computeInclusiveLeaveDays(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 1;
  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return 1;
  }
  const diffDays = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24));
  return Math.max(1, diffDays + 1);
}

function isPendingStatus(status: string | undefined | null): boolean {
  return status === "pending" || status === "pending_approval";
}

function getRequestTypeLabelAr(type: string): string {
  switch (type) {
    case "leave":
      return "طلب إجازة";
    case "attendance_correction":
      return "تصحيح بصمة";
    case "overtime":
      return "عمل إضافي";
    case "loan_advance":
      return "طلب سلفة";
    case "expense_claim":
      return "مطالبة مصروفات";
    case "salary_certificate":
      return "شهادة تعريف بالراتب";
    case "profile_change":
      return "تعديل بيانات";
    default:
      return "طلب إداري";
  }
}

type GpsCheckStatus = "idle" | "locating" | "ready" | "error" | "unsupported";

interface GpsPositionReading {
  lat: number;
  lng: number;
  accuracyMeters: number;
  distanceMeters: number | null;
  withinGeofence: boolean | null;
  capturedAt: string;
}

export const EssMobileView: React.FC<{ onNavigate: (tabId: string) => void }> = ({
  onNavigate,
}) => {
  const { language } = useApp();
  const {
    data: authContext,
    refetch: refetchAuthContext,
    isPending: profilePending,
    isError: profileError,
    isFetching: profileFetching,
  } = useAuthenticatedEmployeeContext();
  if (profilePending || profileError || !authContext?.employee) {
    const ar = language === "ar";
    const message = profilePending
      ? ar
        ? "جاري تحميل ملف الموظف…"
        : "Loading your employee profile…"
      : profileError
        ? ar
          ? "تعذّر تحميل ملف الموظف."
          : "We couldn't load your employee profile."
        : ar
          ? "حسابك غير مرتبط بملف موظف في هذه المنشأة. تواصل مع الموارد البشرية."
          : "Your account has no employee profile in this company. Contact HR.";

    return (
      <section dir="rtl" className="w-full rounded-2xl border bg-card p-4 text-center sm:text-start">
        <h1 className="text-xl font-bold">{ar ? "الخدمة الذاتية" : "Employee self-service"}</h1>
        <p role={profileError ? "alert" : "status"} className="mt-3 text-sm text-muted-foreground">
          {message}
        </p>
        {!profilePending && (
          <Button
            className="mt-4"
            disabled={profileFetching}
            onClick={() => void refetchAuthContext()}
          >
            {ar ? "إعادة المحاولة" : "Try again"}
          </Button>
        )}
      </section>
    );
  }

  return (
    <EssLoadedView
      onNavigate={onNavigate}
      authContext={authContext}
      empProfile={authContext.employee}
      refetchAuthContext={refetchAuthContext}
    />
  );
};

function EssLoadedView({
  onNavigate,
  authContext,
  empProfile,
  refetchAuthContext,
}: {
  onNavigate: (tabId: string) => void;
  authContext: AuthenticatedEmployeeContext;
  empProfile: EmployeeSelfProfile;
  refetchAuthContext: () => Promise<unknown>;
}) {
  const {
    currentUser,
    employees,
    workLocations,
    shifts,
    approvalChains,
    updateEmployee,
    leaveBalances,
    leaveTypes,
    attendanceRecords,
    attendanceCorrections,
    punchInOut,
    requests,
    payrollDetails,
    payrollRuns,
    loans,
    createLoan,
    dataMode,
    submitRequest,
    approveRequest,
    rejectRequest,
    approveAttendanceCorrection,
    rejectAttendanceCorrection,
    company,
    applyLeave,
    submitAttendanceCorrection,
    language,
    t,
    isSaving,
    currentRole,
  } = useApp();

  // Navigation & Mode States (respect ?tab=team deep links for managers)
  const [activeTab, setActiveTab] = useState<EssActiveTab>(() => {
    if (typeof window !== "undefined") {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (tabParam === "team") return "team";
      if (tabParam === "requests" || tabParam === "services" || tabParam === "profile") {
        return tabParam;
      }
    }
    return "overview";
  });
  const [viewMode, setViewMode] = useState<"ess" | "mss">(() => {
    if (typeof window !== "undefined") {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (tabParam === "team") return "mss";
    }
    return "ess";
  });
  const [mssTab, setMssTab] = useState<MssSubTab>("team_overview");
  const [requestsFilter, setRequestsFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");

  // Privacy toggles
  const [showSensitiveData, setShowSensitiveData] = useState(false);

  // ESS & MSS Server Queries & Mutations
  const { data: profileChangeRequests = [], refetch: refetchPcr } = useMyProfileChangeRequests();
  const isManagerUser = Boolean(
    authContext?.is_manager ||
    (authContext?.direct_reports_count ?? 0) > 0 ||
    currentRole === "line_manager" ||
    currentRole === "hr_manager" ||
    currentRole === "super_admin"
  );

  const { data: teamSummary, refetch: refetchTeamSummary } = useManagerTeamSummary(
    undefined,
    isManagerUser
  );
  const { data: teamMembers = [], refetch: refetchTeamMembers } = useManagerTeamMembers(
    undefined,
    isManagerUser
  );
  const { data: approvalInboxResult, refetch: refetchApprovalInbox } = useApprovalInbox({
    pageSize: 50,
  });
  const { data: myLiveRequestsResult, refetch: refetchMyLiveRequests } = useMyRequests({
    pageSize: 50,
  });

  // Active Attendance Policy & Today's Actual Attendance Record
  const { policy: attendancePolicy } = useAttendancePolicies();
  const { punchInOut: punchInOutWithAccuracy } = useAttendanceMutations();
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const {
    records: liveTodayAttendanceRecords,
    refetch: refetchTodayAttendance,
  } = useAttendanceRecords({
    employeeId: empProfile.id,
    fromDate: todayIso,
    toDate: todayIso,
  });
  const [lastPunchToday, setLastPunchToday] = useState<{
    type: "in" | "out";
    time: string;
  } | null>(null);

  const submitPcrMutation = useSubmitProfileChangeRequest();
  const updateDirectProfileMutation = useUpdateMyDirectProfileFields();
  const reviewPcrMutation = useReviewProfileChangeRequest();
  const { submitLoan, isSubmitting: isSubmittingLiveLoan } = useLoanMutations();

  // Live Setup Sync (Loan Policies, Approval Stages & Branch Loan Budgets)
  const { state: basicDataSetupState, refresh: refreshBasicDataSetup } = useBasicDataSetup(
    company?.id || empProfile.company_id || "default",
    company?.legalNameAr,
    company?.crNumber,
  );
  const configuredLoanPolicies = useMemo(
    () => (basicDataSetupState.loanPolicies ?? []).filter((p) => p.isActive),
    [basicDataSetupState.loanPolicies],
  );
  const activeLoanApprovalStages = useMemo(
    () =>
      [...(basicDataSetupState.loanApprovalStages ?? [])]
        .filter((s) => s.isActive)
        .sort((a, b) => a.order - b.order),
    [basicDataSetupState.loanApprovalStages],
  );

  // Dialog States
  const [isCertificateModalOpen, setIsCertificateModalOpen] = useState(false);
  const [isPayslipModalOpen, setIsPayslipModalOpen] = useState(false);
  const [selectedPayslipRunId, setSelectedPayslipRunId] = useState<string>("");
  const [isQuickLeaveModalOpen, setIsQuickLeaveModalOpen] = useState(false);
  const [isPunchCorrectionModalOpen, setIsPunchCorrectionModalOpen] = useState(false);
  const [isLoanModalOpen, setIsLoanModalOpen] = useState(false);
  const [isProfileChangeModalOpen, setIsProfileChangeModalOpen] = useState(false);
  const [isDirectEditModalOpen, setIsDirectEditModalOpen] = useState(false);
  const [isPdplModalOpen, setIsPdplModalOpen] = useState(false);

  // ESS Loan Request Form State (Synced live with Loan Setup & Branch Loan Budgets)
  const [selectedLoanPolicyId, setSelectedLoanPolicyId] = useState<string>("");
  const [loanAmount, setLoanAmount] = useState<string>("");
  const [loanInstallments, setLoanInstallments] = useState<number>(1);
  const [loanGuarantorId, setLoanGuarantorId] = useState<string>("");
  const [loanReason, setLoanReason] = useState<string>("");
  const [isSubmittingEssLoan, setIsSubmittingEssLoan] = useState(false);
  const [reviewingPcr, setReviewingPcr] = useState<ProfileChangeRequest | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewingWorkflowReq, setReviewingWorkflowReq] = useState<ServiceRequest | null>(null);
  const [workflowReviewNote, setWorkflowReviewNote] = useState("");
  const [decidingRequestId, setDecidingRequestId] = useState<string | null>(null);

  // Certificate State
  const [certificateDestination, setCertificateDestination] = useState("سفارة / جهة حكومية / بنك");

  // Quick Leave Form State
  const [leaveTypeId, setLeaveTypeId] = useState(leaveTypes[0]?.id || "");
  const [leaveStart, setLeaveStart] = useState(new Date().toISOString().slice(0, 10));
  const [leaveEnd, setLeaveEnd] = useState(new Date().toISOString().slice(0, 10));
  const [leaveDays, setLeaveDays] = useState(() =>
    computeInclusiveLeaveDays(
      new Date().toISOString().slice(0, 10),
      new Date().toISOString().slice(0, 10),
    ),
  );
  const [leaveReason, setLeaveReason] = useState("");

  useEffect(() => {
    setLeaveDays(computeInclusiveLeaveDays(leaveStart, leaveEnd));
  }, [leaveStart, leaveEnd]);

  // Punch Correction Form State
  const [corrDate, setCorrDate] = useState(new Date().toISOString().slice(0, 10));
  const [corrPunchType, setCorrPunchType] = useState<"check_in" | "check_out">("check_in");
  const [corrTime, setCorrTime] = useState("08:30");
  const [corrReason, setCorrReason] = useState("");

  // Profile Change Form State
  const [pcrFieldName, setPcrFieldName] = useState("bank_iban");
  const [pcrRequestedValue, setPcrRequestedValue] = useState("");
  const [pcrReason, setPcrReason] = useState("");

  // Direct Contact, National Address & Emergency Edit State
  const empMeta = useMemo(
    () =>
      ((empProfile.metadata && typeof empProfile.metadata === "object"
        ? empProfile.metadata
        : {}) as Partial<Employee>),
    [empProfile.metadata],
  );
  const [directPhone, setDirectPhone] = useState(empProfile.phone || currentUser.phone || "");
  const [directPersonalEmail, setDirectPersonalEmail] = useState(
    empProfile.personal_email || currentUser.personalEmail || "",
  );
  const [emergencyName, setEmergencyName] = useState(
    empProfile.emergency_contact?.name || currentUser.emergencyContact?.name || "",
  );
  const [emergencyPhone, setEmergencyPhone] = useState(
    empProfile.emergency_contact?.phone || currentUser.emergencyContact?.phone || "",
  );
  const [emergencyRelation, setEmergencyRelation] = useState(
    empProfile.emergency_contact?.relation || currentUser.emergencyContact?.relation || "",
  );
  const [directShortNationalAddress, setDirectShortNationalAddress] = useState(
    empMeta.shortNationalAddress || currentUser.shortNationalAddress || "",
  );
  const [directCurrentResidence, setDirectCurrentResidence] = useState(
    empMeta.currentResidenceAddress || currentUser.currentResidenceAddress || "",
  );
  const [directNationalCity, setDirectNationalCity] = useState(
    empMeta.nationalAddress?.city || currentUser.nationalAddress?.city || "",
  );
  const [directNationalDistrict, setDirectNationalDistrict] = useState(
    empMeta.nationalAddress?.district || currentUser.nationalAddress?.district || "",
  );
  const [directNationalStreet, setDirectNationalStreet] = useState(
    empMeta.nationalAddress?.street || currentUser.nationalAddress?.street || "",
  );
  const [directNationalBuilding, setDirectNationalBuilding] = useState(
    empMeta.nationalAddress?.buildingNo || currentUser.nationalAddress?.buildingNo || "",
  );
  const [directNationalPostal, setDirectNationalPostal] = useState(
    empMeta.nationalAddress?.postalCode || currentUser.nationalAddress?.postalCode || "",
  );
  const [directNationalAdditional, setDirectNationalAdditional] = useState(
    empMeta.nationalAddress?.additionalNo || currentUser.nationalAddress?.additionalNo || "",
  );
  const [directHomeCountry, setDirectHomeCountry] = useState(
    empMeta.homeCountryAddress?.country || currentUser.homeCountryAddress?.country || "",
  );
  const [directHomeCity, setDirectHomeCity] = useState(
    empMeta.homeCountryAddress?.city || currentUser.homeCountryAddress?.city || "",
  );
  const [directHomeDetails, setDirectHomeDetails] = useState(
    empMeta.homeCountryAddress?.detailedAddress || currentUser.homeCountryAddress?.detailedAddress || "",
  );
  const [directHomePhone, setDirectHomePhone] = useState(
    empMeta.homeCountryAddress?.phone || currentUser.homeCountryAddress?.phone || "",
  );

  useEffect(() => {
    if (!isDirectEditModalOpen) return;
    setDirectPhone(empProfile.phone || currentUser.phone || "");
    setDirectPersonalEmail(empProfile.personal_email || currentUser.personalEmail || "");
    setEmergencyName(empProfile.emergency_contact?.name || currentUser.emergencyContact?.name || "");
    setEmergencyPhone(empProfile.emergency_contact?.phone || currentUser.emergencyContact?.phone || "");
    setEmergencyRelation(
      empProfile.emergency_contact?.relation || currentUser.emergencyContact?.relation || "",
    );
    setDirectShortNationalAddress(
      empMeta.shortNationalAddress || currentUser.shortNationalAddress || "",
    );
    setDirectCurrentResidence(
      empMeta.currentResidenceAddress || currentUser.currentResidenceAddress || "",
    );
    setDirectNationalCity(empMeta.nationalAddress?.city || currentUser.nationalAddress?.city || "");
    setDirectNationalDistrict(
      empMeta.nationalAddress?.district || currentUser.nationalAddress?.district || "",
    );
    setDirectNationalStreet(
      empMeta.nationalAddress?.street || currentUser.nationalAddress?.street || "",
    );
    setDirectNationalBuilding(
      empMeta.nationalAddress?.buildingNo || currentUser.nationalAddress?.buildingNo || "",
    );
    setDirectNationalPostal(
      empMeta.nationalAddress?.postalCode || currentUser.nationalAddress?.postalCode || "",
    );
    setDirectNationalAdditional(
      empMeta.nationalAddress?.additionalNo || currentUser.nationalAddress?.additionalNo || "",
    );
    setDirectHomeCountry(
      empMeta.homeCountryAddress?.country || currentUser.homeCountryAddress?.country || "",
    );
    setDirectHomeCity(empMeta.homeCountryAddress?.city || currentUser.homeCountryAddress?.city || "");
    setDirectHomeDetails(
      empMeta.homeCountryAddress?.detailedAddress ||
        currentUser.homeCountryAddress?.detailedAddress ||
        "",
    );
    setDirectHomePhone(
      empMeta.homeCountryAddress?.phone || currentUser.homeCountryAddress?.phone || "",
    );
  }, [isDirectEditModalOpen, empProfile, empMeta, currentUser]);

  // ESS Self-Service Qualifications, Certificates & Documents Modal States
  const [isEssEduModalOpen, setIsEssEduModalOpen] = useState(false);
  const [essEduForm, setEssEduForm] = useState({
    degree: "بكالوريوس",
    major: "",
    institution: "",
    graduationYear: String(new Date().getFullYear()),
    gradeOrGpa: "",
  });
  const [essEduFile, setEssEduFile] = useState<File | null>(null);
  const [isSavingEssEdu, setIsSavingEssEdu] = useState(false);

  const [isEssDocModalOpen, setIsEssDocModalOpen] = useState(false);
  const [essDocForm, setEssDocForm] = useState({
    kind: "certification" as "certification" | "document",
    title: "",
    issuerOrDocNo: "",
    expiryDate: "",
  });
  const [essDocFile, setEssDocFile] = useState<File | null>(null);
  const [isSavingEssDoc, setIsSavingEssDoc] = useState(false);

  // Balances & Payroll resolution
  const currentBalanceYear = new Date().getFullYear();
  const { balances: liveMyLeaveBalances } = useMyLeaveBalances(currentBalanceYear, empProfile.id);
  const myBalances =
    liveMyLeaveBalances.length > 0
      ? liveMyLeaveBalances
      : employeeLeaveBalances(empProfile.id, leaveBalances, dataMode === "demo");
  const annualBalance = findPrimaryAnnualLeaveBalance(myBalances, currentBalanceYear);
  const myPayroll = latestEmployeePayroll(empProfile.id, payrollDetails, payrollRuns);
  const myRun = payrollRuns.find((r) => r.id === myPayroll?.payrollRunId);

  const availablePayslips = useMemo<
    Array<{ detail: EmployeePayrollDetail; run: PayrollRun }>
  >(() => {
    if (!empProfile.id) return [];
    const publishedRunMap = new Map(
      payrollRuns
        .filter((run) => ["confirmed_locked", "paid", "closed"].includes(run.status))
        .map((run) => [run.id, run]),
    );
    return payrollDetails
      .filter((row) => row.employeeId === empProfile.id && publishedRunMap.has(row.payrollRunId))
      .map((detail) => ({ detail, run: publishedRunMap.get(detail.payrollRunId)! }))
      .sort(
        (a, b) =>
          b.run.periodYear - a.run.periodYear || b.run.periodMonth - a.run.periodMonth,
      );
  }, [empProfile.id, payrollDetails, payrollRuns]);

  useEffect(() => {
    if (availablePayslips.length === 0) {
      if (selectedPayslipRunId) setSelectedPayslipRunId("");
      return;
    }
    const stillExists = availablePayslips.some((p) => p.run.id === selectedPayslipRunId);
    if (!stillExists) {
      setSelectedPayslipRunId(availablePayslips[0].run.id);
    }
  }, [availablePayslips, selectedPayslipRunId]);

  const selectedPayslipEntry = useMemo(
    () =>
      availablePayslips.find((entry) => entry.run.id === selectedPayslipRunId) ??
      availablePayslips[0] ??
      null,
    [availablePayslips, selectedPayslipRunId],
  );

  // Today's Actual Attendance Status (Truthful, computed from today's actual punch record)
  const todayAttendanceRecord = useMemo(() => {
    const liveMatch = liveTodayAttendanceRecords.find(
      (r) => r.employeeId === empProfile.id && r.workDate === todayIso,
    );
    if (liveMatch) return liveMatch;
    return attendanceRecords.find(
      (r) => r.employeeId === empProfile.id && r.workDate === todayIso,
    );
  }, [liveTodayAttendanceRecords, attendanceRecords, empProfile.id, todayIso]);

  const todayAttendanceDisplay = useMemo(() => {
    const checkInTime =
      todayAttendanceRecord?.actualIn ||
      (lastPunchToday?.type === "in" ? lastPunchToday.time : undefined);
    const checkOutTime =
      todayAttendanceRecord?.actualOut ||
      (lastPunchToday?.type === "out" ? lastPunchToday.time : undefined);

    if (checkOutTime) {
      return {
        label: "تم تسجيل الانصراف",
        dotClass: "bg-sky-500",
        timeNote: checkInTime
          ? `دخول ${checkInTime} • خروج ${checkOutTime}`
          : `وقت الانصراف: ${checkOutTime}`,
      };
    }
    if (
      checkInTime ||
      todayAttendanceRecord?.status === "present" ||
      todayAttendanceRecord?.status === "late"
    ) {
      const lateSuffix =
        todayAttendanceRecord && todayAttendanceRecord.lateMinutes > 0
          ? ` (تأخر ${todayAttendanceRecord.lateMinutes} د)`
          : "";
      return {
        label: "تم تسجيل الحضور",
        dotClass: "bg-emerald-500 animate-pulse",
        timeNote: checkInTime ? `وقت الدخول: ${checkInTime}${lateSuffix}` : undefined,
      };
    }
    if (todayAttendanceRecord?.status === "on_leave") {
      return {
        label: "في إجازة معتمدة",
        dotClass: "bg-sky-500",
        timeNote: undefined,
      };
    }
    return {
      label: "لم تُسجل بصمة اليوم بعد",
      dotClass: "bg-amber-500",
      timeNote: undefined,
    };
  }, [todayAttendanceRecord, lastPunchToday]);

  // Unified Requests Track (merging AppContext + live workflow myRequests, deduplicated by id)
  const myPendingWorkflowRequests = useMemo(() => {
    const mergedById = new Map<string, ServiceRequest>();
    for (const r of myLiveRequestsResult?.data ?? []) {
      mergedById.set(r.id, r);
    }
    for (const r of requests) {
      if (!empProfile.id || r.employeeId === empProfile.id || r.requesterId === empProfile.id) {
        if (!mergedById.has(r.id)) {
          mergedById.set(r.id, r);
        }
      }
    }
    return Array.from(mergedById.values()).map((r) => ({
      id: r.id,
      referenceNo: r.referenceNo,
      type: r.type,
      title: String(
        r.payload.leaveTypeNameAr ||
          r.payload.categoryNameAr ||
          r.payload.reason ||
          getRequestTypeLabelAr(r.type),
      ),
      status: r.status,
      date: (r.createdAt || r.submittedAt || new Date().toISOString()).slice(0, 10),
      raw: r,
    }));
  }, [requests, myLiveRequestsResult?.data, empProfile.id]);

  const unifiedRequests = useMemo(() => {
    const pcrItems = profileChangeRequests.map((p) => ({
      id: p.id,
      referenceNo: p.request_number,
      type: "profile_change",
      title: `تعديل ${p.field_label_ar} إلى: ${p.requested_value}`,
      status: p.status,
      date: p.created_at.slice(0, 10),
      raw: p,
    }));
    return [...myPendingWorkflowRequests, ...pcrItems].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [myPendingWorkflowRequests, profileChangeRequests]);

  const pendingEssRequestsCount = useMemo(
    () =>
      unifiedRequests.filter(
        (r) => r.status === "pending" || r.status === "pending_approval",
      ).length,
    [unifiedRequests],
  );

  const filteredRequests = useMemo(() => {
    if (requestsFilter === "all") return unifiedRequests;
    if (requestsFilter === "pending") {
      return unifiedRequests.filter(
        (r) => r.status === "pending" || r.status === "pending_approval",
      );
    }
    return unifiedRequests.filter((r) => r.status === requestsFilter);
  }, [unifiedRequests, requestsFilter]);

  // MSS Manager Approval Queue: Pending PCRs + Team Leave & Attendance Correction Requests
  const teamMemberIdSet = useMemo(
    () => new Set(teamMembers.map((m) => m.id)),
    [teamMembers],
  );

  const pendingTeamWorkflowRequests = useMemo<ServiceRequest[]>(() => {
    if (!isManagerUser) return [];
    const byId = new Map<string, ServiceRequest>();
    for (const req of approvalInboxResult?.data ?? []) {
      if (isPendingStatus(req.status) && req.requesterId !== empProfile.id) {
        byId.set(req.id, req);
      }
    }
    for (const req of requests) {
      if (!isPendingStatus(req.status)) continue;
      const ownerId = req.employeeId || req.requesterId;
      if (!ownerId || ownerId === empProfile.id) continue;
      if (teamMemberIdSet.has(ownerId)) {
        if (!byId.has(req.id)) {
          byId.set(req.id, req);
        }
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) =>
        new Date(b.submittedAt || b.createdAt || 0).getTime() -
        new Date(a.submittedAt || a.createdAt || 0).getTime(),
    );
  }, [isManagerUser, approvalInboxResult?.data, requests, teamMemberIdSet, empProfile.id]);

  const pendingTeamCorrections = useMemo<AttendanceCorrectionRequest[]>(() => {
    if (!isManagerUser) return [];
    const workflowReqIds = new Set(pendingTeamWorkflowRequests.map((r) => r.id));
    return attendanceCorrections.filter((c) => {
      if (!isPendingStatus(c.status)) return false;
      if (c.employeeId === empProfile.id) return false;
      if (workflowReqIds.has(c.id)) return false;
      return teamMemberIdSet.has(c.employeeId);
    });
  }, [isManagerUser, attendanceCorrections, pendingTeamWorkflowRequests, teamMemberIdSet, empProfile.id]);

  const pendingPcrRequests = useMemo(
    () => profileChangeRequests.filter((p) => p.status === "pending"),
    [profileChangeRequests],
  );

  const mssPendingApprovalsCount = useMemo(() => {
    const summaryCount =
      (teamSummary?.pending_leaves_count ?? 0) +
      (teamSummary?.pending_profile_changes_count ?? 0);
    const liveQueueCount =
      pendingPcrRequests.length +
      pendingTeamWorkflowRequests.length +
      pendingTeamCorrections.length;
    return Math.max(summaryCount, liveQueueCount);
  }, [
    teamSummary?.pending_leaves_count,
    teamSummary?.pending_profile_changes_count,
    pendingPcrRequests.length,
    pendingTeamWorkflowRequests.length,
    pendingTeamCorrections.length,
  ]);

  // Self Employee Master Match (never falling back to an arbitrary list index)
  const selfEmployeeRecord = useMemo(
    () =>
      employees.find((emp) => emp.id === empProfile.id) ??
      (currentUser?.id === empProfile.id ? currentUser : null),
    [employees, empProfile.id, currentUser],
  );

  // Real GPS Geofence Resolution & Haversine Distance Verification
  const assignedWorkLocation = useMemo(() => {
    if (!workLocations || workLocations.length === 0) return null;
    const targetLocationId =
      empProfile.work_location_id ||
      selfEmployeeRecord?.workLocationId ||
      currentUser.workLocationId;
    const targetLocationName =
      empProfile.work_location_name ||
      selfEmployeeRecord?.workLocationName ||
      currentUser.workLocationName;
    if (targetLocationId) {
      const byId = workLocations.find((loc) => loc.id === targetLocationId);
      if (byId) return byId;
    }
    if (targetLocationName) {
      const byName = workLocations.find(
        (loc) =>
          loc.nameAr === targetLocationName ||
          loc.nameEn === targetLocationName,
      );
      if (byName) return byName;
    }
    return (
      workLocations.find(
        (loc) =>
          loc.status === "active" &&
          loc.locationType === "headquarters" &&
          typeof loc.latitude === "number" &&
          typeof loc.longitude === "number",
      ) ||
      workLocations.find(
        (loc) =>
          loc.status === "active" &&
          typeof loc.latitude === "number" &&
          typeof loc.longitude === "number",
      ) ||
      workLocations.find((loc) => loc.status === "active") ||
      null
    );
  }, [
    workLocations,
    empProfile.work_location_id,
    empProfile.work_location_name,
    selfEmployeeRecord?.workLocationId,
    selfEmployeeRecord?.workLocationName,
    currentUser.workLocationId,
    currentUser.workLocationName,
  ]);

  const resolvedWorkSchedule = useMemo(
    () =>
      resolveEmployeeWorkSchedule({
        employee: selfEmployeeRecord,
        empProfile,
        shifts,
        workLocations,
        company,
      }),
    [selfEmployeeRecord, empProfile, shifts, workLocations, company],
  );

  const selfEducationRecords: EmployeeEducationRecord[] = useMemo(
    () =>
      (empMeta.educationRecords as EmployeeEducationRecord[] | undefined) ??
      selfEmployeeRecord?.educationRecords ??
      [],
    [empMeta.educationRecords, selfEmployeeRecord?.educationRecords],
  );

  const selfCertificationRecords: EmployeeCertificationRecord[] = useMemo(
    () =>
      (empMeta.certificationRecords as EmployeeCertificationRecord[] | undefined) ??
      selfEmployeeRecord?.certificationRecords ??
      [],
    [empMeta.certificationRecords, selfEmployeeRecord?.certificationRecords],
  );

  const selfDocumentsList = useMemo(
    () =>
      (empMeta.documentsList as Employee["documentsList"] | undefined) ??
      selfEmployeeRecord?.documentsList ??
      [],
    [empMeta.documentsList, selfEmployeeRecord?.documentsList],
  );

  const selfNationalAddress = empMeta.nationalAddress ?? selfEmployeeRecord?.nationalAddress;
  const selfShortNationalAddress =
    empMeta.shortNationalAddress ?? selfEmployeeRecord?.shortNationalAddress ?? "";
  const selfCurrentResidence =
    empMeta.currentResidenceAddress ?? selfEmployeeRecord?.currentResidenceAddress ?? "";
  const selfHomeCountryAddress =
    empMeta.homeCountryAddress ?? selfEmployeeRecord?.homeCountryAddress;
  const selfAssignedAssets = useMemo(
    () =>
      (empMeta.assignedAssets as Employee["assignedAssets"] | undefined) ??
      selfEmployeeRecord?.assignedAssets ??
      [],
    [empMeta.assignedAssets, selfEmployeeRecord?.assignedAssets],
  );
  const selfApprovalPaths = useMemo(
    () =>
      resolveEmployeeApprovalPaths({
        employee: {
          id: empProfile.id,
          departmentId: empProfile.department_id,
          managerName: empProfile.manager_name,
          ...(selfEmployeeRecord || {}),
        },
        approvalChains,
        loanApprovalStages: activeLoanApprovalStages,
      }),
    [empProfile, selfEmployeeRecord, approvalChains, activeLoanApprovalStages],
  );

  const mobilePunchDisabled = attendancePolicy?.allowMobilePunch === false;
  const geofenceEnforced = attendancePolicy?.geofenceEnforced ?? true;
  const maxGpsAccuracyMeters =
    attendancePolicy?.maxGpsAccuracyMeters && attendancePolicy.maxGpsAccuracyMeters > 0
      ? attendancePolicy.maxGpsAccuracyMeters
      : GPS_LOW_ACCURACY_WARNING_METERS;
  const gpsAccuracyAction = attendancePolicy?.gpsAccuracyAction ?? "flag";

  const allowedRadiusMeters =
    assignedWorkLocation?.radiusMeters && assignedWorkLocation.radiusMeters > 0
      ? assignedWorkLocation.radiusMeters
      : attendancePolicy?.geofenceRadiusMeters && attendancePolicy.geofenceRadiusMeters > 0
        ? attendancePolicy.geofenceRadiusMeters
        : DEFAULT_ALLOWED_RADIUS_METERS;

  const assignedBranchDisplayName =
    assignedWorkLocation?.nameAr ||
    selfEmployeeRecord?.workLocationName ||
    currentUser.workLocationName ||
    company?.legalNameAr ||
    "المقر الرئيسي";
  const assignedBranchRadiusMeters =
    assignedWorkLocation?.radiusMeters && assignedWorkLocation.radiusMeters > 0
      ? assignedWorkLocation.radiusMeters
      : allowedRadiusMeters;

  // Live ESS Loan Policy Selection, Eligibility Evaluation & Branch Budget Resolution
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
    if (loanInstallments > selectedLoanPolicy.maxInstallments) {
      setLoanInstallments(selectedLoanPolicy.maxInstallments);
    }
  }, [selectedLoanPolicy, selectedLoanPolicyId, loanInstallments]);

  const myActiveLoansCount = useMemo(() => {
    const empId = empProfile.id || currentUser?.id;
    if (!empId) return 0;
    return (loans ?? []).filter(
      (loan) =>
        loan.employeeId === empId &&
        !["closed", "cancelled", "rejected"].includes(String(loan.status || "").toLowerCase()),
    ).length;
  }, [loans, empProfile.id, currentUser?.id]);

  const myBranchLoanBudget = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const relevantBudgets = (basicDataSetupState.branchLoanBudgets ?? []).filter(
      (b) => b.fiscalYear === currentYear || b.status === "open",
    );
    const summaries = computeBranchLoanBudgetSummary(
      relevantBudgets,
      loans ?? [],
      employees ?? [],
    );
    const branchId =
      selfEmployeeRecord?.workLocationId ||
      currentUser?.workLocationId ||
      assignedWorkLocation?.id ||
      "company_hq";
    const branchName = (
      assignedWorkLocation?.nameAr ||
      selfEmployeeRecord?.workLocationName ||
      currentUser?.workLocationName ||
      ""
    ).trim();

    return (
      summaries.find((r) => r.budget.branchId === branchId && r.budget.fiscalYear === currentYear) ??
      summaries.find((r) => r.budget.branchId === branchId) ??
      (branchName
        ? summaries.find((r) => r.budget.branchNameAr.trim() === branchName)
        : undefined) ??
      summaries.find(
        (r) => r.budget.branchId === "all_branches" && r.budget.fiscalYear === currentYear,
      ) ??
      summaries.find((r) => r.budget.branchId === "all_branches") ??
      summaries.find((r) => r.budget.branchId === "company_hq") ??
      null
    );
  }, [
    basicDataSetupState.branchLoanBudgets,
    loans,
    employees,
    selfEmployeeRecord?.workLocationId,
    selfEmployeeRecord?.workLocationName,
    currentUser?.workLocationId,
    currentUser?.workLocationName,
    assignedWorkLocation?.id,
    assignedWorkLocation?.nameAr,
  ]);

  const essLoanEvaluation = useMemo(() => {
    if (!selectedLoanPolicy) return null;
    const basicSalary = Number(
      empProfile.basic_salary ?? selfEmployeeRecord?.basicSalary ?? currentUser?.basicSalary ?? 0,
    );
    const grossSalary = Number(
      empProfile.total_salary ??
        selfEmployeeRecord?.totalSalary ??
        currentUser?.totalSalary ??
        basicSalary +
          Number(empProfile.housing_allowance ?? 0) +
          Number(empProfile.transport_allowance ?? 0),
    );
    const reqAmt = Math.max(0, Number(loanAmount) || 0);
    const baseEval = evaluateEmployeeLoanAgainstPolicy({
      policy: selectedLoanPolicy,
      employeeBasicSalary: basicSalary,
      employeeGrossSalary: grossSalary,
      hireDate: empProfile.hire_date || selfEmployeeRecord?.hireDate || currentUser?.hireDate,
      activeLoansCount: myActiveLoansCount,
      requestedAmount: reqAmt,
      requestedInstallments: loanInstallments,
      employeeId: empProfile.id || currentUser?.id,
      guarantorEmployeeId: loanGuarantorId,
    });

    const extraBlockers: string[] = [];
    const extraWarnings: string[] = [];

    if (myBranchLoanBudget) {
      if (myBranchLoanBudget.budget.status === "frozen") {
        extraBlockers.push(
          `ميزانية السلف للفرع «${myBranchLoanBudget.budget.branchNameAr}» مجمّدة مؤقتاً في تهيئة السلف.`,
        );
      } else if (myBranchLoanBudget.budget.status === "closed") {
        extraBlockers.push(
          `ميزانية السلف للفرع «${myBranchLoanBudget.budget.branchNameAr}» مغلقة نهائياً للسنة المالية ${myBranchLoanBudget.budget.fiscalYear}.`,
        );
      } else if (
        myBranchLoanBudget.budget.enforceHardStop &&
        reqAmt > 0 &&
        reqAmt > myBranchLoanBudget.remainingAmount
      ) {
        extraBlockers.push(
          `المبلغ المطلوب (${reqAmt.toLocaleString("en-US")} ر.س) يتجاوز الرصيد المتبقي من ميزانية السلف للفرع «${myBranchLoanBudget.budget.branchNameAr}» (${Math.max(0, myBranchLoanBudget.remainingAmount).toLocaleString("en-US")} ر.س).`,
        );
      } else if (myBranchLoanBudget.isOverBudget || myBranchLoanBudget.isNearLimit) {
        extraWarnings.push(
          `تنبيه ميزانية الفرع: استهلاك مخصص السلف لفرع «${myBranchLoanBudget.budget.branchNameAr}» بلغ ${myBranchLoanBudget.utilizationPercent}%.`,
        );
      }
    }

    const mergedBlockers = [...baseEval.blockers, ...extraBlockers];
    const mergedWarnings = [...baseEval.warnings, ...extraWarnings];

    return {
      ...baseEval,
      isEligible: mergedBlockers.length === 0,
      blockers: mergedBlockers,
      warnings: mergedWarnings,
    };
  }, [
    selectedLoanPolicy,
    empProfile.basic_salary,
    empProfile.total_salary,
    empProfile.housing_allowance,
    empProfile.transport_allowance,
    empProfile.hire_date,
    empProfile.id,
    selfEmployeeRecord?.basicSalary,
    selfEmployeeRecord?.totalSalary,
    selfEmployeeRecord?.hireDate,
    currentUser?.basicSalary,
    currentUser?.totalSalary,
    currentUser?.hireDate,
    currentUser?.id,
    myActiveLoansCount,
    loanAmount,
    loanInstallments,
    loanGuarantorId,
    myBranchLoanBudget,
  ]);

  const parsedEssLoanAmount = Number(loanAmount);
  const isEssLoanAmountValid =
    Number.isFinite(parsedEssLoanAmount) &&
    parsedEssLoanAmount > 0 &&
    Math.abs(parsedEssLoanAmount * 100 - Math.round(parsedEssLoanAmount * 100)) < 1e-6 &&
    Math.round(parsedEssLoanAmount * 100) >= loanInstallments;
  const essLoanBlockers = essLoanEvaluation?.blockers ?? [];
  const canSubmitEssLoan =
    Boolean(selectedLoanPolicy) &&
    Boolean(essLoanEvaluation?.isEligible) &&
    essLoanBlockers.length === 0 &&
    isEssLoanAmountValid &&
    loanReason.trim().length > 0;

  const hasWorkLocationCoords =
    typeof assignedWorkLocation?.latitude === "number" &&
    Number.isFinite(assignedWorkLocation.latitude) &&
    typeof assignedWorkLocation?.longitude === "number" &&
    Number.isFinite(assignedWorkLocation.longitude);

  const [gpsStatus, setGpsStatus] = useState<GpsCheckStatus>("idle");
  const [gpsReading, setGpsReading] = useState<GpsPositionReading | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const buildGpsReading = useCallback(
    (pos: GeolocationPosition): GpsPositionReading => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracyMeters = Math.max(0, Math.round(pos.coords.accuracy));
      const distanceMeters =
        hasWorkLocationCoords &&
        assignedWorkLocation?.latitude !== undefined &&
        assignedWorkLocation?.longitude !== undefined
          ? computeHaversineMeters(
              lat,
              lng,
              assignedWorkLocation.latitude,
              assignedWorkLocation.longitude,
            )
          : null;
      const withinGeofence =
        distanceMeters !== null && Number.isFinite(distanceMeters)
          ? distanceMeters <= allowedRadiusMeters
          : null;

      return {
        lat,
        lng,
        accuracyMeters,
        distanceMeters,
        withinGeofence,
        capturedAt: new Date(pos.timestamp || Date.now()).toLocaleTimeString("ar-SA", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      };
    },
    [hasWorkLocationCoords, assignedWorkLocation, allowedRadiusMeters],
  );

  const refreshGpsLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("unsupported");
      setGpsError("المتصفح الحالي لا يدعم خدمة تحديد الموقع الجغرافي (GPS)");
      return;
    }

    setGpsStatus("locating");
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const reading = buildGpsReading(pos);
        setGpsReading(reading);
        setGpsStatus("ready");
        setGpsError(null);
      },
      (err) => {
        setGpsStatus("error");
        if (err.code === 1) {
          setGpsError("تم رفض إذن الموقع الجغرافي — فعّل صلاحية الموقع من إعدادات المتصفح");
        } else if (err.code === 2) {
          setGpsError("تعذر التقاط إشارة GPS حالياً — تحقق من تفعيل خدمات الموقع");
        } else if (err.code === 3) {
          setGpsError("انتهت مهلة تحديد الموقع الجغرافي — اضغط تحديث للمحاولة مجدداً");
        } else {
          setGpsError("تعذر التحقق من الموقع الجغرافي حالياً");
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 15000,
      },
    );
  }, [buildGpsReading]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    if (!navigator.geolocation) {
      setGpsStatus("unsupported");
      return;
    }
    refreshGpsLocation();
  }, [refreshGpsLocation]);

  const isLowGpsAccuracy =
    gpsReading !== null &&
    (gpsReading.accuracyMeters > maxGpsAccuracyMeters ||
      gpsReading.accuracyMeters > GPS_LOW_ACCURACY_WARNING_METERS);

  // Punch actions (enforcing active AttendancePolicy: mobile punch toggle, geofence radius & GPS accuracy action)
  const handlePunch = (type: "in" | "out") => {
    if (isSaving) return;
    if (mobilePunchDisabled) {
      toast.error("تم تعطيل بصمة الجوال في سياسة الحضور المعتمدة للمنشأة");
      return;
    }

    const recordPunchLocalSuccess = () => {
      const timeNow = new Date().toLocaleTimeString("ar-SA", {
        hour: "2-digit",
        minute: "2-digit",
      });
      setLastPunchToday({ type, time: timeNow });
      void refetchTodayAttendance();
    };

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      setGpsStatus("locating");
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const reading = buildGpsReading(pos);
          setGpsReading(reading);
          setGpsStatus("ready");
          setGpsError(null);

          const exceedsPolicyAccuracy = reading.accuracyMeters > maxGpsAccuracyMeters;
          if (exceedsPolicyAccuracy && gpsAccuracyAction === "reject") {
            const rejectMsg = `تم رفض البصمة وفق سياسة الحضور: دقة إشارة GPS (±${reading.accuracyMeters} متر) تتجاوز الحد الأقصى المسموح (${maxGpsAccuracyMeters} متر)`;
            setGpsError(rejectMsg);
            toast.error(rejectMsg);
            return;
          }

          if (geofenceEnforced && reading.withinGeofence === false) {
            const fenceMsg = `تعذر تسجيل البصمة: موقعك خارج السياج الجغرافي المعتمد (${reading.distanceMeters} متر من المقر، النطاق المسموح ${allowedRadiusMeters} متر)`;
            setGpsError(fenceMsg);
            toast.error(fenceMsg);
            return;
          }

          const res = await punchInOutWithAccuracy(
            type,
            {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            },
            reading.accuracyMeters,
          );
          if (res.success) {
            recordPunchLocalSuccess();
            const effectiveInFence =
              reading.withinGeofence !== null ? reading.withinGeofence : res.geofenceValid;
            const distanceNote =
              reading.distanceMeters !== null
                ? ` — ${reading.distanceMeters} متر من المقر المعتمد، دقة الإشارة: ±${reading.accuracyMeters} متر`
                : ` — دقة الإشارة: ±${reading.accuracyMeters} متر`;
            if (exceedsPolicyAccuracy && gpsAccuracyAction === "flag") {
              toast.warning(
                `${res.message} [موسوم للمراجعة: دقة GPS ضعيفة ±${reading.accuracyMeters}م > ${maxGpsAccuracyMeters}م] (${effectiveInFence ? "داخل السياج الجغرافي" : "خارج السياج الجغرافي"}${distanceNote})`,
              );
            } else {
              toast.success(
                `${res.message} (${effectiveInFence ? "داخل السياج الجغرافي" : "خارج السياج الجغرافي"}${distanceNote})`,
              );
            }
          }
        },
        async (err) => {
          setGpsStatus("error");
          const errText =
            err.code === 1
              ? "تم رفض إذن الموقع الجغرافي أثناء تسجيل البصمة"
              : "تعذر التقاط إحداثيات GPS أثناء تسجيل البصمة";
          setGpsError(errText);

          if (geofenceEnforced) {
            toast.error("تعذر تسجيل البصمة: سياسة الحضور المعتمدة تشترط التحقق من الموقع الجغرافي (GPS)");
            return;
          }
          const res = await punchInOut(type);
          if (res.success) {
            recordPunchLocalSuccess();
            toast.success(res.message);
          }
        },
        {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 0,
        },
      );
    } else {
      if (geofenceEnforced) {
        toast.error("تعذر تسجيل البصمة: المتصفح لا يدعم GPS وسياسة الحضور تشترط السياج الجغرافي");
        return;
      }
      void punchInOut(type).then((res) => {
        if (res.success) {
          recordPunchLocalSuccess();
          toast.success(res.message);
        }
      });
    }
  };

  // Payslip Modal Opener + Isolated A4 Print/PDF
  const handleOpenPayslipModal = () => {
    setIsPayslipModalOpen(true);
    if (availablePayslips.length === 0) {
      toast.info("لا توجد قسائم رواتب معتمدة متاحة لحسابك حتى الآن");
    }
  };

  const handlePrintPayslipA4 = (detail: EmployeePayrollDetail, run: PayrollRun) => {
    const printWin = window.open("", "_blank", "width=860,height=1100");
    if (!printWin) {
      toast.error("يرجى السماح بالنوافذ المنبثقة لإتمام الطباعة أو الحفظ بصيغة PDF");
      return;
    }

    const monthName = ARABIC_MONTH_NAMES[(run.periodMonth || 1) - 1] || String(run.periodMonth);
    const periodLabel = `${monthName} ${run.periodYear} (${String(run.periodMonth).padStart(2, "0")}/${run.periodYear})`;

    const sheet = document.createElement("div");
    sheet.className = "payslip-sheet";

    const header = document.createElement("div");
    header.className = "ps-header";
    const orgCol = document.createElement("div");
    const orgH1 = document.createElement("h1");
    const dynamicCompanyName =
      company?.legalNameAr || company?.legalNameEn || "المنشأة";
    orgH1.textContent = dynamicCompanyName;
    const orgSub = document.createElement("p");
    orgSub.textContent =
      [
        company?.crNumber ? `السجل التجاري: ${company.crNumber}` : "",
        company?.taxNumber ? `الرقم الضريبي: ${company.taxNumber}` : "",
      ]
        .filter(Boolean)
        .join(" • ") || "المملكة العربية السعودية — إدارة الرواتب والموارد البشرية";
    orgCol.appendChild(orgH1);
    orgCol.appendChild(orgSub);

    const periodCol = document.createElement("div");
    periodCol.className = "ps-meta";
    const pTitle = document.createElement("p");
    pTitle.textContent = `قسيمة راتب شهرية — ${periodLabel}`;
    const pStatus = document.createElement("p");
    pStatus.textContent = `الحالة: ${run.status === "paid" ? "تم الصرف" : "مسيّر معتمد"}`;
    periodCol.appendChild(pTitle);
    periodCol.appendChild(pStatus);
    header.appendChild(orgCol);
    header.appendChild(periodCol);

    const empGrid = document.createElement("div");
    empGrid.className = "ps-grid";
    const maskedIban = empProfile.bank_iban
      ? `SA***${empProfile.bank_iban.slice(-6)}`
      : "غير مسجل";
    const empFields: Array<[string, string]> = [
      ["اسم الموظف", `${empProfile.first_name_ar} ${empProfile.last_name_ar}`],
      ["الرقم الوظيفي", empProfile.employee_no],
      ["المسمى الوظيفي", empProfile.job_title_ar || "—"],
      ["الإدارة / القسم", empProfile.department_name || "—"],
      ["البنك", empProfile.bank_name || "—"],
      ["رقم الآيبان (IBAN)", maskedIban],
    ];
    for (const [label, value] of empFields) {
      const item = document.createElement("div");
      const lEl = document.createElement("span");
      lEl.className = "label";
      lEl.textContent = `${label}:`;
      const vEl = document.createElement("span");
      vEl.className = "val";
      vEl.textContent = value;
      item.appendChild(lEl);
      item.appendChild(vEl);
      empGrid.appendChild(item);
    }

    const table = document.createElement("table");
    table.className = "ps-table";
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (const colTitle of ["البند", "النوع", "المبلغ (ر.س)"]) {
      const th = document.createElement("th");
      th.textContent = colTitle;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    const rows: Array<[string, string, string, string]> = [
      ["الراتب الأساسي", "استحقاق", detail.basicSalary.toLocaleString(), "earn"],
      ["بدل السكن", "استحقاق", detail.housingAllowance.toLocaleString(), "earn"],
      ["بدل النقل", "استحقاق", detail.transportAllowance.toLocaleString(), "earn"],
    ];
    if (detail.otherAllowances > 0) {
      rows.push(["بدلات أخرى", "استحقاق", detail.otherAllowances.toLocaleString(), "earn"]);
    }
    if (detail.overtimeAmount > 0) {
      rows.push(["بدل الساعات الإضافية (المادة 107)", "استحقاق", `+${detail.overtimeAmount.toLocaleString()}`, "earn"]);
    }
    if (detail.bonusAmount > 0) {
      rows.push(["مكافآت وحوافز", "استحقاق", `+${detail.bonusAmount.toLocaleString()}`, "earn"]);
    }
    rows.push([
      "حصة الموظف في التأمينات الاجتماعية (GOSI)",
      "استقطاع",
      `-${detail.gosiEmployeeDeduction.toLocaleString()}`,
      "deduct",
    ]);
    if (detail.loanInstallmentDeduction > 0) {
      rows.push(["استقطاع قسط السلفة الشهرية", "استقطاع", `-${detail.loanInstallmentDeduction.toLocaleString()}`, "deduct"]);
    }
    if (detail.absenceLateDeduction > 0) {
      rows.push(["خصم الغياب والتأخير", "استقطاع", `-${detail.absenceLateDeduction.toLocaleString()}`, "deduct"]);
    }
    if (detail.unpaidLeaveDeduction > 0) {
      rows.push(["خصم الإجازة بدون أجر", "استقطاع", `-${detail.unpaidLeaveDeduction.toLocaleString()}`, "deduct"]);
    }
    if (detail.otherDeductions > 0) {
      rows.push(["استقطاعات أخرى", "استقطاع", `-${detail.otherDeductions.toLocaleString()}`, "deduct"]);
    }

    for (const [label, kind, amount, cls] of rows) {
      const tr = document.createElement("tr");
      const td1 = document.createElement("td");
      td1.textContent = label;
      const td2 = document.createElement("td");
      td2.textContent = kind;
      const td3 = document.createElement("td");
      td3.className = `amount ${cls}`;
      td3.textContent = `${amount} ر.س`;
      tr.appendChild(td1);
      tr.appendChild(td2);
      tr.appendChild(td3);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    const summaryBox = document.createElement("div");
    summaryBox.className = "ps-summary";
    const grossDiv = document.createElement("div");
    grossDiv.textContent = `إجمالي الاستحقاقات: ${detail.grossSalary.toLocaleString()} ر.س`;
    const deductDiv = document.createElement("div");
    deductDiv.textContent = `إجمالي الاستقطاعات: ${detail.totalDeductions.toLocaleString()} ر.س`;
    const netDiv = document.createElement("div");
    netDiv.className = "net";
    netDiv.textContent = `صافي الراتب المستحق: ${detail.netSalary.toLocaleString()} ر.س`;
    summaryBox.appendChild(grossDiv);
    summaryBox.appendChild(deductDiv);
    summaryBox.appendChild(netDiv);

    const footer = document.createElement("div");
    footer.className = "ps-footer";
    const footLeft = document.createElement("p");
    footLeft.textContent = `تاريخ الاستخراج: ${new Date().toLocaleDateString("ar-SA")} • مستخرج آلياً من نظام Focus HRMS`;
    const stamp = document.createElement("span");
    stamp.className = "stamp";
    stamp.textContent = "قسيمة راتب رسمية معتمدة";
    footer.appendChild(footLeft);
    footer.appendChild(stamp);

    sheet.appendChild(header);
    sheet.appendChild(empGrid);
    sheet.appendChild(table);
    sheet.appendChild(summaryBox);
    sheet.appendChild(footer);

    const css = `
      @page { size: A4; margin: 15mm; }
      body { font-family: 'Inter', 'Readex Pro', system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif; font-variant-numeric: tabular-nums; margin: 0; padding: 20px; background: #fff; color: #0f172a; direction: rtl; }
      .ps-header h1, .ps-summary .net { font-family: 'Inter', 'Readex Pro', sans-serif; font-variant-numeric: tabular-nums; }
      .payslip-sheet { max-width: 780px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 12px; padding: 28px; }
      .ps-header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 18px; }
      .ps-header h1 { margin: 0 0 4px 0; font-size: 18px; font-weight: 900; }
      .ps-header p { margin: 2px 0; font-size: 12px; color: #475569; }
      .ps-meta { text-align: left; font-size: 12px; font-weight: 700; }
      .ps-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 20px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; margin-bottom: 18px; font-size: 12px; }
      .ps-grid div { display: flex; justify-content: space-between; border-bottom: 1px dashed #cbd5e1; padding-bottom: 4px; }
      .ps-grid .label { color: #64748b; font-weight: 600; }
      .ps-grid .val { color: #0f172a; font-weight: 700; }
      .ps-table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 12px; }
      .ps-table th, .ps-table td { border: 1px solid #e2e8f0; padding: 8px 12px; text-align: right; }
      .ps-table th { background: #f1f5f9; font-weight: 800; color: #0f172a; }
      .ps-table .amount { font-family: monospace; font-weight: 700; text-align: left; }
      .ps-table .earn { color: #047857; }
      .ps-table .deduct { color: #be123c; }
      .ps-summary { background: #f8fafc; border: 2px solid #0f172a; border-radius: 10px; padding: 14px 18px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; font-size: 13px; font-weight: 700; margin-bottom: 20px; }
      .ps-summary .net { color: #047857; font-size: 15px; font-weight: 900; }
      .ps-footer { display: flex; justify-content: space-between; align-items: center; border-top: 1px solid #cbd5e1; padding-top: 12px; font-size: 11px; color: #64748b; }
      .stamp { border: 2px dashed #059669; color: #059669; padding: 4px 10px; border-radius: 6px; font-weight: 800; }
      @media print { body { padding: 0; } .payslip-sheet { border: none; padding: 6px; } }
    `;

    renderPrintDocument(printWin.document, {
      title: buildPrintTitle("قسيمة الراتب", dynamicCompanyName, empProfile.employee_no, periodLabel),
      css,
      body: sheet,
    });
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 350);
  };

  // MSS Manager Approval Actions for Team Leave & Attendance Correction Requests
  const handleDecideTeamWorkflowRequest = async (
    req: ServiceRequest,
    decision: "approved" | "rejected",
    note?: string,
  ) => {
    if (decidingRequestId) return;
    setDecidingRequestId(req.id);
    try {
      const ok =
        decision === "approved"
          ? await approveRequest(req.id, note?.trim() || "تم الاعتماد من بوابة المدير المباشر (MSS)")
          : await rejectRequest(req.id, note?.trim() || "تم الرفض من بوابة المدير المباشر (MSS)");
      if (ok) {
        setReviewingWorkflowReq(null);
        setWorkflowReviewNote("");
        await Promise.all([
          refetchApprovalInbox(),
          refetchTeamSummary(),
          refetchTeamMembers(),
        ]);
      }
    } finally {
      setDecidingRequestId(null);
    }
  };

  const handleDecideTeamCorrection = async (
    corr: AttendanceCorrectionRequest,
    decision: "approved" | "rejected",
  ) => {
    if (decidingRequestId) return;
    setDecidingRequestId(corr.id);
    try {
      const ok =
        decision === "approved"
          ? await approveAttendanceCorrection(corr.id)
          : await rejectAttendanceCorrection(corr.id);
      if (ok) {
        await Promise.all([
          refetchApprovalInbox(),
          refetchTeamSummary(),
          refetchTeamMembers(),
        ]);
      }
    } finally {
      setDecidingRequestId(null);
    }
  };

  const handleRequestCertificate = async () => {
    if (isSaving) return;
    if (!certificateDestination.trim()) {
      toast.error("أدخل الجهة الموجه إليها الخطاب");
      return;
    }
    const ok = await submitRequest({
      type: "salary_certificate",
      payload: { destination: certificateDestination.trim() },
    });
    if (ok) {
      toast.success("تم حفظ طلب شهادة الراتب وإرساله للاعتماد");
      setIsCertificateModalOpen(false);
      void refetchMyLiveRequests();
    }
  };

  const handleSubmitQuickLeave = async () => {
    if (isSaving) return;
    if (!leaveReason.trim()) {
      toast.error("يرجى كتابة سبب الإجازة");
      return;
    }
    const ok = await applyLeave({
      leaveTypeId,
      startDate: leaveStart,
      endDate: leaveEnd,
      totalDays: leaveDays,
      reason: leaveReason.trim(),
    });
    if (ok) {
      toast.success("تم إرسال طلب الإجازة بنجاح وهو قيد اعتماد المدير المباشر");
      setIsQuickLeaveModalOpen(false);
      setLeaveReason("");
      void refetchMyLiveRequests();
    } else {
      toast.error("تعذر إرسال طلب الإجازة");
    }
  };

  const handleSubmitPunchCorrection = async () => {
    if (isSaving) return;
    if (!corrReason.trim()) {
      toast.error("يرجى كتابة سبب تصحيح البصمة");
      return;
    }
    const ok = await submitAttendanceCorrection({
      workDate: corrDate,
      correctIn: corrPunchType === "check_in" ? corrTime : undefined,
      correctOut: corrPunchType === "check_out" ? corrTime : undefined,
      reason: corrReason.trim(),
    });
    if (ok) {
      toast.success("تم رفع طلب تصحيح البصمة للاعتماد");
      setIsPunchCorrectionModalOpen(false);
      setCorrReason("");
      void refetchMyLiveRequests();
    } else {
      toast.error("تعذر إرسال طلب تصحيح البصمة");
    }
  };

  const handleSubmitEssLoan = async () => {
    if (isSubmittingEssLoan || isSubmittingLiveLoan || isSaving) return;
    if (!selectedLoanPolicy) {
      toast.error("لا توجد سياسة سلف نشطة مهيّأة للمنشأة حالياً");
      return;
    }
    if (essLoanEvaluation && (!essLoanEvaluation.isEligible || essLoanEvaluation.blockers.length > 0)) {
      toast.error(
        essLoanEvaluation.blockers[0] ||
          "لا يمكن إرسال طلب السلفة لوجود مانع نظامي في ضوابط تهيئة السلف",
      );
      return;
    }
    if (!isEssLoanAmountValid) {
      toast.error("أدخل مبلغ سلفة صحيحاً وموجباً بمنزلتين عشريتين كحد أقصى");
      return;
    }
    if (!loanReason.trim()) {
      toast.error("يرجى كتابة سبب ومبرر طلب السلفة");
      return;
    }

    const guarantorEmp = loanGuarantorId
      ? employees.find((emp) => emp.id === loanGuarantorId)
      : null;
    const policyTag = `[${selectedLoanPolicy.code} - ${selectedLoanPolicy.nameAr}]`;
    const guarantorTag = guarantorEmp
      ? ` | الكفيل: ${guarantorEmp.firstNameAr} ${guarantorEmp.lastNameAr} (${guarantorEmp.employeeNo})`
      : "";
    const enrichedReason = `${policyTag} ${loanReason.trim()}${guarantorTag}`;

    setIsSubmittingEssLoan(true);
    try {
      if (dataMode === "live") {
        await submitLoan({
          loanType: essLoanEvaluation?.backendLoanType || "personal_advance",
          amount: parsedEssLoanAmount,
          installments: loanInstallments,
          reason: enrichedReason,
          employeeId: empProfile.id || currentUser?.id,
        });
      } else {
        const monthlyInstallment =
          essLoanEvaluation?.monthlyInstallment ||
          Math.round((parsedEssLoanAmount / loanInstallments) * 100) / 100;
        const ok = await createLoan({
          principalAmount: parsedEssLoanAmount,
          monthlyInstallment,
          totalInstallments: loanInstallments,
          reason: enrichedReason,
        });
        if (!ok) return;
      }
      setIsLoanModalOpen(false);
      setLoanAmount("");
      setLoanReason("");
      setLoanGuarantorId("");
      void refetchMyLiveRequests();
    } catch {
      // Mutation toast handles error feedback
    } finally {
      setIsSubmittingEssLoan(false);
    }
  };

  const handleSubmitProfileChange = async () => {
    if (!pcrRequestedValue.trim()) {
      toast.error("يرجى إدخال القيمة الجديدة المطلوبة");
      return;
    }
    if (!pcrReason.trim()) {
      toast.error("يرجى ذكر مبرر طلب التعديل");
      return;
    }

    const fieldDef = PROFILE_CHANGE_FIELDS_CATALOG[pcrFieldName];
    const oldValue = (empProfile as any)[pcrFieldName] ? String((empProfile as any)[pcrFieldName]) : "";

    try {
      const res = await submitPcrMutation.mutateAsync({
        fieldName: pcrFieldName,
        requestedValue: pcrRequestedValue.trim(),
        reason: pcrReason.trim(),
        oldValue,
      });
      if (res.success) {
        toast.success(`تم تسجيل طلب التعديل برقم ${res.request_number || "جديد"} وأرسل للاعتماد`);
        setIsProfileChangeModalOpen(false);
        setPcrRequestedValue("");
        setPcrReason("");
        void refetchPcr();
      } else {
        toast.error(res.error || "تعذر تسجيل الطلب");
      }
    } catch (err: any) {
      toast.error(err?.message || "حدث خطأ أثناء إرسال طلب التعديل");
    }
  };

  const uploadEssSelfFile = async (
    file: File,
    entityType: "employee_qualification" | "employee_certification" | "employee_document",
    prefix: string,
  ): Promise<{ fileName: string; storagePath: string; fileUrl: string }> => {
    if (file.size > 10 * 1024 * 1024) {
      throw new Error("الحد الأقصى لحجم الملف المرفق هو 10 ميجابايت");
    }
    const ext = (file.name.split(".").pop() || "pdf").toLowerCase();
    const objectPath = `employees/${empProfile.id}/${prefix}-${Date.now()}.${ext}`;
    if (isStorageInDemoMode()) {
      return {
        fileName: file.name,
        storagePath: objectPath,
        fileUrl: URL.createObjectURL(file),
      };
    }
    await uploadSecureFile({
      bucket: "employee-documents",
      objectPath,
      file,
      originalFilename: file.name,
      contentType: file.type || "application/octet-stream",
      entityType,
      entityId: empProfile.id,
      employeeId: empProfile.id,
      companyId: empProfile.company_id || company?.id,
    });
    let signedUrl = "";
    try {
      const signed = await createSignedDownloadUrl("employee-documents", objectPath, {
        expiresInSeconds: 3600,
      });
      signedUrl = signed.signedUrl;
    } catch {
      signedUrl = "";
    }
    return { fileName: file.name, storagePath: objectPath, fileUrl: signedUrl };
  };

  const handleOpenEssAttachment = async (storagePath?: string, fileUrl?: string) => {
    try {
      if (storagePath && !isStorageInDemoMode()) {
        const signed = await createSignedDownloadUrl("employee-documents", storagePath, {
          expiresInSeconds: 3600,
        });
        window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
        return;
      }
      if (fileUrl) {
        window.open(fileUrl, "_blank", "noopener,noreferrer");
        return;
      }
      toast.info("لا يوجد ملف مرفق قابل للعرض");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر فتح الملف المرفق");
    }
  };

  const handleUpdateDirectProfile = async () => {
    try {
      const res = await updateDirectProfileMutation.mutateAsync({
        phone: directPhone.trim(),
        personalEmail: directPersonalEmail.trim() || undefined,
        emergencyContact: {
          name: emergencyName.trim(),
          phone: emergencyPhone.trim(),
          relation: emergencyRelation.trim(),
        },
      });
      if (!res.success) {
        toast.error(res.error || "تعذر التحديث");
        return;
      }
      // Also persist National Address, Current Residence, and Home Country Address to employee metadata
      await updateEmployee(empProfile.id, {
        shortNationalAddress: directShortNationalAddress.trim().toUpperCase(),
        currentResidenceAddress: directCurrentResidence.trim(),
        nationalAddress: {
          city: directNationalCity.trim(),
          district: directNationalDistrict.trim(),
          street: directNationalStreet.trim(),
          buildingNo: directNationalBuilding.trim(),
          postalCode: directNationalPostal.trim(),
          additionalNo: directNationalAdditional.trim(),
        },
        homeCountryAddress: {
          country: directHomeCountry.trim(),
          city: directHomeCity.trim(),
          detailedAddress: directHomeDetails.trim(),
          phone: directHomePhone.trim(),
        },
      });
      toast.success("تم تحديث بيانات الاتصال والعنوان الوطني والطوارئ بنجاح");
      setIsDirectEditModalOpen(false);
      await refetchAuthContext();
    } catch (err: any) {
      toast.error(err?.message || "فشل تحديث البيانات");
    }
  };

  const handleAddEssEducation = async () => {
    if (isSavingEssEdu) return;
    if (!essEduForm.degree.trim() || !essEduForm.institution.trim()) {
      toast.error("يرجى إدخال الدرجة العلمية واسم الجامعة");
      return;
    }
    setIsSavingEssEdu(true);
    try {
      let attachmentName: string | undefined;
      let attachmentStoragePath: string | undefined;
      let attachmentUrl: string | undefined;
      const nextDocs = [...(selfDocumentsList || [])];

      if (essEduFile) {
        const uploaded = await uploadEssSelfFile(
          essEduFile,
          "employee_qualification",
          "ess-qualification",
        );
        attachmentName = uploaded.fileName;
        attachmentStoragePath = uploaded.storagePath;
        attachmentUrl = uploaded.fileUrl;
        nextDocs.unshift({
          id: `doc-edu-${Date.now()}`,
          type: "qualification",
          category: "qualification",
          title: `شهادة ${essEduForm.degree}${essEduForm.major ? ` — ${essEduForm.major}` : ""}`,
          docNo: essEduForm.graduationYear || "مؤهل",
          expiryDate: "دائم",
          status: "valid",
          storagePath: uploaded.storagePath,
          fileUrl: uploaded.fileUrl,
          fileName: uploaded.fileName,
          uploadedAt: new Date().toISOString().slice(0, 10),
        });
      }

      const newRec: EmployeeEducationRecord = {
        id: `edu-${Date.now()}`,
        degree: essEduForm.degree.trim(),
        major: essEduForm.major.trim() || undefined,
        institution: essEduForm.institution.trim(),
        graduationYear: essEduForm.graduationYear ? Number(essEduForm.graduationYear) : undefined,
        gradeOrGpa: essEduForm.gradeOrGpa.trim() || undefined,
        attachmentName,
        attachmentStoragePath,
        attachmentUrl,
        addedAt: new Date().toISOString().slice(0, 10),
      };

      const nextList = [newRec, ...selfEducationRecords];
      const ok = await updateEmployee(empProfile.id, {
        educationRecords: nextList,
        educationDegree: newRec.major ? `${newRec.degree} — ${newRec.major}` : newRec.degree,
        highestQualification: newRec.degree,
        university: newRec.institution,
        graduationYear: newRec.graduationYear,
        ...(essEduFile ? { documentsList: nextDocs } : {}),
      });
      if (ok) {
        setIsEssEduModalOpen(false);
        setEssEduFile(null);
        setEssEduForm({
          degree: "بكالوريوس",
          major: "",
          institution: "",
          graduationYear: String(new Date().getFullYear()),
          gradeOrGpa: "",
        });
        await refetchAuthContext();
        toast.success("تمت إضافة مؤهلك الدراسي بنجاح إلى ملفك");
      }
    } catch (err: any) {
      toast.error(err?.message || "تعذر إضافة المؤهل الدراسي");
    } finally {
      setIsSavingEssEdu(false);
    }
  };

  const handleAddEssCertOrDoc = async () => {
    if (isSavingEssDoc) return;
    if (!essDocForm.title.trim()) {
      toast.error("يرجى إدخال عنوان الشهادة أو المستند");
      return;
    }
    setIsSavingEssDoc(true);
    try {
      let attachmentName: string | undefined;
      let attachmentStoragePath: string | undefined;
      let attachmentUrl: string | undefined;

      if (essDocFile) {
        const uploaded = await uploadEssSelfFile(
          essDocFile,
          essDocForm.kind === "certification" ? "employee_certification" : "employee_document",
          essDocForm.kind === "certification" ? "ess-cert" : "ess-doc",
        );
        attachmentName = uploaded.fileName;
        attachmentStoragePath = uploaded.storagePath;
        attachmentUrl = uploaded.fileUrl;
      }

      const nextDocs = [
        {
          id: `doc-${Date.now()}`,
          type: essDocForm.kind === "certification" ? "certification" : "other",
          category: essDocForm.kind === "certification" ? "certification" : "other",
          title: essDocForm.title.trim(),
          docNo: essDocForm.issuerOrDocNo.trim() || "—",
          expiryDate: essDocForm.expiryDate || "غير محدد",
          status: "valid" as const,
          storagePath: attachmentStoragePath,
          fileUrl: attachmentUrl,
          fileName: attachmentName,
          uploadedAt: new Date().toISOString().slice(0, 10),
        },
        ...(selfDocumentsList || []),
      ];

      let patch: Partial<Employee> = { documentsList: nextDocs };
      if (essDocForm.kind === "certification") {
        const newCert: EmployeeCertificationRecord = {
          id: `cert-${Date.now()}`,
          title: essDocForm.title.trim(),
          issuer: essDocForm.issuerOrDocNo.trim() || undefined,
          expiryDate: essDocForm.expiryDate || undefined,
          attachmentName,
          attachmentStoragePath,
          attachmentUrl,
          addedAt: new Date().toISOString().slice(0, 10),
        };
        patch = {
          ...patch,
          certificationRecords: [newCert, ...selfCertificationRecords],
          certifications: Array.from(
            new Set([...(selfEmployeeRecord?.certifications || []), newCert.title]),
          ),
        };
      }

      const ok = await updateEmployee(empProfile.id, patch);
      if (ok) {
        setIsEssDocModalOpen(false);
        setEssDocFile(null);
        setEssDocForm({
          kind: "certification",
          title: "",
          issuerOrDocNo: "",
          expiryDate: "",
        });
        await refetchAuthContext();
        toast.success("تم حفظ المستند / الشهادة في ملفك بنجاح");
      }
    } catch (err: any) {
      toast.error(err?.message || "تعذر حفظ المستند");
    } finally {
      setIsSavingEssDoc(false);
    }
  };

  const handleDeleteEssEducation = async (id: string) => {
    const nextList = selfEducationRecords.filter((r) => r.id !== id);
    const ok = await updateEmployee(empProfile.id, { educationRecords: nextList });
    if (ok) {
      await refetchAuthContext();
      toast.success("تم حذف المؤهل الدراسي");
    }
  };

  const handleDeleteEssDocument = async (idx: number) => {
    const nextDocs = (selfDocumentsList || []).filter((_, i) => i !== idx);
    const ok = await updateEmployee(empProfile.id, { documentsList: nextDocs });
    if (ok) {
      await refetchAuthContext();
      toast.success("تم حذف المستند من ملفك");
    }
  };

  const handleReviewPcr = async (
    status: "approved" | "rejected",
    targetPcr?: ProfileChangeRequest | null,
    explicitNote?: string
  ) => {
    const pcrToReview = targetPcr ?? reviewingPcr;
    if (!pcrToReview) return;
    const notes = (explicitNote !== undefined ? explicitNote : reviewNote).trim() || undefined;
    try {
      const res = await reviewPcrMutation.mutateAsync({
        requestId: pcrToReview.id,
        status,
        reviewNotes: notes,
      });
      if (res.success) {
        toast.success(status === "approved" ? "تم اعتماد طلب التعديل وتحديث السجل" : "تم رفض الطلب");
        setReviewingPcr(null);
        setReviewNote("");
        void refetchPcr();
        void refetchTeamSummary();
      } else {
        toast.error(res.error || "تعذر تنفيذ الإجراء");
      }
    } catch (err: any) {
      toast.error(err?.message || "فشل تنفيذ الإجراء");
    }
  };

  return (
    <div dir="rtl" className="w-full min-w-0 space-y-5 animate-in fade-in duration-200">
      {/* ========================================================================= */}
      {/* 1. TOP HEADER & PERSONA BANNER */}
      {/* ========================================================================= */}
      <div className="rounded-3xl border border-border/80 bg-card p-4 sm:p-6 shadow-xs relative overflow-hidden">
        <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {/* User Details */}
          <div className="flex items-center gap-3.5">
            <div className="relative">
              <img
                src={
                  empProfile.avatar_url ||
                  "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150"
                }
                alt={empProfile.first_name_ar}
                className="h-14 w-14 sm:h-16 sm:w-16 rounded-2xl border-2 border-primary/20 object-cover shadow-xs"
              />
              <span className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-emerald-500 border-2 border-background" />
            </div>

            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-foreground">
                  {language === "ar"
                    ? `${empProfile.first_name_ar} ${empProfile.last_name_ar}`
                    : `${empProfile.first_name_en} ${empProfile.last_name_en}`}
                </h1>
                <Badge variant="outline" className="text-[10px] font-mono border-primary/30 text-primary">
                  {empProfile.employee_no}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground font-medium">
                <span>{empProfile.job_title_ar}</span>
                <span>•</span>
                <span className="flex items-center gap-1">
                  <Building2 className="h-3 w-3 text-primary/70" />
                  {empProfile.department_name || "غير محدد"}
                </span>
                {empProfile.manager_name && (
                  <>
                    <span>•</span>
                    <span className="text-[11px] text-muted-foreground/80">
                      المدير: {empProfile.manager_name}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Mode Switcher (ESS vs MSS) if Manager */}
          {isManagerUser && (
            <div className="flex items-center p-1 rounded-2xl bg-muted/40 border border-border/80 self-start sm:self-center max-w-full overflow-x-auto">
              <Button
                variant={viewMode === "ess" ? "default" : "ghost"}
                size="sm"
                onClick={() => {
                  setViewMode("ess");
                  setActiveTab("overview");
                }}
                className={`rounded-xl text-xs font-bold h-8 px-3.5 gap-1.5 ${
                  viewMode === "ess" ? "shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <User className="h-3.5 w-3.5" />
                خدماتي الذاتية (ESS)
              </Button>
              <Button
                variant={viewMode === "mss" ? "default" : "ghost"}
                size="sm"
                onClick={() => {
                  setViewMode("mss");
                  setActiveTab("team");
                }}
                className={`rounded-xl text-xs font-bold h-8 px-3.5 gap-1.5 ${
                  viewMode === "mss" ? "shadow-xs" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                بوابة المدير (MSS)
                {mssPendingApprovalsCount > 0 && (
                  <Badge className="h-4 px-1.5 text-[9px] bg-destructive text-destructive-foreground">
                    {mssPendingApprovalsCount}
                  </Badge>
                )}
              </Button>
            </div>
          )}
        </div>

        {/* Desktop Tab Bar */}
        <div className="hidden sm:flex items-center gap-2 border-t border-border/60 pt-3 mt-4 overflow-x-auto">
          {viewMode === "ess" ? (
            <>
              <Button
                variant={activeTab === "overview" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setActiveTab("overview")}
                className="rounded-xl text-xs font-bold gap-1.5 h-8"
              >
                <Home className="h-3.5 w-3.5" />
                الرئيسية
              </Button>
              <Button
                variant={activeTab === "requests" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setActiveTab("requests")}
                className="rounded-xl text-xs font-bold gap-1.5 h-8"
              >
                <FileText className="h-3.5 w-3.5" />
                طلباتي
                {unifiedRequests.length > 0 && (
                  <Badge variant="outline" className="h-4 px-1.5 text-[9px]">
                    {unifiedRequests.length}
                  </Badge>
                )}
              </Button>
              <Button
                variant={activeTab === "services" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setActiveTab("services")}
                className="rounded-xl text-xs font-bold gap-1.5 h-8"
              >
                <Layers className="h-3.5 w-3.5" />
                دليل الخدمات السريعة
              </Button>
              <Button
                variant={activeTab === "profile" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setActiveTab("profile")}
                className="rounded-xl text-xs font-bold gap-1.5 h-8"
              >
                <User className="h-3.5 w-3.5" />
                الملف الشخصي والأمان
              </Button>
            </>
          ) : (
            <>
              <Button
                variant={mssTab === "team_overview" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setMssTab("team_overview")}
                className="rounded-xl text-xs font-bold gap-1.5 h-8"
              >
                <Home className="h-3.5 w-3.5" />
                لوحة الفريق
              </Button>
              <Button
                variant={mssTab === "team_approvals" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setMssTab("team_approvals")}
                className="rounded-xl text-xs font-bold gap-1.5 h-8"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                موافقات تنتظر اعتمادي
                {mssPendingApprovalsCount > 0 && (
                  <Badge className="h-4 px-1.5 text-[9px] bg-amber-500 text-white">
                    {mssPendingApprovalsCount}
                  </Badge>
                )}
              </Button>
              <Button
                variant={mssTab === "team_attendance" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setMssTab("team_attendance")}
                className="rounded-xl text-xs font-bold gap-1.5 h-8"
              >
                <Users className="h-3.5 w-3.5" />
                سجل وحضور الفريق
              </Button>
            </>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. MAIN BODY CONTENT */}
      {/* ========================================================================= */}

      {/* ------------------------------------------------------------------------- */}
      {/* 2A. ESS MODE - TAB: OVERVIEW */}
      {/* ------------------------------------------------------------------------- */}
      {viewMode === "ess" && activeTab === "overview" && (
        <div className="space-y-4">
          {/* Quick Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {/* Metric 1: Leave Balance */}
            <div className="rounded-3xl border border-border/80 bg-card p-3.5 sm:p-4 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold">
                <span>رصيد الإجازة السنوية</span>
                <CalendarDays className="h-4 w-4 text-sky-500" />
              </div>
              <div className="my-2">
                <span className="text-xl sm:text-2xl font-black text-foreground font-mono">
                  {annualBalance?.availableBalance ?? 21}
                </span>
                <span className="text-xs text-muted-foreground mr-1">يوم</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsQuickLeaveModalOpen(true)}
                className="h-7 p-0 text-[11px] font-bold text-primary hover:text-primary/80 justify-start"
              >
                + طلب إجازة سريعة
              </Button>
            </div>

            {/* Metric 2: Latest Payslip */}
            <div className="rounded-3xl border border-border/80 bg-card p-3.5 sm:p-4 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold">
                <span>آخر صافي راتب</span>
                <DollarSign className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="my-2">
                <span className="text-xl sm:text-2xl font-black text-foreground font-mono">
                  {(myPayroll?.netSalary ?? empProfile.total_salary).toLocaleString()}
                </span>
                <span className="text-xs text-muted-foreground mr-1">ر.س</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleOpenPayslipModal}
                className="h-7 p-0 text-[11px] font-bold text-primary hover:text-primary/80 justify-start"
              >
                عرض قسيمة الراتب
              </Button>
            </div>

            {/* Metric 3: GPS Punch Status (Truthful daily punch state) */}
            <div className="rounded-3xl border border-border/80 bg-card p-3.5 sm:p-4 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold">
                <span>حالة الحضور اليوم</span>
                <Clock className="h-4 w-4 text-amber-500" />
              </div>
              <div className="my-2 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${todayAttendanceDisplay.dotClass}`} />
                  <span className="text-sm sm:text-base font-black text-foreground">
                    {todayAttendanceDisplay.label}
                  </span>
                </div>
                {todayAttendanceDisplay.timeNote && (
                  <span className="text-[10px] font-mono text-muted-foreground block">
                    {todayAttendanceDisplay.timeNote}
                  </span>
                )}
              </div>
              <span className="text-[10px] text-muted-foreground truncate">
                المقر: {assignedWorkLocation?.nameAr || currentUser.workLocationName || company.city || company.headquartersAddress || company.legalNameAr || "المقر الرئيسي"}
              </span>
            </div>

            {/* Metric 4: Pending Requests */}
            <div className="rounded-3xl border border-border/80 bg-card p-3.5 sm:p-4 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-muted-foreground text-xs font-semibold">
                <span>الطلبات النشطة</span>
                <FileText className="h-4 w-4 text-purple-500" />
              </div>
              <div className="my-2">
                <span className="text-xl sm:text-2xl font-black text-foreground font-mono">
                  {pendingEssRequestsCount}
                </span>
                <span className="text-xs text-muted-foreground mr-1">قيد الاعتماد</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setActiveTab("requests")}
                className="h-7 p-0 text-[11px] font-bold text-primary hover:text-primary/80 justify-start"
              >
                متابعة الطلبات
              </Button>
            </div>
          </div>

          {/* Assigned Work Schedule & Shift Timings Card (ESS Overview) */}
          <EmployeeWorkScheduleCard
            schedule={resolvedWorkSchedule}
            testId="ess-overview-work-schedule-card"
          />

          {/* GPS Clock-In / Clock-Out Card */}
          <div
            data-testid="ess-gps-punch-card"
            className="rounded-3xl border border-border/80 bg-gradient-to-br from-card via-card to-muted/30 p-4 sm:p-5 shadow-xs space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <MapPin
                    className={`h-4 w-4 ${
                      gpsReading?.withinGeofence === true
                        ? "text-emerald-600"
                        : gpsReading?.withinGeofence === false
                          ? "text-rose-600"
                          : "text-amber-600"
                    }`}
                  />
                  <span className="text-xs sm:text-sm font-bold text-foreground">
                    تسجيل الحضور والانصراف الجغرافي (Geofence)
                  </span>

                  {/* Truthful Geofence Status Badge */}
                  {gpsStatus === "locating" && (
                    <Badge
                      data-testid="ess-geofence-status-badge"
                      variant="outline"
                      className="text-[10px] text-sky-700 border-sky-300 bg-sky-50"
                    >
                      جاري تحديد الموقع الجغرافي...
                    </Badge>
                  )}
                  {gpsStatus === "ready" && gpsReading?.withinGeofence === true && (
                    <Badge
                      data-testid="ess-geofence-status-badge"
                      variant="outline"
                      className="text-[10px] text-emerald-700 border-emerald-300 bg-emerald-50"
                    >
                      داخل السياج الجغرافي
                    </Badge>
                  )}
                  {gpsStatus === "ready" && gpsReading?.withinGeofence === false && (
                    <Badge
                      data-testid="ess-geofence-status-badge"
                      variant="outline"
                      className="text-[10px] text-rose-700 border-rose-300 bg-rose-50"
                    >
                      خارج السياج الجغرافي
                    </Badge>
                  )}
                  {gpsStatus === "ready" && gpsReading?.withinGeofence === null && (
                    <Badge
                      data-testid="ess-geofence-status-badge"
                      variant="outline"
                      className="text-[10px] text-amber-700 border-amber-300 bg-amber-50"
                    >
                      لم تُحدد إحداثيات المقر
                    </Badge>
                  )}
                  {(gpsStatus === "error" || gpsStatus === "unsupported") && (
                    <Badge
                      data-testid="ess-geofence-status-badge"
                      variant="outline"
                      className="text-[10px] text-rose-700 border-rose-300 bg-rose-50"
                    >
                      تعذر التحقق من السياج الجغرافي
                    </Badge>
                  )}
                  {gpsStatus === "idle" && (
                    <Badge
                      data-testid="ess-geofence-status-badge"
                      variant="outline"
                      className="text-[10px] text-muted-foreground border-border bg-muted/40"
                    >
                      بانتظار قراءة GPS
                    </Badge>
                  )}

                  {/* GPS Signal Accuracy Badge */}
                  {gpsReading && (
                    <Badge
                      data-testid="ess-gps-accuracy-badge"
                      variant="outline"
                      className={`text-[10px] font-mono ${
                        isLowGpsAccuracy
                          ? "text-amber-800 border-amber-400 bg-amber-50"
                          : "text-slate-700 border-slate-300 bg-slate-50 dark:text-slate-200 dark:border-slate-700 dark:bg-slate-900/50"
                      }`}
                    >
                      دقة الإشارة: ±{gpsReading.accuracyMeters} متر
                    </Badge>
                  )}
                </div>

                {/* Live Assigned Branch & Allowed GPS Radius Card/Badge */}
                <div
                  data-testid="ess-assigned-branch-gps-badge"
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary/20 bg-primary/[0.04] px-3 py-2 text-[11px]"
                >
                  <span className="inline-flex items-center gap-1.5 font-bold text-foreground">
                    <Building2 className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span>الفرع المعيّن:</span>
                    <span className="text-primary font-black">{assignedBranchDisplayName}</span>
                  </span>
                  {assignedWorkLocation?.city && (
                    <Badge variant="outline" className="text-[10px] border-border/80 bg-background/80">
                      {assignedWorkLocation.city}
                    </Badge>
                  )}
                  <Badge
                    variant="outline"
                    className="text-[10px] font-mono font-bold border-primary/30 text-primary bg-background/80"
                  >
                    نطاق GPS المسموح: {assignedBranchRadiusMeters} متر
                  </Badge>
                  {assignedWorkLocation?.code && (
                    <span className="text-[10px] font-mono text-muted-foreground">
                      ({assignedWorkLocation.code})
                    </span>
                  )}
                </div>

                {/* Computed Haversine Distance vs Geofence Radius */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {gpsReading && gpsReading.distanceMeters !== null ? (
                    <span
                      data-testid="ess-gps-distance-readout"
                      className={`font-semibold ${
                        gpsReading.withinGeofence ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"
                      }`}
                    >
                      {gpsReading.distanceMeters} متر من المقر المعتمد
                    </span>
                  ) : (
                    <span>
                      يتم التحقق من الموقع الجغرافي مباشرة وحساب المسافة الفعلية قبل تسجيل البصمة
                    </span>
                  )}
                  <span className="text-[11px] font-mono text-muted-foreground/80">
                    • النطاق المسموح: {allowedRadiusMeters} متر{!geofenceEnforced ? " (السياج غير إلزامي)" : ""}
                  </span>
                  {assignedWorkLocation?.nameAr && (
                    <span className="text-[11px] text-muted-foreground/80">
                      • {assignedWorkLocation.nameAr}
                    </span>
                  )}
                </div>

                {/* Mobile Punch Disabled Policy Banner */}
                {mobilePunchDisabled && (
                  <div
                    data-testid="ess-mobile-punch-disabled-banner"
                    className="flex items-center gap-1.5 rounded-xl border border-rose-300/80 bg-rose-50/90 dark:bg-rose-950/40 px-3 py-2 text-[11px] font-bold text-rose-800 dark:text-rose-200"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                    <span>تم تعطيل بصمة الجوال في سياسة الحضور المعتمدة للمنشأة</span>
                  </div>
                )}

                {/* Low GPS Accuracy Warning */}
                {isLowGpsAccuracy && gpsReading && (
                  <div
                    data-testid="ess-gps-low-accuracy-warning"
                    className="flex items-center gap-1.5 rounded-xl border border-amber-300/80 bg-amber-50/80 dark:bg-amber-950/30 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-200"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>
                      تحذير: دقة إشارة GPS ضعيفة (±{gpsReading.accuracyMeters} متر، الحد المعتمد ≤ {Math.min(maxGpsAccuracyMeters, GPS_LOW_ACCURACY_WARNING_METERS)} متر)
                      {gpsAccuracyAction === "reject"
                        ? " — سيتم منع تسجيل البصمة حتى تتحسن دقة الإشارة."
                        : gpsAccuracyAction === "flag"
                          ? " — سيتم وسم البصمة للمراجعة الإدارية."
                          : " — يُنصح بتحديث الموقع في مكان مفتوح قبل البصمة."}
                    </span>
                  </div>
                )}

                {/* Geolocation Error Banner */}
                {gpsError && (
                  <div
                    data-testid="ess-gps-error-banner"
                    className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/80 dark:bg-rose-950/30 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                    <span>{gpsError}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={refreshGpsLocation}
                  disabled={gpsStatus === "locating" || isSaving || mobilePunchDisabled}
                  className="rounded-2xl h-10 px-3 text-xs font-bold gap-1.5 text-muted-foreground hover:text-foreground"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${gpsStatus === "locating" ? "animate-spin" : ""}`} />
                  تحديث الموقع
                </Button>
                <Button
                  onClick={() => handlePunch("in")}
                  disabled={isSaving || mobilePunchDisabled}
                  className="rounded-2xl h-10 px-5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 shadow-xs"
                >
                  <Clock className="h-4 w-4" />
                  تسجيل دخول
                </Button>
                <Button
                  onClick={() => handlePunch("out")}
                  disabled={isSaving || mobilePunchDisabled}
                  variant="outline"
                  className="rounded-2xl h-10 px-5 border-border/80 hover:bg-muted font-bold text-xs gap-1.5"
                >
                  <Clock className="h-4 w-4 text-amber-600" />
                  تسجيل خروج
                </Button>
              </div>
            </div>
          </div>

          {/* Quick Actions Grid */}
          <div className="space-y-2.5">
            <h2 className="text-xs sm:text-sm font-black text-foreground uppercase tracking-wider">
              الخدمات السريعة الأكثر طلباً
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              <button
                type="button"
                onClick={() => setIsQuickLeaveModalOpen(true)}
                className="rounded-3xl border border-border/80 bg-card p-4 text-start hover:border-primary/50 transition-all hover:bg-muted/40 cursor-pointer shadow-xs group"
              >
                <div className="h-10 w-10 rounded-2xl bg-sky-50 dark:bg-sky-950/40 flex items-center justify-center text-sky-600 mb-2.5 group-hover:scale-105 transition-transform">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <p className="text-xs sm:text-sm font-black text-foreground">طلب إجازة</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">تقديم طلب فوري</p>
              </button>

              <button
                type="button"
                onClick={() => setIsPunchCorrectionModalOpen(true)}
                className="rounded-3xl border border-border/80 bg-card p-4 text-start hover:border-primary/50 transition-all hover:bg-muted/40 cursor-pointer shadow-xs group"
              >
                <div className="h-10 w-10 rounded-2xl bg-amber-50 dark:bg-amber-950/40 flex items-center justify-center text-amber-600 mb-2.5 group-hover:scale-105 transition-transform">
                  <Clock className="h-5 w-5" />
                </div>
                <p className="text-xs sm:text-sm font-black text-foreground">تصحيح بصمة</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">نسيان أو عطل جهاز</p>
              </button>

              <button
                type="button"
                data-testid="ess-quick-loan-btn"
                onClick={() => setIsLoanModalOpen(true)}
                className="rounded-3xl border border-border/80 bg-card p-4 text-start hover:border-primary/50 transition-all hover:bg-muted/40 cursor-pointer shadow-xs group"
              >
                <div className="h-10 w-10 rounded-2xl bg-teal-50 dark:bg-teal-950/40 flex items-center justify-center text-teal-600 mb-2.5 group-hover:scale-105 transition-transform">
                  <Wallet className="h-5 w-5" />
                </div>
                <p className="text-xs sm:text-sm font-black text-foreground">طلب سلفة</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">مرتبط بسياسة المنشأة</p>
              </button>

              <button
                type="button"
                onClick={handleOpenPayslipModal}
                className="rounded-3xl border border-border/80 bg-card p-4 text-start hover:border-primary/50 transition-all hover:bg-muted/40 cursor-pointer shadow-xs group"
              >
                <div className="h-10 w-10 rounded-2xl bg-purple-50 dark:bg-purple-950/40 flex items-center justify-center text-purple-600 mb-2.5 group-hover:scale-105 transition-transform">
                  <FileText className="h-5 w-5" />
                </div>
                <p className="text-xs sm:text-sm font-black text-foreground">قسيمة الراتب</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">كشف شهري رسمي</p>
              </button>

              <button
                type="button"
                onClick={() => setIsCertificateModalOpen(true)}
                className="rounded-3xl border border-border/80 bg-card p-4 text-start hover:border-primary/50 transition-all hover:bg-muted/40 cursor-pointer shadow-xs group"
              >
                <div className="h-10 w-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center text-emerald-600 mb-2.5 group-hover:scale-105 transition-transform">
                  <QrCode className="h-5 w-5" />
                </div>
                <p className="text-xs sm:text-sm font-black text-foreground">شهادة تعريف</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">خطاب رسمي بالراتب</p>
              </button>
            </div>
          </div>

          {/* Recent Requests Section */}
          <div className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs sm:text-sm font-black text-foreground">
                أحدث طلباتي ومسار الاعتماد
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setActiveTab("requests")}
                className="text-xs font-bold text-primary hover:text-primary/80 h-7 px-2"
              >
                عرض كافة الطلبات ({unifiedRequests.length})
                <ChevronRight className="h-3.5 w-3.5 mr-1" />
              </Button>
            </div>

            {unifiedRequests.length === 0 ? (
              <div className="text-center py-6 text-muted-foreground text-xs font-medium">
                لا توجد طلبات معلقة أو سابقة حتى الآن
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {unifiedRequests.slice(0, 4).map((req) => (
                  <div key={req.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-foreground truncate block">
                          {req.title}
                        </span>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {req.referenceNo}
                        </span>
                      </div>
                      <span className="text-[11px] text-muted-foreground">{req.date}</span>
                    </div>

                    <Badge
                      variant="outline"
                      className={`text-[10px] rounded-full font-bold shrink-0 ${
                        req.status === "approved"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                          : req.status === "rejected"
                          ? "bg-destructive/10 text-destructive border-destructive/30"
                          : "bg-amber-50 text-amber-700 border-amber-300"
                      }`}
                    >
                      {req.status === "approved"
                        ? "معتمد"
                        : req.status === "rejected"
                        ? "مرفوض"
                        : "قيد المراجعة"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------------- */}
      {/* 2B. ESS MODE - TAB: REQUESTS */}
      {/* ------------------------------------------------------------------------- */}
      {viewMode === "ess" && activeTab === "requests" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-foreground">سجل الطلبات والاعتمادات</h2>
              <p className="text-xs text-muted-foreground">
                تتبع حالة جميع الطلبات والإجراءات الإدارية المقدمة
              </p>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              <Button
                size="sm"
                variant={requestsFilter === "all" ? "default" : "outline"}
                onClick={() => setRequestsFilter("all")}
                className="h-8 rounded-full text-xs font-bold px-3.5"
              >
                الكل ({unifiedRequests.length})
              </Button>
              <Button
                size="sm"
                variant={requestsFilter === "pending" ? "default" : "outline"}
                onClick={() => setRequestsFilter("pending")}
                className="h-8 rounded-full text-xs font-bold px-3.5 text-amber-600 border-amber-300"
              >
                قيد الاعتماد ({pendingEssRequestsCount})
              </Button>
              <Button
                size="sm"
                variant={requestsFilter === "approved" ? "default" : "outline"}
                onClick={() => setRequestsFilter("approved")}
                className="h-8 rounded-full text-xs font-bold px-3.5 text-emerald-600 border-emerald-300"
              >
                معتمدة ({unifiedRequests.filter((r) => r.status === "approved").length})
              </Button>
              <Button
                size="sm"
                variant={requestsFilter === "rejected" ? "default" : "outline"}
                onClick={() => setRequestsFilter("rejected")}
                className="h-8 rounded-full text-xs font-bold px-3.5 text-destructive border-destructive/30"
              >
                مرفوضة ({unifiedRequests.filter((r) => r.status === "rejected").length})
              </Button>
            </div>
          </div>

          <div className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3">
            {filteredRequests.length === 0 ? (
              <div className="text-center py-10 text-muted-foreground text-xs font-medium space-y-2">
                <FileText className="h-8 w-8 mx-auto opacity-40" />
                <p>لا توجد طلبات تطابق الفلتر المحدد</p>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {filteredRequests.map((req) => (
                  <div key={req.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-sm text-foreground">{req.title}</span>
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {req.referenceNo}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span>تاريخ التقديم: {req.date}</span>
                        <span>•</span>
                        <span>النوع: {req.type === "profile_change" ? "تعديل بيانات" : "إجراء ذاتي"}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-center">
                      <Badge
                        variant="outline"
                        className={`text-xs rounded-full font-bold px-3 py-0.5 ${
                          req.status === "approved"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                            : req.status === "rejected"
                            ? "bg-destructive/10 text-destructive border-destructive/30"
                            : "bg-amber-50 text-amber-700 border-amber-300"
                        }`}
                      >
                        {req.status === "approved"
                          ? "تم الاعتماد"
                          : req.status === "rejected"
                          ? "مرفوض"
                          : "قيد المراجعة"}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------------- */}
      {/* 2C. ESS MODE - TAB: SERVICES */}
      {/* ------------------------------------------------------------------------- */}
      {viewMode === "ess" && activeTab === "services" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-base font-black text-foreground">دليل الخدمات الذاتية الشامل</h2>
            <p className="text-xs text-muted-foreground">
              اختر الخدمة المطلوبة للتقديم المباشر أو استخراج المستندات المعتمدة
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {/* Service: Leave */}
            <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-sky-50 dark:bg-sky-950/50 flex items-center justify-center text-sky-600">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-foreground">إدارة الإجازات</h3>
                  <p className="text-xs text-muted-foreground">سنوية، مرضية، اضطرارية</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                رصيدك المتاح حالياً: <strong>{annualBalance?.availableBalance ?? 21} يوم</strong>.
              </p>
              <Button
                size="sm"
                onClick={() => setIsQuickLeaveModalOpen(true)}
                className="w-full rounded-2xl text-xs font-bold h-9 bg-sky-600 hover:bg-sky-700 text-white"
              >
                تقديم طلب إجازة
              </Button>
            </div>

            {/* Service: Attendance Correction */}
            <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-amber-50 dark:bg-amber-950/50 flex items-center justify-center text-amber-600">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-foreground">تصحيح البصمة</h3>
                  <p className="text-xs text-muted-foreground">تسجيل حضور أو انصراف منسي</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                تصحيح أوقات الدخول والخروج في حال وجود عطل أو مهمة خارجية.
              </p>
              <Button
                size="sm"
                onClick={() => setIsPunchCorrectionModalOpen(true)}
                className="w-full rounded-2xl text-xs font-bold h-9 bg-amber-600 hover:bg-amber-700 text-white"
              >
                طلب تصحيح بصمة
              </Button>
            </div>

            {/* Service: Loan Request (Synced Live with Loan Policies & Branch Loan Budget) */}
            <div className="rounded-3xl border border-teal-200/80 dark:border-teal-800/60 bg-card p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-teal-50 dark:bg-teal-950/50 flex items-center justify-center text-teal-600">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-foreground">طلب سلفة مالية</h3>
                  <p className="text-xs text-muted-foreground">مرتبط حياً بتهيئة السلف وميزانية الفرع</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {selectedLoanPolicy && essLoanEvaluation
                  ? `السقف المتاح وفق «${selectedLoanPolicy.nameAr}»: ${essLoanEvaluation.maxAllowedAmount.toLocaleString("en-US")} ر.س (حتى ${essLoanEvaluation.maxInstallments} شهر).`
                  : "تقديم طلب سلفة مالية مع فحص تلقائي لسقف الاستقطاع وحماية المادة 93."}
              </p>
              <Button
                size="sm"
                data-testid="ess-service-loan-btn"
                onClick={() => setIsLoanModalOpen(true)}
                className="w-full rounded-2xl text-xs font-bold h-9 bg-teal-600 hover:bg-teal-700 text-white"
              >
                تقديم طلب سلفة
              </Button>
            </div>

            {/* Service: Payslip */}
            <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-purple-50 dark:bg-purple-950/50 flex items-center justify-center text-purple-600">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-foreground">قسائم الرواتب</h3>
                  <p className="text-xs text-muted-foreground">كشف الحساب والبدلات والاستقطاعات</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                استخراج وطباعة قسيمة الراتب الرسمية المعتمدة للشهر الحالي أو الأشهر السابقة.
              </p>
              <Button
                size="sm"
                onClick={handleOpenPayslipModal}
                className="w-full rounded-2xl text-xs font-bold h-9 bg-purple-600 hover:bg-purple-700 text-white"
              >
                عرض وطباعة القسيمة
              </Button>
            </div>

            {/* Service: Salary Certificate */}
            <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600">
                  <QrCode className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-foreground">شهادة تعريف بالراتب</h3>
                  <p className="text-xs text-muted-foreground">موثقة ومزودة برمز التحقق (QR)</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                طلب خطاب تعريف رسمي موجه للبنوك أو السفارات أو الجهات الحكومية.
              </p>
              <Button
                size="sm"
                onClick={() => setIsCertificateModalOpen(true)}
                className="w-full rounded-2xl text-xs font-bold h-9 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                إصدار شهادة تعريف
              </Button>
            </div>

            {/* Service: Profile Data Change */}
            <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600">
                  <Edit3 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-foreground">تعديل البيانات الرسمية</h3>
                  <p className="text-xs text-muted-foreground">الآيبان البنكي، الحالة الاجتماعية، الهاتف</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                طلب تحديث البيانات الحساسة مع مسار تدقيق معتمد لدى قسم الموارد البشرية والمالية.
              </p>
              <Button
                size="sm"
                onClick={() => setIsProfileChangeModalOpen(true)}
                className="w-full rounded-2xl text-xs font-bold h-9 bg-blue-600 hover:bg-blue-700 text-white"
              >
                طلب تعديل بيانات
              </Button>
            </div>

            {/* Service: Workflow Navigation */}
            <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center text-rose-600">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-foreground">مركز مسارات العمل</h3>
                  <p className="text-xs text-muted-foreground">طلبات متقدمة، سلف، عهد</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                الانتقال إلى مركز مسارات العمل المتقدم لرفع مطالبات المصروفات أو طلبات السلف.
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onNavigate("workflow")}
                className="w-full rounded-2xl text-xs font-bold h-9 border-border/80"
              >
                فتح مسارات العمل الكاملة
              </Button>
            </div>

            {/* Service: SDAIA PDPL Privacy Notice, Consent & DSAR Portal */}
            <div className="rounded-3xl border border-indigo-200/80 dark:border-indigo-800/60 bg-card p-4 shadow-xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center text-indigo-600">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-foreground">الخصوصية وحماية البيانات (PDPL)</h3>
                  <p className="text-xs text-muted-foreground">إشعار سدايا، التفضيلات وطلبات DSAR</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                استعراض إشعار الخصوصية، إدارة الموافقات الاختيارية، وتقديم طلبات الوصول أو النسخ أو التصحيح خلال 30 يوماً.
              </p>
              <Button
                size="sm"
                data-testid="ess-pdpl-open-btn"
                onClick={() => setIsPdplModalOpen(true)}
                className="w-full rounded-2xl text-xs font-bold h-9 bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                فتح بوابة الخصوصية (PDPL)
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------------- */}
      {/* 2D. ESS MODE - TAB: PROFILE & SECURITY */}
      {/* ------------------------------------------------------------------------- */}
      {viewMode === "ess" && activeTab === "profile" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-foreground">الملف الوظيفي والشخصي</h2>
              <p className="text-xs text-muted-foreground">
                البيانات المعتمدة في سجل الموظف وسجل التأمينات
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                data-testid="ess-profile-pdpl-btn"
                onClick={() => setIsPdplModalOpen(true)}
                className="rounded-2xl text-xs font-bold h-8 gap-1.5 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                الخصوصية وحماية البيانات (PDPL)
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowSensitiveData(!showSensitiveData)}
                className="rounded-2xl text-xs font-bold h-8 gap-1.5 border-border/80"
              >
                {showSensitiveData ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showSensitiveData ? "إخفاء البيانات الحساسة" : "إظهار البيانات الحساسة"}
              </Button>
              <Button
                size="sm"
                onClick={() => setIsDirectEditModalOpen(true)}
                className="rounded-2xl text-xs font-bold h-8 gap-1.5"
              >
                <Edit3 className="h-3.5 w-3.5" />
                تعديل بيانات التواصل
              </Button>
            </div>
          </div>

          {/* Assigned Work Schedule & Timings Card in ESS Profile */}
          <EmployeeWorkScheduleCard
            schedule={resolvedWorkSchedule}
            compact
            testId="ess-profile-work-schedule-card"
          />

          {/* Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card 1: Job & Contract Info */}
            <div className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3">
              <h3 className="text-xs font-black text-foreground uppercase flex items-center gap-1.5">
                <Briefcase className="h-4 w-4 text-primary" />
                البيانات الوظيفية والتعاقدية
              </h3>
              <div className="divide-y divide-border/60 text-xs">
                <div className="py-2 flex justify-between">
                  <span className="text-muted-foreground">المسمى الوظيفي:</span>
                  <span className="font-bold text-foreground">{empProfile.job_title_ar}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-muted-foreground">الإدارة / القسم:</span>
                  <span className="font-bold text-foreground">{empProfile.department_name || "غير محدد"}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-muted-foreground">المدير المباشر:</span>
                  <span className="font-bold text-foreground">{empProfile.manager_name || "غير محدد"}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-muted-foreground">تاريخ المباشرة:</span>
                  <span className="font-mono text-foreground">{empProfile.hire_date}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-muted-foreground">نوع العقد:</span>
                  <span className="font-semibold text-foreground">
                    {empProfile.contract_type === "full_time" ? "دوام كامل (محدد المدة)" : "عقد عمل"}
                  </span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-muted-foreground">حالة الحساب:</span>
                  <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-300 font-bold">
                    نشط على رأس العمل
                  </Badge>
                </div>
              </div>
            </div>

            {/* Card 2: Personal & Identity Info */}
            <div className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3">
              <h3 className="text-xs font-black text-foreground uppercase flex items-center gap-1.5">
                <Shield className="h-4 w-4 text-primary" />
                الهوية والبيانات الشخصية
              </h3>
              <div className="divide-y divide-border/60 text-xs">
                <div className="py-2 flex justify-between">
                  <span className="text-muted-foreground">رقم الهوية الوطنية / الإقامة:</span>
                  <span className="font-mono font-bold text-foreground">
                    {empProfile.national_id_or_iqama
                      ? showSensitiveData
                        ? empProfile.national_id_or_iqama
                        : `******${empProfile.national_id_or_iqama.slice(-4)}`
                      : "غير مسجل"}
                  </span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-muted-foreground">الجنسية:</span>
                  <span className="font-bold text-foreground">{empProfile.nationality}</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className="text-muted-foreground">الحالة الاجتماعية:</span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-foreground">
                      {empProfile.marital_status === "married" ? "متزوج / متزوجة" : "أعزب / عزباء"}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setPcrFieldName("marital_status");
                        setIsProfileChangeModalOpen(true);
                      }}
                      className="h-5 px-1.5 text-[10px] text-primary hover:underline"
                    >
                      طلب تحديث
                    </Button>
                  </div>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-muted-foreground shrink-0">رقم الجوال:</span>
                  <span className="font-mono text-foreground truncate">{empProfile.phone}</span>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-muted-foreground shrink-0">البريد الإلكتروني:</span>
                  <span className="font-mono text-foreground break-all text-end">{empProfile.email}</span>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <span className="text-muted-foreground shrink-0">جهة اتصال الطوارئ:</span>
                  <span className="text-foreground text-end">
                    {empProfile.emergency_contact
                      ? `${empProfile.emergency_contact.name} (${empProfile.emergency_contact.relation}) - ${empProfile.emergency_contact.phone}`
                      : "غير محدد"}
                  </span>
                </div>
              </div>
            </div>

            {/* Card 3B: National Address & Residence Card (Self-Service Editable) */}
            <div
              data-testid="ess-profile-address-card"
              className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3 md:col-span-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-black text-foreground uppercase flex items-center gap-1.5">
                  <Home className="h-4 w-4 text-emerald-600" />
                  العنوان الوطني وعنوان الإقامة
                </h3>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsDirectEditModalOpen(true)}
                  className="rounded-2xl text-xs font-bold h-7 gap-1"
                >
                  <Edit3 className="h-3 w-3" />
                  تعديل العنوان والطوارئ
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-2xl border border-border/70 bg-muted/20 p-3 space-y-1">
                  <span className="text-muted-foreground block text-[11px]">العنوان المختصر (SPL):</span>
                  <span className="font-mono font-black text-primary text-sm">
                    {selfShortNationalAddress || "غير مسجل"}
                  </span>
                </div>
                <div className="rounded-2xl border border-border/70 bg-muted/20 p-3 space-y-1">
                  <span className="text-muted-foreground block text-[11px]">المدينة / الحي / الشارع:</span>
                  <span className="font-bold text-foreground">
                    {selfNationalAddress?.city || selfNationalAddress?.district
                      ? `${selfNationalAddress?.city || "—"} — ${selfNationalAddress?.district || "—"} ${selfNationalAddress?.street ? `(${selfNationalAddress.street})` : ""}`
                      : selfCurrentResidence || "غير مسجل"}
                  </span>
                </div>
                <div className="rounded-2xl border border-border/70 bg-muted/20 p-3 space-y-1">
                  <span className="text-muted-foreground block text-[11px]">المبنى / الرمز البريدي / الإضافي:</span>
                  <span className="font-mono font-bold text-foreground">
                    {selfNationalAddress?.buildingNo || "—"} / {selfNationalAddress?.postalCode || "—"} /{" "}
                    {selfNationalAddress?.additionalNo || "—"}
                  </span>
                </div>
              </div>
              {selfHomeCountryAddress?.country && (
                <div className="rounded-2xl border border-border/60 bg-muted/15 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground font-bold">
                    <Globe className="h-3.5 w-3.5 text-blue-600" />
                    عنوان البلد الأم:
                  </span>
                  <span className="font-bold text-foreground">
                    {selfHomeCountryAddress.country}
                    {selfHomeCountryAddress.city ? ` - ${selfHomeCountryAddress.city}` : ""}
                    {selfHomeCountryAddress.detailedAddress ? ` (${selfHomeCountryAddress.detailedAddress})` : ""}
                  </span>
                </div>
              )}
            </div>

            {/* Card 4: Self-Service Qualifications, Certifications & Documents */}
            <div
              data-testid="ess-profile-qualifications-card"
              className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-4 md:col-span-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-black text-foreground uppercase flex items-center gap-1.5">
                    <GraduationCap className="h-4 w-4 text-primary" />
                    مؤهلاتي الدراسية وشهاداتي ومستنداتي
                  </h3>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    يمكنك إضافة مؤهلاتك الدراسية وشهاداتك المهنية ورفع المستندات الخاصة بك مباشرة
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setIsEssEduModalOpen(true)}
                    data-testid="ess-add-education-btn"
                    className="rounded-2xl text-xs font-bold h-8 gap-1.5"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    إضافة مؤهل دراسي
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setIsEssDocModalOpen(true)}
                    data-testid="ess-add-document-btn"
                    className="rounded-2xl text-xs font-bold h-8 gap-1.5 border-emerald-400/70 text-emerald-700 dark:text-emerald-300"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    إضافة شهادة / مستند
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                {/* Qualifications List */}
                <div className="space-y-2">
                  <span className="text-[11px] font-black text-muted-foreground block">
                    المؤهلات الدراسية ({selfEducationRecords.length})
                  </span>
                  {selfEducationRecords.length > 0 ? (
                    <div className="space-y-2">
                      {selfEducationRecords.map((rec) => (
                        <div
                          key={rec.id}
                          className="rounded-2xl border border-border/70 bg-muted/20 p-3 flex items-start justify-between gap-2"
                        >
                          <div className="space-y-0.5">
                            <span className="font-bold text-foreground block">
                              {rec.degree}
                              {rec.major ? ` — ${rec.major}` : ""}
                            </span>
                            <span className="text-[11px] text-muted-foreground block">
                              {rec.institution}
                              {rec.graduationYear ? ` • ${rec.graduationYear}` : ""}
                              {rec.gradeOrGpa ? ` • ${rec.gradeOrGpa}` : ""}
                            </span>
                            {rec.attachmentName && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleOpenEssAttachment(
                                    rec.attachmentStoragePath,
                                    rec.attachmentUrl,
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline pt-0.5"
                              >
                                <FileText className="h-3 w-3" />
                                {rec.attachmentName}
                              </button>
                            )}
                          </div>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => void handleDeleteEssEducation(rec.id)}
                            className="h-7 w-7 rounded-full text-muted-foreground hover:text-destructive shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-2xl border border-dashed border-border/80 bg-muted/10 p-4 text-center text-muted-foreground">
                      لم تضف مؤهلات دراسية بعد — اضغط «إضافة مؤهل دراسي»
                    </p>
                  )}
                </div>

                {/* Certificates & Documents List */}
                <div className="space-y-2">
                  <span className="text-[11px] font-black text-muted-foreground block">
                    الشهادات والمستندات المرفقة ({selfDocumentsList?.length || 0})
                  </span>
                  {selfDocumentsList && selfDocumentsList.length > 0 ? (
                    <div className="space-y-2">
                      {selfDocumentsList.map((doc, idx) => (
                        <div
                          key={doc.id || idx}
                          className="rounded-2xl border border-border/70 bg-muted/20 p-3 flex items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <span className="font-bold text-foreground block truncate">
                              {doc.title}
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground block">
                              {doc.docNo} • الانتهاء: {doc.expiryDate}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {(doc.storagePath || doc.fileUrl) && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  void handleOpenEssAttachment(doc.storagePath, doc.fileUrl)
                                }
                                className="h-7 rounded-full text-[11px] font-bold px-2.5 gap-1"
                              >
                                <Eye className="h-3 w-3 text-primary" />
                                معاينة
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => void handleDeleteEssDocument(idx)}
                              className="h-7 w-7 rounded-full text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="rounded-2xl border border-dashed border-border/80 bg-muted/10 p-4 text-center text-muted-foreground">
                      لا توجد شهادات أو مستندات مرفوعة — اضغط «إضافة شهادة / مستند»
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Card 5: Assigned Assets & Approval Paths (Linked to Live Regulations) */}
            <div
              data-testid="ess-profile-assets-card"
              className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black text-foreground uppercase flex items-center gap-1.5">
                  <Laptop className="h-4 w-4 text-primary" />
                  عهدي والأجهزة المستلمة ({selfAssignedAssets?.length || 0})
                </h3>
                <Badge
                  variant="outline"
                  className="text-[10px] font-bold rounded-full border-emerald-300 text-emerald-700 bg-emerald-500/10"
                >
                  {(selfAssignedAssets || []).filter((a) => a.status !== "returned").length === 0
                    ? "ذمة خالية ✓"
                    : `${(selfAssignedAssets || []).filter((a) => a.status !== "returned").length} قيد العهدة`}
                </Badge>
              </div>
              {selfAssignedAssets && selfAssignedAssets.length > 0 ? (
                <div className="space-y-2 text-xs">
                  {selfAssignedAssets.map((ast, idx) => (
                    <div
                      key={ast.id || idx}
                      className="rounded-2xl border border-border/70 bg-muted/20 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <span className="font-bold text-foreground block">{ast.name}</span>
                        <span className="text-[10px] font-mono text-muted-foreground block">
                          {ast.type} • تسلسلي: {ast.serialNo} • {ast.assignedDate}
                        </span>
                      </div>
                      <Badge
                        variant="outline"
                        className={`text-[10px] rounded-full ${
                          ast.status === "returned"
                            ? "bg-muted text-muted-foreground"
                            : "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                        }`}
                      >
                        {ast.status === "returned" ? "مُرجعة ✓" : "في العهدة"}
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl border border-dashed border-border/80 bg-muted/10 p-4 text-center text-xs text-muted-foreground">
                  لا توجد عهد أو أجهزة مسجلة على ذمتك حالياً
                </p>
              )}
            </div>

            <div
              data-testid="ess-profile-approval-paths-card"
              className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black text-foreground uppercase flex items-center gap-1.5">
                  <GitBranch className="h-4 w-4 text-purple-600" />
                  مسار اعتماد طلباتي (سلاسل الموافقات)
                </h3>
                <Badge variant="secondary" className="text-[10px] font-bold">
                  {selfApprovalPaths.length} مسارات
                </Badge>
              </div>
              <div className="space-y-2 text-xs">
                {selfApprovalPaths.slice(0, 4).map((path) => (
                  <div
                    key={path.requestType}
                    className="rounded-2xl border border-border/60 bg-muted/20 p-3 space-y-1.5"
                  >
                    <span className="font-bold text-foreground block">{path.requestTypeLabelAr}</span>
                    <div className="flex flex-wrap items-center gap-1">
                      {path.steps.map((step, sIdx) => (
                        <React.Fragment key={step.order}>
                          <span className="inline-flex items-center gap-1 rounded-full bg-card border border-purple-300/60 px-2 py-0.5 text-[10px] font-bold">
                            <span className="font-mono text-purple-600">{step.order}.</span>
                            {step.roleLabelAr}
                          </span>
                          {sIdx < path.steps.length - 1 && (
                            <span className="text-muted-foreground text-[10px]">➔</span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Card 3: Banking & Payroll Details */}
            <div className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3 md:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-black text-foreground uppercase flex items-center gap-1.5">
                  <DollarSign className="h-4 w-4 text-emerald-600" />
                  البيانات المالية والحساب البنكي المعتمد
                </h3>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setPcrFieldName("bank_iban");
                    setIsProfileChangeModalOpen(true);
                  }}
                  className="rounded-2xl text-xs font-bold h-7 gap-1"
                >
                  <Edit3 className="h-3 w-3" />
                  طلب تغيير الحساب البنكي (IBAN)
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-2xl border border-border/70 bg-muted/20 p-3 space-y-1">
                  <span className="text-muted-foreground block text-[11px]">اسم البنك:</span>
                  <span className="font-black text-foreground text-sm">{empProfile.bank_name || "غير مسجل"}</span>
                </div>
                <div className="rounded-2xl border border-border/70 bg-muted/20 p-3 space-y-1">
                  <span className="text-muted-foreground block text-[11px]">رقم الآيبان (IBAN):</span>
                  <span className="font-mono font-bold text-foreground text-xs">
                    {empProfile.bank_iban
                      ? showSensitiveData
                        ? empProfile.bank_iban
                        : `SA***${empProfile.bank_iban.slice(-6)}`
                      : "غير مسجل"}
                  </span>
                </div>
                <div className="rounded-2xl border border-border/70 bg-muted/20 p-3 space-y-1">
                  <span className="text-muted-foreground block text-[11px]">إجمالي الراتب التعاقدي:</span>
                  <span className="font-mono font-black text-foreground text-sm text-emerald-600">
                    {showSensitiveData ? `${empProfile.total_salary.toLocaleString()} ر.س` : "•••••• ر.س"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------------- */}
      {/* 2E. MSS MODE - MANAGER SELF-SERVICE (فريق العمل) */}
      {/* ------------------------------------------------------------------------- */}
      {viewMode === "mss" && (
        <div className="space-y-4">
          {/* MSS Mobile Subtabs */}
          <div className="flex sm:hidden items-center gap-1 p-1 rounded-2xl bg-muted/40 border border-border/80 overflow-x-auto">
            <Button
              variant={mssTab === "team_overview" ? "default" : "ghost"}
              size="sm"
              onClick={() => setMssTab("team_overview")}
              className="rounded-xl text-xs font-bold h-7 px-3"
            >
              نظرة عامة
            </Button>
            <Button
              variant={mssTab === "team_approvals" ? "default" : "ghost"}
              size="sm"
              onClick={() => setMssTab("team_approvals")}
              className="rounded-xl text-xs font-bold h-7 px-3"
            >
              الموافقات ({mssPendingApprovalsCount})
            </Button>
            <Button
              variant={mssTab === "team_attendance" ? "default" : "ghost"}
              size="sm"
              onClick={() => setMssTab("team_attendance")}
              className="rounded-xl text-xs font-bold h-7 px-3"
            >
              حضور الفريق
            </Button>
          </div>

          {/* Subtab 1: Team Overview */}
          {mssTab === "team_overview" && (
            <div className="space-y-4">
              {/* Team KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs">
                  <span className="text-xs text-muted-foreground font-semibold block">إجمالي أفراد الفريق</span>
                  <h3 className="text-2xl font-black text-foreground mt-1 font-mono">
                    {teamSummary?.total_team_members ?? teamMembers.length}
                  </h3>
                  <span className="text-[10px] text-muted-foreground">مرؤوسين مباشرين</span>
                </div>

                <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs">
                  <span className="text-xs text-muted-foreground font-semibold block">حاضر اليوم</span>
                  <h3 className="text-2xl font-black text-emerald-600 mt-1 font-mono">
                    {teamSummary?.present_today ?? 0}
                  </h3>
                  <span className="text-[10px] text-emerald-600 font-bold">باشروا العمل</span>
                </div>

                <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs">
                  <span className="text-xs text-muted-foreground font-semibold block">في إجازة معتمدة</span>
                  <h3 className="text-2xl font-black text-sky-600 mt-1 font-mono">
                    {teamSummary?.on_leave_today ?? 0}
                  </h3>
                  <span className="text-[10px] text-sky-600 font-bold">إجازة رسمية</span>
                </div>

                <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs">
                  <span className="text-xs text-muted-foreground font-semibold block">طلبات تنتظر اعتمادك</span>
                  <h3 className="text-2xl font-black text-amber-600 mt-1 font-mono">
                    {mssPendingApprovalsCount}
                  </h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setMssTab("team_approvals")}
                    className="p-0 h-6 text-[10px] text-primary font-bold hover:underline"
                  >
                    اتخاذ القرار الآن ←
                  </Button>
                </div>
              </div>

              {/* Team Members Roster Preview */}
              <div className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-foreground">أعضاء الفريق ومتابعة اليوم</h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setMssTab("team_attendance")}
                    className="text-xs font-bold text-primary h-7"
                  >
                    عرض السجل الكامل
                  </Button>
                </div>

                <div className="divide-y divide-border/60">
                  {teamMembers.slice(0, 5).map((member) => (
                    <div key={member.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={
                            member.avatar_url ||
                            "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150"
                          }
                          alt={member.full_name}
                          className="h-10 w-10 rounded-2xl object-cover border border-border/80 shrink-0"
                        />
                        <div className="truncate">
                          <p className="font-bold text-foreground truncate">{member.full_name}</p>
                          <p className="text-[11px] text-muted-foreground truncate">{member.job_title_ar}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {member.on_leave ? (
                          <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-300 text-[10px]">
                            في إجازة
                          </Badge>
                        ) : member.attendance_today?.status === "present" ? (
                          <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-300 text-[10px]">
                            حاضر {member.attendance_today.check_in}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="bg-muted text-muted-foreground border-border text-[10px]">
                            لم يسجل بعد
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Subtab 2: Team Approvals Queue (Team Leaves + Attendance Corrections + Profile Change Requests) */}
          {mssTab === "team_approvals" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-black text-foreground">طابور الموافقات واعتماد طلبات الفريق</h3>
                  <p className="text-xs text-muted-foreground">
                    طلبات الإجازات، تصحيحات الحضور، وتحديثات البيانات الموجهة لك بصفتك مديراً مباشراً
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void Promise.all([
                      refetchApprovalInbox(),
                      refetchPcr(),
                      refetchTeamSummary(),
                    ]);
                    toast.success("تم تحديث طابور موافقات الفريق");
                  }}
                  className="rounded-2xl text-xs font-bold h-8 gap-1 border-border/80 self-start sm:self-center"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  تحديث الطابور
                </Button>
              </div>

              {pendingPcrRequests.length === 0 &&
              pendingTeamWorkflowRequests.length === 0 &&
              pendingTeamCorrections.length === 0 ? (
                <div className="rounded-3xl border border-border/80 bg-card p-10 text-center space-y-2 text-xs text-muted-foreground shadow-xs">
                  <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto opacity-70" />
                  <p className="font-bold text-foreground">لا توجد طلبات معلقة تنتظر اعتمادك</p>
                  <p>جميع طلبات أعضاء فريقك تمت معالجتها ومطابقتها بالنظام</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* 1. Team Leave & Attendance Correction Workflow Requests */}
                  {pendingTeamWorkflowRequests.map((req) => {
                    const reqEmployee = teamMembers.find(
                      (m) => m.id === (req.employeeId || req.requesterId),
                    );
                    const empName = reqEmployee?.full_name || req.requesterName || "موظف الفريق";
                    const empNo = reqEmployee?.employee_no || "";
                    const startDate = req.payload.startDate ? String(req.payload.startDate) : "";
                    const endDate = req.payload.endDate ? String(req.payload.endDate) : "";
                    const totalDays = req.payload.totalDays ? Number(req.payload.totalDays) : null;
                    const reasonText = String(
                      req.payload.reason || req.payload.leaveTypeNameAr || "طلب مقدم للاعتماد",
                    );
                    const isBusy = decidingRequestId === req.id;

                    return (
                      <div
                        key={`wf-${req.id}`}
                        className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge className="bg-sky-500/10 text-sky-700 border-sky-200 text-[10px]">
                                {getRequestTypeLabelAr(req.type)}
                              </Badge>
                              <Badge variant="outline" className="text-[10px] font-mono">
                                {req.referenceNo}
                              </Badge>
                              <span className="font-bold text-foreground text-sm">
                                {String(req.payload.leaveTypeNameAr || getRequestTypeLabelAr(req.type))}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              الموظف: <strong>{empName}</strong>
                              {empNo ? ` (${empNo})` : ""}
                            </p>
                          </div>

                          <span className="text-[11px] text-muted-foreground font-mono">
                            {(req.submittedAt || req.createdAt || "").slice(0, 10)}
                          </span>
                        </div>

                        <div className="rounded-2xl border border-border/60 bg-muted/20 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          {(startDate || endDate) && (
                            <div>
                              <span className="text-muted-foreground text-[11px] block">الفترة:</span>
                              <span className="font-mono font-bold text-foreground">
                                {startDate}{endDate && endDate !== startDate ? ` ← ${endDate}` : ""}
                              </span>
                            </div>
                          )}
                          {totalDays !== null && totalDays > 0 && (
                            <div>
                              <span className="text-muted-foreground text-[11px] block">المدة:</span>
                              <span className="font-mono font-bold text-primary">{totalDays} يوم</span>
                            </div>
                          )}
                          <div className="sm:col-span-2">
                            <span className="text-muted-foreground text-[11px] block">التفاصيل / السبب:</span>
                            <span className="text-foreground">{reasonText}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => {
                              setReviewingWorkflowReq(req);
                              setWorkflowReviewNote("");
                            }}
                            className="rounded-2xl text-xs font-bold h-8 text-destructive border-destructive/30 hover:bg-destructive/10"
                          >
                            <X className="h-3.5 w-3.5 ml-1" />
                            رفض الطلب
                          </Button>
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleDecideTeamWorkflowRequest(req, "approved")}
                            className="rounded-2xl text-xs font-bold h-8 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                          >
                            <Check className="h-3.5 w-3.5 ml-1" />
                            اعتماد الطلب
                          </Button>
                        </div>
                      </div>
                    );
                  })}

                  {/* 2. Team Pending Attendance Corrections */}
                  {pendingTeamCorrections.map((corr) => {
                    const corrEmp = teamMembers.find((m) => m.id === corr.employeeId);
                    const isBusy = decidingRequestId === corr.id;
                    return (
                      <div
                        key={`corr-${corr.id}`}
                        className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <Badge className="bg-amber-500/10 text-amber-700 border-amber-200 text-[10px]">
                                تصحيح بصمة
                              </Badge>
                              <span className="font-bold text-foreground text-sm">
                                تصحيح حضور ليوم {corr.workDate}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              الموظف: <strong>{corrEmp?.full_name || corr.employeeName}</strong>
                              {corrEmp?.employee_no || corr.employeeNo ? ` (${corrEmp?.employee_no || corr.employeeNo})` : ""}
                            </p>
                          </div>
                          <span className="text-[11px] text-muted-foreground font-mono">
                            {corr.workDate}
                          </span>
                        </div>

                        <div className="rounded-2xl border border-border/60 bg-muted/20 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="text-muted-foreground text-[11px] block">الوقت المقترح:</span>
                            <span className="font-mono font-bold text-primary">
                              {corr.correctInTime ? `دخول ${corr.correctInTime}` : ""}
                              {corr.correctInTime && corr.correctOutTime ? " • " : ""}
                              {corr.correctOutTime ? `خروج ${corr.correctOutTime}` : ""}
                            </span>
                          </div>
                          <div className="sm:col-span-2">
                            <span className="text-muted-foreground text-[11px] block">مبرر التصحيح:</span>
                            <span className="text-foreground">{corr.reason}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => void handleDecideTeamCorrection(corr, "rejected")}
                            className="rounded-2xl text-xs font-bold h-8 text-destructive border-destructive/30 hover:bg-destructive/10"
                          >
                            <X className="h-3.5 w-3.5 ml-1" />
                            رفض الطلب
                          </Button>
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleDecideTeamCorrection(corr, "approved")}
                            className="rounded-2xl text-xs font-bold h-8 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                          >
                            <Check className="h-3.5 w-3.5 ml-1" />
                            اعتماد الطلب
                          </Button>
                        </div>
                      </div>
                    );
                  })}

                  {/* 3. Team Pending Profile Change Requests */}
                  {pendingPcrRequests.map((pcr) => {
                      const pcrEmployee = teamMembers.find((m) => m.id === pcr.employee_id);
                      const requesterName =
                        pcrEmployee?.full_name ||
                        (pcr.employee_id === empProfile.id ? empProfile.full_name : "موظف الفريق");
                      const requesterNo =
                        pcrEmployee?.employee_no ||
                        (pcr.employee_id === empProfile.id ? empProfile.employee_no : "");
                      return (
                      <div
                        key={pcr.id}
                        className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <Badge className="bg-primary/10 text-primary border-primary/20 text-[10px]">
                                {pcr.request_number}
                              </Badge>
                              <span className="font-bold text-foreground text-sm">
                                طلب تحديث {pcr.field_label_ar}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              الموظف: <strong>{requesterName}</strong>
                              {requesterNo ? ` (${requesterNo})` : ""}
                            </p>
                          </div>

                          <span className="text-[11px] text-muted-foreground font-mono">
                            {pcr.created_at.slice(0, 10)}
                          </span>
                        </div>

                        <div className="rounded-2xl border border-border/60 bg-muted/20 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="text-muted-foreground text-[11px] block">القيمة الحالية:</span>
                            <span className="font-mono text-foreground">{pcr.old_value || "غير مسجل"}</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground text-[11px] block">القيمة الجديدة المطلوبة:</span>
                            <span className="font-mono font-bold text-primary">{pcr.requested_value}</span>
                          </div>
                          <div className="sm:col-span-2 mt-1">
                            <span className="text-muted-foreground text-[11px] block">سبب التعديل:</span>
                            <span className="text-foreground">{pcr.reason}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setReviewingPcr(pcr);
                              setReviewNote("");
                            }}
                            className="rounded-2xl text-xs font-bold h-8 text-destructive border-destructive/30 hover:bg-destructive/10"
                          >
                            <X className="h-3.5 w-3.5 ml-1" />
                            رفض الطلب
                          </Button>
                          <Button
                            size="sm"
                            disabled={reviewPcrMutation.isPending}
                            onClick={() => void handleReviewPcr("approved", pcr, "")}
                            className="rounded-2xl text-xs font-bold h-8 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                          >
                            <Check className="h-3.5 w-3.5 ml-1" />
                            اعتماد الطلب
                          </Button>
                        </div>
                      </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* Subtab 3: Team Attendance Full Roster */}
          {mssTab === "team_attendance" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-foreground">حضور وتواجد الفريق المباشر</h3>
                  <p className="text-xs text-muted-foreground">
                    متابعة أوقات تسجيل البصمة وحالات الإجازة اللحظية
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void refetchTeamMembers();
                    toast.success("تم تحديث حالة حضور الفريق");
                  }}
                  className="rounded-2xl text-xs font-bold h-8 gap-1 border-border/80"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  تحديث
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {teamMembers.map((member) => (
                  <div
                    key={member.id}
                    className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <img
                          src={
                            member.avatar_url ||
                            "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150"
                          }
                          alt={member.full_name}
                          className="h-12 w-12 rounded-2xl object-cover border border-border/80"
                        />
                        <div>
                          <p className="font-bold text-foreground text-sm">{member.full_name}</p>
                          <p className="text-xs text-muted-foreground">{member.job_title_ar}</p>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {member.employee_no}
                          </span>
                        </div>
                      </div>

                      {member.on_leave ? (
                        <Badge className="bg-sky-50 text-sky-700 border-sky-300 text-xs font-bold">
                          إجازة
                        </Badge>
                      ) : member.attendance_today?.status === "present" ? (
                        <Badge className="bg-emerald-50 text-emerald-700 border-emerald-300 text-xs font-bold">
                          حاضر
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs">
                          لم يسجل
                        </Badge>
                      )}
                    </div>

                    <div className="rounded-2xl border border-border/60 bg-muted/20 p-2.5 flex items-center justify-between text-xs font-mono">
                      <span>وقت الدخول:</span>
                      <strong className="text-foreground">
                        {member.attendance_today?.check_in || "—"}
                      </strong>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        asChild
                        className="flex-1 rounded-2xl text-xs font-bold h-8 border-border/80 gap-1"
                      >
                        <a href={`tel:${member.phone}`}>
                          <Phone className="h-3 w-3" />
                          اتصال
                        </a>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        asChild
                        className="flex-1 rounded-2xl text-xs font-bold h-8 border-border/80 gap-1"
                      >
                        <a href={`mailto:${member.email}`}>
                          <Mail className="h-3 w-3" />
                          بريد
                        </a>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. MOBILE BOTTOM NAVIGATION (Native-feel fixed bar on small viewports) */}
      {/* ========================================================================= */}
      <div className="sm:hidden sticky bottom-0 z-20 bg-card/95 backdrop-blur-md border-t border-border/80 px-2 py-1.5 shadow-2xl safe-area-pb">
        <div className="grid grid-cols-4 gap-1">
          {viewMode === "ess" ? (
            <>
              <button
                type="button"
                onClick={() => setActiveTab("overview")}
                className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition-colors ${
                  activeTab === "overview"
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Home className="h-5 w-5 mb-0.5" />
                الرئيسية
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("requests")}
                className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition-colors relative ${
                  activeTab === "requests"
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <FileText className="h-5 w-5 mb-0.5" />
                طلباتي
                {pendingEssRequestsCount > 0 && (
                  <span className="absolute top-1 right-3 h-2 w-2 rounded-full bg-amber-500" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("services")}
                className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition-colors ${
                  activeTab === "services"
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Layers className="h-5 w-5 mb-0.5" />
                خدماتي
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("profile")}
                className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition-colors ${
                  activeTab === "profile"
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <User className="h-5 w-5 mb-0.5" />
                ملفي
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setMssTab("team_overview")}
                className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition-colors ${
                  mssTab === "team_overview"
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Home className="h-5 w-5 mb-0.5" />
                لوحة الفريق
              </button>

              <button
                type="button"
                onClick={() => setMssTab("team_approvals")}
                className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition-colors relative ${
                  mssTab === "team_approvals"
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <CheckCircle2 className="h-5 w-5 mb-0.5" />
                الموافقات
                {mssPendingApprovalsCount > 0 && (
                  <span className="absolute top-1 right-3 h-2 w-2 rounded-full bg-amber-500" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setMssTab("team_attendance")}
                className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition-colors ${
                  mssTab === "team_attendance"
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Users className="h-5 w-5 mb-0.5" />
                الحضور
              </button>

              <button
                type="button"
                onClick={() => {
                  setViewMode("ess");
                  setActiveTab("overview");
                }}
                className="flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold text-muted-foreground hover:text-foreground"
              >
                <ArrowRight className="h-5 w-5 mb-0.5" />
                بوابة الموظف
              </button>
            </>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 4. MODALS & DIALOGS */}
      {/* ========================================================================= */}

      {/* MODAL 1: Quick Leave Request */}
      <Dialog open={isQuickLeaveModalOpen} onOpenChange={setIsQuickLeaveModalOpen}>
        <DialogContent dir="rtl" className="max-w-md rounded-3xl p-4 sm:p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-primary" />
              تقديم طلب إجازة سريعة
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              سيتم إرسال الطلب لمديرك المباشر تلقائياً للموافقة والاعتماد
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold">نوع الإجازة *</label>
              <select
                value={leaveTypeId}
                onChange={(e) => setLeaveTypeId(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {leaveTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nameAr} ({t.maxDaysPerYear} يوم سنوي)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <label className="font-bold">تاريخ البدء *</label>
                <input
                  type="date"
                  value={leaveStart}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setLeaveStart(nextStart);
                    const nextEnd = nextStart > leaveEnd ? nextStart : leaveEnd;
                    if (nextEnd !== leaveEnd) setLeaveEnd(nextEnd);
                    setLeaveDays(computeInclusiveLeaveDays(nextStart, nextEnd));
                  }}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-bold">تاريخ النهاية *</label>
                <input
                  type="date"
                  min={leaveStart}
                  value={leaveEnd}
                  onChange={(e) => {
                    const nextEnd = e.target.value;
                    setLeaveEnd(nextEnd);
                    setLeaveDays(computeInclusiveLeaveDays(leaveStart, nextEnd));
                  }}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">عدد الأيام المطلوبة *</label>
              <input
                type="number"
                min={1}
                value={leaveDays}
                onChange={(e) => setLeaveDays(Number(e.target.value))}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">سبب الإجازة *</label>
              <textarea
                rows={2}
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="اكتب سبب طلب الإجازة..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-2">
            <Button
              size="sm"
              onClick={handleSubmitQuickLeave}
              disabled={isSaving}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-10 shadow-xs cursor-pointer"
            >
              إرسال طلب الإجازة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: Punch Correction */}
      <Dialog open={isPunchCorrectionModalOpen} onOpenChange={setIsPunchCorrectionModalOpen}>
        <DialogContent dir="rtl" className="max-w-md rounded-3xl p-4 sm:p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Clock className="h-5 w-5 text-primary" />
              طلب تصحيح بصمة حضور / انصراف
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              في حال تعذر تسجيل البصمة أو وجود عطل فني في جهاز البصمة
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <label className="font-bold">تاريخ البصمة *</label>
                <input
                  type="date"
                  value={corrDate}
                  onChange={(e) => setCorrDate(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-bold">نوع البصمة *</label>
                <select
                  value={corrPunchType}
                  onChange={(e) => setCorrPunchType(e.target.value as any)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="check_in">بصمة حضور (صباحي)</option>
                  <option value="check_out">بصمة انصراف (مسائي)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">التوقيت الفعلي *</label>
              <input
                type="time"
                value={corrTime}
                onChange={(e) => setCorrTime(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">مبرر التصحيح *</label>
              <textarea
                rows={2}
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                placeholder="مثال: مهمة عمل خارجية، عطل في جهاز البصمة..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-2">
            <Button
              size="sm"
              onClick={handleSubmitPunchCorrection}
              disabled={isSaving}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-10 shadow-xs cursor-pointer"
            >
              إرسال طلب التصحيح
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: Salary Certificate Modal */}
      <Dialog open={isCertificateModalOpen} onOpenChange={setIsCertificateModalOpen}>
        <DialogContent dir="rtl" className="max-w-md rounded-3xl p-4 sm:p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <QrCode className="h-5 w-5 text-primary" />
              طلب شهادة تعريف بالراتب
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              يُحفظ الطلب ويرسل للجهة المختصة للمراجعة وإصدار الشهادة المعتمدة
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold">الجهة الموجه إليها الخطاب *</label>
              <input
                type="text"
                value={certificateDestination}
                onChange={(e) => setCertificateDestination(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="rounded-2xl border border-border/60 bg-muted/20 p-4 space-y-1.5 text-xs">
              <p className="font-bold text-foreground">بيانات الشهادة المعتمدة:</p>
              <p className="text-muted-foreground">
                الموظف:{" "}
                <strong className="text-foreground">
                  {empProfile.first_name_ar} {empProfile.last_name_ar}
                </strong>
              </p>
              <p className="text-muted-foreground font-mono">
                الراتب الأساسي: {empProfile.basic_salary.toLocaleString()} ر.س • إجمالي الراتب: {empProfile.total_salary.toLocaleString()} ر.س
              </p>
              <p className="text-muted-foreground font-mono">
                تاريخ المباشرة: {empProfile.hire_date}
              </p>
            </div>
          </div>

          <DialogFooter className="mt-3">
            <Button
              size="sm"
              onClick={handleRequestCertificate}
              disabled={isSaving}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-10 shadow-xs cursor-pointer"
            >
              إرسال طلب الشهادة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: Mobile Payslip Modal with Month Selector, Empty State & Isolated A4 Print/PDF */}
      <Dialog open={isPayslipModalOpen} onOpenChange={setIsPayslipModalOpen}>
        <DialogContent dir="rtl" className="max-w-md rounded-3xl p-4 sm:p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              قسيمة الراتب الرسمية
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              {selectedPayslipEntry
                ? `${company?.legalNameAr || company?.legalNameEn || "المنشأة"} • ${ARABIC_MONTH_NAMES[(selectedPayslipEntry.run.periodMonth || 1) - 1] || selectedPayslipEntry.run.periodMonth} ${selectedPayslipEntry.run.periodYear}`
                : company?.legalNameAr || company?.legalNameEn || "كشف الراتب الشهري المعتمد"}
            </DialogDescription>
          </DialogHeader>

          {availablePayslips.length === 0 || !selectedPayslipEntry ? (
            <div className="py-8 px-4 text-center space-y-2.5 text-xs">
              <div className="h-12 w-12 rounded-2xl bg-muted/60 text-muted-foreground flex items-center justify-center mx-auto">
                <FileText className="h-6 w-6 opacity-60" />
              </div>
              <p className="font-black text-sm text-foreground">
                لا توجد قسيمة راتب معتمدة للشهر المحدد
              </p>
              <p className="text-muted-foreground leading-5">
                تظهر قسائم الرواتب هنا تلقائياً فور اعتماد وإغلاق مسيّر الرواتب الشهري من إدارة الموارد البشرية والمالية.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5 text-xs py-2 font-mono">
              {/* Month Selector across available published payroll runs */}
              <div className="space-y-1.5 font-sans">
                <label className="font-bold text-foreground block">اختر شهر قسيمة الراتب</label>
                <select
                  aria-label="اختر شهر قسيمة الراتب"
                  value={selectedPayslipEntry.run.id}
                  onChange={(e) => setSelectedPayslipRunId(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  {availablePayslips.map(({ run, detail }) => {
                    const monthAr = ARABIC_MONTH_NAMES[(run.periodMonth || 1) - 1] || String(run.periodMonth);
                    return (
                      <option key={run.id} value={run.id}>
                        {monthAr} {run.periodYear} ({String(run.periodMonth).padStart(2, "0")}/{run.periodYear}) — صافي {detail.netSalary.toLocaleString()} ر.س
                      </option>
                    );
                  })}
                </select>
              </div>

              <div dir="rtl" className="overflow-x-auto rounded-2xl border border-border/60 bg-muted/20">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-border/60 bg-muted/40 font-sans text-[11px] text-muted-foreground">
                      <th className="py-2 px-3 text-start font-bold">البند</th>
                      <th className="py-2 px-3 text-end font-bold">المبلغ (ر.س)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    <tr>
                      <td className="py-2 px-3 font-sans">الراتب الأساسي</td>
                      <td className="py-2 px-3 text-end font-bold whitespace-nowrap">
                        {selectedPayslipEntry.detail.basicSalary.toLocaleString()} ر.س
                      </td>
                    </tr>
                    <tr className="text-emerald-600 font-bold">
                      <td className="py-2 px-3 font-sans">بدل السكن + النقل</td>
                      <td className="py-2 px-3 text-end whitespace-nowrap">
                        +{(selectedPayslipEntry.detail.housingAllowance + selectedPayslipEntry.detail.transportAllowance).toLocaleString()} ر.س
                      </td>
                    </tr>
                    {selectedPayslipEntry.detail.otherAllowances > 0 && (
                      <tr className="text-emerald-600 font-bold">
                        <td className="py-2 px-3 font-sans">بدلات أخرى</td>
                        <td className="py-2 px-3 text-end whitespace-nowrap">
                          +{selectedPayslipEntry.detail.otherAllowances.toLocaleString()} ر.س
                        </td>
                      </tr>
                    )}
                    {selectedPayslipEntry.detail.overtimeAmount > 0 && (
                      <tr className="text-primary font-bold">
                        <td className="py-2 px-3 font-sans">بدل ساعات إضافية (المادة 107)</td>
                        <td className="py-2 px-3 text-end whitespace-nowrap">
                          +{selectedPayslipEntry.detail.overtimeAmount.toLocaleString()} ر.س
                        </td>
                      </tr>
                    )}
                    {selectedPayslipEntry.detail.bonusAmount > 0 && (
                      <tr className="text-emerald-600 font-bold">
                        <td className="py-2 px-3 font-sans">مكافآت وحوافز</td>
                        <td className="py-2 px-3 text-end whitespace-nowrap">
                          +{selectedPayslipEntry.detail.bonusAmount.toLocaleString()} ر.س
                        </td>
                      </tr>
                    )}
                    <tr className="text-destructive font-bold">
                      <td className="py-2 px-3 font-sans">التأمينات الاجتماعية (GOSI)</td>
                      <td className="py-2 px-3 text-end whitespace-nowrap">
                        -{selectedPayslipEntry.detail.gosiEmployeeDeduction.toLocaleString()} ر.س
                      </td>
                    </tr>
                    {selectedPayslipEntry.detail.loanInstallmentDeduction > 0 && (
                      <tr className="text-destructive font-bold">
                        <td className="py-2 px-3 font-sans">استقطاع السلفة الشهرية</td>
                        <td className="py-2 px-3 text-end whitespace-nowrap">
                          -{selectedPayslipEntry.detail.loanInstallmentDeduction.toLocaleString()} ر.س
                        </td>
                      </tr>
                    )}
                    {selectedPayslipEntry.detail.absenceLateDeduction > 0 && (
                      <tr className="text-destructive font-bold">
                        <td className="py-2 px-3 font-sans">خصم الغياب والتأخير</td>
                        <td className="py-2 px-3 text-end whitespace-nowrap">
                          -{selectedPayslipEntry.detail.absenceLateDeduction.toLocaleString()} ر.س
                        </td>
                      </tr>
                    )}
                    {selectedPayslipEntry.detail.unpaidLeaveDeduction > 0 && (
                      <tr className="text-destructive font-bold">
                        <td className="py-2 px-3 font-sans">خصم الإجازة بدون أجر</td>
                        <td className="py-2 px-3 text-end whitespace-nowrap">
                          -{selectedPayslipEntry.detail.unpaidLeaveDeduction.toLocaleString()} ر.س
                        </td>
                      </tr>
                    )}
                    {selectedPayslipEntry.detail.otherDeductions > 0 && (
                      <tr className="text-destructive font-bold">
                        <td className="py-2 px-3 font-sans">استقطاعات أخرى</td>
                        <td className="py-2 px-3 text-end whitespace-nowrap">
                          -{selectedPayslipEntry.detail.otherDeductions.toLocaleString()} ر.س
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-border/80 bg-card font-black text-sm text-primary">
                      <td className="py-2.5 px-3 font-sans">صافي الراتب</td>
                      <td className="py-2.5 px-3 text-end font-mono whitespace-nowrap">
                        {selectedPayslipEntry.detail.netSalary.toLocaleString()} ر.س
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Security Seal */}
              <div className="p-2.5 rounded-2xl bg-secondary/50 border border-primary/20 flex items-center justify-between text-[10px] font-sans">
                <div className="flex items-center gap-1.5 text-foreground">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>مستخرج وموثق من بيانات مسيّر الرواتب</span>
                </div>
                <Badge
                  variant="outline"
                  className="font-mono text-[9px] border-emerald-300 text-emerald-700 bg-emerald-500/10 font-bold"
                >
                  {selectedPayslipEntry.run.status === "paid" ? "تم تسجيل الصرف" : "مسيّر معتمد"}
                </Badge>
              </div>
            </div>
          )}

          <DialogFooter className="flex gap-2 mt-2">
            {selectedPayslipEntry && (
              <Button
                size="sm"
                onClick={() =>
                  handlePrintPayslipA4(selectedPayslipEntry.detail, selectedPayslipEntry.run)
                }
                variant="outline"
                className="flex-1 text-xs font-bold gap-1.5 rounded-full h-10 border-border/80 hover:bg-secondary cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                طباعة / حفظ PDF
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => setIsPayslipModalOpen(false)}
              className="flex-1 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-full h-10 shadow-xs cursor-pointer"
            >
              إغلاق
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 5: Official Profile Change Request */}
      <Dialog open={isProfileChangeModalOpen} onOpenChange={setIsProfileChangeModalOpen}>
        <DialogContent dir="rtl" className="max-w-md rounded-3xl p-4 sm:p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Edit3 className="h-5 w-5 text-primary" />
              طلب تعديل البيانات الرسمية
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              تخضع التعديلات الحساسة لموافقة الموارد البشرية والمالية مع حفظ سجل تدقيق كامل
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold">الحقل المطلوب تعديله *</label>
              <select
                value={pcrFieldName}
                onChange={(e) => {
                  setPcrFieldName(e.target.value);
                  setPcrRequestedValue("");
                }}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {Object.values(PROFILE_CHANGE_FIELDS_CATALOG).map((f) => (
                  <option key={f.field_name} value={f.field_name}>
                    {f.label_ar} ({f.risk_level === "high" ? "يتطلب اعتماد رسمي" : "تحديث مباشر"})
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-muted-foreground">
                {PROFILE_CHANGE_FIELDS_CATALOG[pcrFieldName]?.description_ar}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">القيمة الحالية المسجلة:</label>
              <div className="h-10 rounded-2xl border border-border/60 bg-muted/30 px-3 flex items-center text-xs font-mono text-muted-foreground">
                {(empProfile as any)[pcrFieldName] || "غير مسجل"}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">القيمة الجديدة المطلوبة *</label>
              {PROFILE_CHANGE_FIELDS_CATALOG[pcrFieldName]?.input_type === "select" ? (
                <select
                  value={pcrRequestedValue}
                  onChange={(e) => setPcrRequestedValue(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="">-- اختر القيمة --</option>
                  {PROFILE_CHANGE_FIELDS_CATALOG[pcrFieldName]?.options?.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label_ar}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={
                    PROFILE_CHANGE_FIELDS_CATALOG[pcrFieldName]?.input_type === "iban"
                      ? "text"
                      : PROFILE_CHANGE_FIELDS_CATALOG[pcrFieldName]?.input_type || "text"
                  }
                  value={pcrRequestedValue}
                  onChange={(e) => setPcrRequestedValue(e.target.value)}
                  placeholder={
                    pcrFieldName === "bank_iban"
                      ? "SA..."
                      : "أدخل القيمة الجديدة..."
                  }
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              )}
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">سبب التعديل / المبرر *</label>
              <textarea
                rows={2}
                value={pcrReason}
                onChange={(e) => setPcrReason(e.target.value)}
                placeholder="اكتب سبب طلب تعديل هذا الحقل..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-2">
            <Button
              size="sm"
              onClick={handleSubmitProfileChange}
              disabled={submitPcrMutation.isPending}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-10 shadow-xs cursor-pointer"
            >
              {submitPcrMutation.isPending ? "جاري الإرسال…" : "إرسال طلب التعديل"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 6: Direct Contact Edit Modal */}
      <Dialog open={isDirectEditModalOpen} onOpenChange={setIsDirectEditModalOpen}>
        <DialogContent dir="rtl" className="max-w-md rounded-3xl p-4 sm:p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Phone className="h-5 w-5 text-primary" />
              تحديث بيانات الاتصال والطوارئ
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              تحديث فوري مباشر لرقم الجوال وجهة الاتصال في حالات الطوارئ
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold">رقم الجوال الشخصي *</label>
              <input
                type="tel"
                value={directPhone}
                onChange={(e) => setDirectPhone(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">البريد الإلكتروني البديل</label>
              <input
                type="email"
                value={directPersonalEmail}
                onChange={(e) => setDirectPersonalEmail(e.target.value)}
                placeholder="name@personal.com"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="border-t border-border/60 pt-3 space-y-2">
              <h4 className="font-bold text-foreground">العنوان الوطني وعنوان الإقامة (SPL)</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] text-muted-foreground">العنوان المختصر (SPL)</label>
                  <input
                    type="text"
                    value={directShortNationalAddress}
                    onChange={(e) => setDirectShortNationalAddress(e.target.value.toUpperCase())}
                    placeholder="مثال: RRRD2929"
                    className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono uppercase"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-muted-foreground">المدينة</label>
                  <input
                    type="text"
                    value={directNationalCity}
                    onChange={(e) => setDirectNationalCity(e.target.value)}
                    placeholder="الرياض / جدة"
                    className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-muted-foreground">الحي</label>
                  <input
                    type="text"
                    value={directNationalDistrict}
                    onChange={(e) => setDirectNationalDistrict(e.target.value)}
                    placeholder="اسم الحي"
                    className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-muted-foreground">اسم الشارع</label>
                  <input
                    type="text"
                    value={directNationalStreet}
                    onChange={(e) => setDirectNationalStreet(e.target.value)}
                    placeholder="اسم الشارع"
                    className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-muted-foreground">رقم المبنى</label>
                  <input
                    type="text"
                    value={directNationalBuilding}
                    onChange={(e) => setDirectNationalBuilding(e.target.value)}
                    placeholder="4 أرقام"
                    className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="space-y-1">
                    <label className="text-[11px] text-muted-foreground">الرمز البريدي</label>
                    <input
                      type="text"
                      value={directNationalPostal}
                      onChange={(e) => setDirectNationalPostal(e.target.value)}
                      placeholder="5 أرقام"
                      className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-2.5 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-muted-foreground">الإضافي</label>
                    <input
                      type="text"
                      value={directNationalAdditional}
                      onChange={(e) => setDirectNationalAdditional(e.target.value)}
                      placeholder="4 أرقام"
                      className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-2.5 text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground">عنوان الإقامة الحالي</label>
                <input
                  type="text"
                  value={directCurrentResidence}
                  onChange={(e) => setDirectCurrentResidence(e.target.value)}
                  placeholder="تفاصيل عنوان السكن الحالي"
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                />
              </div>
            </div>

            <div className="border-t border-border/60 pt-3 space-y-2">
              <h4 className="font-bold text-foreground">عنوان الإقامة في البلد الأم (اختياري)</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={directHomeCountry}
                  onChange={(e) => setDirectHomeCountry(e.target.value)}
                  placeholder="الدولة"
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                />
                <input
                  type="text"
                  value={directHomeCity}
                  onChange={(e) => setDirectHomeCity(e.target.value)}
                  placeholder="المدينة"
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                />
                <input
                  type="text"
                  value={directHomeDetails}
                  onChange={(e) => setDirectHomeDetails(e.target.value)}
                  placeholder="العنوان التفصيلي"
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                />
                <input
                  type="tel"
                  value={directHomePhone}
                  onChange={(e) => setDirectHomePhone(e.target.value)}
                  placeholder="هاتف البلد الأم"
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono"
                />
              </div>
            </div>

            <div className="border-t border-border/60 pt-3 space-y-2">
              <h4 className="font-bold text-foreground">جهة الاتصال في حالات الطوارئ</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] text-muted-foreground">الاسم</label>
                  <input
                    type="text"
                    value={emergencyName}
                    onChange={(e) => setEmergencyName(e.target.value)}
                    placeholder="مثال: فهد العتيبي"
                    className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-muted-foreground">صلة القرابة</label>
                  <input
                    type="text"
                    value={emergencyRelation}
                    onChange={(e) => setEmergencyRelation(e.target.value)}
                    placeholder="مثال: أب / أخ / زوجة"
                    className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground">رقم الهاتف للطوارئ</label>
                <input
                  type="tel"
                  value={emergencyPhone}
                  onChange={(e) => setEmergencyPhone(e.target.value)}
                  placeholder="05xxxxxxxx"
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="mt-2">
            <Button
              size="sm"
              onClick={handleUpdateDirectProfile}
              disabled={updateDirectProfileMutation.isPending}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-10 shadow-xs cursor-pointer"
            >
              {updateDirectProfileMutation.isPending ? "جاري الحفظ…" : "حفظ التعديلات"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 6B: ESS Add Academic Qualification */}
      <Dialog open={isEssEduModalOpen} onOpenChange={setIsEssEduModalOpen}>
        <DialogContent dir="rtl" className="max-w-md rounded-3xl p-5 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-primary" />
              إضافة مؤهل دراسي إلى ملفك
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              أدخل بيانات المؤهل الدراسي مع إمكانية إرفاق صورة الشهادة
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-bold">الدرجة العلمية *</label>
                <select
                  value={essEduForm.degree}
                  onChange={(e) => setEssEduForm({ ...essEduForm, degree: e.target.value })}
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-bold"
                >
                  <option value="ثانوية عامة">ثانوية عامة</option>
                  <option value="دبلوم">دبلوم</option>
                  <option value="بكالوريوس">بكالوريوس</option>
                  <option value="دبلوم عالي">دبلوم عالي</option>
                  <option value="ماجستير">ماجستير</option>
                  <option value="دكتوراه">دكتوراه</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-bold">التخصص</label>
                <input
                  type="text"
                  value={essEduForm.major}
                  onChange={(e) => setEssEduForm({ ...essEduForm, major: e.target.value })}
                  placeholder="التخصص الدراسي"
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-bold">الجامعة / الجهة التعليمية *</label>
              <input
                type="text"
                value={essEduForm.institution}
                onChange={(e) => setEssEduForm({ ...essEduForm, institution: e.target.value })}
                placeholder="مثال: جامعة الملك سعود"
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-bold">سنة التخرج</label>
                <input
                  type="number"
                  value={essEduForm.graduationYear}
                  onChange={(e) => setEssEduForm({ ...essEduForm, graduationYear: e.target.value })}
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold">التقدير / المعدل</label>
                <input
                  type="text"
                  value={essEduForm.gradeOrGpa}
                  onChange={(e) => setEssEduForm({ ...essEduForm, gradeOrGpa: e.target.value })}
                  placeholder="ممتاز / 4.5"
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-bold">مرفق الشهادة (PDF / صورة — اختياري)</label>
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={(e) => setEssEduFile(e.target.files?.[0] || null)}
                className="w-full rounded-2xl border border-dashed border-primary/50 bg-primary/5 p-2 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="mt-2 gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsEssEduModalOpen(false)}
              className="rounded-full text-xs font-bold h-9 px-4"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSavingEssEdu}
              onClick={() => void handleAddEssEducation()}
              className="rounded-full text-xs font-bold h-9 px-5 gap-1.5"
            >
              {isSavingEssEdu && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              حفظ المؤهل
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 6C: ESS Add Certificate or Personal Document */}
      <Dialog open={isEssDocModalOpen} onOpenChange={setIsEssDocModalOpen}>
        <DialogContent dir="rtl" className="max-w-md rounded-3xl p-5 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-emerald-500 via-primary to-amber-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Award className="h-5 w-5 text-emerald-600" />
              إضافة شهادة مهنية أو مستند شخصي
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              أضف شهاداتك ودوراتك ومستنداتك الشخصية لتُحفظ في ملفك الموحد
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="space-y-1">
              <label className="font-bold">نوع الإضافة</label>
              <select
                value={essDocForm.kind}
                onChange={(e) =>
                  setEssDocForm({
                    ...essDocForm,
                    kind: e.target.value as "certification" | "document",
                  })
                }
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-bold"
              >
                <option value="certification">شهادة مهنية / رخصة / دورة تدريبية</option>
                <option value="document">مستند شخصي / وثيقة رسمية</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-bold">العنوان / اسم الشهادة *</label>
              <input
                type="text"
                value={essDocForm.title}
                onChange={(e) => setEssDocForm({ ...essDocForm, title: e.target.value })}
                placeholder="مثال: الرخصة المهنية / شهادة خبرة / دورة تدريبية"
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-bold">الجهة المانحة / الرقم</label>
                <input
                  type="text"
                  value={essDocForm.issuerOrDocNo}
                  onChange={(e) => setEssDocForm({ ...essDocForm, issuerOrDocNo: e.target.value })}
                  placeholder="اختياري"
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold">تاريخ الانتهاء (إن وجد)</label>
                <input
                  type="date"
                  value={essDocForm.expiryDate}
                  onChange={(e) => setEssDocForm({ ...essDocForm, expiryDate: e.target.value })}
                  className="w-full h-9 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-bold">رفع الملف (PDF / صورة / Word)</label>
              <input
                type="file"
                accept=".pdf,image/*,.doc,.docx"
                onChange={(e) => setEssDocFile(e.target.files?.[0] || null)}
                className="w-full rounded-2xl border border-dashed border-emerald-500/60 bg-emerald-500/5 p-2 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="mt-2 gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsEssDocModalOpen(false)}
              className="rounded-full text-xs font-bold h-9 px-4"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSavingEssDoc}
              onClick={() => void handleAddEssCertOrDoc()}
              className="rounded-full text-xs font-bold h-9 px-5 bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              {isSavingEssDoc && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              حفظ ورفع
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 7: Manager Review Note Modal (on Reject or Decision Note) */}
      {reviewingPcr && (
        <Dialog open={Boolean(reviewingPcr)} onOpenChange={() => setReviewingPcr(null)}>
          <DialogContent dir="rtl" className="max-w-md rounded-3xl p-4 sm:p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
            <DialogHeader className="pt-1">
              <DialogTitle className="text-base font-black flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" />
                اتخاذ قرار بشأن طلب التعديل
              </DialogTitle>
              <DialogDescription className="text-xs font-medium text-muted-foreground">
                طلب رقم {reviewingPcr.request_number} ({reviewingPcr.field_label_ar})
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 text-xs py-2">
              <div className="space-y-1.5">
                <label className="font-bold">ملاحظات القرار / سبب الرفض (اختياري)</label>
                <textarea
                  rows={3}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="أدخل ملاحظات توضيحية للموظف..."
                  className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            <DialogFooter className="flex gap-2 mt-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleReviewPcr("rejected", reviewingPcr)}
                disabled={reviewPcrMutation.isPending}
                className="flex-1 rounded-full text-xs font-bold h-10 text-destructive border-destructive/30"
              >
                تأكيد الرفض
              </Button>
              <Button
                size="sm"
                onClick={() => void handleReviewPcr("approved", reviewingPcr)}
                disabled={reviewPcrMutation.isPending}
                className="flex-1 rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-10 shadow-xs"
              >
                تأكيد الاعتماد
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {/* MODAL 7B: Manager Reject Note Modal for Team Leave / Attendance Workflow Requests */}
      {reviewingWorkflowReq && (
        <Dialog
          open={Boolean(reviewingWorkflowReq)}
          onOpenChange={(open) => !open && setReviewingWorkflowReq(null)}
        >
          <DialogContent dir="rtl" className="max-w-md rounded-3xl p-4 sm:p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />
            <DialogHeader className="pt-1">
              <DialogTitle className="text-base font-black flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" />
                اتخاذ قرار بشأن طلب الفريق
              </DialogTitle>
              <DialogDescription className="text-xs font-medium text-muted-foreground">
                {getRequestTypeLabelAr(reviewingWorkflowReq.type)} • {reviewingWorkflowReq.referenceNo} ({reviewingWorkflowReq.requesterName})
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 text-xs py-2">
              <div className="space-y-1.5">
                <label className="font-bold">ملاحظات القرار / سبب الرفض (اختياري)</label>
                <textarea
                  rows={3}
                  value={workflowReviewNote}
                  onChange={(e) => setWorkflowReviewNote(e.target.value)}
                  placeholder="أدخل ملاحظات توضيحية للموظف..."
                  className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            <DialogFooter className="flex gap-2 mt-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void handleDecideTeamWorkflowRequest(
                    reviewingWorkflowReq,
                    "rejected",
                    workflowReviewNote,
                  )
                }
                disabled={decidingRequestId === reviewingWorkflowReq.id}
                className="flex-1 rounded-full text-xs font-bold h-10 text-destructive border-destructive/30"
              >
                تأكيد الرفض
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  void handleDecideTeamWorkflowRequest(
                    reviewingWorkflowReq,
                    "approved",
                    workflowReviewNote,
                  )
                }
                disabled={decidingRequestId === reviewingWorkflowReq.id}
                className="flex-1 rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-10 shadow-xs"
              >
                تأكيد الاعتماد
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL 8: SDAIA PDPL Privacy Notice, Consent Tracker & DSAR Portal */}
      <Dialog open={isPdplModalOpen} onOpenChange={setIsPdplModalOpen}>
        <DialogContent dir="rtl" className="max-w-3xl rounded-3xl p-4 sm:p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-indigo-600 via-primary to-emerald-500" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-indigo-600" />
              الخصوصية وحماية البيانات الشخصية (SDAIA PDPL)
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              إشعار الخصوصية، إدارة الموافقات الاختيارية، وبوابة طلبات أصحاب البيانات (DSAR — 30 يوماً)
            </DialogDescription>
          </DialogHeader>
          <div className="py-2 overflow-x-auto">
            <PdplPrivacyPanel
              subjectId={empProfile.id || currentUser?.id || "emp-self"}
              subjectName={
                empProfile.full_name ||
                `${empProfile.first_name_ar} ${empProfile.last_name_ar}`.trim() ||
                "الموظف"
              }
              companyName={company?.legalNameAr}
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL 9: ESS Live Loan Request Modal (Synced with Loan Setup Policies & Branch Loan Budgets) */}
      <Dialog open={isLoanModalOpen} onOpenChange={setIsLoanModalOpen}>
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-4 sm:p-6 overflow-y-auto max-h-[90vh] border border-border/80 shadow-2xl">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-teal-500 via-primary to-emerald-400" />
          <DialogHeader className="pt-1">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Wallet className="h-5 w-5 text-teal-600" />
              تقديم طلب سلفة مالية (الخدمة الذاتية)
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              مرتبط حياً بلوائح تهيئة السلف وحماية المادة 93 وميزانية السلف السنوية لفرعك
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs py-2">
            {/* Active Loan Policy Selector */}
            <div className="space-y-1.5">
              <label className="font-bold text-foreground block">
                نوع / سياسة السلفة (من تهيئة السلف النشطة) *
              </label>
              <select
                data-testid="ess-loan-policy-select"
                value={selectedLoanPolicy?.id || ""}
                onChange={(e) => {
                  const nextPolicy = configuredLoanPolicies.find((p) => p.id === e.target.value);
                  setSelectedLoanPolicyId(e.target.value);
                  if (nextPolicy) {
                    setLoanInstallments((prev) =>
                      Math.min(Math.max(1, prev), nextPolicy.maxInstallments),
                    );
                    if (!nextPolicy.requireGuarantor) setLoanGuarantorId("");
                  }
                }}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {configuredLoanPolicies.length === 0 ? (
                  <option value="">لا توجد سياسات سلف نشطة مهيّأة حالياً</option>
                ) : (
                  configuredLoanPolicies.map((pol) => (
                    <option key={pol.id} value={pol.id}>
                      {pol.code} — {pol.nameAr} ({LOAN_CATEGORY_LABELS_AR[pol.loanCategory]})
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Smart Loan Policy & Branch Budget Preview Card */}
            {selectedLoanPolicy && essLoanEvaluation && (
              <div
                data-testid="ess-loan-policy-preview"
                className="rounded-2xl border border-primary/25 bg-primary/[0.04] p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-black text-xs text-foreground">
                        {selectedLoanPolicy.nameAr}
                      </span>
                      <Badge variant="outline" className="text-[10px] font-mono border-primary/30 text-primary">
                        {selectedLoanPolicy.code}
                      </Badge>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {LOAN_CATEGORY_LABELS_AR[selectedLoanPolicy.loanCategory]}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={`text-[10px] rounded-full font-bold shrink-0 ${
                      essLoanEvaluation.blockers.length > 0
                        ? "bg-rose-500/10 text-rose-700 border-rose-500/30"
                        : "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                    }`}
                  >
                    {essLoanEvaluation.blockers.length > 0 ? "يوجد مانع نظامي" : "مؤهل وفق السياسة"}
                  </Badge>
                </div>

                {/* Key Policy Limits + Art. 93 Protection */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-primary/15 bg-card/80 p-2">
                    <span className="text-[10px] text-muted-foreground block">الحد الأقصى المسموح لك</span>
                    <span className="text-xs font-black font-mono text-primary mt-0.5 block">
                      {essLoanEvaluation.maxAllowedAmount.toLocaleString("en-US")} ر.س
                    </span>
                  </div>
                  <div className="rounded-xl border border-primary/15 bg-card/80 p-2">
                    <span className="text-[10px] text-muted-foreground block">الحد الأقصى للأقساط</span>
                    <span className="text-xs font-black font-mono text-foreground mt-0.5 block">
                      {essLoanEvaluation.maxInstallments} شهر
                    </span>
                  </div>
                  <div className="rounded-xl border border-primary/15 bg-card/80 p-2">
                    <span className="text-[10px] text-muted-foreground block">
                      الاستقطاع الشهري (حماية المادة 93)
                    </span>
                    <span
                      className={`text-xs font-black font-mono mt-0.5 block ${
                        essLoanEvaluation.salaryDeductionPercent > selectedLoanPolicy.maxSalaryDeductionPercent
                          ? "text-rose-600"
                          : "text-amber-700"
                      }`}
                    >
                      {essLoanEvaluation.monthlyInstallment > 0
                        ? `${essLoanEvaluation.salaryDeductionPercent}% / حد ${selectedLoanPolicy.maxSalaryDeductionPercent}%`
                        : `حد أقصى ${selectedLoanPolicy.maxSalaryDeductionPercent}%`}
                    </span>
                  </div>
                </div>

                {/* Live Calculated Monthly Installment & Service Eligibility Line */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground pt-1.5 border-t border-primary/10">
                  <span>
                    الخدمة المطلوبة:{" "}
                    <strong className="text-foreground">
                      {selectedLoanPolicy.minServiceMonths === 0
                        ? "فوري"
                        : `${selectedLoanPolicy.minServiceMonths} أشهر`}
                    </strong>
                    {empProfile.hire_date ? ` (خدمتك: ${essLoanEvaluation.serviceMonths} شهر)` : ""}
                  </span>
                  {essLoanEvaluation.monthlyInstallment > 0 && (
                    <span className="font-mono font-bold text-foreground">
                      القسط المتوقع: {essLoanEvaluation.monthlyInstallment.toLocaleString("en-US")} ر.س / شهر (
                      {essLoanEvaluation.salaryDeductionPercent}%)
                    </span>
                  )}
                </div>

                {/* Live Branch Loan Budget Status */}
                <div className="rounded-xl border border-border/70 bg-card/90 p-2.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                    <span className="font-bold text-foreground inline-flex items-center gap-1">
                      <Building2 className="h-3.5 w-3.5 text-primary shrink-0" />
                      ميزانية السلف لفرعك (
                      {myBranchLoanBudget?.budget.branchNameAr || assignedBranchDisplayName}
                      {myBranchLoanBudget ? ` — ${myBranchLoanBudget.budget.fiscalYear}` : ""})
                    </span>
                    {myBranchLoanBudget ? (
                      <Badge
                        variant="outline"
                        className={`text-[9px] rounded-full font-bold ${
                          myBranchLoanBudget.budget.status !== "open" || myBranchLoanBudget.isOverBudget
                            ? "bg-rose-500/10 text-rose-700 border-rose-500/30"
                            : myBranchLoanBudget.isNearLimit
                              ? "bg-amber-500/10 text-amber-700 border-amber-500/30"
                              : "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                        }`}
                      >
                        {BRANCH_LOAN_BUDGET_STATUS_LABELS_AR[myBranchLoanBudget.budget.status]} •{" "}
                        {Math.min(100, Math.round(myBranchLoanBudget.utilizationPercent))}% مستهلك
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[9px] rounded-full">
                        غير مقيّدة بسقف سنوي
                      </Badge>
                    )}
                  </div>

                  {myBranchLoanBudget ? (
                    <>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            myBranchLoanBudget.budget.status !== "open" || myBranchLoanBudget.isOverBudget
                              ? "bg-rose-500"
                              : myBranchLoanBudget.isNearLimit
                                ? "bg-amber-500"
                                : "bg-emerald-500"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.max(0, Math.round(myBranchLoanBudget.utilizationPercent)))}%`,
                          }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
                        <span>
                          المخصص:{" "}
                          <strong className="font-mono text-foreground">
                            {Math.round(myBranchLoanBudget.budget.allocatedBudget).toLocaleString("en-US")} ر.س
                          </strong>
                        </span>
                        <span>
                          المتبقي:{" "}
                          <strong
                            className={`font-mono ${
                              myBranchLoanBudget.remainingAmount <= 0 ? "text-rose-600" : "text-emerald-700"
                            }`}
                          >
                            {Math.round(myBranchLoanBudget.remainingAmount).toLocaleString("en-US")} ر.س
                          </strong>
                        </span>
                      </div>
                    </>
                  ) : (
                    <p className="text-[10px] text-muted-foreground">
                      لا يوجد مخصص سلف محدد لهذا الفرع حالياً؛ يُراجع الطلب ضمن المسار المالي للمنشأة.
                    </p>
                  )}
                </div>

                {/* Active Loan Approval Pipeline */}
                {activeLoanApprovalStages.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 text-[10px] pt-1 border-t border-primary/10 text-muted-foreground">
                    <span className="font-bold text-foreground inline-flex items-center gap-1">
                      <GitBranch className="h-3 w-3 text-primary" />
                      مسار الاعتماد:
                    </span>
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

            {/* Amount & Installments */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label className="font-bold text-foreground block">المبلغ المطلوب (ر.س) *</label>
                <input
                  type="number"
                  data-testid="ess-loan-amount-input"
                  value={loanAmount}
                  min="0.01"
                  max={essLoanEvaluation?.maxAllowedAmount || undefined}
                  step="0.01"
                  placeholder={
                    essLoanEvaluation?.maxAllowedAmount
                      ? `حتى ${essLoanEvaluation.maxAllowedAmount.toLocaleString("en-US")} ر.س`
                      : "0.00"
                  }
                  onChange={(e) => setLoanAmount(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-foreground block">عدد أشهر السداد (الأقساط) *</label>
                <select
                  data-testid="ess-loan-installments-select"
                  value={loanInstallments}
                  onChange={(e) => setLoanInstallments(Number(e.target.value))}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  {(essLoanEvaluation?.installmentOptions ?? [1, 3, 6, 12]).map((months) => (
                    <option key={months} value={months}>
                      {months === 1 ? "قسط واحد (نفس الشهر)" : `${months} أشهر`}
                      {isEssLoanAmountValid
                        ? ` (~${(parsedEssLoanAmount / months).toFixed(2)} ر.س/شهر)`
                        : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loanAmount && !isEssLoanAmountValid && (
              <p role="alert" className="text-[11px] font-semibold text-destructive">
                أدخل مبلغاً موجباً بمنزلتين عشريتين كحد أقصى، وبما لا يقل عن هللة لكل قسط.
              </p>
            )}

            {/* Guarantor Field (if policy requires guarantor) */}
            {selectedLoanPolicy?.requireGuarantor && (
              <div className="space-y-1.5">
                <label className="font-bold text-foreground block">الموظف الكفيل / الضامن *</label>
                <select
                  data-testid="ess-loan-guarantor-select"
                  value={loanGuarantorId}
                  onChange={(e) => setLoanGuarantorId(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="">اختر الموظف الكفيل...</option>
                  {employees
                    .filter((emp) => emp.id !== (empProfile.id || currentUser?.id || ""))
                    .map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.firstNameAr} {emp.lastNameAr} ({emp.employeeNo}) — {emp.jobTitleAr}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {/* Policy / Statutory / Budget Blockers Alert */}
            {essLoanEvaluation && essLoanEvaluation.blockers.length > 0 && (
              <div
                role="alert"
                data-testid="ess-loan-policy-blockers"
                className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 space-y-1.5 text-rose-800 dark:text-rose-200"
              >
                <div className="font-black flex items-center gap-1.5 text-xs">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                  يوجد مانع نظامي يمنع إرسال طلب السلفة حالياً:
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] font-semibold">
                  {essLoanEvaluation.blockers.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Non-blocking Warnings */}
            {essLoanEvaluation &&
              essLoanEvaluation.blockers.length === 0 &&
              essLoanEvaluation.warnings.length > 0 && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-800 dark:text-emerald-200 font-semibold space-y-1">
                  {essLoanEvaluation.warnings.map((warn, idx) => (
                    <div key={idx} className="flex items-start gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 mt-0.5" />
                      <span>{warn}</span>
                    </div>
                  ))}
                </div>
              )}

            {/* Reason */}
            <div className="space-y-1.5">
              <label className="font-bold text-foreground block">سبب ومبرر طلب السلفة *</label>
              <textarea
                rows={2}
                data-testid="ess-loan-reason-input"
                value={loanReason}
                onChange={(e) => setLoanReason(e.target.value)}
                placeholder="اكتب سبب ومبرر طلب السلفة..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-2 gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSubmittingEssLoan || isSubmittingLiveLoan}
              onClick={() => setIsLoanModalOpen(false)}
              className="rounded-full text-xs font-bold px-5 h-10"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              data-testid="ess-loan-submit-btn"
              onClick={() => void handleSubmitEssLoan()}
              disabled={!canSubmitEssLoan || isSubmittingEssLoan || isSubmittingLiveLoan || isSaving}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-10 shadow-xs cursor-pointer"
            >
              {isSubmittingEssLoan || isSubmittingLiveLoan
                ? "جاري الإرسال..."
                : "إرسال طلب السلفة"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
