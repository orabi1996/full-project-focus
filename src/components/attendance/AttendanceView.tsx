import { useQuery } from "@tanstack/react-query";
import { useBootstrapData } from "../../lib/domains/bootstrap/use-bootstrap";
import {
  calculateDailyOvertimeFromAttendance,
  inspectBiometricDayForCorrection,
  fetchEmployeeDailyAttendanceForOvertime,
} from "../../lib/domains/attendance/overtime-calculator";
import { getCompanyMonthBoundaries, isValidTimezone } from "../../lib/utils/timezone-dates";
import { attendanceLabel, attendanceLabels, attendanceMonth } from "./attendance-display";
import React, { useState, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import { canAccessModule, canAccessSetup } from "../../lib/auth/permissions";
import { exportToCSV } from "../../lib/utils/export-helpers";
import { BiometricTerminalPanel } from "./BiometricTerminalPanel";
import { BiometricDevicesPanel } from "./BiometricDevicesPanel";
import { AttendancePoliciesPanel } from "./AttendancePoliciesPanel";
import { AttendancePeriodsPanel } from "./AttendancePeriodsPanel";
import { AttendanceExceptionsPanel } from "./AttendanceExceptionsPanel";
import {
  AttendanceClosePipelineBar,
  type AttendancePipelineTabKey,
} from "./AttendanceClosePipelineBar";
import { AttendancePayrollSyncCard } from "./AttendancePayrollSyncCard";
import { CentralizedSetupRedirectBanner } from "../setup/CentralizedSetupRedirectBanner";
import {
  useAttendanceRecords,
  useAttendanceSummary,
  useAttendancePeriods,
  useAttendancePolicies,
  useAttendanceMutations,
  useOvertimeRecords,
  useAttendanceCorrections,
} from "../../lib/domains/attendance";
import { IconSymbol } from "../ui/IconSymbol";
import {
  Clock,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Download,
  Filter,
  Search,
  Plus,
  Compass,
  ShieldCheck,
  TrendingUp,
  XCircle,
  Calendar,
  Building2,
  FileCheck,
  Info,
  DollarSign,
  UserCheck,
  Lock,
  Settings,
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
import type { OvertimeRecord } from "../../types";

export const AttendanceView: React.FC = () => {
  const navigate = useNavigate();
  const { company } = useBootstrapData();
  const companyTz = company?.timezone;
  const {
    employees,
    requests,
    shifts,
    workLocations,
    currentUser,
    currentRole,
    openEmployeeProfile,
    language,
    t,
    isSaving,
  } = useApp();

  const currentMonthKey = attendanceMonth(companyTz).to.slice(0, 7);
  const [timesheetMonth, setTimesheetMonth] = useState<string>(() => currentMonthKey);

  const timesheetRange = useMemo(() => {
    if (!timesheetMonth || !/^\d{4}-\d{2}$/.test(timesheetMonth)) return undefined;
    const [yearPart, monthPart] = timesheetMonth.split("-");
    const y = Number(yearPart);
    const m = Number(monthPart);
    if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) return undefined;
    const { startDate, endDate } = getCompanyMonthBoundaries(y, m, companyTz);
    return { fromDate: startDate, toDate: endDate };
  }, [timesheetMonth, companyTz]);

  const stepTimesheetMonth = (delta: number) => {
    const base = /^\d{4}-\d{2}$/.test(timesheetMonth) ? timesheetMonth : currentMonthKey;
    const [yStr, mStr] = base.split("-");
    let y = Number(yStr);
    let m = Number(mStr) + delta;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setTimesheetMonth(`${y}-${String(m).padStart(2, "0")}`);
  };

  const canManageAttendance = canManageModule(currentRole, "attendance");
  const isEmployeeSelfMode = currentRole === "employee";
  const isManagerTeamMode = currentRole === "line_manager";

  const managerAllowedEmployeeIds = useMemo(() => {
    if (!isManagerTeamMode || !currentUser?.id) return new Set<string>();
    const ids = new Set<string>([currentUser.id]);
    for (const emp of employees) {
      if (emp.managerId === currentUser.id) ids.add(emp.id);
    }
    return ids;
  }, [isManagerTeamMode, currentUser?.id, employees]);

  const scopedTimesheetParams = useMemo(() => {
    if (!isEmployeeSelfMode) return timesheetRange;
    return {
      ...(timesheetRange ?? {}),
      employeeId: currentUser?.id,
    };
  }, [isEmployeeSelfMode, timesheetRange, currentUser?.id]);

  const { records: liveAttendanceRecords, isLoading: recordsLoading, isError: recordsError, refetch: retryRecords } = useAttendanceRecords(scopedTimesheetParams);
  const { overtimeRecords: rawOvertimeRecords } = useOvertimeRecords();
  const { attendanceCorrections: rawAttendanceCorrections } = useAttendanceCorrections();
  const { summary: attendanceSummary } = useAttendanceSummary(attendanceMonth(companyTz).to);
  const { periods: attendancePeriods } = useAttendancePeriods();
  const { policy: activeAttendancePolicy } = useAttendancePolicies();
  const attendanceMutations = useAttendanceMutations();

  // Strictly scope attendance, overtime & correction datasets:
  // - employee: self only
  // - line_manager: direct reports + self only
  const effectiveRecords = useMemo(() => {
    if (isEmployeeSelfMode) {
      return liveAttendanceRecords.filter(
        (r) =>
          (currentUser?.id && r.employeeId === currentUser.id) ||
          (currentUser?.employeeNo && r.employeeNo === currentUser.employeeNo),
      );
    }
    if (isManagerTeamMode) {
      return liveAttendanceRecords.filter((r) => managerAllowedEmployeeIds.has(r.employeeId));
    }
    return liveAttendanceRecords;
  }, [
    isEmployeeSelfMode,
    isManagerTeamMode,
    managerAllowedEmployeeIds,
    liveAttendanceRecords,
    currentUser?.id,
    currentUser?.employeeNo,
  ]);

  const overtimeRecords = useMemo(() => {
    if (isEmployeeSelfMode) {
      return rawOvertimeRecords.filter((ot) => currentUser?.id && ot.employeeId === currentUser.id);
    }
    if (isManagerTeamMode) {
      return rawOvertimeRecords.filter((ot) => managerAllowedEmployeeIds.has(ot.employeeId));
    }
    return rawOvertimeRecords;
  }, [isEmployeeSelfMode, isManagerTeamMode, managerAllowedEmployeeIds, rawOvertimeRecords, currentUser?.id]);

  const attendanceCorrections = useMemo(() => {
    if (isEmployeeSelfMode) {
      return rawAttendanceCorrections.filter((cor) => currentUser?.id && cor.employeeId === currentUser.id);
    }
    if (isManagerTeamMode) {
      return rawAttendanceCorrections.filter((cor) => managerAllowedEmployeeIds.has(cor.employeeId));
    }
    return rawAttendanceCorrections;
  }, [isEmployeeSelfMode, isManagerTeamMode, managerAllowedEmployeeIds, rawAttendanceCorrections, currentUser?.id]);

  const [activeTab, setActiveTab] = useState<AttendancePipelineTabKey>("timesheet");

  // Filters State
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [deptFilter, setDeptFilter] = useState<string>("all");

  // Correction Modal State
  const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false);
  const [correctionDate, setCorrectionDate] = useState(() => attendanceMonth(companyTz).to);
  const [correctInTime, setCorrectInTime] = useState("");
  const [correctOutTime, setCorrectOutTime] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");

  // Overtime Modal State
  const [isOvertimeModalOpen, setIsOvertimeModalOpen] = useState(false);
  const [otEmpId, setOtEmpId] = useState("");
  const [otDate, setOtDate] = useState(() => attendanceMonth(companyTz).to);
  const [otStartTime, setOtStartTime] = useState("17:00");
  const [otEndTime, setOtEndTime] = useState("20:00");
  const [otHours, setOtHours] = useState(3.0);
  const [otRateType, setOtRateType] = useState<"regular_150" | "holiday_200">("regular_150");
  const [otReason, setOtReason] = useState("");
  const [isProcessingAttendance, setIsProcessingAttendance] = useState(false);
  const [isSubmittingCorrection, setIsSubmittingCorrection] = useState(false);
  const [isSubmittingOvertime, setIsSubmittingOvertime] = useState(false);
  const [activeActionId, setActiveActionId] = useState<string | null>(null);

  const selectedOtEmployee = useMemo(
    () => (otEmpId ? employees.find((e) => e.id === otEmpId) || null : null),
    [employees, otEmpId],
  );

  const regularOtMultiplier =
    typeof activeAttendancePolicy?.overtimeRegularMultiplier === "number" &&
    Number.isFinite(activeAttendancePolicy.overtimeRegularMultiplier) &&
    activeAttendancePolicy.overtimeRegularMultiplier > 0
      ? activeAttendancePolicy.overtimeRegularMultiplier
      : 1.5;

  const holidayOtMultiplier =
    typeof activeAttendancePolicy?.overtimeHolidayMultiplier === "number" &&
    Number.isFinite(activeAttendancePolicy.overtimeHolidayMultiplier) &&
    activeAttendancePolicy.overtimeHolidayMultiplier > 0
      ? activeAttendancePolicy.overtimeHolidayMultiplier
      : 2.0;

  const otMultiplier =
    otRateType === "regular_150" ? regularOtMultiplier : holidayOtMultiplier;

  // Live auto-detected overtime preview for admin overtime assignment modal
  const adminOtAttendanceQuery = useQuery({
    queryKey: ["attendance-admin-ot-detect", otEmpId, otDate],
    enabled: Boolean(isOvertimeModalOpen && otEmpId && otDate),
    queryFn: () => fetchEmployeeDailyAttendanceForOvertime(otEmpId, otDate, effectiveRecords),
    staleTime: 15_000,
  });

  const adminOtAnalysis = useMemo(() => {
    if (!isOvertimeModalOpen || !selectedOtEmployee || !otDate) return null;
    return calculateDailyOvertimeFromAttendance({
      workDate: otDate,
      employee: selectedOtEmployee,
      shifts,
      workLocations,
      company,
      attendanceSnapshot: adminOtAttendanceQuery.data ?? null,
      attendancePolicy: activeAttendancePolicy,
    });
  }, [
    isOvertimeModalOpen,
    selectedOtEmployee,
    otDate,
    shifts,
    workLocations,
    company,
    adminOtAttendanceQuery.data,
    activeAttendancePolicy,
  ]);

  // Live biometric inspection for Punch Correction modal (locks already-recorded biometric punches)
  const selfCorrectionBiometricQuery = useQuery({
    queryKey: ["attendance-self-correction-biometric", currentUser?.id, correctionDate],
    enabled: Boolean(isCorrectionModalOpen && currentUser?.id && correctionDate),
    queryFn: () =>
      fetchEmployeeDailyAttendanceForOvertime(
        currentUser?.id || "",
        correctionDate,
        effectiveRecords,
      ),
    staleTime: 15_000,
  });

  const selfCorrectionDiag = useMemo(() => {
    if (!isCorrectionModalOpen || !correctionDate) return null;
    return inspectBiometricDayForCorrection({
      workDate: correctionDate,
      employee: currentUser,
      shifts,
      workLocations,
      company,
      attendanceSnapshot: selfCorrectionBiometricQuery.data ?? null,
      attendancePolicy: activeAttendancePolicy,
    });
  }, [
    isCorrectionModalOpen,
    correctionDate,
    currentUser,
    shifts,
    workLocations,
    company,
    selfCorrectionBiometricQuery.data,
    activeAttendancePolicy,
  ]);

  // Filtered Attendance Records
  const filteredRecords = useMemo(() => {
    return effectiveRecords.filter((rec) => {
      const matchesSearch =
        rec.employeeName.toLowerCase().includes(searchTerm.trim().toLowerCase()) ||
        rec.employeeNo.toLowerCase().includes(searchTerm.trim().toLowerCase()) ||
        rec.departmentName.toLowerCase().includes(searchTerm.trim().toLowerCase());

      const matchesStatus = statusFilter === "all" || rec.status === statusFilter;

      const matchesDept = deptFilter === "all" || rec.departmentName === deptFilter;

      const matchesMonth =
        !timesheetRange ||
        !rec.workDate ||
        (rec.workDate >= timesheetRange.fromDate && rec.workDate <= timesheetRange.toDate);

      return matchesSearch && matchesStatus && matchesDept && matchesMonth;
    });
  }, [effectiveRecords, searchTerm, statusFilter, deptFilter, timesheetRange]);

  // Unique departments for filter dropdown
  const uniqueDepartments = useMemo(() => {
    const set = new Set<string>();
    effectiveRecords.forEach((r) => {
      if (r.departmentName) set.add(r.departmentName);
    });
    return Array.from(set);
  }, [effectiveRecords]);

  // Truthful Live KPIs derived from authoritative attendance engine (strictly personal for employee)
  const totalEmployeesCount = attendanceSummary.totalEmployees || employees.length || 1;
  const presentCount = isEmployeeSelfMode
    ? effectiveRecords.filter((r) => r.status === "present" || r.status === "remote").length
    : attendanceSummary.presentCount;
  const lateCount = isEmployeeSelfMode
    ? effectiveRecords.filter((r) => r.status === "late").length
    : attendanceSummary.lateCount;
  const absentCount = isEmployeeSelfMode
    ? effectiveRecords.filter((r) => r.status === "absent").length
    : attendanceSummary.absentCount;
  const attendanceRate = isEmployeeSelfMode
    ? effectiveRecords.length > 0
      ? Math.round(((presentCount + lateCount) / effectiveRecords.length) * 100)
      : 100
    : attendanceSummary.attendanceRate;

  const totalOvertimeApprovedHours = useMemo(() => {
    return overtimeRecords
      .filter((ot) => ot.status === "approved")
      .reduce((sum, ot) => sum + ot.hours, 0);
  }, [overtimeRecords]);

  const pendingCorrectionsCount = attendanceCorrections.filter(
    (c) => c.status === "pending",
  ).length;

  const pendingOvertimeCount = useMemo(
    () => overtimeRecords.filter((ot) => ot.status === "pending").length,
    [overtimeRecords],
  );

  const activeSyncPeriodMonth = useMemo(() => {
    if (timesheetMonth && /^\d{4}-\d{2}$/.test(timesheetMonth)) {
      return timesheetMonth;
    }
    const to = attendanceMonth(companyTz).to;
    return to ? to.slice(0, 7) : new Date().toISOString().slice(0, 7);
  }, [timesheetMonth, companyTz]);

  const bridgeAttendanceRecords = useMemo(
    () =>
      effectiveRecords.map((r) => ({
        id: r.id,
        employeeId: r.employeeId,
        workDate: r.workDate,
        status: r.status,
        checkIn: r.actualIn ?? null,
        checkOut: r.actualOut ?? null,
        lateMinutes: r.lateMinutes,
        overtimeMinutes: Math.round((r.overtimeHours || 0) * 60),
      })),
    [effectiveRecords],
  );

  const bridgeLeaveRequests = useMemo(
    () =>
      requests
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
    [requests],
  );

  const { currentPeriodLabel, hasLockedPeriod } = useMemo(() => {
    const now = new Date();
    const activePeriod =
      attendancePeriods.find(
        (p) => p.periodYear === now.getFullYear() && p.periodMonth === now.getMonth() + 1,
      ) ?? attendancePeriods[0];
    return {
      currentPeriodLabel: activePeriod
        ? `دورة ${activePeriod.periodMonth} / ${activePeriod.periodYear}`
        : undefined,
      hasLockedPeriod: Boolean(
        activePeriod &&
          (activePeriod.status === "closed" || activePeriod.status === "exported_to_payroll"),
      ),
    };
  }, [attendancePeriods]);

  const handleProcessAttendance = async () => {
    if (!canManageAttendance || isProcessingAttendance) return;
    if (!isValidTimezone(companyTz)) {
      toast.error("اضبط المنطقة الزمنية للمنشأة قبل معالجة البصمات الشهرية");
      return;
    }
    setIsProcessingAttendance(true);
    try {
      const { from, to } = attendanceMonth(companyTz);
      await attendanceMutations.processAttendance(from, to);
    } finally {
      setIsProcessingAttendance(false);
    }
  };

  const handlePunch = (type: "in" | "out") => {
    if (isSaving) return;
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const res = await attendanceMutations.punchInOut(
            type,
            {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            },
            pos.coords.accuracy,
          );
          if (res.success) {
            toast.success(
              `${res.message} • ${res.geofenceValid ? "داخل السياج الجغرافي للمقر" : "تنبيه: خارج النطاق الجغرافي"}`,
            );
          }
        },
        async () => {
          const res = await attendanceMutations.punchInOut(type);
          if (res.success) toast.success(res.message);
        },
        { enableHighAccuracy: true, timeout: 8000 },
      );
    } else {
      void attendanceMutations.punchInOut(type).then((res) => {
        if (res.success) toast.success(res.message);
      });
    }
  };

  const exportDisabled = recordsLoading || recordsError || filteredRecords.length === 0;
  const handleExportAttendance = () => {
    if (exportDisabled) return;
    const data = filteredRecords.map((r) => ({
      "الرقم الوظيفي": r.employeeNo,
      "اسم الموظف": r.employeeName,
      "الإدارة / القطاع": r.departmentName,
      التاريخ: r.workDate,
      الوردية: r.scheduledShift || "—",
      "وقت الدخول": r.actualIn || "—",
      "وقت الخروج": r.actualOut || "—",
      "ساعات العمل": r.workedHours,
      "التأخير (دقائق)": r.lateMinutes,
      "ساعات إضافية": r.overtimeHours,
      "السياج الجغرافي": r.geofenceValid == null ? "—" : r.geofenceValid ? "داخل المقر" : "خارج النطاق",
      الحالة: attendanceLabel(r.status),
    }));
    exportToCSV(`Attendance_Report_${timesheetMonth || attendanceMonth(companyTz).to}`, data);
  };

  const handleSubmitCorrection = async () => {
    if (!correctionReason) {
      toast.error("يرجى كتابة سبب تصحيح البصمة");
      return;
    }
    if (isSubmittingCorrection) return;
    setIsSubmittingCorrection(true);
    try {
      const ok = await attendanceMutations.submitAttendanceCorrection({
        workDate: correctionDate,
        correctIn: correctInTime,
        correctOut: correctOutTime,
        reason: correctionReason,
        employeeId: currentUser?.id || employees[0]?.id,
      });
      if (ok) {
        setIsCorrectionModalOpen(false);
        setCorrectionReason("");
      }
    } finally {
      setIsSubmittingCorrection(false);
    }
  };

  const handleCreateOvertime = async () => {
    if (!canManageAttendance) return;
    if (!selectedOtEmployee) {
      toast.error("يرجى اختيار الموظف المكلف بالعمل الإضافي أولاً");
      return;
    }
    if (!otReason.trim()) {
      toast.error("يرجى كتابة مبرر ومهمة العمل الإضافي");
      return;
    }
    if (otHours <= 0) {
      toast.error("عدد ساعات العمل الإضافي يجب أن يكون أكبر من صفر");
      return;
    }
    if (isSubmittingOvertime) return;
    setIsSubmittingOvertime(true);
    try {
      const ok = await attendanceMutations.submitOvertimeRequest({
        employeeId: selectedOtEmployee.id,
        employeeNo: selectedOtEmployee.employeeNo,
        employeeName: `${selectedOtEmployee.firstNameAr} ${selectedOtEmployee.lastNameAr}`,
        departmentName: selectedOtEmployee.departmentName || "قطاع العمليات",
        workDate: otDate,
        startTime: otStartTime,
        endTime: otEndTime,
        hours: otHours,
        rateMultiplier: otMultiplier,
        rateType: otRateType,
        reason: otReason,
        hourlyRate: 0,
        totalAmount: 0,
      });
      if (ok) {
        setIsOvertimeModalOpen(false);
        setOtReason("");
      }
    } finally {
      setIsSubmittingOvertime(false);
    }
  };

  const handleApproveCorrection = async (id: string) => {
    if (!canManageAttendance || activeActionId) return;
    setActiveActionId(id);
    try {
      await attendanceMutations.approveAttendanceCorrection(id);
    } finally {
      setActiveActionId(null);
    }
  };

  const handleRejectCorrection = async (id: string) => {
    if (!canManageAttendance || activeActionId) return;
    setActiveActionId(id);
    try {
      await attendanceMutations.rejectAttendanceCorrection(id);
    } finally {
      setActiveActionId(null);
    }
  };

  const handleApproveOvertime = async (id: string) => {
    if (!canManageAttendance || activeActionId) return;
    setActiveActionId(id);
    try {
      await attendanceMutations.approveOvertimeRequest(id);
    } finally {
      setActiveActionId(null);
    }
  };

  const handleRejectOvertime = async (id: string) => {
    if (!canManageAttendance || activeActionId) return;
    setActiveActionId(id);
    try {
      await attendanceMutations.rejectOvertimeRequest(id);
    } finally {
      setActiveActionId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Attendance Policy Warning Banner if not configured (Setup Roles Only) */}
      {!attendanceSummary.isPolicyConfigured && canAccessSetup(currentRole) && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-2xl border border-amber-300 bg-amber-500/10 text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
            <div className="text-xs">
              <span className="font-bold">تنبيه ضبط النظام: </span>
              لم يتم إعداد سياسة الحضور والانصراف للمنشأة بعد. يرجى ضبط قواعد وسياسات الدوام من شاشة تهيئة النظام لتفعيل احتساب التأخير وساعات العمل تلقائياً.
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate({ to: "/setup?tab=attendance_policy" as any })}
            className="rounded-full text-xs font-bold shrink-0 border-amber-400 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20"
          >
            الانتقال لتهيئة سياسة الدوام
          </Button>
        </div>
      )}

      {/* Header & Quick Punch Actions */}
      <div className="classera-page-header">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-black text-foreground flex items-center gap-2.5">
              <IconSymbol
                name="schedule"
                source="material"
                filled
                size={26}
                className="text-primary"
              />
              {isEmployeeSelfMode
                ? "حضوري وانصرافي"
                : "نظام إدارة الحضور والانصراف والعمل الإضافي اليومي"}
            </h1>
            {!isEmployeeSelfMode && (
              <>
                <Badge variant="outline" className="text-[11px] font-bold border-primary/30 text-primary bg-primary/5 rounded-full px-2.5 py-0.5">
                  شاشة العمليات والبصمة اليومية
                </Badge>
                <Badge variant="secondary" className="classera-badge-pulse font-bold text-[11px] rounded-full px-3 py-0.5">
                  الامتثال للائحة والسياسات المعتمدة
                </Badge>
              </>
            )}
          </div>
          <p className="text-xs text-muted-foreground font-medium mt-1">
            {isEmployeeSelfMode
              ? "تسجيل حضورك وانصرافك عبر GPS ومتابعة سجل دوامك اليومي وطلبات تصحيح البصمة"
              : "تسجيل البصمة والموقع الجغرافي GPS، متابعة التايم شيت اليومي، وإدارة ساعات العمل الإضافي وتصحيحات البصمة"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            onClick={() => handlePunch("in")}
            className="rounded-full classera-btn-primary text-white font-bold text-xs gap-1.5 shadow-md shadow-blue-500/20 h-10 px-5 cursor-pointer"
          >
            <Clock className="h-4 w-4" />
            تسجيل حضور GPS
          </Button>
          <Button
            onClick={() => handlePunch("out")}
            variant="outline"
            className="rounded-full font-bold text-xs gap-1.5 text-foreground hover:bg-secondary border-border/80 h-10 px-4 shadow-xs cursor-pointer"
          >
            <Clock className="h-4 w-4 text-amber-600" />
            تسجيل انصراف
          </Button>
          <Button
            onClick={() => { setCorrectionDate(attendanceMonth(companyTz).to); setIsCorrectionModalOpen(true); }}
            variant="secondary"
            size="sm"
            className="rounded-full text-xs font-bold gap-1.5 bg-secondary text-secondary-foreground hover:bg-secondary/80 h-10 px-4 shadow-xs cursor-pointer"
          >
            <Compass className="h-4 w-4 text-primary" />
            تصحيح بصمة
          </Button>
          {canManageAttendance && (
            <>
              <Button
                onClick={() => { setOtDate(attendanceMonth(companyTz).to); setIsOvertimeModalOpen(true); }}
                size="sm"
                className="rounded-full text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground h-10 px-4 shadow-xs cursor-pointer"
              >
                <Clock className="h-4 w-4 text-primary-foreground" />
                طلب عمل إضافي
              </Button>
              {canAccessSetup(currentRole) && (
                <Button
                  onClick={() => navigate({ to: "/setup?tab=attendance_policy" as any })}
                  size="sm"
                  variant="outline"
                  className="rounded-full font-bold text-xs gap-1.5 border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 h-10 px-4 shadow-xs cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                  تهيئة سياسات الدوام والسياج
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Attendance & Overtime KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="classera-kpi-card p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">
              {isEmployeeSelfMode ? "أيام حضوري المسجلة" : "نسبة الانضباط والالتزام"}
            </span>
            <p className="text-2xl font-black text-emerald-600 mt-0.5 font-tabular-nums font-mono">
              {isEmployeeSelfMode ? presentCount : `${attendanceRate}%`}
            </p>
            <span className="text-[10px] text-muted-foreground font-bold">
              {isEmployeeSelfMode
                ? `نسبة الالتزام ${attendanceRate}% من سجل الشهر`
                : `${presentCount} حاضر من ${totalEmployeesCount}`}
            </span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-emerald-500/10 flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="h-6 w-6" />
          </div>
        </div>

        <div className="classera-kpi-card p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">
              {isEmployeeSelfMode ? "ساعات عملي الإضافي" : "العمل الإضافي المعتمد"}
            </span>
            <p className="text-2xl font-black text-foreground mt-0.5 font-tabular-nums font-mono">
              {totalOvertimeApprovedHours}{" "}
              <span className="text-xs font-normal text-muted-foreground font-sans">ساعة</span>
            </p>
            <span className="text-[10px] text-primary font-bold">
              {isEmployeeSelfMode ? "ساعات معتمدة في حسابك" : "معتمد للترحيل إلى مسير الرواتب"}
            </span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
            <Clock className="h-6 w-6" />
          </div>
        </div>

        <div className="classera-kpi-card p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">
              حالات التأخير والانصراف المبكر
            </span>
            <p className="text-2xl font-black text-amber-600 mt-0.5 font-tabular-nums font-mono">{lateCount}</p>
            <span className="text-[10px] text-amber-600 font-bold">ضمن فترة السماح القانونية</span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
        </div>

        <div className="classera-kpi-card p-5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">طلبات تصحيح البصمة</span>
            <p className="text-2xl font-black text-primary mt-0.5 font-tabular-nums font-mono">{pendingCorrectionsCount}</p>
            <span className="text-[10px] text-muted-foreground font-bold">
              بانتظار اعتماد المشرفين
            </span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
            <FileCheck className="h-6 w-6" />
          </div>
        </div>
      </div>

      {/* Centralized Setup Notice (Unified in /setup) */}
      <CentralizedSetupRedirectBanner moduleId="attendance" compact />

      {/* Guided 5-Stage Monthly Attendance Close Pipeline (Authorized Attendance/HR Managers only) */}
      {canManageAttendance && (
        <AttendanceClosePipelineBar
          activeTab={activeTab}
          totalRecords={effectiveRecords.length}
          pendingCorrectionsCount={pendingCorrectionsCount}
          pendingOvertimeCount={pendingOvertimeCount}
          unresolvedExceptionsCount={attendanceSummary.openExceptionsCount}
          hasLockedPeriod={hasLockedPeriod}
          currentPeriodLabel={currentPeriodLabel}
          canManageAttendance={canManageAttendance}
          onSelectTab={(tab) => setActiveTab(tab)}
          onProceedToPayroll={
            canAccessModule(currentRole, "payroll")
              ? () => navigate({ to: "/payroll" })
              : undefined
          }
        />
      )}

      {/* Live Attendance → Leaves & Payroll Auto-Sync Card (Authorized Attendance/HR/Payroll Managers only) */}
      {canManageAttendance && (
        <AttendancePayrollSyncCard
          periodMonth={activeSyncPeriodMonth}
          employees={employees.map((e) => ({
            id: e.id,
            employeeNo: e.employeeNo,
            firstNameAr: e.firstNameAr,
            lastNameAr: e.lastNameAr,
            basicSalary: e.basicSalary,
            totalSalary: e.totalSalary,
            payrollHold: e.payrollHold,
          }))}
          attendanceRecords={bridgeAttendanceRecords}
          leaveRequests={bridgeLeaveRequests}
        />
      )}

      {/* Main Tabs Hub */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as AttendancePipelineTabKey)} className="space-y-4">
        <TabsList className="classera-tabs-strip flex-wrap h-auto gap-1">
          <TabsTrigger value="timesheet" className="rounded-xl text-xs font-bold gap-1.5 py-2">
            <Clock className="h-3.5 w-3.5" />
            سجل الدوام والتايم شيت
          </TabsTrigger>
          {canManageAttendance && (
            <TabsTrigger value="biometric" className="rounded-xl text-xs font-bold gap-1.5 py-2">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              أجهزة البصمة والاعتماد
            </TabsTrigger>
          )}
          <TabsTrigger value="overtime" className="rounded-xl text-xs font-bold gap-1.5 py-2">
            <Clock className="h-3.5 w-3.5 text-amber-500" />
            الساعات والإضافي (م107)
            {overtimeRecords.filter((o) => o.status === "pending").length > 0 && (
              <Badge className="mr-1 bg-amber-500 text-white rounded-full text-[10px] h-4 px-1.5">
                {overtimeRecords.filter((o) => o.status === "pending").length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="corrections" className="rounded-xl text-xs font-bold gap-1.5 py-2">
            <FileCheck className="h-3.5 w-3.5 text-primary" />
            طلبات تصحيح البصمة
            {pendingCorrectionsCount > 0 && (
              <Badge className="mr-1 bg-primary text-white rounded-full text-[10px] h-4 px-1.5">
                {pendingCorrectionsCount}
              </Badge>
            )}
          </TabsTrigger>
          {canManageAttendance && (
            <TabsTrigger value="exceptions" className="rounded-xl text-xs font-bold gap-1.5 py-2">
              <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
              الاستثناءات والمخالفات
              {attendanceSummary.openExceptionsCount > 0 && (
                <Badge className="mr-1 bg-rose-500 text-white rounded-full text-[10px] h-4 px-1.5">
                  {attendanceSummary.openExceptionsCount}
                </Badge>
              )}
            </TabsTrigger>
          )}
          {canManageAttendance && (
            <TabsTrigger value="periods" className="rounded-xl text-xs font-bold gap-1.5 py-2">
              <Lock className="h-3.5 w-3.5 text-indigo-500" />
              الإغلاق الشهري والرواتب
            </TabsTrigger>
          )}
          {canManageAttendance && (
            <TabsTrigger value="policies" className="rounded-xl text-xs font-bold gap-1.5 py-2">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              سياسات الدوام والسياج
            </TabsTrigger>
          )}
        </TabsList>

        {/* TAB 1: Daily Timesheet & Records */}
        <TabsContent value="timesheet" className="space-y-4">
          <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
            {/* Filter Bar */}
            <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3 border-b border-border/60 pb-4">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                {!isEmployeeSelfMode && (
                  <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="بحث باسم الموظف، الرقم الوظيفي..."
                      className="w-full h-9 rounded-full border border-border/80 bg-muted/40 pr-9 pl-4 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                )}

                {/* Status Pills */}
                <div className="flex flex-wrap items-center gap-1 bg-muted/40 p-1 rounded-2xl border border-border/60 text-xs">
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className={`px-3 py-1 rounded-full font-bold transition-colors ${
                      statusFilter === "all"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    الكل
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter("present")}
                    className={`px-3 py-1 rounded-full font-bold transition-colors ${
                      statusFilter === "present"
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    حاضر
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter("late")}
                    className={`px-3 py-1 rounded-full font-bold transition-colors ${
                      statusFilter === "late"
                        ? "bg-amber-600 text-white shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    متأخر
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter("absent")}
                    className={`px-3 py-1 rounded-full font-bold transition-colors ${
                      statusFilter === "absent"
                        ? "bg-destructive text-destructive-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    غائب
                  </button>
                  {["leave", "remote"].map((status) => (
                    <button
                      key={status}
                      type="button"
                      aria-pressed={statusFilter === status}
                      onClick={() => setStatusFilter(status)}
                      className={`px-3 py-1 rounded-full font-bold ${statusFilter === status ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      {attendanceLabels[status]}
                    </button>
                  ))}
                </div>

                {/* Month / Date Range Selector */}
                <div className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-muted/40 px-1.5 h-9">
                  <button
                    type="button"
                    onClick={() => stepTimesheetMonth(-1)}
                    title="الشهر السابق"
                    aria-label="الشهر السابق"
                    className="h-7 w-7 rounded-full inline-flex items-center justify-center text-muted-foreground hover:bg-card hover:text-foreground transition-colors cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <div className="inline-flex items-center gap-1.5 px-1">
                    <Calendar className="h-3.5 w-3.5 text-primary shrink-0" />
                    <input
                      type="month"
                      value={timesheetMonth}
                      onChange={(e) => setTimesheetMonth(e.target.value)}
                      data-testid="timesheet-month-filter"
                      aria-label="تصفية سجل الدوام حسب الشهر"
                      className="bg-transparent text-xs font-mono font-bold text-foreground focus:outline-none cursor-pointer"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => stepTimesheetMonth(1)}
                    title="الشهر التالي"
                    aria-label="الشهر التالي"
                    className="h-7 w-7 rounded-full inline-flex items-center justify-center text-muted-foreground hover:bg-card hover:text-foreground transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  {timesheetMonth !== currentMonthKey && (
                    <button
                      type="button"
                      onClick={() => setTimesheetMonth(currentMonthKey)}
                      className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold hover:bg-primary/20 transition-colors cursor-pointer"
                    >
                      الشهر الحالي
                    </button>
                  )}
                </div>

                {/* Department Filter (HR / Managers only) */}
                {!isEmployeeSelfMode && (
                  <select
                    value={deptFilter}
                    onChange={(e) => setDeptFilter(e.target.value)}
                    className="h-9 rounded-full border border-border/80 bg-muted/40 px-3 text-xs font-medium focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    <option value="all">جميع الإدارات</option>
                    {uniqueDepartments.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center gap-2">
                {canManageAttendance && (
                  <Button
                    onClick={handleProcessAttendance}
                    disabled={isProcessingAttendance}
                    variant="secondary"
                    size="sm"
                    className="rounded-full h-9 text-xs font-bold gap-1.5 bg-secondary text-secondary-foreground hover:bg-secondary/80 px-4"
                  >
                    <Compass className={`h-3.5 w-3.5 text-primary ${isProcessingAttendance ? "animate-spin" : ""}`} />
                    {isProcessingAttendance ? "جاري المعالجة..." : "معالجة البصمات الشهرية"}
                  </Button>
                )}
                {!isEmployeeSelfMode && (
                  <Button
                    onClick={handleExportAttendance}
                    disabled={exportDisabled}
                    variant="outline"
                    size="sm"
                    className="rounded-full h-9 text-xs font-bold gap-1.5 border-border/80 hover:bg-secondary px-4"
                  >
                    <Download className="h-3.5 w-3.5" />
                    تصدير الكشف (CSV)
                  </Button>
                )}
              </div>
            </div>

            {/* Attendance Table */}
            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs">
                <thead className="border-b border-border/60 bg-muted/40 font-bold text-muted-foreground">
                  <tr>
                    <th className="py-3 px-4 text-start">الموظف</th>
                    <th className="py-3 px-4 text-start">الوردية المجدولة</th>
                    <th className="py-3 px-4 text-start">وقت الدخول</th>
                    <th className="py-3 px-4 text-start">وقت الخروج</th>
                    <th className="py-3 px-4 text-center">ساعات العمل</th>
                    <th className="py-3 px-4 text-center">التأخير</th>
                    <th className="py-3 px-4 text-center">عمل إضافي</th>
                    <th className="py-3 px-4 text-center">المصدر والنطاق</th>
                    <th className="py-3 px-4 text-center">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {!recordsError && filteredRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-4">
                        {canAccessModule(currentRole, "employees") ? (
                          <button
                            type="button"
                            onClick={() => openEmployeeProfile(rec.employeeId)}
                            className="text-start font-bold text-foreground hover:text-primary hover:underline transition-colors block"
                          >
                            {rec.employeeName}
                          </button>
                        ) : (
                          <span className="font-bold text-foreground block">{rec.employeeName}</span>
                        )}
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {rec.employeeNo} • {rec.departmentName}
                          {rec.workDate ? ` • ${rec.workDate}` : ""}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-medium text-foreground">{rec.scheduledShift || "—"}</span>
                        <div className="text-[10px] text-muted-foreground font-mono">
                          {rec.scheduledIn} — {rec.scheduledOut}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono font-bold">
                        {rec.actualIn ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {rec.actualIn}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold">
                        {rec.actualOut ? (
                          <span className="text-primary">{rec.actualOut}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold">
                        {rec.workedHours > 0 ? `${rec.workedHours} س` : "0 س"}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {rec.lateMinutes > 0 ? (
                          <Badge className="bg-amber-500/10 text-amber-700 border-amber-300 rounded-full font-mono text-[10px]">
                            {rec.lateMinutes} د
                          </Badge>
                        ) : (
                          <span className="text-emerald-600 font-bold text-[11px]">ملتزم</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center font-mono">
                        {rec.overtimeHours > 0 ? (
                          <Badge className="bg-primary/10 text-primary border-primary/30 rounded-full font-mono font-bold text-[10px]">
                            +{rec.overtimeHours} س
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <span className="text-[10px] text-muted-foreground font-medium">
                            {rec.punchSource === "mobile_gps"
                              ? "تطبيق الجوال GPS"
                              : rec.punchSource === "biometric_device"
                                ? "جهاز البصمة"
                                : rec.punchSource === "correction_request"
                                  ? "طلب مصحح"
                                  : rec.punchSource ? "تعديل إداري" : "—"}
                          </span>
                          {rec.geofenceValid == null ? null : rec.geofenceValid ? (
                            <span
                              className="h-2 w-2 rounded-full bg-emerald-500"
                              title="داخل السياج"
                            />
                          ) : (
                            <span
                              className="h-2 w-2 rounded-full bg-amber-500"
                              title="خارج السياج"
                            />
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Badge
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            rec.status === "present"
                              ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                              : rec.status === "late"
                                ? "bg-amber-500/10 text-amber-700 border-amber-300"
                                : rec.status === "absent"
                                  ? "bg-destructive/10 text-destructive border-destructive/30"
                                  : "bg-primary/10 text-primary border-primary/30"
                          }`}
                        >
                          {attendanceLabel(rec.status)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                  {(recordsError || filteredRecords.length === 0) && (
                    <tr>
                      <td
                        colSpan={9}
                        className="text-center py-12 text-muted-foreground font-medium"
                      >
                        {recordsError ? (
                          <div role="alert">
                            تعذر تحميل سجل الحضور والانصراف
                            <Button variant="outline" size="sm" onClick={() => void retryRecords()}>إعادة المحاولة</Button>
                          </div>
                        ) : recordsLoading ? (
                          <span role="status">جارٍ تحميل سجلات الحضور…</span>
                        ) : effectiveRecords.length === 0 ? (
                          <div className="flex flex-col items-center justify-center gap-3 py-4">
                            <div className="h-12 w-12 rounded-2xl bg-muted/60 flex items-center justify-center text-muted-foreground">
                              <Clock className="h-6 w-6" />
                            </div>
                            <p className="font-bold text-foreground text-sm">
                              لا توجد سجلات حضور وانصراف مسجلة لهذه الفترة
                            </p>
                            <p className="text-xs text-muted-foreground max-w-md">
                              يتم تسجيل الحركات تلقائياً فور قيام الموظفين بالحضور عبر التطبيق الذكي بموقع العمل أو عبر أجهزة البصمة المربوطة.
                            </p>
                            {canAccessSetup(currentRole) && (
                              <div className="flex items-center gap-2 mt-2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => navigate({ to: "/setup" })}
                                  className="rounded-full text-xs font-bold gap-2 cursor-pointer border-amber-300 text-amber-700 bg-amber-500/10 hover:bg-amber-500/20"
                                >
                                  انتقل إلى شاشة تهيئة النظام لضبط المواقع والورديات
                                </Button>
                              </div>
                            )}
                          </div>
                        ) : (
                          "لا توجد سجلات حضور تطابق معايير الفلترة المحددة"
                        )}
                        {!recordsError && !recordsLoading && (searchTerm.trim() || statusFilter !== "all" || deptFilter !== "all") && (
                          <Button type="button" variant="outline" size="sm" className="mt-3"
                            onClick={() => { setSearchTerm(""); setStatusFilter("all"); setDeptFilter("all"); }}>
                            مسح البحث والفلاتر
                          </Button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: Overtime Management */}
        <TabsContent value="overtime" className="space-y-4">
          <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-border/60 pb-4">
              <div>
                <h2 className="text-base font-black text-foreground flex items-center gap-2">
                  <Clock className="h-5 w-5 text-primary" />
                  محرك إدارة واعتماد العمل الإضافي (Overtime Engine)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  توثيق واعتماد ساعات العمل الإضافي بحسب نوع اليوم (أيام عمل عادية أو عطلات) وترحيلها لمسير الرواتب.
                </p>
              </div>

              {canManageAttendance && (
                <Button
                  onClick={() => { setOtDate(attendanceMonth(companyTz).to); setIsOvertimeModalOpen(true); }}
                  size="sm"
                  className="rounded-full text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground h-9 px-4"
                >
                  <Plus className="h-4 w-4" />
                  تسجيل تكليف بعمل إضافي
                </Button>
              )}
            </div>

            {/* Overtime Table */}
            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs">
                <thead className="border-b border-border/60 bg-muted/40 font-bold text-muted-foreground">
                  <tr>
                    <th className="py-3 px-4 text-start">الموظف</th>
                    <th className="py-3 px-4 text-start">تاريخ العمل الإضافي</th>
                    <th className="py-3 px-4 text-center">الفترة</th>
                    <th className="py-3 px-4 text-center">عدد الساعات</th>
                    <th className="py-3 px-4 text-center">فئة المعامل النظامي</th>
                    <th className="py-3 px-4 text-center">حالة الاحتساب المالي</th>
                    <th className="py-3 px-4 text-start">المبرر ومهمة العمل</th>
                    <th className="py-3 px-4 text-center">الحالة</th>
                    <th className="py-3 px-4 text-center">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {overtimeRecords.map((ot) => (
                    <tr key={ot.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-4">
                        <span className="font-bold text-foreground block">{ot.employeeName}</span>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {ot.employeeNo} • {ot.departmentName}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-medium">{ot.workDate}</td>
                      <td className="py-3 px-4 text-center font-mono">
                        {ot.startTime} — {ot.endTime}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-black text-primary">
                        {ot.hours} ساعة
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Badge
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            ot.rateType === "regular_150"
                              ? "bg-amber-500/10 text-amber-700 border-amber-300"
                              : "bg-purple-500/10 text-purple-700 border-purple-300"
                          }`}
                        >
                          {Math.round(ot.rateMultiplier * 100)}% (
                          {ot.rateType === "regular_150" ? "دوام عادي" : "عطلة/عيد"})
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-[11px] text-muted-foreground">
                        {ot.totalAmount > 0 ? `${ot.totalAmount.toLocaleString()} ر.س` : "يُحتسب بمسير الرواتب"}
                      </td>
                      <td
                        className="py-3 px-4 max-w-xs truncate text-muted-foreground font-medium"
                        title={ot.reason}
                      >
                        {ot.reason}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Badge
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            ot.status === "approved"
                              ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                              : ot.status === "rejected"
                                ? "bg-destructive/10 text-destructive border-destructive/30"
                                : "bg-blue-500/10 text-blue-700 border-blue-300"
                          }`}
                        >
                          {ot.status === "approved"
                            ? "معتمد للمسير"
                            : ot.status === "rejected"
                              ? "مرفوض"
                              : "بانتظار الاعتماد"}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {ot.status === "pending" && canManageAttendance ? (
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              size="sm"
                              disabled={activeActionId === ot.id}
                              onClick={() => handleApproveOvertime(ot.id)}
                              className="h-7 text-[11px] rounded-full px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                            >
                              {activeActionId === ot.id ? "..." : "اعتماد"}
                            </Button>
                            <Button
                              size="sm"
                              disabled={activeActionId === ot.id}
                              variant="outline"
                              onClick={() => handleRejectOvertime(ot.id)}
                              className="h-7 text-[11px] rounded-full px-2.5 border-destructive/30 text-destructive hover:bg-destructive/10 font-bold"
                            >
                              رفض
                            </Button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground font-mono">
                            {ot.approvedBy ? `اعتمد بواسطة: ${ot.approvedBy}` : "—"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {overtimeRecords.length === 0 && (
                    <tr>
                      <td
                        colSpan={10}
                        className="text-center py-10 text-muted-foreground font-medium"
                      >
                        لا توجد طلبات عمل إضافي مسجلة حالياً
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        {/* TAB 3: Punch Regularization Requests */}
        <TabsContent value="corrections" className="space-y-4">
          <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-border/60 pb-4">
              <div>
                <h2 className="text-base font-black text-foreground flex items-center gap-2">
                  <FileCheck className="h-5 w-5 text-indigo-500" />
                  طلبات تصحيح وتبرير البصمات (Punch Regularization)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  معالجة البصمات المنسية أو الأعطال الفنية؛ عند الاعتماد يتم تحديث سجل الحضور وساعات
                  العمل فوراً.
                </p>
              </div>

              <Button
                onClick={() => { setCorrectionDate(attendanceMonth(companyTz).to); setIsCorrectionModalOpen(true); }}
                size="sm"
                className="rounded-full text-xs font-bold gap-1.5 bg-secondary text-secondary-foreground hover:bg-secondary/80 h-9 px-4"
              >
                <Plus className="h-4 w-4 text-primary" />
                تقديم طلب تصحيح جديد
              </Button>
            </div>

            {/* Corrections Table */}
            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs">
                <thead className="border-b border-border/60 bg-muted/40 font-bold text-muted-foreground">
                  <tr>
                    <th className="py-3 px-4 text-start">الموظف</th>
                    <th className="py-3 px-4 text-start">تاريخ اليوم</th>
                    <th className="py-3 px-4 text-center">البصمة المسجلة أصلية</th>
                    <th className="py-3 px-4 text-center">أوقات التصحيح المطلوبة</th>
                    <th className="py-3 px-4 text-start">المبرر والسبب</th>
                    <th className="py-3 px-4 text-center">تاريخ التقديم</th>
                    <th className="py-3 px-4 text-center">الحالة</th>
                    <th className="py-3 px-4 text-center">القرار والإجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {attendanceCorrections.map((cor) => (
                    <tr key={cor.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-4">
                        <span className="font-bold text-foreground block">{cor.employeeName}</span>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {cor.employeeNo} • {cor.departmentName}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-medium">{cor.workDate}</td>
                      <td className="py-3 px-4 text-center font-mono text-muted-foreground">
                        {cor.originalIn || "—"} / {cor.originalOut || "—"}
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold text-primary">
                        {cor.correctInTime} — {cor.correctOutTime}
                      </td>
                      <td className="py-3 px-4 max-w-xs font-medium text-muted-foreground">
                        {cor.reason}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-[10px] text-muted-foreground">
                        {new Date(cor.submittedAt).toLocaleDateString("ar-SA")}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Badge
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            cor.status === "approved"
                              ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                              : cor.status === "rejected"
                                ? "bg-destructive/10 text-destructive border-destructive/30"
                                : "bg-amber-500/10 text-amber-700 border-amber-300"
                          }`}
                        >
                          {cor.status === "approved"
                            ? "مقبول ومصحح"
                            : cor.status === "rejected"
                              ? "مرفوض"
                              : "قيد المراجعة"}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {cor.status === "pending" && canManageAttendance ? (
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              size="sm"
                              disabled={activeActionId === cor.id}
                              onClick={() => handleApproveCorrection(cor.id)}
                              className="h-7 text-[11px] rounded-full px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                            >
                              {activeActionId === cor.id ? "..." : "اعتماد وتصحيح"}
                            </Button>
                            <Button
                              size="sm"
                              disabled={activeActionId === cor.id}
                              variant="outline"
                              onClick={() => handleRejectCorrection(cor.id)}
                              className="h-7 text-[11px] rounded-full px-2.5 border-destructive/30 text-destructive hover:bg-destructive/10 font-bold"
                            >
                              رفض
                            </Button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {cor.reviewedBy ? `المراجع: ${cor.reviewedBy}` : "—"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {attendanceCorrections.length === 0 && (
                    <tr>
                      <td
                        colSpan={8}
                        className="text-center py-10 text-muted-foreground font-medium"
                      >
                        لا توجد طلبات تصحيح بصمة حالياً
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        {/* TAB: Exceptions & Violations */}
        <TabsContent value="exceptions" className="space-y-4">
          <AttendanceExceptionsPanel canManage={canManageAttendance} />
        </TabsContent>

        {/* TAB: Monthly Periods & Payroll Snapshots */}
        <TabsContent value="periods" className="space-y-4">
          <AttendancePeriodsPanel canManage={canManageAttendance} />
        </TabsContent>

        {/* TAB: Policies & Labor Law Compliance */}
        <TabsContent value="policies" className="space-y-4">
          {canAccessSetup(currentRole) && (
            <div className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
                  <Settings className="h-4.5 w-4.5 text-amber-600" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-foreground">إدارة وتهيئة سياسات الدوام المركزية والسياج الجغرافي</h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                    لضبط قوالب الأنظمة الإقليمية المعتمدة، فترات السماح، حدود العمل الإضافي، والسياج الجغرافي للمواقع من مركز التهيئة الموحد للمنشأة:
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate({ to: "/setup?tab=attendance_policy" as any })}
                className="h-8 text-[11px] font-bold rounded-xl gap-1.5 border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 shrink-0"
              >
                <Settings className="h-3.5 w-3.5" />
                فتح شاشة تهيئة سياسة الحضور
              </Button>
            </div>
          )}
          <AttendancePoliciesPanel canManage={canManageAttendance} />
        </TabsContent>

        {/* TAB: Biometric devices, punches & settlement */}
        <TabsContent value="biometric" className="space-y-4">
          {canManageAttendance ? (
            <>
              <BiometricDevicesPanel />
              <BiometricTerminalPanel />
            </>
          ) : (
            <div className="rounded-2xl border border-border/60 bg-card p-6 text-center text-xs text-muted-foreground font-bold">
              صلاحية إدارة أجهزة البصمة واعتماد التسوية مقتصرة على مشرفي الحضور والموارد البشرية.
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* MODAL 1: Punch Correction Request */}
      <Dialog open={isCorrectionModalOpen} onOpenChange={setIsCorrectionModalOpen}>
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Compass className="h-5 w-5 text-primary" />
              طلب تصحيح أو تسجيل بصمة منسية
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              سيتم إرسال الطلب مع المبررات إلى مديرك المباشر لاعتماده وتعديل مسير الدوام
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="space-y-1.5">
              <label className="block font-bold">تاريخ اليوم المراد تصحيحه *</label>
              <input
                type="date"
                value={correctionDate}
                onChange={(e) => setCorrectionDate(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            {correctionDate && selfCorrectionDiag && (
              <div
                data-testid="attendance-correction-biometric-card"
                className="rounded-2xl border border-primary/20 bg-primary/5 p-3 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-foreground">
                    تقرير البصمة ليوم {correctionDate}
                  </span>
                  <Badge variant="outline" className="rounded-full text-[10px] font-bold bg-card">
                    {selfCorrectionDiag.diagnosisBadgeAr}
                  </Badge>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-card border border-border/60 p-1.5">
                    <span className="text-[10px] text-muted-foreground block">الوردية</span>
                    <span className="font-mono font-bold text-foreground">
                      {selfCorrectionDiag.isRestDay
                        ? "راحة"
                        : `${selfCorrectionDiag.shiftStartFormatted} – ${selfCorrectionDiag.shiftEndFormatted}`}
                    </span>
                  </div>
                  <div className="rounded-xl bg-card border border-border/60 p-1.5">
                    <span className="text-[10px] text-muted-foreground block">دخول البصمة</span>
                    <span className="font-mono font-bold text-foreground">
                      {selfCorrectionDiag.actualInFormatted || "مفقودة"}
                    </span>
                  </div>
                  <div className="rounded-xl bg-card border border-border/60 p-1.5">
                    <span className="text-[10px] text-muted-foreground block">خروج البصمة</span>
                    <span className="font-mono font-bold text-foreground">
                      {selfCorrectionDiag.actualOutFormatted || "مفقودة"}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground font-medium">
                  {selfCorrectionDiag.summaryMessageAr}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block font-bold">
                  وقت الدخول الفعلي
                  {selfCorrectionDiag?.actualIn && (
                    <span className="ms-1.5 text-[10px] text-emerald-600 font-semibold">
                      (مقفول من البصمة)
                    </span>
                  )}
                </label>
                <input
                  type="time"
                  value={selfCorrectionDiag?.actualIn || correctInTime}
                  disabled={Boolean(selfCorrectionDiag?.actualIn)}
                  onChange={(e) => setCorrectInTime(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-70 disabled:cursor-not-allowed"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">
                  وقت الخروج الفعلي
                  {selfCorrectionDiag?.actualOut && (
                    <span className="ms-1.5 text-[10px] text-emerald-600 font-semibold">
                      (مقفول من البصمة)
                    </span>
                  )}
                </label>
                <input
                  type="time"
                  value={selfCorrectionDiag?.actualOut || correctOutTime}
                  disabled={Boolean(selfCorrectionDiag?.actualOut)}
                  onChange={(e) => setCorrectOutTime(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-70 disabled:cursor-not-allowed"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold">سبب عدم التسجيل أو المبرر *</label>
              <textarea
                rows={2}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="مثال: نسيان البصمة بسبب اجتماع عمل خارجي أو عطل تقني..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSubmittingCorrection}
              onClick={() => setIsCorrectionModalOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={isSubmittingCorrection}
              onClick={handleSubmitCorrection}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-5 h-9"
            >
              {isSubmittingCorrection ? "جاري الإرسال..." : "إرسال طلب التصحيح"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: Create / Assign Overtime */}
      <Dialog open={isOvertimeModalOpen} onOpenChange={setIsOvertimeModalOpen}>
        <DialogContent dir="rtl" className="max-w-xl rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Clock className="h-5 w-5 text-primary" />
              تسجيل تكليف بساعات عمل إضافي
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              توثيق ساعات التكليف الإضافي وفئة المعامل النظامي لترحيلها لمسير الرواتب
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="space-y-1.5">
              <label className="block font-bold">الموظف المكلف *</label>
              <select
                value={otEmpId}
                onChange={(e) => setOtEmpId(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="">-- اختر الموظف المكلف بالعمل الإضافي --</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstNameAr} {emp.lastNameAr} ({emp.employeeNo}) — {emp.jobTitleAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block font-bold">تاريخ التكليف *</label>
                <input
                  type="date"
                  value={otDate}
                  onChange={(e) => setOtDate(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">نوع الوردية الإضافية *</label>
                <select
                  value={otRateType}
                  onChange={(e) => setOtRateType(e.target.value as any)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="regular_150">
                    يوم عمل عادي (معدل {Math.round(regularOtMultiplier * 100)}% — {regularOtMultiplier}x)
                  </option>
                  <option value="holiday_200">
                    عطلة أسبوعية أو رسمية (معدل {Math.round(holidayOtMultiplier * 100)}% — {holidayOtMultiplier}x)
                  </option>
                </select>
              </div>
            </div>

            {/* Auto-Detected Actual Attendance Overtime Helper */}
            {selectedOtEmployee && otDate && adminOtAnalysis && (
              <div
                data-testid="attendance-modal-overtime-detection"
                className={`p-3 rounded-2xl border space-y-2 text-xs ${
                  adminOtAnalysis.status === "detected"
                    ? "border-emerald-500/30 bg-emerald-500/5"
                    : "border-border/70 bg-muted/30"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-foreground">
                    الوردية المسندة:{" "}
                    {adminOtAnalysis.isRestDay
                      ? "يوم راحة أسبوعية"
                      : `${adminOtAnalysis.shiftStartFormatted} – ${adminOtAnalysis.shiftEndFormatted}`}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-muted-foreground">
                    البصمة:{" "}
                    {adminOtAnalysis.actualInFormatted || adminOtAnalysis.actualOutFormatted
                      ? `${adminOtAnalysis.actualInFormatted || "—"} – ${adminOtAnalysis.actualOutFormatted || "—"}`
                      : "لا يوجد سجل"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`text-[11px] font-bold ${
                      adminOtAnalysis.overtimeMinutes > 0
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-muted-foreground"
                    }`}
                  >
                    الإضافي المرصود من البصمة: {adminOtAnalysis.overtimeFormattedAr}
                  </span>
                  {adminOtAnalysis.overtimeMinutes > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setOtStartTime(
                          adminOtAnalysis.isRestDay
                            ? adminOtAnalysis.actualIn || "08:00"
                            : adminOtAnalysis.shiftEnd,
                        );
                        setOtEndTime(adminOtAnalysis.actualOut || otEndTime);
                        setOtHours(adminOtAnalysis.overtimeHours);
                        setOtRateType(adminOtAnalysis.rateType);
                      }}
                      className="h-7 rounded-full text-[11px] font-bold px-3 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer"
                    >
                      تطبيق الإضافي المرصود ({adminOtAnalysis.overtimeFormattedAr})
                    </Button>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="block font-bold">وقت البدء</label>
                <input
                  type="time"
                  value={otStartTime}
                  onChange={(e) => setOtStartTime(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">وقت الانتهاء</label>
                <input
                  type="time"
                  value={otEndTime}
                  onChange={(e) => setOtEndTime(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block font-bold">إجمالي الساعات *</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="12"
                  value={otHours}
                  onChange={(e) => setOtHours(Number(e.target.value))}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            {/* Overtime Policy Summary Card */}
            <div className="p-3.5 rounded-2xl bg-secondary/60 border border-primary/20 space-y-1.5">
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">عدد الساعات الإضافية:</span>
                <span className="font-mono font-bold">{otHours} س</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">فئة المعامل النظامي:</span>
                <span className="font-bold text-amber-600">
                  {otMultiplier}x ({otRateType === "regular_150" ? "يوم عمل عادي" : "عطلة / عيد"})
                </span>
              </div>
              {activeAttendancePolicy?.nameAr && (
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">السياسة المطبقة:</span>
                  <span className="font-bold text-primary">{activeAttendancePolicy.nameAr}</span>
                </div>
              )}
              <div className="flex justify-between items-center text-xs pt-1.5 border-t border-border/60">
                <span className="text-muted-foreground text-[11px]">
                  * يتم احتساب وتأكيد المقابل المالي النهائي آلياً ضمن محرك مسير الرواتب بناءً على بنود عقد الموظف وسجل الأجور.
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold">مبرر ومهمة العمل الإضافي *</label>
              <textarea
                rows={2}
                value={otReason}
                onChange={(e) => setOtReason(e.target.value)}
                placeholder="اكتب أسباب التكليف ومخرجات العمل المطلوبة بالتفصيل..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSubmittingOvertime}
              onClick={() => setIsOvertimeModalOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={isSubmittingOvertime}
              onClick={handleCreateOvertime}
              className="rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 h-9"
            >
              {isSubmittingOvertime ? "جاري الحفظ..." : "حفظ واعتماد التكليف"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
