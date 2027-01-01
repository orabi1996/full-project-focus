import React, { useState, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useApp } from "../../lib/context/AppContext";
import { canAccessSetup, canManageModule } from "../../lib/auth/permissions";
import { IconSymbol } from "../ui/IconSymbol";
import {
  CalendarDays,
  Plus,
  Calendar,
  Users,
  Info,
  Sliders,
  Settings,
  ShieldCheck,
  TrendingUp,
  Paperclip,
  RotateCcw,
  Search,
  Sparkles,
  Pencil,
  Trash2,
  AlertTriangle,
  Loader2,
  XCircle,
  ChevronRight,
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import {
  useMyLeaveBalances,
  useCompanyLeaveBalances,
  useLeaveTypes,
  useLeaveMutations,
  useLeaveTeamCalendar,
  useMyLeaveRequests,
  isAnnualLeaveBalanceRow,
} from "../../lib/domains/leaves";
import { BulkLeaveBalanceInitModal } from "./BulkLeaveBalanceInitModal";
import { useEmployeeDirectory } from "../../lib/domains/employees";
import { fetchEmployeeDirectoryRecord } from "../../lib/data/hrms-repository";
import {
  calculateWorkingDaysRecord,
  uploadLeaveAttachmentRecord,
  cleanupStagedLeaveAttachmentRecord,
  normalizeLeaveTypeName,
} from "../../lib/data/operational-repository";
import { reconcileLeaveBalancesWithRequests } from "../../lib/domains/leaves/leave-balance-reconciliation";
import { LeaveBalanceSyncPanel } from "./LeaveBalanceSyncPanel";
import { CentralizedSetupRedirectBanner } from "../setup/CentralizedSetupRedirectBanner";
import {
  getCompanyYear,
  getCompanyMonth,
  getCompanyMonthBoundaries,
  isValidTimezone,
} from "../../lib/utils/timezone-dates";
import type { ServiceRequest, EmployeeDirectoryItem, LeaveTypePolicy } from "../../types";

interface LeaveTypePreset {
  id: string;
  chipLabel: string;
  nameAr: string;
  days: number;
  isPaid: boolean;
  deductWorkingDaysOnly: boolean;
  allowHalfDay: boolean;
  allowNegative: boolean;
  requiresAttachment: boolean;
  accrualMethod: "yearly_frontloaded" | "monthly_accrual" | "contract_anniversary";
  carryoverLimit: number;
  carryoverExpiryMonths: number;
}

const LEAVE_TYPE_PRESETS: LeaveTypePreset[] = [
  {
    id: "annual-21",
    chipLabel: "إجازة سنوية قياسية (21 يوماً)",
    nameAr: "إجازة سنوية قياسية",
    days: 21,
    isPaid: true,
    deductWorkingDaysOnly: true,
    allowHalfDay: true,
    allowNegative: false,
    requiresAttachment: false,
    accrualMethod: "yearly_frontloaded",
    carryoverLimit: 5,
    carryoverExpiryMonths: 3,
  },
  {
    id: "annual-30",
    chipLabel: "إجازة سنوية متقدمة (30 يوماً)",
    nameAr: "إجازة سنوية متقدمة",
    days: 30,
    isPaid: true,
    deductWorkingDaysOnly: true,
    allowHalfDay: true,
    allowNegative: false,
    requiresAttachment: false,
    accrualMethod: "yearly_frontloaded",
    carryoverLimit: 10,
    carryoverExpiryMonths: 6,
  },
  {
    id: "sick-30",
    chipLabel: "إجازة مرضية (30 يوماً)",
    nameAr: "إجازة مرضية",
    days: 30,
    isPaid: true,
    deductWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegative: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimit: 0,
    carryoverExpiryMonths: 0,
  },
  {
    id: "marriage-5",
    chipLabel: "إجازة زواج (5 أيام)",
    nameAr: "إجازة زواج",
    days: 5,
    isPaid: true,
    deductWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegative: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimit: 0,
    carryoverExpiryMonths: 0,
  },
  {
    id: "bereavement-5",
    chipLabel: "إجازة وفاة (5 أيام)",
    nameAr: "إجازة وفاة",
    days: 5,
    isPaid: true,
    deductWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegative: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimit: 0,
    carryoverExpiryMonths: 0,
  },
  {
    id: "maternity-84",
    chipLabel: "إجازة أمومة/وضع (84 يوماً)",
    nameAr: "إجازة أمومة/وضع",
    days: 84,
    isPaid: true,
    deductWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegative: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimit: 0,
    carryoverExpiryMonths: 0,
  },
  {
    id: "hajj-10",
    chipLabel: "إجازة حج (10 أيام)",
    nameAr: "إجازة حج",
    days: 10,
    isPaid: true,
    deductWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegative: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimit: 0,
    carryoverExpiryMonths: 0,
  },
  {
    id: "unpaid-30",
    chipLabel: "إجازة بدون أجر (30 يوماً)",
    nameAr: "إجازة بدون أجر",
    days: 30,
    isPaid: false,
    deductWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegative: true,
    requiresAttachment: false,
    accrualMethod: "yearly_frontloaded",
    carryoverLimit: 0,
    carryoverExpiryMonths: 0,
  },
];

export const LeavesView: React.FC = () => {
  const navigate = useNavigate();
  const {
    company,
    currentRole,
    currentUser,
    language,
    t,
    isSaving,
  } = useApp();

  const companyName = company?.legalNameAr || "المنشأة";

  // Timezone-safe company date boundaries
  const companyTz = company?.timezone;
  const hasValidTimezone = isValidTimezone(companyTz);
  const currentYear = getCompanyYear(companyTz);
  const currentMonth = getCompanyMonth(companyTz);
  const [calendarYear, setCalendarYear] = useState<number>(() => currentYear);
  const [calendarMonth, setCalendarMonth] = useState<number>(() => currentMonth);
  const { startDate: startOfMonth, endDate: endOfMonth } = getCompanyMonthBoundaries(
    calendarYear,
    calendarMonth,
    companyTz,
  );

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
  const isCurrentCalendarMonth = calendarYear === currentYear && calendarMonth === currentMonth;
  const handlePrevCalendarMonth = () => {
    if (calendarMonth === 1) {
      setCalendarMonth(12);
      setCalendarYear((y) => y - 1);
    } else {
      setCalendarMonth((m) => m - 1);
    }
  };
  const handleNextCalendarMonth = () => {
    if (calendarMonth === 12) {
      setCalendarMonth(1);
      setCalendarYear((y) => y + 1);
    } else {
      setCalendarMonth((m) => m + 1);
    }
  };
  const handleResetCalendarMonth = () => {
    setCalendarYear(currentYear);
    setCalendarMonth(currentMonth);
  };

  const canManage = canManageModule(currentRole, "leaves");
  const [balanceYear, setBalanceYear] = useState<number>(() => currentYear);
  const [companyBalanceTypeFilter, setCompanyBalanceTypeFilter] = useState<string>("all");
  const [companyBalancePage, setCompanyBalancePage] = useState<number>(1);
  const [isBulkInitModalOpen, setIsBulkInitModalOpen] = useState<boolean>(false);

  // Dedicated queries (no bootstrap whole-app reload)
  const { leaveTypes } = useLeaveTypes();
  const { balances: myBalances } = useMyLeaveBalances(currentYear);
  const {
    balances: currentYearCompanyBalances,
    isLoading: loadingCurrentBalances,
    isError: currentBalancesError,
    refetch: retryCurrentBalances,
  } = useCompanyLeaveBalances(currentYear, undefined, { enabled: canManage });
  const {
    balances: alternateYearCompanyBalances,
    isLoading: loadingAltBalances,
    isError: altBalancesError,
    refetch: retryAltBalances,
  } = useCompanyLeaveBalances(balanceYear, undefined, {
    enabled: canManage && balanceYear !== currentYear,
  });
  const isAltBalanceYear = balanceYear !== currentYear;
  const companyBalances = isAltBalanceYear
    ? alternateYearCompanyBalances
    : currentYearCompanyBalances;
  const loadingBalances = isAltBalanceYear ? loadingAltBalances : loadingCurrentBalances;
  const balancesError = isAltBalanceYear ? altBalancesError : currentBalancesError;
  const retryBalances = isAltBalanceYear ? retryAltBalances : retryCurrentBalances;
  const { requests: myLeaveRequests, isError: leaveHistoryError, isLoading: leaveHistoryLoading, refetch: retryLeaveHistory } = useMyLeaveRequests(currentYear);
  const { calendarItems, isLoading: isCalendarLoading } = useLeaveTeamCalendar(startOfMonth, endOfMonth);

  const reconciliationReport = useMemo(() => {
    const leaveTypePaidMap = new Map(leaveTypes.map((lt) => [lt.id, lt.isPaid]));
    const sourceBalances = (canManage ? companyBalances : myBalances)
      .filter((b) => Boolean(b.employeeId || currentUser?.id))
      .map((b) => ({
        id: b.id,
        employeeId: b.employeeId || currentUser?.id || "",
        leaveTypeId: b.leaveTypeId,
        leaveTypeName: b.leaveTypeNameAr,
        annualEntitlement: b.annualEntitlement,
        entitledDays: b.annualEntitlement,
        usedDays: b.usedDays,
        remainingDays: b.availableBalance,
        balance: b.availableBalance,
        carryoverDays: b.carriedOverDays,
        year: b.year,
      }));
    const seenIds = new Set<string>();
    const sourceRequests: Array<{
      id: string;
      employeeId: string;
      employeeName?: string;
      leaveTypeId?: string;
      leaveTypeName?: string;
      startDate?: string;
      endDate?: string;
      days?: number;
      status?: string;
      isPaid?: boolean;
    }> = [];
    for (const req of myLeaveRequests) {
      if (req.type !== "leave") continue;
      seenIds.add(req.id);
      const ltId = req.payload?.leaveTypeId ? String(req.payload.leaveTypeId) : undefined;
      sourceRequests.push({
        id: req.id,
        employeeId: req.employeeId ?? req.requesterId,
        employeeName: req.requesterName,
        leaveTypeId: ltId,
        leaveTypeName: req.payload?.leaveTypeName ? String(req.payload.leaveTypeName) : undefined,
        startDate: req.payload?.startDate ? String(req.payload.startDate) : undefined,
        endDate: req.payload?.endDate ? String(req.payload.endDate) : undefined,
        days:
          req.payload?.chargeableDays != null
            ? Number(req.payload.chargeableDays)
            : req.payload?.days != null
              ? Number(req.payload.days)
              : undefined,
        status: req.status,
        isPaid:
          req.payload?.isPaid === false
            ? false
            : ltId && leaveTypePaidMap.has(ltId)
              ? leaveTypePaidMap.get(ltId)
              : true,
      });
    }
    if (canManage) {
      for (const item of calendarItems) {
        const key = item.requestId ?? item.id;
        if (seenIds.has(key)) continue;
        seenIds.add(key);
        sourceRequests.push({
          id: key,
          employeeId: item.employeeId,
          employeeName: item.employeeName,
          leaveTypeId: item.leaveTypeId,
          leaveTypeName: item.leaveTypeName,
          startDate: item.startDate,
          endDate: item.endDate,
          days: item.workingDays,
          status: item.status,
          isPaid:
            item.leaveTypeId && leaveTypePaidMap.has(item.leaveTypeId)
              ? leaveTypePaidMap.get(item.leaveTypeId)
              : true,
        });
      }
    }
    return reconcileLeaveBalancesWithRequests({
      year: currentYear,
      balances: sourceBalances,
      requests: sourceRequests,
    });
  }, [canManage, companyBalances, myBalances, myLeaveRequests, calendarItems, leaveTypes, currentYear]);

  // Dedicated mutations
  const {
    applyLeave,
    resubmitLeave,
    decideLeave,
    addLeaveType,
    updateLeaveType,
    archiveLeaveType,
    deduplicateLeaveTypes,
    adjustLeaveBalance,
    initializeLeaveBalances,
    accrueLeaveBalances,
    carryoverLeaveBalances,
    expireCarryoverBalances,
  } = useLeaveMutations();

  const createTypeLockRef = useRef(false);
  const [editingLeaveType, setEditingLeaveType] = useState<LeaveTypePolicy | null>(null);
  const [archivingLeaveType, setArchivingLeaveType] = useState<LeaveTypePolicy | null>(null);
  const [isArchivingType, setIsArchivingType] = useState(false);
  const [isDeduplicatingTypes, setIsDeduplicatingTypes] = useState(false);
  const [withdrawingRequest, setWithdrawingRequest] = useState<ServiceRequest | null>(null);
  const [isWithdrawingRequest, setIsWithdrawingRequest] = useState(false);

  const handleConfirmWithdrawRequest = async () => {
    if (!withdrawingRequest || isWithdrawingRequest) return;
    setIsWithdrawingRequest(true);
    try {
      const ok = await decideLeave(
        withdrawingRequest.id,
        "withdrawn",
        "تم سحب الطلب من قبل الموظف",
      );
      if (ok) {
        setWithdrawingRequest(null);
        void retryLeaveHistory();
      }
    } finally {
      setIsWithdrawingRequest(false);
    }
  };

  const duplicateCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lt of leaveTypes) {
      const key = normalizeLeaveTypeName(lt.nameAr || "");
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    let extras = 0;
    for (const count of counts.values()) {
      if (count > 1) extras += count - 1;
    }
    return extras;
  }, [leaveTypes]);

  const [activeTab, setActiveTab] = useState("requests");
  const [companyBalanceSearch, setCompanyBalanceSearch] = useState("");

  // Modals state
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);
  const [isAddTypeModalOpen, setIsAddTypeModalOpen] = useState(false);
  const [isAdjustBalanceOpen, setIsAdjustBalanceOpen] = useState(false);

  // Apply Form State - Truthful initial state
  const [selectedTypeId, setSelectedTypeId] = useState(leaveTypes[0]?.id || "");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [calculatedWorkingDays, setCalculatedWorkingDays] = useState<number | null>(null);
  const [isCalculatingDays, setIsCalculatingDays] = useState(false);
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDayPeriod, setHalfDayPeriod] = useState<"first_half" | "second_half">("first_half");
  const [reason, setReason] = useState("");

  // Attachment state for apply modal
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [stagedFileId, setStagedFileId] = useState<string | null>(null);
  const [stagedFileName, setStagedFileName] = useState<string | null>(null);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);

  // Add Type State - explicit selections without silent believability defaults
  const [newTypeName, setNewTypeName] = useState("");
  const [newTypeDays, setNewTypeDays] = useState<number | "">("");
  const [newTypePaid, setNewTypePaid] = useState<boolean | null>(null);
  const [newTypeDeductWorkingDaysOnly, setNewTypeDeductWorkingDaysOnly] = useState<boolean | null>(null);
  const [newTypeAllowHalfDay, setNewTypeAllowHalfDay] = useState<boolean | null>(null);
  const [newTypeAllowNegative, setNewTypeAllowNegative] = useState<boolean | null>(null);
  const [newTypeRequiresAttachment, setNewTypeRequiresAttachment] = useState<boolean | null>(null);
  const [newTypeAccrualMethod, setNewTypeAccrualMethod] = useState<
    "yearly_frontloaded" | "monthly_accrual" | "contract_anniversary" | ""
  >("");
  const [newTypeCarryoverLimit, setNewTypeCarryoverLimit] = useState<number | "">("");
  const [newTypeCarryoverExpiryMonths, setNewTypeCarryoverExpiryMonths] = useState<number | "">("");
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);

  const applyLeaveTypePreset = (preset: LeaveTypePreset) => {
    setSelectedPresetId(preset.id);
    setNewTypeName(preset.nameAr);
    setNewTypeDays(preset.days);
    setNewTypePaid(preset.isPaid);
    setNewTypeDeductWorkingDaysOnly(preset.deductWorkingDaysOnly);
    setNewTypeAllowHalfDay(preset.allowHalfDay);
    setNewTypeAllowNegative(preset.allowNegative);
    setNewTypeRequiresAttachment(preset.requiresAttachment);
    setNewTypeAccrualMethod(preset.accrualMethod);
    setNewTypeCarryoverLimit(preset.carryoverLimit);
    setNewTypeCarryoverExpiryMonths(preset.carryoverExpiryMonths);
  };

  // Adjust Balance State - Searchable employee directory query (admin only)
  const [adjustEmpId, setAdjustEmpId] = useState("");
  const [adjustEmpSearch, setAdjustEmpSearch] = useState("");
  const [adjustDays, setAdjustDays] = useState(1);
  const [adjustReason, setAdjustReason] = useState("");

  const { data: directoryData } = useEmployeeDirectory(
    {
      search: adjustEmpSearch.trim() || undefined,
      status: "active",
      pageSize: 100,
    },
    { enabled: canManage },
  );
  const filteredAdjustEmployees = directoryData?.items ?? [];

  const { data: allDirectoryEmployees = [] } = useQuery({
    queryKey: ["leaves", "directory-index", company?.id ?? "all"],
    enabled: canManage,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const pageSize = 100;
      const first = await fetchEmployeeDirectoryRecord({ page: 1, pageSize });
      const items = [...first.items];
      const totalPages = Math.ceil(first.totalCount / pageSize);
      for (let page = 2; page <= totalPages; page += 1) {
        const next = await fetchEmployeeDirectoryRecord({ page, pageSize });
        items.push(...next.items);
      }
      return items;
    },
  });

  const empMap = useMemo(() => {
    const map = new Map<string, EmployeeDirectoryItem>();
    allDirectoryEmployees.forEach((emp) => {
      map.set(emp.id, emp);
    });
    filteredAdjustEmployees.forEach((emp) => {
      map.set(emp.id, emp);
    });
    return map;
  }, [allDirectoryEmployees, filteredAdjustEmployees]);

  const COMPANY_BALANCES_PAGE_SIZE = 50;

  const filteredCompanyBalances = useMemo(() => {
    const q = companyBalanceSearch.trim().toLowerCase();
    return companyBalances.filter((b) => {
      if (companyBalanceTypeFilter === "annual_only" && !isAnnualLeaveBalanceRow(b)) {
        return false;
      }
      if (
        companyBalanceTypeFilter !== "all" &&
        companyBalanceTypeFilter !== "annual_only" &&
        b.leaveTypeId !== companyBalanceTypeFilter
      ) {
        return false;
      }
      if (!q) return true;
      const emp = b.employeeId ? empMap.get(b.employeeId) : undefined;
      const empName = emp ? `${emp.firstNameAr} ${emp.lastNameAr}`.toLowerCase() : "";
      const empNo = (emp?.employeeNo || "").toLowerCase();
      const typeName = (b.leaveTypeNameAr || "").toLowerCase();
      const dept = (emp?.departmentName || "").toLowerCase();
      return empName.includes(q) || empNo.includes(q) || typeName.includes(q) || dept.includes(q);
    });
  }, [companyBalances, companyBalanceSearch, companyBalanceTypeFilter, empMap]);

  const totalCompanyBalancePages = Math.max(
    1,
    Math.ceil(filteredCompanyBalances.length / COMPANY_BALANCES_PAGE_SIZE),
  );
  const safeCompanyBalancePage = Math.min(companyBalancePage, totalCompanyBalancePages);
  const paginatedCompanyBalances = useMemo(() => {
    const start = (safeCompanyBalancePage - 1) * COMPANY_BALANCES_PAGE_SIZE;
    return filteredCompanyBalances.slice(start, start + COMPANY_BALANCES_PAGE_SIZE);
  }, [filteredCompanyBalances, safeCompanyBalancePage]);

  useEffect(() => {
    setCompanyBalancePage(1);
  }, [companyBalanceSearch, companyBalanceTypeFilter, balanceYear]);

  // Returned Requests for resubmission (derived from dedicated myLeaveRequests)
  const returnedLeaveRequests = useMemo(() => {
    return myLeaveRequests.filter(
      (r) => r.type === "leave" && r.status === "returned",
    );
  }, [myLeaveRequests]);

  const [resubmitTargetRequest, setResubmitTargetRequest] = useState<ServiceRequest | null>(null);
  const [resubmitStartDate, setResubmitStartDate] = useState("");
  const [resubmitEndDate, setResubmitEndDate] = useState("");
  const [resubmitReason, setResubmitReason] = useState("");
  const [resubmitIsHalfDay, setResubmitIsHalfDay] = useState(false);
  const [resubmitHalfDayPeriod, setResubmitHalfDayPeriod] = useState<"first_half" | "second_half">("first_half");
  const [resubmitWorkingDays, setResubmitWorkingDays] = useState<number | null>(null);
  const [isResubmittingDays, setIsResubmittingDays] = useState(false);
  const [isResubmitting, setIsResubmitting] = useState(false);

  const handleOpenResubmit = (req: ServiceRequest) => {
    setResubmitTargetRequest(req);
    setResubmitStartDate(String(req.payload?.startDate || ""));
    setResubmitEndDate(String(req.payload?.endDate || ""));
    setResubmitReason(String(req.payload?.reason || ""));
    setResubmitIsHalfDay(Boolean(req.payload?.isHalfDay));
    const period = req.payload?.halfDayPeriod;
    if (period === "first_half" || period === "second_half") {
      setResubmitHalfDayPeriod(period);
    } else {
      setResubmitHalfDayPeriod("first_half");
    }
  };

  // Calculate working days automatically when dates change
  useEffect(() => {
    let active = true;
    if (!startDate || !endDate || endDate < startDate) {
      setCalculatedWorkingDays(null);
      return () => {
        active = false;
      };
    }
    setIsCalculatingDays(true);
    calculateWorkingDaysRecord(startDate, endDate, selectedTypeId, isHalfDay)
      .then((res) => {
        if (active) {
          setCalculatedWorkingDays(res.workingDays);
        }
      })
      .catch(() => {
        if (active) {
          setCalculatedWorkingDays(null);
        }
      })
      .finally(() => {
        if (active) setIsCalculatingDays(false);
      });
    return () => {
      active = false;
    };
  }, [startDate, endDate, selectedTypeId, isHalfDay]);

  // Resubmit working days calculation
  useEffect(() => {
    let active = true;
    if (!resubmitStartDate || !resubmitEndDate || resubmitEndDate < resubmitStartDate || !resubmitTargetRequest) {
      setResubmitWorkingDays(null);
      return () => {
        active = false;
      };
    }
    setIsResubmittingDays(true);
    const leaveTypeId = String(resubmitTargetRequest.payload?.leaveTypeId || "");
    calculateWorkingDaysRecord(resubmitStartDate, resubmitEndDate, leaveTypeId, resubmitIsHalfDay)
      .then((res) => {
        if (active) setResubmitWorkingDays(res.workingDays);
      })
      .catch(() => {
        if (active) setResubmitWorkingDays(null);
      })
      .finally(() => {
        if (active) setIsResubmittingDays(false);
      });
    return () => {
      active = false;
    };
  }, [resubmitStartDate, resubmitEndDate, resubmitIsHalfDay, resubmitTargetRequest]);

  const selectedBalance = myBalances.find((b) => b.leaveTypeId === selectedTypeId);
  const selectedLeaveType = leaveTypes.find((lt) => lt.id === selectedTypeId);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
    if (!allowedTypes.includes(file.type) && !/\.(pdf|png|jpe?g|webp)$/i.test(file.name)) {
      toast.error("نوع الملف غير مدعوم. الأنواع المسموحة هي: PDF, PNG, JPG, JPEG, WEBP");
      return;
    }

    if (stagedFileId) {
      await cleanupStagedLeaveAttachmentRecord(stagedFileId).catch(() => {});
      setStagedFileId(null);
      setStagedFileName(null);
    }
    setSelectedFile(file);
    setIsUploadingAttachment(true);
    try {
      const res = await uploadLeaveAttachmentRecord(
        file,
        company?.id || "",
        currentUser?.id || "",
      );
      setStagedFileId(res.fileId);
      setStagedFileName(res.fileName);
      toast.success("تم رفع المرفق وتجهيزه بنجاح");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "فشل رفع المرفق";
      toast.error(msg);
      setSelectedFile(null);
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleApply = async () => {
    if (isSaving) return;
    if (!startDate || !endDate) {
      toast.error("يرجى اختيار تاريخ البداية وتاريخ النهاية");
      return;
    }
    if (endDate < startDate) {
      toast.error("تاريخ النهاية يجب أن يكون بعد تاريخ البداية أو يطابقه");
      return;
    }
    if (startDate.slice(0, 4) !== endDate.slice(0, 4)) {
      toast.error("لا يمكن تقديم إجازة تمتد عبر سنتين ماليتين في طلب واحد. يرجى تقديم طلب منفصل لكل سنة.");
      return;
    }
    if (isHalfDay && startDate !== endDate) {
      toast.error("إجازة نصف يوم يجب أن تبدأ وتنتهي في نفس اليوم");
      return;
    }
    if (calculatedWorkingDays === null || calculatedWorkingDays <= 0) {
      toast.error("الفترة المحددة لا تحتوي على أي أيام عمل فعلية مستحقة للخصم");
      return;
    }
    if (selectedLeaveType?.requiresAttachment && !stagedFileId) {
      toast.error("هذا النوع من الإجازة يتطلب إرفاق مستند أو تقرير رسمي");
      return;
    }
    if (!reason.trim()) {
      toast.error("يرجى كتابة سبب الإجازة");
      return;
    }

    const success = await applyLeave({
      leaveTypeId: selectedTypeId || leaveTypes[0]?.id || "",
      startDate,
      endDate,
      isHalfDay,
      halfDayPeriod: isHalfDay ? halfDayPeriod : undefined,
      totalDays: calculatedWorkingDays,
      reason: reason.trim(),
      attachmentFileId: stagedFileId || undefined,
    });

    if (success) {
      setIsApplyModalOpen(false);
      setStartDate("");
      setEndDate("");
      setReason("");
      setIsHalfDay(false);
      setSelectedFile(null);
      setStagedFileId(null);
      setStagedFileName(null);
    }
  };

  const handleResubmit = async () => {
    if (!resubmitTargetRequest) return;
    if (!resubmitStartDate || !resubmitEndDate) {
      toast.error("يرجى اختيار تاريخ البداية وتاريخ النهاية");
      return;
    }
    if (resubmitEndDate < resubmitStartDate) {
      toast.error("تاريخ النهاية يجب أن يكون بعد تاريخ البداية أو يطابقه");
      return;
    }
    if (resubmitStartDate.slice(0, 4) !== resubmitEndDate.slice(0, 4)) {
      toast.error("لا يمكن تقديم إجازة تمتد عبر سنتين ماليتين في طلب واحد. يرجى تقديم طلب منفصل لكل سنة.");
      return;
    }
    if (!resubmitReason.trim()) {
      toast.error("يرجى كتابة سبب الإجازة أو الملاحظات المصححة");
      return;
    }
    setIsResubmitting(true);
    try {
      const ok = await resubmitLeave({
        requestId: resubmitTargetRequest.id,
        startDate: resubmitStartDate,
        endDate: resubmitEndDate,
        isHalfDay: resubmitIsHalfDay,
        halfDayPeriod: resubmitIsHalfDay ? resubmitHalfDayPeriod : undefined,
        reason: resubmitReason.trim(),
      });
      if (ok) {
        setResubmitTargetRequest(null);
      }
    } finally {
      setIsResubmitting(false);
    }
  };

  const [isCreatingType, setIsCreatingType] = useState(false);
  const [isAdjustingBalance, setIsAdjustingBalance] = useState(false);

  const resetLeaveTypeForm = () => {
    setNewTypeName("");
    setNewTypeDays("");
    setNewTypePaid(null);
    setNewTypeDeductWorkingDaysOnly(null);
    setNewTypeAllowHalfDay(null);
    setNewTypeAllowNegative(null);
    setNewTypeRequiresAttachment(null);
    setNewTypeAccrualMethod("");
    setNewTypeCarryoverLimit("");
    setNewTypeCarryoverExpiryMonths("");
    setSelectedPresetId(null);
  };

  const openCreateLeaveTypeModal = () => {
    setEditingLeaveType(null);
    resetLeaveTypeForm();
    setIsAddTypeModalOpen(true);
  };

  const openEditLeaveTypeModal = (lt: LeaveTypePolicy) => {
    setEditingLeaveType(lt);
    setSelectedPresetId(null);
    setNewTypeName(lt.nameAr || "");
    setNewTypeDays(lt.maxDaysPerYear ?? 0);
    setNewTypePaid(Boolean(lt.isPaid));
    setNewTypeDeductWorkingDaysOnly(Boolean(lt.deductFromWorkingDaysOnly));
    setNewTypeAllowHalfDay(Boolean(lt.allowHalfDay));
    setNewTypeAllowNegative(Boolean(lt.allowNegativeBalance));
    setNewTypeRequiresAttachment(Boolean(lt.requiresAttachment));
    setNewTypeAccrualMethod(lt.accrualMethod || "yearly_frontloaded");
    setNewTypeCarryoverLimit(lt.carryoverLimitDays ?? 0);
    setNewTypeCarryoverExpiryMonths(lt.carryoverExpiryMonths ?? 0);
    setIsAddTypeModalOpen(true);
  };

  const handleCreateLeaveType = async () => {
    if (createTypeLockRef.current || isCreatingType) return;
    if (!newTypeName.trim()) {
      toast.error("يرجى كتابة اسم نوع الإجازة");
      return;
    }
    if (newTypeDays === "" || Number(newTypeDays) < 0) {
      toast.error("يرجى تحديد الاستحقاق السنوي بالأيام (أكبر من أو يساوي صفر)");
      return;
    }
    if (newTypePaid === null) {
      toast.error("يرجى تحديد حالة الأجر (مدفوعة أو بدون أجر)");
      return;
    }
    if (newTypeAllowHalfDay === null) {
      toast.error("يرجى تحديد إمكانية طلب نصف يوم");
      return;
    }
    if (newTypeAllowNegative === null) {
      toast.error("يرجى تحديد إمكانية الرصيد السالب");
      return;
    }
    if (newTypeRequiresAttachment === null) {
      toast.error("يرجى تحديد إلزامية المرفق");
      return;
    }
    if (newTypeCarryoverLimit === "" || Number(newTypeCarryoverLimit) < 0) {
      toast.error("يرجى تحديد الحد الأقصى للترحيل بالأيام");
      return;
    }
    if (!newTypeAccrualMethod) {
      toast.error("يرجى اختيار طريقة الاستحقاق (سنوي مقدماً أو شهري أو ذكرى العقد)");
      return;
    }
    if (newTypeDeductWorkingDaysOnly === null) {
      toast.error("يرجى تحديد طريقة خصم الأيام (أيام العمل الفعلية فقط أم الأيام التقويمية)");
      return;
    }
    if (newTypeCarryoverExpiryMonths === "" || Number(newTypeCarryoverExpiryMonths) < 0) {
      toast.error("يرجى تحديد مدة صلاحية الرصيد المرحل بالأشهر (0 لعدم إنهاء الصلاحية)");
      return;
    }

    const normalizedTarget = normalizeLeaveTypeName(newTypeName);
    const hasDuplicateName = leaveTypes.some(
      (lt) =>
        lt.id !== editingLeaveType?.id &&
        normalizeLeaveTypeName(lt.nameAr || "") === normalizedTarget,
    );
    if (hasDuplicateName) {
      toast.error("نوع الإجازة بهذا الاسم معرّف مسبقاً — يرجى تعديله بدلاً من تكراره");
      return;
    }

    createTypeLockRef.current = true;
    setIsCreatingType(true);
    try {
      const payload = {
        nameAr: newTypeName.trim(),
        nameEn: editingLeaveType?.nameEn || undefined,
        color: editingLeaveType?.color || undefined,
        maxDaysPerYear: Number(newTypeDays),
        isPaid: Boolean(newTypePaid),
        deductFromWorkingDaysOnly: Boolean(newTypeDeductWorkingDaysOnly),
        allowHalfDay: Boolean(newTypeAllowHalfDay),
        allowNegativeBalance: Boolean(newTypeAllowNegative),
        requiresAttachment: Boolean(newTypeRequiresAttachment),
        accrualMethod: newTypeAccrualMethod,
        carryoverLimitDays: Number(newTypeCarryoverLimit),
        carryoverExpiryMonths: Number(newTypeCarryoverExpiryMonths),
        companyId: company?.id,
        jurisdiction: company?.country || undefined,
      };
      const ok = editingLeaveType
        ? await updateLeaveType(editingLeaveType.id, payload)
        : await addLeaveType(payload);
      if (ok) {
        setIsAddTypeModalOpen(false);
        setEditingLeaveType(null);
        resetLeaveTypeForm();
      }
    } finally {
      createTypeLockRef.current = false;
      setIsCreatingType(false);
    }
  };

  const handleConfirmArchiveLeaveType = async () => {
    if (!archivingLeaveType || createTypeLockRef.current || isArchivingType) return;
    createTypeLockRef.current = true;
    setIsArchivingType(true);
    try {
      const ok = await archiveLeaveType(archivingLeaveType.id);
      if (ok) {
        setArchivingLeaveType(null);
      }
    } finally {
      createTypeLockRef.current = false;
      setIsArchivingType(false);
    }
  };

  const handleDeduplicateTypes = async () => {
    if (createTypeLockRef.current || isDeduplicatingTypes) return;
    createTypeLockRef.current = true;
    setIsDeduplicatingTypes(true);
    try {
      await deduplicateLeaveTypes(company?.id);
    } finally {
      createTypeLockRef.current = false;
      setIsDeduplicatingTypes(false);
    }
  };

  const handleAdjustBalance = async () => {
    if (!adjustEmpId) {
      toast.error("يرجى اختيار الموظف أولاً");
      return;
    }
    if (!adjustReason.trim()) {
      toast.error("يرجى كتابة سبب تعديل الرصيد");
      return;
    }
    setIsAdjustingBalance(true);
    try {
      const targetType = selectedTypeId || leaveTypes[0]?.id || "";
      const ok = await adjustLeaveBalance(adjustEmpId, targetType, adjustDays, adjustReason.trim());
      if (ok) {
        setIsAdjustBalanceOpen(false);
        setAdjustReason("");
        setAdjustEmpId("");
      }
    } finally {
      setIsAdjustingBalance(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Executive Page Header */}
      <div className="classera-page-header">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary shadow-xs">
              <IconSymbol name="event_available" source="material" filled size={24} className="text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-black text-foreground">
                  {t.leaves.balance} وإدارة العمليات اليومية للإجازات والغياب
                </h1>
                <Badge variant="outline" className="text-[11px] font-bold border-primary/30 text-primary bg-primary/5 rounded-full px-2.5 py-0.5">
                  شاشة العمليات والطلبات اليومية
                </Badge>
                <Badge variant="secondary" className="text-[11px] font-bold rounded-full px-2.5 py-0.5">
                  سياسة الإجازات المعتمدة
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground font-medium mt-0.5">
                تقديم طلبات الإجازات ومتابعة الاستحقاق المتاح وجدول إجازات الفريق وإدارة أرصدة الموظفين
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            onClick={() => setIsApplyModalOpen(true)}
            size="sm"
            className="classera-btn-primary rounded-full font-bold text-xs gap-1.5 shadow-xs h-10 px-5 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {t.leaves.applyLeave}
          </Button>
          {canManage && (
            <>
              {canAccessSetup(currentRole) && (
                <Button
                  onClick={() =>
                    navigate({
                      to: "/regulations-setup" as never,
                      search: { screen: "leaves_setup" } as never,
                    })
                  }
                  size="sm"
                  variant="outline"
                  className="rounded-full font-bold text-xs gap-1.5 border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 h-10 px-4 shadow-xs cursor-pointer"
                >
                  <Settings className="h-4 w-4" />
                  لائحة الإجازات (في تهيئة اللوائح)
                </Button>
              )}
              <Button
                onClick={() => setIsBulkInitModalOpen(true)}
                data-testid="leaves-bulk-init-btn"
                size="sm"
                variant="outline"
                className="rounded-full font-bold text-xs gap-1.5 border-emerald-400/60 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 h-10 px-4 shadow-xs cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-emerald-600" />
                توليد وفتح أرصدة الموظفين (نظام العمل)
              </Button>
              <Button
                onClick={() => {
                  if (!hasValidTimezone) {
                    toast.error("لا يمكن ترحيل الاستحقاق: المنطقة الزمنية للشركة غير مهيأة");
                    return;
                  }
                  accrueLeaveBalances(currentYear, undefined, undefined, company?.id);
                }}
                disabled={!hasValidTimezone}
                size="sm"
                variant="secondary"
                className="rounded-full font-bold text-xs gap-1.5 bg-secondary text-secondary-foreground hover:bg-secondary/80 h-10 px-4 shadow-xs cursor-pointer disabled:opacity-50"
              >
                <TrendingUp className="h-4 w-4 text-primary" />
                ترحيل الاستحقاق السنوي
              </Button>
              <Button
                onClick={() => {
                  if (!hasValidTimezone) {
                    toast.error("لا يمكن ترحيل الأرصدة: المنطقة الزمنية للشركة غير مهيأة");
                    return;
                  }
                  carryoverLeaveBalances(currentYear - 1, currentYear, undefined, company?.id);
                }}
                disabled={!hasValidTimezone}
                size="sm"
                variant="secondary"
                className="rounded-full font-bold text-xs gap-1.5 bg-secondary text-secondary-foreground hover:bg-secondary/80 h-10 px-4 shadow-xs cursor-pointer disabled:opacity-50"
              >
                <Sliders className="h-4 w-4 text-primary" />
                ترحيل الأرصدة ({currentYear - 1} → {currentYear})
              </Button>
              <Button
                onClick={() => {
                  if (!hasValidTimezone) {
                    toast.error("لا يمكن إنهاء الصلاحية: المنطقة الزمنية للشركة غير مهيأة");
                    return;
                  }
                  expireCarryoverBalances(currentYear, company?.id);
                }}
                disabled={!hasValidTimezone}
                size="sm"
                variant="outline"
                className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-10 px-4 shadow-xs cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4 text-primary" />
                إنهاء صلاحية الأرصدة المرحّلة
              </Button>
              <Button
                onClick={openCreateLeaveTypeModal}
                variant="outline"
                size="sm"
                className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-10 px-4 shadow-xs cursor-pointer"
              >
                <Settings className="h-4 w-4 text-primary" />
                إضافة نوع إجازة
              </Button>
              <Button
                onClick={() => setIsAdjustBalanceOpen(true)}
                variant="secondary"
                size="sm"
                className="rounded-full font-bold text-xs gap-1.5 bg-secondary text-secondary-foreground hover:bg-secondary/80 h-10 px-4 shadow-xs cursor-pointer"
              >
                <Sliders className="h-4 w-4 text-primary" />
                تعديل رصيد يدوي
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Returned Requests Alert Banner */}
      {returnedLeaveRequests.length > 0 && (
        <div className="rounded-2xl border border-amber-300/80 bg-amber-500/10 p-4 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-amber-500/20 flex items-center justify-center text-amber-700">
              <RotateCcw className="h-5 w-5" />
            </div>
            <div>
              <p className="font-bold text-xs text-foreground">
                لديك {returnedLeaveRequests.length} طلب إجازة معاد للتعديل
              </p>
              <p className="text-[11px] text-muted-foreground">
                قام المعتمد بإعادة الطلب مع ملاحظات تتطلب تصحيح التواريخ أو الأسباب وإعادة التقديم
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={() => handleOpenResubmit(returnedLeaveRequests[0])}
            className="rounded-full text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold h-8 px-4 gap-1"
          >
            تعديل وإعادة التقديم
          </Button>
        </div>
      )}

      {/* Timezone Setup Warning Banner for Admins */}
      {!hasValidTimezone && canManage && (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 flex items-center gap-3 text-destructive shadow-xs">
          <Info className="h-5 w-5 shrink-0" />
          <div className="text-xs">
            <p className="font-bold">تنبيه إداري: لم يتم ضبط المنطقة الزمنية للمنشأة</p>
            <p className="text-[11px] opacity-90 mt-0.5">
              يرجى إعداد المنطقة الزمنية من إعدادات المنشأة لتمكين عمليات الاستحقاق السنوي، الترحيل، وإنهاء الصلاحية دون افتراضات زمنية ضمنية.
            </p>
          </div>
        </div>
      )}

      {/* Timezone Setup Message for Normal Employees */}
      {!hasValidTimezone && !canManage && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 flex items-center gap-3 text-amber-700 dark:text-amber-300 shadow-xs">
          <Info className="h-5 w-5 shrink-0" />
          <div className="text-xs">
            <p className="font-bold">المنطقة الزمنية للمنشأة غير مهيأة حالياً</p>
            <p className="text-[11px] opacity-90 mt-0.5">
              يرجى التواصل مع مسؤول الموارد البشرية لضبط المنطقة الزمنية لضمان دقة استحقاق وتتبع الإجازات وفق أوقات العمل المعتمدة.
            </p>
          </div>
        </div>
      )}

      {/* Primary KPI Balance Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {myBalances.length > 0 ? (
          myBalances.map((bal) => (
            <div
              key={bal.leaveTypeId}
              className="classera-kpi-card p-5 shadow-xs space-y-3.5 relative overflow-hidden"
            >
              <div className="flex items-center justify-between">
                <span className="font-black text-xs text-foreground">
                  {language === "ar" ? bal.leaveTypeNameAr : bal.leaveTypeNameEn}
                </span>
                <div
                  className="h-3.5 w-3.5 rounded-full shadow-xs"
                  style={{ backgroundColor: bal.color || "#004BCE" }}
                />
              </div>

              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-foreground font-tabular-nums font-mono">{bal.availableBalance}</span>
                <span className="text-xs text-muted-foreground font-bold font-sans">يوم متاح</span>
              </div>

              <div className="grid grid-cols-3 gap-2 border-t border-border/60 pt-3 text-[11px] text-muted-foreground text-center">
                <div>
                  <p>المستحق السنوي</p>
                  <p className="font-bold text-foreground mt-0.5 font-tabular-nums font-mono">{bal.annualEntitlement}</p>
                </div>
                <div>
                  <p>المستخدم</p>
                  <p className="font-bold text-foreground mt-0.5 font-tabular-nums font-mono">{bal.usedDays}</p>
                </div>
                <div>
                  <p className="text-amber-600 font-semibold">المحجوز</p>
                  <p className="font-bold text-amber-600 mt-0.5 font-tabular-nums font-mono">{bal.reservedDays}</p>
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="col-span-full rounded-3xl border border-dashed border-border/80 p-8 text-center bg-card/40">
            <div className="flex flex-col items-center justify-center gap-2">
              <p className="text-xs text-muted-foreground font-medium">
                {leaveTypes.length === 0
                  ? canAccessSetup(currentRole)
                    ? `لم يتم تعريف أنواع وسياسات الإجازات لـ «${companyName}» بعد — انتقل إلى تهيئة النظام للبدء.`
                    : `لم يتم تفعيل أنواع الإجازات لدى «${companyName}» بعد. يرجى التواصل مع الموارد البشرية.`
                  : "لا توجد أرصدة إجازات مسجلة لحسابك في هذه السنة."}
              </p>
              {leaveTypes.length === 0 && canAccessSetup(currentRole) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate({ to: "/setup" })}
                  className="rounded-full text-xs font-bold gap-1 mt-1 border-amber-300 text-amber-700 bg-amber-500/10 hover:bg-amber-500/20"
                >
                  انتقل إلى تهيئة النظام
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Centralized Setup Notice (Unified in /setup) */}
      <CentralizedSetupRedirectBanner moduleId="leaves" compact />

      {/* Live Leave Balance Auto-Reconciliation & Payroll Impact Panel */}
      <LeaveBalanceSyncPanel report={reconciliationReport} />

      {/* Tabs Layout */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="classera-tabs-strip max-w-3xl flex-wrap h-auto p-1.5 gap-1">
          <TabsTrigger
            value="requests"
            className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-4"
          >
            طلباتي وسجل الإجازات ({myLeaveRequests.length})
          </TabsTrigger>
          <TabsTrigger
            value="balances"
            className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-4"
          >
            التقويم وجدول الفريق
          </TabsTrigger>
          {canManage && (
            <TabsTrigger
              value="company_balances"
              className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-4"
            >
              أرصدة منسوبي المنشأة ({companyBalances.length})
            </TabsTrigger>
          )}
          <TabsTrigger
            value="types"
            className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-4"
          >
            أنواع وسياسات الإجازات
          </TabsTrigger>
          <TabsTrigger
            value="law"
            className="rounded-xl text-xs font-bold py-2 whitespace-nowrap px-4"
          >
            سياسة الإجازات واللوائح
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: My Requests History & Tracking */}
        <TabsContent value="requests" className="space-y-4 pt-4">
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div>
                <h2 className="text-sm font-black text-foreground flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-primary" />
                  سجل طلبات الإجازات وتتبع الموافقات
                </h2>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  تتبع حالة طلباتك ومراحل الاعتماد والطلبات المعاد تصحيحها لعام {currentYear}
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => setIsApplyModalOpen(true)}
                className="rounded-full text-xs font-bold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 h-8 px-3.5"
              >
                <Plus className="h-3.5 w-3.5" />
                تقديم طلب جديد
              </Button>
            </div>

            {leaveHistoryError ? (
              <div role="alert" className="py-8 text-center">
                تعذر تحميل سجل طلبات الإجازات
                <Button type="button" variant="outline" onClick={() => void retryLeaveHistory()}>إعادة المحاولة</Button>
              </div>
            ) : leaveHistoryLoading ? (
              <p role="status" className="py-8 text-center">جارٍ تحميل سجل الإجازات…</p>
            ) : myLeaveRequests.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground border border-dashed border-border/60 rounded-2xl p-6 space-y-2">
                <Calendar className="h-8 w-8 text-muted-foreground/40 mx-auto" />
                <p className="font-bold text-foreground">لا توجد طلبات إجازة مسجلة لحسابك في هذه السنة</p>
                <p className="text-[11px] text-muted-foreground">
                  عند تقديم أي طلب إجازة، ستظهر حالته وسلسلة اعتماده هنا مباشرة
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {myLeaveRequests.map((req) => {
                  const statusColors: Record<string, string> = {
                    approved: "bg-emerald-500/10 text-emerald-700 border-emerald-200",
                    pending: "bg-amber-500/10 text-amber-700 border-amber-200",
                    pending_approval: "bg-amber-500/10 text-amber-700 border-amber-200",
                    returned: "bg-rose-500/10 text-rose-700 border-rose-200",
                    rejected: "bg-destructive/10 text-destructive border-destructive/20",
                    cancelled: "bg-muted text-muted-foreground border-border",
                    withdrawn: "bg-muted text-muted-foreground border-border",
                  };
                  const statusLabels: Record<string, string> = {
                    approved: "معتمد",
                    pending: "قيد الاعتماد",
                    pending_approval: "قيد الاعتماد",
                    returned: "معاد للتعديل",
                    rejected: "مرفوض",
                    cancelled: "ملغي",
                    withdrawn: "تم سحبه",
                  };
                  const canWithdraw =
                    req.status === "pending" || req.status === "pending_approval";

                  return (
                    <div
                      key={req.id}
                      className="rounded-2xl border border-border/60 bg-muted/20 p-4 space-y-3 hover:border-primary/40 transition-all text-xs"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-bold text-foreground">
                            {req.referenceNo || req.id.slice(0, 8)}
                          </span>
                          <span className="text-muted-foreground">•</span>
                          <span className="font-black text-primary">
                            {String(req.payload?.leaveTypeName || "إجازة")}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant="outline"
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              statusColors[req.status] || "bg-muted text-muted-foreground"
                            }`}
                          >
                            {statusLabels[req.status] || req.status}
                          </Badge>
                          {canWithdraw && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              data-testid="leave-withdraw-btn"
                              onClick={() => setWithdrawingRequest(req)}
                              className="rounded-full text-[11px] font-bold h-7 px-3 border-rose-300/80 bg-rose-500/5 text-rose-700 hover:bg-rose-500/15 hover:text-rose-800 gap-1 cursor-pointer"
                            >
                              <XCircle className="h-3 w-3" />
                              إلغاء / سحب الطلب
                            </Button>
                          )}
                          {req.status === "returned" && (
                            <Button
                              size="sm"
                              onClick={() => handleOpenResubmit(req)}
                              className="rounded-full text-[11px] font-bold h-7 px-3 bg-amber-600 hover:bg-amber-700 text-white gap-1"
                            >
                              <RotateCcw className="h-3 w-3" />
                              تعديل وإعادة التقديم
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-muted-foreground font-mono">
                        <div>
                          <span className="font-sans text-[11px]">الفترة: </span>
                          <span className="font-bold text-foreground">
                            {String(req.payload?.startDate || "—")} إلى {String(req.payload?.endDate || "—")}
                          </span>
                        </div>
                        <div>
                          <span className="font-sans text-[11px]">أيام العمل: </span>
                          <span className="font-bold text-foreground font-sans">
                            {String(req.payload?.totalDays ?? "—")} يوماً
                          </span>
                        </div>
                        <div>
                          <span className="font-sans text-[11px]">السبب: </span>
                          <span className="font-bold text-foreground font-sans truncate">
                            {String(req.payload?.reason || "—")}
                          </span>
                        </div>
                      </div>

                      {req.timeline && req.timeline.length > 0 && (
                        <div className="border-t border-border/40 pt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="font-bold text-foreground">آخر إجراء:</span>
                          <span>
                            {req.timeline[req.timeline.length - 1].actorName} ({req.timeline[req.timeline.length - 1].action})
                          </span>
                          {req.timeline[req.timeline.length - 1].note && (
                            <span className="italic text-amber-600">
                              «{req.timeline[req.timeline.length - 1].note}»
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>

        {/* Tab 2: Calendar & Team Schedule */}
        <TabsContent value="balances" className="space-y-4 pt-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Team Leaves Calendar List */}
            <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs lg:col-span-2 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-black text-foreground flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    {t.leaves.teamCalendar}
                  </h2>
                  <Badge variant="outline" className="text-[10px] rounded-full px-2.5 font-bold">
                    {calendarItems.length} {calendarItems.length === 1 ? "إجازة مسجلة" : "إجازات مسجلة"}
                  </Badge>
                </div>

                {/* Month Navigation Controls */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handlePrevCalendarMonth}
                    data-testid="calendar-prev-month-btn"
                    title="الشهر السابق"
                    aria-label="الشهر السابق"
                    className="h-8 w-8 rounded-xl p-0 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  <span
                    data-testid="calendar-current-label"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-muted/40 px-3 h-8 text-xs font-bold text-foreground min-w-[120px] justify-center"
                  >
                    <Calendar className="h-3.5 w-3.5 text-primary" />
                    <span>
                      {ARABIC_MONTH_NAMES[calendarMonth - 1] || calendarMonth} {calendarYear}
                    </span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleNextCalendarMonth}
                    data-testid="calendar-next-month-btn"
                    title="الشهر التالي"
                    aria-label="الشهر التالي"
                    className="h-8 w-8 rounded-xl p-0 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  {!isCurrentCalendarMonth && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={handleResetCalendarMonth}
                      data-testid="calendar-reset-month-btn"
                      className="h-8 rounded-xl px-3 text-[11px] font-bold cursor-pointer"
                    >
                      الشهر الحالي
                    </Button>
                  )}
                </div>
              </div>

              {isCalendarLoading ? (
                <div className="py-8 text-center text-xs text-muted-foreground animate-pulse">
                  جاري تحميل جدول إجازات الفريق...
                </div>
              ) : calendarItems.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border/60 rounded-2xl p-6 space-y-2">
                  <Calendar className="h-8 w-8 text-muted-foreground/40 mx-auto" />
                  <p className="font-bold text-foreground">لا توجد إجازات مجدولة لفريق العمل في هذه الفترة</p>
                  <p className="text-[11px] text-muted-foreground">
                    تظهر هنا الإجازات المعتمدة وقيد الاعتماد لأعضاء الفريق بصورة آنية
                  </p>
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  {calendarItems.map((item) => (
                    <div
                      key={item.requestId}
                      className="rounded-2xl border border-border/60 bg-muted/20 p-4 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-3.5">
                        <div
                          className="h-10 w-10 rounded-full border border-primary/20 flex items-center justify-center font-bold text-xs shadow-xs text-white"
                          style={{ backgroundColor: item.color || "#004BCE" }}
                        >
                          {item.employeeName?.slice(0, 2) || "مو"}
                        </div>
                        <div>
                          <span className="font-bold text-foreground block">{item.employeeName}</span>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {item.leaveTypeName} {item.departmentName ? `• ${item.departmentName}` : ""}
                          </p>
                        </div>
                      </div>
                      <Badge
                        className={`text-[10px] rounded-full px-3 py-1 font-bold ${
                          item.status === "approved"
                            ? "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                            : "bg-amber-500/10 text-amber-700 border-amber-200"
                        }`}
                        variant="outline"
                      >
                        {item.startDate} إلى {item.endDate} ({item.workingDays} {item.workingDays === 1 ? "يوم عمل" : "أيام عمل"})
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Leave Quick Rules */}
            <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
              <h2 className="text-sm font-black text-foreground flex items-center gap-2 border-b border-border/60 pb-3">
                <Info className="h-4 w-4 text-primary" />
                قواعد احتساب الإجازات
              </h2>
              <div className="space-y-3 text-xs text-muted-foreground font-medium leading-relaxed">
                <p>
                  • تخصم الإجازة من أيام العمل الفعلية فقط مع استبعاد عطلات نهاية الأسبوع والأعياد الرسمية للشركة.
                </p>
                <p>• يتم حجز الرصيد فور تقديم الطلب لمنع تكرار التقديم أو تجاوز الاستحقاق.</p>
                <p>
                  • عند اعتماد الطلب نهائياً، يتحول الرصيد المحجوز إلى مستخدم، وفي حال الرفض يُعاد فوراً إلى الرصيد المتاح.
                </p>
                <p>
                  • تخضع شرائح الاستحقاق والترحيل لسياسة الشركة ولائحة العمل المعتمدة لكل جهة اختصاص.
                </p>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* Tab 3: Company Balances (Managers only) */}
        {canManage && (
          <TabsContent value="company_balances" className="space-y-4 pt-4">
            <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
              <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 border-b border-border/60 pb-3">
                <div>
                  <h2 className="text-sm font-black text-foreground flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    أرصدة إجازات منسوبي المنشأة ({balanceYear})
                    <Badge variant="secondary" className="font-mono text-[10px] rounded-full">
                      {filteredCompanyBalances.length} سجل
                    </Badge>
                  </h2>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    استعراض تفصيلي لأرصدة الموظفين المستحقة، المستخدمة، والمحجوزة {company?.id ? `لشركة «${companyName}»` : "للمنشأة الحالية"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                  <div className="inline-flex items-center rounded-xl border border-border/80 bg-muted/40 p-0.5">
                    {[currentYear, currentYear + 1].map((yr) => (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => setBalanceYear(yr)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold cursor-pointer transition-all ${
                          balanceYear === yr
                            ? "bg-card text-primary shadow-2xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {yr}
                      </button>
                    ))}
                  </div>
                  <select
                    value={companyBalanceTypeFilter}
                    onChange={(e) => setCompanyBalanceTypeFilter(e.target.value)}
                    aria-label="تصفية حسب نوع الإجازة"
                    className="h-8 rounded-xl border border-border/80 bg-muted/40 px-2.5 text-xs font-medium text-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    <option value="all">كل الأنواع ({companyBalances.length})</option>
                    <option value="annual_only">الإجازات السنوية فقط</option>
                    {leaveTypes.map((lt) => (
                      <option key={lt.id} value={lt.id}>
                        {lt.nameAr}
                      </option>
                    ))}
                  </select>
                  <div className="relative flex-1 sm:w-56">
                    <Search className="absolute right-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <input
                      type="text"
                      placeholder="ابحث بالاسم أو الرقم الوظيفي..."
                      value={companyBalanceSearch}
                      onChange={(e) => setCompanyBalanceSearch(e.target.value)}
                      className="w-full h-8 rounded-xl border border-border/80 bg-muted/40 pr-8 pl-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setIsBulkInitModalOpen(true)}
                    className="h-8 rounded-xl text-[11px] font-bold gap-1 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    توليد الأرصدة
                  </Button>
                </div>
              </div>

              {balancesError ? (
                <div role="alert" className="py-8 text-center">
                  تعذر تحميل أرصدة الإجازات
                  <Button type="button" variant="outline" onClick={() => void retryBalances()}>إعادة المحاولة</Button>
                </div>
              ) : loadingBalances ? (
                <p role="status" className="py-8 text-center">جارٍ تحميل أرصدة الإجازات…</p>
              ) : filteredCompanyBalances.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border/60 rounded-2xl p-6">
                  {companyBalanceSearch.trim() ? (
                    <div className="flex flex-col items-center gap-3">
                      لا توجد سجلات أرصدة مطابقة للبحث
                      <Button type="button" variant="outline" onClick={() => setCompanyBalanceSearch("")}>مسح البحث</Button>
                    </div>
                  ) : (
                    <span>لا توجد أرصدة إجازات متاحة ضمن نطاق العرض لعام {currentYear}</span>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-right">
                    <thead>
                      <tr className="border-b border-border/60 text-muted-foreground font-bold">
                        <th className="py-2.5 px-3">الموظف</th>
                        <th className="py-2.5 px-3">الإدارة</th>
                        <th className="py-2.5 px-3">نوع الإجازة</th>
                        <th className="py-2.5 px-3 font-mono">المستحق</th>
                        <th className="py-2.5 px-3 font-mono">المستخدم</th>
                        <th className="py-2.5 px-3 font-mono">المحجوز</th>
                        <th className="py-2.5 px-3 font-mono">المرحّل</th>
                        <th className="py-2.5 px-3 font-mono">المتاح</th>
                        <th className="py-2.5 px-3 text-center">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40 font-mono">
                      {paginatedCompanyBalances.map((bal, idx) => {
                        const emp = bal.employeeId ? empMap.get(bal.employeeId) : undefined;
                        const empName = emp ? `${emp.firstNameAr} ${emp.lastNameAr}` : (bal.employeeId ? bal.employeeId.slice(0, 8) : "موظف");
                        const empNo = emp?.employeeNo || "";
                        const deptName = emp?.departmentName || "—";
                        return (
                          <tr key={`${bal.employeeId || "emp"}-${bal.leaveTypeId}-${idx}`} className="hover:bg-muted/30">
                            <td className="py-3 px-3 font-sans font-bold text-foreground">
                              {empName}
                              {empNo ? ` (${empNo})` : ""}
                            </td>
                            <td className="py-3 px-3 font-sans text-muted-foreground">
                              {deptName}
                            </td>
                            <td className="py-3 px-3 font-sans">
                              <span className="font-semibold" style={{ color: bal.color || undefined }}>
                                {bal.leaveTypeNameAr || bal.leaveTypeNameEn}
                              </span>
                            </td>
                            <td className="py-3 px-3 font-bold text-foreground">{bal.annualEntitlement}</td>
                            <td className="py-3 px-3 text-muted-foreground">{bal.usedDays}</td>
                            <td className="py-3 px-3 text-amber-600 font-bold">{bal.reservedDays}</td>
                            <td className="py-3 px-3 text-muted-foreground">{bal.carriedOverDays}</td>
                            <td className="py-3 px-3 font-black text-emerald-600 font-mono">{bal.availableBalance}</td>
                            <td className="py-3 px-3 text-center">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setAdjustEmpId(bal.employeeId || "");
                                  setSelectedTypeId(bal.leaveTypeId);
                                  setIsAdjustBalanceOpen(true);
                                }}
                                className="rounded-full text-[11px] font-bold h-7 px-2.5 hover:bg-secondary font-sans"
                              >
                                تعديل رصيد
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {totalCompanyBalancePages > 1 && (
                    <div className="flex items-center justify-between pt-3 mt-3 border-t border-border/60 text-xs">
                      <span className="text-muted-foreground font-mono">
                        صفحة {safeCompanyBalancePage} من {totalCompanyBalancePages} ({filteredCompanyBalances.length} سجل)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={safeCompanyBalancePage <= 1}
                          onClick={() => setCompanyBalancePage((p) => Math.max(1, p - 1))}
                          className="h-8 rounded-xl px-3 text-xs font-bold gap-1 cursor-pointer"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                          السابق
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={safeCompanyBalancePage >= totalCompanyBalancePages}
                          onClick={() =>
                            setCompanyBalancePage((p) => Math.min(totalCompanyBalancePages, p + 1))
                          }
                          className="h-8 rounded-xl px-3 text-xs font-bold gap-1 cursor-pointer"
                        >
                          التالي
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </TabsContent>
        )}

        {/* Tab 4: Leave Types List */}
        <TabsContent value="types" className="space-y-4 pt-4">
          {canAccessSetup(currentRole) && (
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Info className="h-5 w-5 text-primary shrink-0" />
                <div className="text-xs">
                  <span className="font-bold text-foreground">لائحة الإجازات الموحدة (تهيئة اللوائح)</span>
                  <p className="text-muted-foreground mt-0.5">
                    تُدار كافة أنواع وسياسات الإجازات، الاستحقاقات السنوية، الترحيل المركزي، والضوابط النظامية من مكان واحد داخل «لائحة الإجازات» في تهيئة اللوائح.
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                onClick={() =>
                  navigate({
                    to: "/regulations-setup" as never,
                    search: { screen: "leaves_setup" } as never,
                  })
                }
                className="rounded-full text-xs font-bold gap-1.5 shrink-0 bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <Settings className="h-3.5 w-3.5" />
                الانتقال إلى لائحة الإجازات
              </Button>
            </div>
          )}
            {canManage && duplicateCount > 0 && (
              <div
                data-testid="leaves-duplicate-types-banner"
                className="rounded-2xl border border-amber-400/50 bg-amber-500/10 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 text-xs">
                  <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                  <div>
                    <span className="font-bold text-foreground">
                      يوجد {duplicateCount} من أنواع الإجازات المكررة في بيانات المنشأة
                    </span>
                    <p className="text-muted-foreground mt-0.5">
                      يمكنك تنظيف التكرارات بنقرة واحدة مع الإبقاء على التعريف الأقدم وحفظ الأرصدة التاريخية.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  data-testid="leaves-deduplicate-types-btn"
                  disabled={isDeduplicatingTypes}
                  onClick={() => void handleDeduplicateTypes()}
                  className="rounded-full text-xs font-bold gap-1.5 shrink-0 bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
                >
                  {isDeduplicatingTypes ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  {isDeduplicatingTypes ? "جاري التنظيف..." : `تنظيف التكرارات (${duplicateCount})`}
                </Button>
              </div>
            )}
          {leaveTypes.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border/80 bg-card p-12 text-center">
              <div className="flex flex-col items-center justify-center gap-3">
                <div className="h-14 w-14 rounded-2xl bg-muted/60 flex items-center justify-center text-muted-foreground">
                  <CalendarDays className="h-7 w-7" />
                </div>
                <p className="font-bold text-foreground text-sm">
                  لم يتم تعريف أنواع أو سياسات إجازات بعد لدى «{companyName}»
                </p>
                <p className="text-xs text-muted-foreground max-w-md">
                  يلزم تعريف أنواع الإجازات (اعتيادية، مرضية، دراسية، إلخ) وتحديد رصيد كل نوع لحساب المستحقات للموظفين.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                  {canManage && (
                    <Button
                      size="sm"
                      onClick={openCreateLeaveTypeModal}
                      className="rounded-full text-xs font-bold gap-2 cursor-pointer shadow-xs"
                    >
                      <Plus className="h-4 w-4" />
                      إضافة نوع إجازة جديد
                    </Button>
                  )}
                  {canAccessSetup(currentRole) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        navigate({
                          to: "/regulations-setup" as never,
                          search: { screen: "leaves_setup" } as never,
                        })
                      }
                      className="rounded-full text-xs font-bold gap-2 cursor-pointer border-amber-300 text-amber-700 bg-amber-500/10 hover:bg-amber-500/20"
                    >
                      الانتقال إلى لائحة الإجازات
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {leaveTypes.map((type) => (
                <div
                  key={type.id}
                  className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-3 hover:border-primary/40 transition-all flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: type.color || "#004BCE" }}
                        />
                        <h3 className="font-black text-xs text-foreground truncate">{type.nameAr}</h3>
                      </div>
                      <Badge
                        variant="outline"
                        className={`text-[10px] rounded-full px-2.5 font-bold shrink-0 ${
                          type.isPaid
                            ? "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {type.isPaid ? "مدفوعة الأجر" : "بدون أجر"}
                      </Badge>
                    </div>
                    <div className="border-t border-border/60 pt-2.5 flex justify-between text-xs text-muted-foreground">
                      <span>الحد الأقصى السنوي:</span>
                      <span className="font-bold text-foreground font-mono">{type.maxDaysPerYear} يوماً</span>
                    </div>
                  </div>
                  {canManage && (
                    <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-border/50">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid="leaves-edit-type-btn"
                        onClick={() => openEditLeaveTypeModal(type)}
                        className="rounded-full text-[11px] font-bold h-8 px-3 gap-1.5 border-border/80 hover:border-primary/50 hover:bg-primary/5 hover:text-primary cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        تعديل
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid="leaves-archive-type-btn"
                        onClick={() => setArchivingLeaveType(type)}
                        className="rounded-full text-[11px] font-bold h-8 px-3 gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        حذف
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Tab 3: Statutory & Company Leave Policies */}
        <TabsContent value="law" className="space-y-4 pt-4">
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <h2 className="text-sm font-black text-foreground flex items-center gap-2 border-b border-border/60 pb-3">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              لائحة وسياسات الإجازات المعتمدة
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="rounded-2xl border border-border/60 bg-muted/20 p-4 space-y-1.5">
                <span className="font-black text-foreground block">
                  1. الإجازة السنوية (المادة 109)
                </span>
                <p className="text-muted-foreground leading-relaxed">
                  21 يوماً مدفوعة الأجر تزداد إلى 30 يوماً متى أمضى العامل في خدمة صاحب العمل 5
                  سنوات متصلة.
                </p>
              </div>

              <div className="rounded-2xl border border-border/60 bg-muted/20 p-4 space-y-1.5">
                <span className="font-black text-foreground block">
                  2. الإجازة المرضية (المادة 117)
                </span>
                <p className="text-muted-foreground leading-relaxed">
                  أول 30 يوماً بأجر كامل، الـ 60 يوماً التالية بثلاثة أرباع الأجر، والـ 30 يوماً
                  التي تليها بدون أجر خلال السنة الواحدة.
                </p>
              </div>

              <div className="rounded-2xl border border-border/60 bg-muted/20 p-4 space-y-1.5">
                <span className="font-black text-foreground block">
                  3. إجازات المناسبات الاجتماعية (المادة 113)
                </span>
                <p className="text-muted-foreground leading-relaxed">
                  5 أيام بأجر كامل عند زواج العامل أو وفاة الزوج أو أحد الأصول والفروع، و3 أيام عند
                  ولادة مولود جديد (أبوة).
                </p>
              </div>

              <div className="rounded-2xl border border-border/60 bg-muted/20 p-4 space-y-1.5">
                <span className="font-black text-foreground block">
                  4. إجازة الحج والامتحانات (المادة 114 و 115)
                </span>
                <p className="text-muted-foreground leading-relaxed">
                  إجازة حج من 10 إلى 15 يوماً بأجر كامل لمرة واحدة طوال مدة الخدمة (بشرط إمضاء
                  عامين)، وإجازة مدفوعة لأداء الامتحانات.
                </p>
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Apply Leave Modal */}
      <Dialog open={isApplyModalOpen} onOpenChange={setIsApplyModalOpen}>
        <DialogContent dir="rtl" className="max-w-xl rounded-3xl p-6">
          <DialogHeader className="text-right sm:text-right ps-7 space-y-1.5 border-b border-border/60 pb-4">
            <DialogTitle className="text-base font-black flex items-center gap-2.5 text-foreground">
              <span className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <CalendarDays className="h-5 w-5" />
              </span>
              {t.leaves.applyLeave}
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              سيتم فحص رصيدك المتاح وحجزه وإرسال الطلب تلقائياً عبر سلسلة الموافقات المعتمدة
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-1">
            {/* Leave Type & Available Balance */}
            <div className="rounded-2xl border border-border/60 bg-muted/15 p-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">نوع الإجازة *</label>
                  <select
                    value={selectedTypeId}
                    onChange={(e) => setSelectedTypeId(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
                  >
                    {leaveTypes.map((lt) => (
                      <option key={lt.id} value={lt.id}>
                        {lt.nameAr}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedBalance ? (
                  <div className="h-10 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 flex items-center justify-between text-xs font-semibold">
                    <span className="text-muted-foreground">رصيدك المتاح حالياً:</span>
                    <span className="text-emerald-600 font-black font-mono text-sm">
                      {selectedBalance.availableBalance} يوم
                    </span>
                  </div>
                ) : (
                  <div className="h-10 rounded-xl border border-border/60 bg-card/60 px-3.5 flex items-center justify-between text-xs text-muted-foreground">
                    <span>الرصيد المتاح:</span>
                    <span className="font-semibold">—</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">من تاريخ *</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">إلى تاريخ *</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <label
                  htmlFor="halfDayCheck"
                  className="inline-flex items-center gap-2.5 text-xs font-bold text-foreground cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    id="halfDayCheck"
                    checked={isHalfDay}
                    onChange={(e) => setIsHalfDay(e.target.checked)}
                    className="rounded border-border text-primary h-4 w-4 accent-primary cursor-pointer"
                  />
                  إجازة نصف يوم (0.5 يوم عمل)
                </label>

                {isHalfDay && (
                  <div className="space-y-2 ps-4 border-s-2 border-primary/40">
                    <span className="font-bold text-muted-foreground block">الفترة الزمنية لنصف اليوم</span>
                    <div className="grid grid-cols-2 gap-2">
                      <label
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none ${
                          halfDayPeriod === "first_half"
                            ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                            : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                        }`}
                      >
                        <input
                          type="radio"
                          name="halfDayPeriod"
                          value="first_half"
                          checked={halfDayPeriod === "first_half"}
                          onChange={() => setHalfDayPeriod("first_half")}
                          className="sr-only"
                        />
                        <span
                          className={`h-2 w-2 rounded-full ${
                            halfDayPeriod === "first_half" ? "bg-primary" : "bg-border"
                          }`}
                        />
                        النصف الأول (صباحي)
                      </label>
                      <label
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none ${
                          halfDayPeriod === "second_half"
                            ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                            : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                        }`}
                      >
                        <input
                          type="radio"
                          name="halfDayPeriod"
                          value="second_half"
                          checked={halfDayPeriod === "second_half"}
                          onChange={() => setHalfDayPeriod("second_half")}
                          className="sr-only"
                        />
                        <span
                          className={`h-2 w-2 rounded-full ${
                            halfDayPeriod === "second_half" ? "bg-primary" : "bg-border"
                          }`}
                        />
                        النصف الثاني (مسائي)
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Computed Working Days Preview */}
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 space-y-1.5">
              <div className="flex justify-between items-center text-xs gap-2">
                <span className="font-bold text-foreground">أيام العمل الفعلية المستحقة للخصم:</span>
                {isCalculatingDays ? (
                  <span className="text-muted-foreground animate-pulse font-semibold">جاري الحساب...</span>
                ) : calculatedWorkingDays !== null ? (
                  <span className="font-black text-primary font-mono text-sm font-tabular-nums">
                    {calculatedWorkingDays} {calculatedWorkingDays === 1 ? "يوم" : "أيام"}
                  </span>
                ) : (
                  <span className="text-muted-foreground font-medium">حدد التواريخ لاحتساب الأيام</span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                يتم احتساب أيام العمل تلقائياً مع استبعاد العطلات الرسمية وأيام الراحة الأسبوعية.
              </p>
            </div>

            {/* Attachment upload when required */}
            {selectedLeaveType?.requiresAttachment && (
              <div className="space-y-2 rounded-2xl border border-border/60 bg-muted/15 p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-foreground flex items-center gap-1.5">
                    <Paperclip className="h-4 w-4 text-primary" />
                    المرفق / التقرير المطلوب *
                  </label>
                  {isUploadingAttachment && (
                    <span className="text-[11px] text-muted-foreground animate-pulse">جاري الرفع والتجهيز...</span>
                  )}
                </div>
                <input
                  type="file"
                  onChange={handleFileChange}
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  className="w-full text-xs file:me-3 file:py-1.5 file:px-3.5 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-primary file:text-primary-foreground hover:file:bg-primary/90 cursor-pointer"
                />
                {stagedFileName && (
                  <p className="text-[11px] text-emerald-600 font-bold">
                    ✓ تم تجهيز الملف: {stagedFileName}
                  </p>
                )}
                <p className="text-[11px] text-muted-foreground">
                  يتطلب هذا النوع إرفاق تقرير طبي أو إثبات رسمي معتمد.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="font-bold text-foreground block">سبب الإجازة *</label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="اكتب سبب طلب الإجازة وأي تفاصيل مهمة للمعتمد..."
                className="w-full rounded-2xl border border-border/80 bg-muted/25 p-3.5 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 leading-relaxed"
              />
            </div>
          </div>

          <DialogFooter className="mt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:space-x-0 border-t border-border/60 pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsApplyModalOpen(false)}
              className="rounded-full text-xs font-bold px-5 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              onClick={handleApply}
              disabled={isSaving || isCalculatingDays || calculatedWorkingDays === null || calculatedWorkingDays <= 0}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-9"
            >
              تأكيد وحجز الرصيد
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Leave Type Modal */}
      <Dialog
        open={isAddTypeModalOpen}
        onOpenChange={(open) => {
          setIsAddTypeModalOpen(open);
          if (!open) {
            setEditingLeaveType(null);
            resetLeaveTypeForm();
          }
        }}
      >
        <DialogContent dir="rtl" className="max-w-2xl rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader className="text-right sm:text-right ps-7 space-y-1.5 border-b border-border/60 pb-4">
            <DialogTitle className="text-base font-black flex items-center gap-2.5 text-foreground">
              <span className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                {editingLeaveType ? <Pencil className="h-5 w-5" /> : <Settings className="h-5 w-5" />}
              </span>
              {editingLeaveType ? "تعديل نوع وسياسة الإجازة" : "إضافة نوع إجازة وسياسة جديدة"}
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              {editingLeaveType
                ? "عدّل بيانات وسياسة نوع الإجازة الحالية بوضوح قبل حفظ التعديلات"
                : "تحديد الاستحقاق السنوي وسياسة الترحيل وضوابط الاحتساب بوضوح قبل الحفظ"}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-1">
            {/* Quick Labor Law Presets Bar */}
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-black text-foreground flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-primary" />
                  قوالب جاهزة وفق نظام العمل (تعبئة سريعة للمراجعة)
                </span>
                <span className="text-[11px] text-muted-foreground font-medium">
                  اختر قالباً لتعبئة الحقول ومراجعتها قبل الحفظ
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {LEAVE_TYPE_PRESETS.map((preset) => {
                  const isActive = selectedPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyLeaveTypePreset(preset)}
                      className={`rounded-full border px-3 py-1.5 text-[11px] transition-all cursor-pointer ${
                        isActive
                          ? "border-primary bg-primary text-primary-foreground font-bold shadow-xs"
                          : "border-border/70 bg-card text-foreground hover:border-primary/50 hover:bg-primary/10 hover:text-primary font-semibold"
                      }`}
                    >
                      {preset.chipLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Section 1: Basic Info & Entitlement */}
            <div className="rounded-2xl border border-border/60 bg-muted/15 p-4 space-y-3.5">
              <div className="flex items-center gap-2">
                <span className="h-5 w-5 rounded-full bg-primary/15 text-primary text-[11px] font-black flex items-center justify-center">
                  1
                </span>
                <h3 className="text-xs font-black text-foreground">البيانات الأساسية والاستحقاق</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="font-bold text-foreground block">اسم نوع الإجازة *</label>
                  <input
                    type="text"
                    value={newTypeName}
                    onChange={(e) => {
                      setNewTypeName(e.target.value);
                      setSelectedPresetId(null);
                    }}
                    placeholder="مثال: إجازة أداء الامتحانات الدراسية"
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">الاستحقاق السنوي (أيام) *</label>
                  <input
                    type="number"
                    min={0}
                    value={newTypeDays}
                    placeholder="مثال: 21"
                    onChange={(e) => {
                      setNewTypeDays(e.target.value === "" ? "" : Number(e.target.value));
                      setSelectedPresetId(null);
                    }}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">طريقة الاستحقاق *</label>
                  <select
                    value={newTypeAccrualMethod}
                    onChange={(e) => {
                      setNewTypeAccrualMethod(
                        e.target.value as "yearly_frontloaded" | "monthly_accrual" | "contract_anniversary" | "",
                      );
                      setSelectedPresetId(null);
                    }}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
                  >
                    <option value="">-- اختر طريقة الاستحقاق --</option>
                    <option value="yearly_frontloaded">سنوي مقدماً (بداية السنة)</option>
                    <option value="monthly_accrual">استحقاق شهري دوري</option>
                    <option value="contract_anniversary">تاريخ ذكرى العقد</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Section 2: Carryover & Balance Expiry */}
            <div className="rounded-2xl border border-border/60 bg-muted/15 p-4 space-y-3.5">
              <div className="flex items-center gap-2">
                <span className="h-5 w-5 rounded-full bg-primary/15 text-primary text-[11px] font-black flex items-center justify-center">
                  2
                </span>
                <h3 className="text-xs font-black text-foreground">سياسة الترحيل وصلاحية الرصيد</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">الحد الأقصى لترحيل الأيام سنوياً *</label>
                  <input
                    type="number"
                    min={0}
                    value={newTypeCarryoverLimit}
                    placeholder="مثال: 5 (أو 0 لعدم الترحيل)"
                    onChange={(e) => {
                      setNewTypeCarryoverLimit(e.target.value === "" ? "" : Number(e.target.value));
                      setSelectedPresetId(null);
                    }}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">مدة صلاحية الرصيد المرحل (بالأشهر) *</label>
                  <input
                    type="number"
                    min={0}
                    value={newTypeCarryoverExpiryMonths}
                    placeholder="مثال: 3 (أو 0 لعدم إنهاء الصلاحية)"
                    onChange={(e) => {
                      setNewTypeCarryoverExpiryMonths(e.target.value === "" ? "" : Number(e.target.value));
                      setSelectedPresetId(null);
                    }}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Calculation Rules & Controls */}
            <div className="rounded-2xl border border-border/60 bg-muted/15 p-4 space-y-3.5">
              <div className="flex items-center gap-2">
                <span className="h-5 w-5 rounded-full bg-primary/15 text-primary text-[11px] font-black flex items-center justify-center">
                  3
                </span>
                <h3 className="text-xs font-black text-foreground">قواعد وضوابط الاحتساب</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2 sm:col-span-2">
                  <label className="font-bold text-foreground block">طريقة احتساب الخصم *</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none text-center ${
                        newTypeDeductWorkingDaysOnly === true
                          ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                          : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                      }`}
                    >
                      <input
                        type="radio"
                        name="newTypeDeductWorkingDaysOnly"
                        checked={newTypeDeductWorkingDaysOnly === true}
                        onChange={() => {
                          setNewTypeDeductWorkingDaysOnly(true);
                          setSelectedPresetId(null);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          newTypeDeductWorkingDaysOnly === true ? "bg-primary" : "bg-border"
                        }`}
                      />
                      أيام العمل الفعلية فقط (نعم)
                    </label>
                    <label
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none text-center ${
                        newTypeDeductWorkingDaysOnly === false
                          ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                          : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                      }`}
                    >
                      <input
                        type="radio"
                        name="newTypeDeductWorkingDaysOnly"
                        checked={newTypeDeductWorkingDaysOnly === false}
                        onChange={() => {
                          setNewTypeDeductWorkingDaysOnly(false);
                          setSelectedPresetId(null);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          newTypeDeductWorkingDaysOnly === false ? "bg-primary" : "bg-border"
                        }`}
                      />
                      الأيام التقويمية كاملة (لا)
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="font-bold text-foreground block">حالة الأجر *</label>
                  <div className="grid grid-cols-2 gap-2">
                    <label
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none text-center ${
                        newTypePaid === true
                          ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                          : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                      }`}
                    >
                      <input
                        type="radio"
                        name="newTypePaid"
                        checked={newTypePaid === true}
                        onChange={() => {
                          setNewTypePaid(true);
                          setSelectedPresetId(null);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          newTypePaid === true ? "bg-primary" : "bg-border"
                        }`}
                      />
                      مدفوعة الأجر
                    </label>
                    <label
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none text-center ${
                        newTypePaid === false
                          ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                          : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                      }`}
                    >
                      <input
                        type="radio"
                        name="newTypePaid"
                        checked={newTypePaid === false}
                        onChange={() => {
                          setNewTypePaid(false);
                          setSelectedPresetId(null);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          newTypePaid === false ? "bg-primary" : "bg-border"
                        }`}
                      />
                      بدون أجر
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="font-bold text-foreground block">إمكانية تقديم نصف يوم *</label>
                  <div className="grid grid-cols-2 gap-2">
                    <label
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none text-center ${
                        newTypeAllowHalfDay === true
                          ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                          : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                      }`}
                    >
                      <input
                        type="radio"
                        name="newTypeHalfDay"
                        checked={newTypeAllowHalfDay === true}
                        onChange={() => {
                          setNewTypeAllowHalfDay(true);
                          setSelectedPresetId(null);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          newTypeAllowHalfDay === true ? "bg-primary" : "bg-border"
                        }`}
                      />
                      مسموح
                    </label>
                    <label
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none text-center ${
                        newTypeAllowHalfDay === false
                          ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                          : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                      }`}
                    >
                      <input
                        type="radio"
                        name="newTypeHalfDay"
                        checked={newTypeAllowHalfDay === false}
                        onChange={() => {
                          setNewTypeAllowHalfDay(false);
                          setSelectedPresetId(null);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          newTypeAllowHalfDay === false ? "bg-primary" : "bg-border"
                        }`}
                      />
                      غير مسموح
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="font-bold text-foreground block">إمكانية الرصيد السالب (سلفة إجازات) *</label>
                  <div className="grid grid-cols-2 gap-2">
                    <label
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none text-center ${
                        newTypeAllowNegative === true
                          ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                          : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                      }`}
                    >
                      <input
                        type="radio"
                        name="newTypeNegative"
                        checked={newTypeAllowNegative === true}
                        onChange={() => {
                          setNewTypeAllowNegative(true);
                          setSelectedPresetId(null);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          newTypeAllowNegative === true ? "bg-primary" : "bg-border"
                        }`}
                      />
                      مسموح
                    </label>
                    <label
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none text-center ${
                        newTypeAllowNegative === false
                          ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                          : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                      }`}
                    >
                      <input
                        type="radio"
                        name="newTypeNegative"
                        checked={newTypeAllowNegative === false}
                        onChange={() => {
                          setNewTypeAllowNegative(false);
                          setSelectedPresetId(null);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          newTypeAllowNegative === false ? "bg-primary" : "bg-border"
                        }`}
                      />
                      غير مسموح
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="font-bold text-foreground block">إلزامية إرفاق مستند أو تقرير رسمي *</label>
                  <div className="grid grid-cols-2 gap-2">
                    <label
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none text-center ${
                        newTypeRequiresAttachment === true
                          ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                          : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                      }`}
                    >
                      <input
                        type="radio"
                        name="newTypeAttachment"
                        checked={newTypeRequiresAttachment === true}
                        onChange={() => {
                          setNewTypeRequiresAttachment(true);
                          setSelectedPresetId(null);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          newTypeRequiresAttachment === true ? "bg-primary" : "bg-border"
                        }`}
                      />
                      إلزامي
                    </label>
                    <label
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none text-center ${
                        newTypeRequiresAttachment === false
                          ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                          : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                      }`}
                    >
                      <input
                        type="radio"
                        name="newTypeAttachment"
                        checked={newTypeRequiresAttachment === false}
                        onChange={() => {
                          setNewTypeRequiresAttachment(false);
                          setSelectedPresetId(null);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          newTypeRequiresAttachment === false ? "bg-primary" : "bg-border"
                        }`}
                      />
                      اختياري / غير إلزامي
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="mt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:space-x-0 border-t border-border/60 pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setIsAddTypeModalOpen(false);
                setEditingLeaveType(null);
                resetLeaveTypeForm();
              }}
              className="rounded-full text-xs font-bold px-5 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              onClick={handleCreateLeaveType}
              disabled={isCreatingType}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-9"
            >
              {isCreatingType
                ? "جاري الحفظ..."
                : editingLeaveType
                ? "حفظ التعديلات"
                : "حفظ نوع الإجازة"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Archive / Delete Leave Type Confirmation Dialog */}
      <AlertDialog
        open={Boolean(archivingLeaveType)}
        onOpenChange={(open) => {
          if (!open && !isArchivingType) {
            setArchivingLeaveType(null);
          }
        }}
      >
        <AlertDialogContent dir="rtl" className="rounded-3xl">
          <AlertDialogHeader className="text-right space-y-2">
            <AlertDialogTitle className="text-base font-black text-foreground flex items-center gap-2">
              <span className="h-9 w-9 rounded-2xl bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
                <Trash2 className="h-5 w-5" />
              </span>
              <span>حذف وأرشفة نوع الإجازة «{archivingLeaveType?.nameAr}»؟</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              سيتم إزالة نوع الإجازة من قائمة التقديم والتهيئة النشطة، مع الحفاظ الكامل على الأرصدة التاريخية وسجل الطلبات المعتمدة السابقة.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <AlertDialogCancel
              disabled={isArchivingType}
              className="rounded-full text-xs font-bold h-9 px-5 cursor-pointer"
            >
              إلغاء
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isArchivingType}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmArchiveLeaveType();
              }}
              className="rounded-full text-xs font-bold h-9 px-5 bg-destructive text-destructive-foreground hover:bg-destructive/90 gap-2 cursor-pointer"
            >
              {isArchivingType && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isArchivingType ? "جاري الحذف..." : "تأكيد الحذف والأرشفة"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Adjust Balance Modal */}
      <Dialog open={isAdjustBalanceOpen} onOpenChange={setIsAdjustBalanceOpen}>
        <DialogContent dir="rtl" className="max-w-xl rounded-3xl p-6">
          <DialogHeader className="text-right sm:text-right ps-7 space-y-1.5 border-b border-border/60 pb-4">
            <DialogTitle className="text-base font-black flex items-center gap-2.5 text-foreground">
              <span className="h-9 w-9 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                <Sliders className="h-5 w-5" />
              </span>
              تعديل رصيد إجازة استثنائي
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              إضافة أو خصم أيام رصيد مع توثيق الأسباب في سجل التدقيق المالي والإداري
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-1">
            <div className="rounded-2xl border border-border/60 bg-muted/15 p-4 space-y-3">
              <label className="font-bold text-foreground block">الموظف المعني *</label>
              <div className="relative">
                <Search className="absolute start-3 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
                <input
                  type="text"
                  placeholder="ابحث بالاسم أو الرقم الوظيفي..."
                  value={adjustEmpSearch}
                  onChange={(e) => setAdjustEmpSearch(e.target.value)}
                  className="w-full h-9 rounded-xl border border-border/80 bg-card ps-9 pe-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <select
                value={adjustEmpId}
                onChange={(e) => setAdjustEmpId(e.target.value)}
                className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
              >
                <option value="">-- اختر الموظف --</option>
                {filteredAdjustEmployees.map((emp: EmployeeDirectoryItem) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstNameAr} {emp.lastNameAr} {emp.employeeNo ? `(${emp.employeeNo})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-2xl border border-border/60 bg-muted/15 p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">نوع الإجازة *</label>
                  <select
                    value={selectedTypeId}
                    onChange={(e) => setSelectedTypeId(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
                  >
                    {leaveTypes.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.nameAr}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">عدد الأيام للتعديل (+ إضافة / - خصم) *</label>
                  <input
                    type="number"
                    value={adjustDays}
                    onChange={(e) => setAdjustDays(Number(e.target.value))}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground block">سبب التعديل الاستثنائي *</label>
              <textarea
                rows={3}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="مثال: رصيد تعويضي عن ساعات عمل في عطلة رسمية..."
                className="w-full rounded-2xl border border-border/80 bg-muted/25 p-3.5 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 leading-relaxed"
              />
            </div>
          </div>

          <DialogFooter className="mt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:space-x-0 border-t border-border/60 pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsAdjustBalanceOpen(false)}
              className="rounded-full text-xs font-bold px-5 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              onClick={handleAdjustBalance}
              disabled={isAdjustingBalance}
              className="rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 h-9"
            >
              {isAdjustingBalance ? "جاري التوثيق..." : "تأكيد وتوثيق تعديل الرصيد"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Resubmit Leave Modal */}
      <Dialog open={Boolean(resubmitTargetRequest)} onOpenChange={(open) => !open && setResubmitTargetRequest(null)}>
        <DialogContent dir="rtl" className="max-w-xl rounded-3xl p-6">
          <DialogHeader className="text-right sm:text-right ps-7 space-y-1.5 border-b border-border/60 pb-4">
            <DialogTitle className="text-base font-black flex items-center gap-2.5 text-foreground">
              <span className="h-9 w-9 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0">
                <RotateCcw className="h-5 w-5" />
              </span>
              تعديل وإعادة تقديم طلب الإجازة
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              الطلب رقم: <span className="font-mono font-bold text-foreground">{resubmitTargetRequest?.referenceNo}</span> — يرجى تصحيح التواريخ أو الأسباب وإعادة الإرسال للمعتمد
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-1">
            <div className="rounded-2xl border border-border/60 bg-muted/15 p-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">من تاريخ *</label>
                  <input
                    type="date"
                    value={resubmitStartDate}
                    onChange={(e) => setResubmitStartDate(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-bold text-foreground block">إلى تاريخ *</label>
                  <input
                    type="date"
                    value={resubmitEndDate}
                    onChange={(e) => setResubmitEndDate(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <label
                  htmlFor="resubmitHalfDayCheck"
                  className="inline-flex items-center gap-2.5 text-xs font-bold text-foreground cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    id="resubmitHalfDayCheck"
                    checked={resubmitIsHalfDay}
                    onChange={(e) => setResubmitIsHalfDay(e.target.checked)}
                    className="rounded border-border text-primary h-4 w-4 accent-primary cursor-pointer"
                  />
                  إجازة نصف يوم (0.5 يوم عمل)
                </label>

                {resubmitIsHalfDay && (
                  <div className="space-y-2 ps-4 border-s-2 border-primary/40">
                    <span className="font-bold text-muted-foreground block">الفترة الزمنية لنصف اليوم</span>
                    <div className="grid grid-cols-2 gap-2">
                      <label
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none ${
                          resubmitHalfDayPeriod === "first_half"
                            ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                            : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                        }`}
                      >
                        <input
                          type="radio"
                          name="resubmitHalfDayPeriod"
                          value="first_half"
                          checked={resubmitHalfDayPeriod === "first_half"}
                          onChange={() => setResubmitHalfDayPeriod("first_half")}
                          className="sr-only"
                        />
                        <span
                          className={`h-2 w-2 rounded-full ${
                            resubmitHalfDayPeriod === "first_half" ? "bg-primary" : "bg-border"
                          }`}
                        />
                        النصف الأول (صباحي)
                      </label>
                      <label
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition-all cursor-pointer select-none ${
                          resubmitHalfDayPeriod === "second_half"
                            ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                            : "border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted/40 font-medium"
                        }`}
                      >
                        <input
                          type="radio"
                          name="resubmitHalfDayPeriod"
                          value="second_half"
                          checked={resubmitHalfDayPeriod === "second_half"}
                          onChange={() => setResubmitHalfDayPeriod("second_half")}
                          className="sr-only"
                        />
                        <span
                          className={`h-2 w-2 rounded-full ${
                            resubmitHalfDayPeriod === "second_half" ? "bg-primary" : "bg-border"
                          }`}
                        />
                        النصف الثاني (مسائي)
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Computed Working Days Preview */}
            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 space-y-1">
              <div className="flex justify-between items-center text-xs gap-2">
                <span className="font-bold text-foreground">أيام العمل الفعلية بعد التعديل:</span>
                {isResubmittingDays ? (
                  <span className="text-muted-foreground animate-pulse font-semibold">جاري الحساب...</span>
                ) : resubmitWorkingDays !== null ? (
                  <span className="font-black text-primary font-mono text-sm font-tabular-nums">
                    {resubmitWorkingDays} {resubmitWorkingDays === 1 ? "يوم" : "أيام"}
                  </span>
                ) : (
                  <span className="text-muted-foreground font-medium">حدد التواريخ لاحتساب الأيام</span>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground block">السبب وتوضيح التعديلات *</label>
              <textarea
                rows={3}
                value={resubmitReason}
                onChange={(e) => setResubmitReason(e.target.value)}
                placeholder="وضح التعديلات المطلوبة لإعادة المراجعة..."
                className="w-full rounded-2xl border border-border/80 bg-muted/25 p-3.5 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 leading-relaxed"
              />
            </div>
          </div>

          <DialogFooter className="mt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 sm:space-x-0 border-t border-border/60 pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setResubmitTargetRequest(null)}
              className="rounded-full text-xs font-bold px-5 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              onClick={handleResubmit}
              disabled={isResubmitting || isResubmittingDays || resubmitWorkingDays === null || resubmitWorkingDays <= 0}
              className="rounded-full text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold px-6 h-9"
            >
              {isResubmitting ? "جاري التقديم..." : "إعادة تقديم الطلب"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Withdraw / Cancel Pending Leave Confirmation Dialog */}
      <AlertDialog
        open={Boolean(withdrawingRequest)}
        onOpenChange={(open) => {
          if (!open && !isWithdrawingRequest) {
            setWithdrawingRequest(null);
          }
        }}
      >
        <AlertDialogContent dir="rtl" className="max-w-md rounded-3xl p-6">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle className="text-base font-black text-rose-700 flex items-center gap-2">
              <XCircle className="h-5 w-5" />
              تأكيد إلغاء وسحب طلب الإجازة
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs leading-relaxed">
              هل أنت متأكد من سحب طلب الإجازة رقم{" "}
              <span className="font-mono font-bold text-foreground">
                {withdrawingRequest?.referenceNo || withdrawingRequest?.id.slice(0, 8)}
              </span>
              ؟ سيتم إلغاء الطلب وإعادة الأيام المحجوزة إلى رصيدك المتاح فوراً.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-3 gap-2">
            <AlertDialogCancel
              disabled={isWithdrawingRequest}
              className="rounded-full text-xs font-bold h-9 px-4"
            >
              تراجع
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isWithdrawingRequest}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmWithdrawRequest();
              }}
              className="rounded-full text-xs font-bold h-9 px-5 bg-rose-600 text-white hover:bg-rose-700 gap-2 cursor-pointer"
            >
              {isWithdrawingRequest && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isWithdrawingRequest ? "جاري السحب..." : "تأكيد سحب الطلب"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* Bulk Leave Balance Initialization Modal (Saudi Labor Law) */}
      {canManage && (
        <BulkLeaveBalanceInitModal
          open={isBulkInitModalOpen}
          onOpenChange={setIsBulkInitModalOpen}
          defaultYear={balanceYear}
          companyId={company?.id}
          companyName={companyName}
          employees={allDirectoryEmployees}
          onExecute={(opts) => initializeLeaveBalances(opts)}
          onSuccess={(res) => {
            setBalanceYear(res.year);
            void retryBalances();
          }}
        />
      )}
    </div>
  );
};
