import React, { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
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
  useMyLeaveBalances,
  useCompanyLeaveBalances,
  useLeaveTypes,
  useLeaveMutations,
  useLeaveTeamCalendar,
  useMyLeaveRequests,
} from "../../lib/domains/leaves";
import { useEmployeeDirectory } from "../../lib/domains/employees";
import { fetchEmployeeDirectoryRecord } from "../../lib/data/hrms-repository";
import {
  calculateWorkingDaysRecord,
  uploadLeaveAttachmentRecord,
  cleanupStagedLeaveAttachmentRecord,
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
import type { ServiceRequest, EmployeeDirectoryItem } from "../../types";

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
  const { startDate: startOfMonth, endDate: endOfMonth } = getCompanyMonthBoundaries(
    currentYear,
    currentMonth,
    companyTz,
  );

  const canManage = canManageModule(currentRole, "leaves");

  // Dedicated queries (no bootstrap whole-app reload)
  const { leaveTypes } = useLeaveTypes();
  const { balances: myBalances } = useMyLeaveBalances(currentYear);
  const { balances: companyBalances, isLoading: loadingBalances, isError: balancesError, refetch: retryBalances } = useCompanyLeaveBalances(currentYear, undefined, { enabled: canManage });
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
    addLeaveType,
    adjustLeaveBalance,
    accrueLeaveBalances,
    carryoverLeaveBalances,
    expireCarryoverBalances,
  } = useLeaveMutations();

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

  const filteredCompanyBalances = useMemo(() => {
    if (!companyBalanceSearch.trim()) return companyBalances;
    const q = companyBalanceSearch.trim().toLowerCase();
    return companyBalances.filter((b) => {
      const emp = b.employeeId ? empMap.get(b.employeeId) : undefined;
      const empName = emp ? `${emp.firstNameAr} ${emp.lastNameAr}`.toLowerCase() : "";
      const empNo = (emp?.employeeNo || "").toLowerCase();
      const typeName = (b.leaveTypeNameAr || "").toLowerCase();
      const dept = (emp?.departmentName || "").toLowerCase();
      return empName.includes(q) || empNo.includes(q) || typeName.includes(q) || dept.includes(q);
    });
  }, [companyBalances, companyBalanceSearch, empMap]);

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

  const handleCreateLeaveType = async () => {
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
    setIsCreatingType(true);
    try {
      const ok = await addLeaveType({
        nameAr: newTypeName.trim(),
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
      });
      if (ok) {
        setIsAddTypeModalOpen(false);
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
      }
    } finally {
      setIsCreatingType(false);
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
              <Button
                onClick={() => navigate({ to: "/setup?tab=leaves" as any })}
                size="sm"
                variant="outline"
                className="rounded-full font-bold text-xs gap-1.5 border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 h-10 px-4 shadow-xs cursor-pointer"
              >
                <Settings className="h-4 w-4" />
                تهيئة سياسات ولوائح الإجازات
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
                onClick={() => setIsAddTypeModalOpen(true)}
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
                  ? `لم يتم تعريف أنواع وسياسات الإجازات لـ «${companyName}» بعد — انتقل إلى تهيئة النظام للبدء.`
                  : "لا توجد أرصدة إجازات مسجلة لحسابك في هذه السنة."}
              </p>
              {leaveTypes.length === 0 && canManage && (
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
                    returned: "bg-rose-500/10 text-rose-700 border-rose-200",
                    rejected: "bg-destructive/10 text-destructive border-destructive/20",
                    cancelled: "bg-muted text-muted-foreground border-border",
                  };
                  const statusLabels: Record<string, string> = {
                    approved: "معتمد",
                    pending: "قيد الاعتماد",
                    returned: "معاد للتعديل",
                    rejected: "مرفوض",
                    cancelled: "ملغي",
                  };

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
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              statusColors[req.status] || "bg-muted text-muted-foreground"
                            }`}
                          >
                            {statusLabels[req.status] || req.status}
                          </Badge>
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
              <div className="flex items-center justify-between border-b border-border/60 pb-3">
                <h2 className="text-sm font-black text-foreground flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" />
                  {t.leaves.teamCalendar}
                </h2>
                <Badge variant="outline" className="text-[10px] rounded-full px-2.5 font-bold">
                  {calendarItems.length} {calendarItems.length === 1 ? "إجازة مسجلة" : "إجازات مسجلة"}
                </Badge>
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
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
                <div>
                  <h2 className="text-sm font-black text-foreground flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    أرصدة إجازات منسوبي المنشأة ({currentYear})
                  </h2>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    استعراض تفصيلي لأرصدة الموظفين المستحقة، المستخدمة، والمحجوزة {company?.id ? `لشركة «${companyName}»` : "للمنشأة الحالية"}
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="absolute right-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="ابحث بالاسم أو الرقم الوظيفي..."
                    value={companyBalanceSearch}
                    onChange={(e) => setCompanyBalanceSearch(e.target.value)}
                    className="w-full h-8 rounded-xl border border-border/80 bg-muted/40 pr-8 pl-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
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
                      {filteredCompanyBalances.map((bal, idx) => {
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
                </div>
              )}
            </div>
          </TabsContent>
        )}

        {/* Tab 4: Leave Types List */}
        <TabsContent value="types" className="space-y-4 pt-4">
          <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Info className="h-5 w-5 text-primary shrink-0" />
              <div className="text-xs">
                <span className="font-bold text-foreground">تهيئة وإدارة السياسات المركزية</span>
                <p className="text-muted-foreground mt-0.5">
                  تُدار سياسات الإجازات، الاستحقاقات السنوية، والترحيل المركزي من خلال شاشة تهيئة النظام الموحدة.
                </p>
              </div>
            </div>
            {canManage && (
              <Button
                size="sm"
                onClick={() => navigate({ to: "/setup?tab=leaves" as any })}
                className="rounded-full text-xs font-bold gap-1.5 shrink-0 bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <Settings className="h-3.5 w-3.5" />
                الانتقال إلى تهيئة سياسات الإجازات
              </Button>
            )}
          </div>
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
                      onClick={() => setIsAddTypeModalOpen(true)}
                      className="rounded-full text-xs font-bold gap-2 cursor-pointer shadow-xs"
                    >
                      <Plus className="h-4 w-4" />
                      إضافة نوع إجازة جديد
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate({ to: "/setup" })}
                    className="rounded-full text-xs font-bold gap-2 cursor-pointer border-amber-300 text-amber-700 bg-amber-500/10 hover:bg-amber-500/20"
                  >
                    انتقل إلى شاشة تهيئة النظام
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {leaveTypes.map((type) => (
                <div
                  key={type.id}
                  className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs space-y-3 hover:border-primary/40 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-black text-xs text-foreground">{type.nameAr}</h3>
                    <Badge
                      variant="outline"
                      className={`text-[10px] rounded-full px-2.5 font-bold ${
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
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-primary" />
              {t.leaves.applyLeave}
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              سيتم فحص رصيدك المتاح وحجزه وإرسال الطلب لسلسلة الموافقات
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold">نوع الإجازة *</label>
              <select
                value={selectedTypeId}
                onChange={(e) => setSelectedTypeId(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
              >
                {leaveTypes.map((lt) => (
                  <option key={lt.id} value={lt.id}>
                    {lt.nameAr}
                  </option>
                ))}
              </select>
            </div>

            {selectedBalance && (
              <div className="rounded-2xl border border-border/60 bg-muted/20 p-3 flex justify-between text-xs font-semibold">
                <span>رصيدك المتاح حالياً:</span>
                <span className="text-emerald-600 font-black font-mono">
                  {selectedBalance.availableBalance} يوم
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <label className="font-bold">من تاريخ *</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-bold">إلى تاريخ *</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <input
                type="checkbox"
                id="halfDayCheck"
                checked={isHalfDay}
                onChange={(e) => setIsHalfDay(e.target.checked)}
                className="rounded text-primary h-4 w-4"
              />
              <label htmlFor="halfDayCheck" className="text-xs font-bold text-foreground cursor-pointer">
                إجازة نصف يوم (0.5 يوم عمل)
              </label>
            </div>

            {isHalfDay && (
              <div className="space-y-1.5 pl-4 border-r-2 border-primary/40">
                <label className="font-bold">الفترة الزمنية لنصف اليوم</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="halfDayPeriod"
                      value="first_half"
                      checked={halfDayPeriod === "first_half"}
                      onChange={() => setHalfDayPeriod("first_half")}
                    />
                    النصف الأول (صباحي)
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="halfDayPeriod"
                      value="second_half"
                      checked={halfDayPeriod === "second_half"}
                      onChange={() => setHalfDayPeriod("second_half")}
                    />
                    النصف الثاني (مسائي)
                  </label>
                </div>
              </div>
            )}

            {/* Computed Working Days Preview */}
            <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-foreground">أيام العمل الفعلية المستحقة للخصم:</span>
                {isCalculatingDays ? (
                  <span className="text-muted-foreground animate-pulse">جاري الحساب...</span>
                ) : calculatedWorkingDays !== null ? (
                  <span className="font-black text-primary font-mono text-sm font-tabular-nums">
                    {calculatedWorkingDays} {calculatedWorkingDays === 1 ? "يوم" : "أيام"}
                  </span>
                ) : (
                  <span className="text-muted-foreground font-medium">حدد التواريخ لاحتساب الأيام</span>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground">
                يتم احتساب أيام العمل تلقائياً مع استبعاد العطلات الرسمية وأيام الراحة الأسبوعية.
              </p>
            </div>

            {/* Attachment upload when required */}
            {selectedLeaveType?.requiresAttachment && (
              <div className="space-y-1.5 rounded-2xl border border-border/60 bg-muted/20 p-3.5">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-foreground flex items-center gap-1.5">
                    <Paperclip className="h-4 w-4 text-primary" />
                    المرفق / التقرير المطلوب *
                  </label>
                  {isUploadingAttachment && (
                    <span className="text-[10px] text-muted-foreground animate-pulse">جاري الرفع والتجهيز...</span>
                  )}
                </div>
                <input
                  type="file"
                  onChange={handleFileChange}
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  className="w-full text-xs file:mr-2 file:py-1 file:px-3 file:rounded-full file:border-0 file:text-xs file:font-semibold file:bg-primary file:text-primary-foreground hover:file:bg-primary/90 cursor-pointer"
                />
                {stagedFileName && (
                  <p className="text-[11px] text-emerald-600 font-bold mt-1">
                    ✓ تم تجهيز الملف: {stagedFileName}
                  </p>
                )}
                <p className="text-[10px] text-muted-foreground">
                  يتطلب هذا النوع إرفاق تقرير طبي أو إثبات رسمي معتمد.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="font-bold">سبب الإجازة *</label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="اكتب سبب طلب الإجازة..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-3">
            <Button
              size="sm"
              onClick={handleApply}
              disabled={isSaving || isCalculatingDays || calculatedWorkingDays === null || calculatedWorkingDays <= 0}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-5 h-9"
            >
              تأكيد وحجز الرصيد
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Leave Type Modal */}
      <Dialog open={isAddTypeModalOpen} onOpenChange={setIsAddTypeModalOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Settings className="h-5 w-5 text-primary" />
              إضافة نوع إجازة وسياسة جديدة
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              تحديد الاستحقاق السنوي وطريقة الاحتساب والقيود
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold">اسم نوع الإجازة *</label>
              <input
                type="text"
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                placeholder="مثال: إجازة أداء الامتحانات الدراسية"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-bold">الاستحقاق السنوي (أيام) *</label>
              <input
                type="number"
                value={newTypeDays}
                placeholder="مثال: 21"
                onChange={(e) => setNewTypeDays(e.target.value === "" ? "" : Number(e.target.value))}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-bold">الحد الأقصى لترحيل الأيام سنوياً *</label>
              <input
                type="number"
                value={newTypeCarryoverLimit}
                placeholder="مثال: 5 (أو 0 لعدم الترحيل)"
                onChange={(e) => setNewTypeCarryoverLimit(e.target.value === "" ? "" : Number(e.target.value))}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-bold">مدة صلاحية الرصيد المرحل (بالأشهر) *</label>
              <input
                type="number"
                value={newTypeCarryoverExpiryMonths}
                placeholder="مثال: 3 (أو 0 لعدم إنهاء الصلاحية)"
                onChange={(e) =>
                  setNewTypeCarryoverExpiryMonths(e.target.value === "" ? "" : Number(e.target.value))
                }
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-bold">طريقة الاستحقاق (Accrual Method) *</label>
              <select
                value={newTypeAccrualMethod}
                onChange={(e) =>
                  setNewTypeAccrualMethod(
                    e.target.value as "yearly_frontloaded" | "monthly_accrual" | "contract_anniversary" | "",
                  )
                }
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
              >
                <option value="">-- اختر طريقة الاستحقاق --</option>
                <option value="yearly_frontloaded">سنوي مقدماً (Yearly Frontloaded)</option>
                <option value="monthly_accrual">استحقاق شهري دوري (Monthly Accrual)</option>
                <option value="contract_anniversary">تاريخ ذكرى العقد (Contract Anniversary)</option>
              </select>
            </div>
            <div className="space-y-2 pt-1 border-t border-border/60">
              <div className="space-y-1">
                <label className="font-bold">طريقة احتساب الخصم *</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newTypeDeductWorkingDaysOnly"
                      checked={newTypeDeductWorkingDaysOnly === true}
                      onChange={() => setNewTypeDeductWorkingDaysOnly(true)}
                    />
                    أيام العمل الفعلية فقط (نعم)
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newTypeDeductWorkingDaysOnly"
                      checked={newTypeDeductWorkingDaysOnly === false}
                      onChange={() => setNewTypeDeductWorkingDaysOnly(false)}
                    />
                    الأيام التقويمية كاملة (لا)
                  </label>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold">حالة الأجر *</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newTypePaid"
                      checked={newTypePaid === true}
                      onChange={() => setNewTypePaid(true)}
                    />
                    مدفوعة الأجر (Paid)
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newTypePaid"
                      checked={newTypePaid === false}
                      onChange={() => setNewTypePaid(false)}
                    />
                    بدون أجر (Unpaid)
                  </label>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold">إمكانية تقديم نصف يوم *</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newTypeHalfDay"
                      checked={newTypeAllowHalfDay === true}
                      onChange={() => setNewTypeAllowHalfDay(true)}
                    />
                    مسموح
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newTypeHalfDay"
                      checked={newTypeAllowHalfDay === false}
                      onChange={() => setNewTypeAllowHalfDay(false)}
                    />
                    غير مسموح
                  </label>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold">إمكانية الرصيد السالب (سلفة إجازات) *</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newTypeNegative"
                      checked={newTypeAllowNegative === true}
                      onChange={() => setNewTypeAllowNegative(true)}
                    />
                    مسموح
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newTypeNegative"
                      checked={newTypeAllowNegative === false}
                      onChange={() => setNewTypeAllowNegative(false)}
                    />
                    غير مسموح
                  </label>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold">إلزامية إرفاق مستند أو تقرير رسمي *</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newTypeAttachment"
                      checked={newTypeRequiresAttachment === true}
                      onChange={() => setNewTypeRequiresAttachment(true)}
                    />
                    إلزامي
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="newTypeAttachment"
                      checked={newTypeRequiresAttachment === false}
                      onChange={() => setNewTypeRequiresAttachment(false)}
                    />
                    اختياري / غير إلزامي
                  </label>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="mt-3">
            <Button
              size="sm"
              onClick={handleCreateLeaveType}
              disabled={isCreatingType}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-5 h-9"
            >
              {isCreatingType ? "جاري الحفظ..." : "حفظ نوع الإجازة"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Adjust Balance Modal */}
      <Dialog open={isAdjustBalanceOpen} onOpenChange={setIsAdjustBalanceOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Sliders className="h-5 w-5 text-primary" />
              تعديل رصيد إجازة استثنائي (Balance Adjustment)
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              إضافة أو خصم أيام رصيد مع توثيق الأسباب في سجل التدقيق المالي والإداري
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold">الموظف المعني *</label>
              <div className="relative mb-2">
                <Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="ابحث بالاسم أو الرقم الوظيفي..."
                  value={adjustEmpSearch}
                  onChange={(e) => setAdjustEmpSearch(e.target.value)}
                  className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 pr-9 pl-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <select
                value={adjustEmpId}
                onChange={(e) => setAdjustEmpId(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
              >
                <option value="">-- اختر الموظف --</option>
                {filteredAdjustEmployees.map((emp: EmployeeDirectoryItem) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstNameAr} {emp.lastNameAr} {emp.employeeNo ? `(${emp.employeeNo})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="font-bold">نوع الإجازة *</label>
              <select
                value={selectedTypeId}
                onChange={(e) => setSelectedTypeId(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
              >
                {leaveTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.nameAr}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="font-bold">عدد الأيام للتعديل (+ إضافة / - خصم) *</label>
              <input
                type="number"
                value={adjustDays}
                onChange={(e) => setAdjustDays(Number(e.target.value))}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-bold">سبب التعديل الاستثنائي *</label>
              <textarea
                rows={2}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="مثال: رصيد تعويضي عن ساعات عمل في عطلة رسمية..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-3">
            <Button
              size="sm"
              onClick={handleAdjustBalance}
              disabled={isAdjustingBalance}
              className="rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 h-9"
            >
              {isAdjustingBalance ? "جاري التوثيق..." : "تأكيد وتوثيق تعديل الرصيد"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Resubmit Leave Modal */}
      <Dialog open={Boolean(resubmitTargetRequest)} onOpenChange={(open) => !open && setResubmitTargetRequest(null)}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <RotateCcw className="h-5 w-5 text-amber-600" />
              تعديل وإعادة تقديم طلب الإجازة
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              الطلب رقم: {resubmitTargetRequest?.referenceNo} - يرجى تصحيح التواريخ أو الأسباب وإعادة الإرسال للمعتمد
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 text-xs py-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <label className="font-bold">من تاريخ *</label>
                <input
                  type="date"
                  value={resubmitStartDate}
                  onChange={(e) => setResubmitStartDate(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-bold">إلى تاريخ *</label>
                <input
                  type="date"
                  value={resubmitEndDate}
                  onChange={(e) => setResubmitEndDate(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <input
                type="checkbox"
                id="resubmitHalfDayCheck"
                checked={resubmitIsHalfDay}
                onChange={(e) => setResubmitIsHalfDay(e.target.checked)}
                className="rounded text-primary h-4 w-4"
              />
              <label htmlFor="resubmitHalfDayCheck" className="text-xs font-bold text-foreground cursor-pointer">
                إجازة نصف يوم (0.5 يوم عمل)
              </label>
            </div>

            {/* Computed Working Days Preview */}
            <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-foreground">أيام العمل الفعلية بعد التعديل:</span>
                {isResubmittingDays ? (
                  <span className="text-muted-foreground animate-pulse">جاري الحساب...</span>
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
              <label className="font-bold">السبب وتوضيح التعديلات *</label>
              <textarea
                rows={2}
                value={resubmitReason}
                onChange={(e) => setResubmitReason(e.target.value)}
                placeholder="وضح التعديلات المطلوبة لإعادة المراجعة..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-3">
            <Button
              size="sm"
              onClick={handleResubmit}
              disabled={isResubmitting || isResubmittingDays || resubmitWorkingDays === null || resubmitWorkingDays <= 0}
              className="rounded-full text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold px-5 h-9"
            >
              {isResubmitting ? "جاري التقديم..." : "إعادة تقديم الطلب"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
