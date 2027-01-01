import React, { useMemo } from "react";
import { useApp } from "../../lib/context/AppContext";
import {
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  HandCoins,
  Landmark,
  LogIn,
  LogOut,
  MapPin,
  Send,
  ShieldCheck,
  Smartphone,
  Users,
  Wallet,
  AlertTriangle,
  ArrowUpLeft,
  FolderOpen,
  Briefcase,
  Sparkles,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { toast } from "sonner";
import { getCompanyToday } from "../../lib/domains/dashboard";
import { resolveSmartQuickPunch } from "../../lib/domains/dashboard/dashboard-view-helpers";
import { useMyLeaveBalances, findPrimaryAnnualLeaveBalance } from "../../lib/domains/leaves";
import {
  useMyRequests,
  useWorkflowKpis,
  getRequestCatalogItem,
} from "../../lib/domains/workflow";
import { useLoans } from "../../lib/domains/loans";
import {
  resolveEmployeeWorkSchedule,
  ARABIC_WEEKDAYS,
} from "../../lib/domains/shifts/employee-schedule-resolver";

interface PersonalDocStatus {
  id: string;
  labelAr: string;
  expiryDate?: string;
  daysRemaining: number | null;
  status: "ok" | "warning" | "expired" | "missing";
}

function computeDaysUntilIso(isoDate?: string | null, todayIso?: string): number | null {
  if (!isoDate || !todayIso) return null;
  const target = Date.parse(isoDate.slice(0, 10) + "T00:00:00Z");
  const today = Date.parse(todayIso.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(target) || !Number.isFinite(today)) return null;
  return Math.round((target - today) / 86_400_000);
}

function resolveDocStatus(days: number | null): PersonalDocStatus["status"] {
  if (days === null) return "missing";
  if (days < 0) return "expired";
  if (days <= 60) return "warning";
  return "ok";
}

const REQUEST_STATUS_BADGE: Record<string, { label: string; className: string }> = {
  approved: {
    label: "معتمد",
    className: "bg-emerald-500/10 text-emerald-700 border-emerald-300 dark:text-emerald-300",
  },
  rejected: {
    label: "مرفوض",
    className: "bg-destructive/10 text-destructive border-destructive/30",
  },
  returned: {
    label: "معاد للاستكمال",
    className: "bg-purple-500/10 text-purple-700 border-purple-300 dark:text-purple-300",
  },
  cancelled: {
    label: "مسحوب",
    className: "bg-muted text-muted-foreground border-border",
  },
  pending_approval: {
    label: "قيد الاعتماد",
    className: "bg-amber-500/10 text-amber-700 border-amber-300 dark:text-amber-300",
  },
  pending: {
    label: "قيد الاعتماد",
    className: "bg-amber-500/10 text-amber-700 border-amber-300 dark:text-amber-300",
  },
};

const QUICK_SERVICE_SHORTCUTS = [
  {
    id: "leave",
    titleAr: "طلب إجازة",
    subtitleAr: "سنوية، مرضية، أو اضطرارية",
    target: "/workflows?tab=leaves",
    icon: CalendarDays,
    accent: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
  },
  {
    id: "loan_advance",
    titleAr: "طلب سلفة مالية",
    subtitleAr: "سلفة راتب وجدول الأقساط",
    target: "/workflows?tab=loans",
    icon: Landmark,
    accent: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
  },
  {
    id: "dependents_request",
    titleAr: "طلب مرافقين وتأشيرات",
    subtitleAr: "زيارة عائلية، إقامة، خروج وعودة",
    target: "/workflows?requestType=dependents_request",
    icon: Users,
    accent: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  {
    id: "aid_allowance",
    titleAr: "طلب إعانات وبدلات",
    subtitleAr: "إعانة اجتماعية أو بدل استثنائي",
    target: "/workflows?requestType=aid_allowance",
    icon: HandCoins,
    accent: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  {
    id: "salary_certificate",
    titleAr: "خطاب تعريف بالراتب",
    subtitleAr: "للبنوك والجهات الرسمية",
    target: "/workflows?requestType=salary_certificate",
    icon: FileText,
    accent: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  },
  {
    id: "general",
    titleAr: "طلبات متنوعة",
    subtitleAr: "تصحيح بصمة، عهدة، أو طلب إداري",
    target: "/workflows?tab=catalog",
    icon: Sparkles,
    accent: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
] as const;

export const EmployeePersonalDashboard: React.FC<{
  onNavigate: (target: string) => void;
}> = ({ onNavigate }) => {
  const {
    language,
    t,
    company,
    currentUser,
    attendanceRecords,
    shifts,
    workLocations,
    loans: contextLoans,
    punchInOut,
    isSaving,
  } = useApp();

  const companyTimezone = company?.timezone || "Asia/Riyadh";
  const todayIso = useMemo(() => getCompanyToday(companyTimezone), [companyTimezone]);

  // Personal leave balances (strictly current logged-in employee)
  const { balances: myLeaveBalances, isLoading: isLeaveLoading } = useMyLeaveBalances(
    undefined,
    currentUser?.id,
  );
  const annualBalance = useMemo(
    () => findPrimaryAnnualLeaveBalance(myLeaveBalances),
    [myLeaveBalances],
  );

  // Personal workflow requests & KPIs (strictly current logged-in employee)
  const { data: myRequestsRes, isLoading: isRequestsLoading } = useMyRequests({
    page: 1,
    pageSize: 6,
  });
  const { data: workflowKpis } = useWorkflowKpis();
  const myRequests = myRequestsRes?.data ?? [];

  // Personal loans (strictly filtered to currentUser.id)
  const { data: liveLoansRes } = useLoans({ page: 1, pageSize: 20 });
  const myLoans = useMemo(() => {
    const source = liveLoansRes?.data?.length ? liveLoansRes.data : contextLoans;
    if (!currentUser?.id) return [];
    return source.filter((loan) => loan.employeeId === currentUser.id);
  }, [liveLoansRes?.data, contextLoans, currentUser?.id]);

  const activeLoans = useMemo(
    () =>
      myLoans.filter((loan) =>
        ["active", "approved", "disbursement_pending", "pending_approval", "submitted"].includes(
          String(loan.status),
        ),
      ),
    [myLoans],
  );

  const totalRemainingLoanBalance = useMemo(
    () =>
      activeLoans.reduce(
        (sum, loan) =>
          sum + Number((loan as any).remainingBalance ?? (loan as any).outstandingAmount ?? 0),
        0,
      ),
    [activeLoans],
  );

  // Strictly personal today's quick punch status
  const smartPunch = useMemo(
    () =>
      resolveSmartQuickPunch({
        attendanceRecords,
        employeeId: currentUser?.id,
        employeeNo: currentUser?.employeeNo,
        todayIso,
      }),
    [attendanceRecords, currentUser?.id, currentUser?.employeeNo, todayIso],
  );

  // Personal assigned shift & work schedule
  const mySchedule = useMemo(
    () =>
      resolveEmployeeWorkSchedule({
        employee: currentUser,
        shifts,
        workLocations,
      }),
    [currentUser, shifts, workLocations],
  );

  // Strictly personal document expiry status (ONLY logged-in employee's own records)
  const personalDocs = useMemo<PersonalDocStatus[]>(() => {
    const idDays = computeDaysUntilIso(currentUser?.nationalIdExpiry, todayIso);
    const passportDays = computeDaysUntilIso(currentUser?.passportExpiry, todayIso);
    const contractDays = computeDaysUntilIso(currentUser?.contractEndDate, todayIso);
    return [
      {
        id: "national_id",
        labelAr: "الهوية الوطنية / الإقامة",
        expiryDate: currentUser?.nationalIdExpiry,
        daysRemaining: idDays,
        status: resolveDocStatus(idDays),
      },
      {
        id: "passport",
        labelAr: "جواز السفر",
        expiryDate: currentUser?.passportExpiry,
        daysRemaining: passportDays,
        status: resolveDocStatus(passportDays),
      },
      {
        id: "contract",
        labelAr: "عقد العمل الحالي",
        expiryDate: currentUser?.contractEndDate,
        daysRemaining: contractDays,
        status: resolveDocStatus(contractDays),
      },
    ];
  }, [
    currentUser?.nationalIdExpiry,
    currentUser?.passportExpiry,
    currentUser?.contractEndDate,
    todayIso,
  ]);

  const myExpiringDocsCount = personalDocs.filter(
    (doc) => doc.status === "warning" || doc.status === "expired",
  ).length;

  const displayName = useMemo(() => {
    const ar = `${currentUser?.firstNameAr ?? ""} ${currentUser?.lastNameAr ?? ""}`.trim();
    return ar || currentUser?.fullName || "موظفنا الكريم";
  }, [currentUser?.firstNameAr, currentUser?.lastNameAr, currentUser?.fullName]);

  const todayFormatted = new Date().toLocaleDateString(
    language === "ar" ? "ar-SA" : "en-US",
    {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: companyTimezone,
    },
  );

  const handleQuickPunch = async (type: "in" | "out") => {
    if (isSaving) return;
    const res = await punchInOut(type);
    if (res.success) toast.success(res.message);
  };

  const myPendingCount =
    workflowKpis?.myPending ??
    myRequests.filter((r) => r.status === "pending_approval" || (r.status as string) === "pending")
      .length;
  const myApprovedCount =
    workflowKpis?.myApproved ?? myRequests.filter((r) => r.status === "approved").length;
  const myReturnedCount =
    workflowKpis?.myReturned ?? myRequests.filter((r) => r.status === "returned").length;

  return (
    <div
      dir="rtl"
      data-testid="employee-personal-dashboard"
      className="focus-dashboard min-w-0 w-full space-y-6"
    >
      {/* 1. Personal Employee Welcome Header */}
      <header className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="flex flex-col justify-between gap-4 bg-linear-to-br from-primary/10 via-transparent to-transparent p-5 xl:flex-row xl:items-center">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-bold text-primary">
                {language === "ar"
                  ? company.legalNameAr
                  : company.legalNameEn || company.legalNameAr}
              </p>
              {currentUser?.employeeNo && (
                <Badge
                  variant="outline"
                  className="h-5 rounded-full border-primary/25 bg-primary/8 px-2 text-[10px] font-bold text-primary font-mono"
                >
                  {currentUser.employeeNo}
                </Badge>
              )}
              {currentUser?.departmentName && (
                <Badge
                  variant="outline"
                  className="h-5 rounded-full border-border/80 bg-muted/60 px-2 text-[10px] font-semibold text-muted-foreground"
                >
                  {currentUser.departmentName}
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="text-2xl font-black leading-tight text-foreground sm:text-3xl">
                أهلاً بك، {displayName}
              </h1>
              {currentUser?.jobTitleAr && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                  <Briefcase className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {currentUser.jobTitleAr}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                {todayFormatted}
              </span>
              {mySchedule.locationName && (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                  {mySchedule.locationName}
                </span>
              )}
            </div>
          </div>

          {/* Personal Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              data-testid="employee-dashboard-smart-punch-btn"
              onClick={() => handleQuickPunch(smartPunch.nextPunchType)}
              disabled={isSaving}
              className={`rounded-2xl font-bold text-xs gap-2 shadow-sm px-4 h-10 cursor-pointer transition-all hover:scale-[1.01] ${
                smartPunch.status === "ready_to_check_out"
                  ? "bg-amber-600 hover:bg-amber-700 text-white"
                  : smartPunch.status === "day_completed"
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "bg-primary hover:bg-primary/90 text-primary-foreground"
              }`}
            >
              {smartPunch.status === "ready_to_check_out" ? (
                <LogOut className="h-4 w-4" aria-hidden="true" />
              ) : smartPunch.status === "day_completed" ? (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <LogIn className="h-4 w-4" aria-hidden="true" />
              )}
              {language === "ar" ? smartPunch.labelAr : smartPunch.labelEn}
            </Button>

            <Button
              onClick={() => onNavigate("/workflows")}
              variant="outline"
              className="rounded-2xl font-bold text-xs gap-1.5 px-3.5 h-10 border-primary/30 bg-primary/5 text-primary hover:bg-primary/10 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              تقديم طلب جديد
            </Button>

            <Button
              onClick={() => onNavigate("/ess")}
              variant="outline"
              className="rounded-2xl font-bold text-xs gap-1.5 px-3.5 h-10 border-border/80 hover:bg-muted/70 cursor-pointer"
            >
              <Smartphone className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
              بوابة الخدمة الذاتية
            </Button>
          </div>
        </div>
      </header>

      {/* 2. Strictly Personal 4-Card KPI Strip (ZERO org-wide executive metrics) */}
      <section aria-label="ملخصي الشخصي" data-testid="employee-personal-kpis">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* Card 1: My Attendance Today */}
          <div
            onClick={() => onNavigate("/attendance")}
            className="classera-kpi-card group p-5 shadow-xs transition-all duration-200 cursor-pointer hover:border-emerald-500/50"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-muted-foreground">حضوري اليوم</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 group-hover:scale-110 transition-transform">
                <Clock className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <span className="text-xl font-black text-foreground tabular-nums">
                {smartPunch.status === "day_completed"
                  ? "اكتمل الدوام"
                  : smartPunch.status === "ready_to_check_out"
                    ? `حاضر منذ ${smartPunch.checkInTime || "—"}`
                    : "لم يُسجل بعد"}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground font-medium truncate">
              {mySchedule.shiftNameAr
                ? `${mySchedule.shiftNameAr} (${mySchedule.startTimeFormatted} - ${mySchedule.endTimeFormatted})`
                : "عرض سجل الحضور والانصراف"}
            </p>
          </div>

          {/* Card 2: My Annual Leave Balance */}
          <div
            onClick={() => onNavigate("/workflows?tab=leaves")}
            className="classera-kpi-card group p-5 shadow-xs transition-all duration-200 cursor-pointer hover:border-teal-500/50"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-muted-foreground">
                رصيد إجازتي السنوية
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/10 text-teal-600 group-hover:scale-110 transition-transform">
                <CalendarDays className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              {isLeaveLoading ? (
                <div className="h-7 w-16 rounded-lg bg-muted animate-pulse" />
              ) : (
                <>
                  <span className="text-2xl font-black text-teal-600 tabular-nums">
                    {annualBalance ? Number(annualBalance.availableBalance ?? 0) : 0}
                  </span>
                  <span className="text-xs font-bold text-muted-foreground">يوم متاح</span>
                </>
              )}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground font-medium truncate">
              {annualBalance
                ? `المستحق ${annualBalance.annualEntitlement} يوم • المستخدم ${annualBalance.usedDays} يوم`
                : "اضغط لتقديم طلب إجازة ومتابعة الأرصدة"}
            </p>
          </div>

          {/* Card 3: My Requests */}
          <div
            onClick={() => onNavigate("/workflows?tab=my_requests")}
            className="classera-kpi-card group p-5 shadow-xs transition-all duration-200 cursor-pointer hover:border-primary/50"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-muted-foreground">
                طلباتي قيد الاعتماد
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary group-hover:scale-110 transition-transform">
                <Send className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <span className="text-2xl font-black text-foreground tabular-nums">
                {myPendingCount}
              </span>
              {myReturnedCount > 0 && (
                <Badge className="rounded-full bg-purple-500/15 text-purple-700 border-purple-300 text-[10px] font-bold">
                  {myReturnedCount} معاد للتعديل
                </Badge>
              )}
            </div>
            <p className="mt-1 text-[11px] text-emerald-600 font-bold truncate">
              {myApprovedCount} طلب معتمد • متابعة كافة الطلبات
            </p>
          </div>

          {/* Card 4: My Active Loans & Personal Docs */}
          <div
            onClick={() => onNavigate("/workflows?tab=loans")}
            className="classera-kpi-card group p-5 shadow-xs transition-all duration-200 cursor-pointer hover:border-indigo-500/50"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-muted-foreground">
                سلفي النشطة وأقساطي
              </span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 group-hover:scale-110 transition-transform">
                <Wallet className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <span className="text-2xl font-black text-foreground tabular-nums">
                {activeLoans.length}
              </span>
              <span className="text-xs font-bold text-muted-foreground">
                {activeLoans.length === 1 ? "سلفة نشطة" : "سلف نشطة"}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground font-medium truncate tabular-nums">
              {totalRemainingLoanBalance > 0
                ? `المتبقي: ${totalRemainingLoanBalance.toLocaleString("en-US")} ${t.currency}`
                : "لا توجد التزامات سلف قائمة حالياً"}
            </p>
          </div>
        </div>
      </section>

      {/* 3. Main 2-Column Personal Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Right/Main 2 Columns: Quick Categorized Requests + Recent Personal Requests */}
        <div className="xl:col-span-2 space-y-6">
          {/* Quick Service Request Shortcuts */}
          <section className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
              <div>
                <h2 className="text-sm font-black text-foreground">
                  الطلبات والخدمات السريعة
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  اختر نوع الطلب مباشرة ليفتح نموذج التقديم المخصص داخل مركز الطلبات والاعتمادات
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onNavigate("/workflows?tab=catalog")}
                className="text-xs font-bold text-primary hover:bg-primary/10 rounded-full h-8 px-3 gap-1 cursor-pointer"
              >
                عرض جميع الطلبات
                <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {QUICK_SERVICE_SHORTCUTS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.target)}
                    className="group flex items-start gap-3 rounded-2xl border border-border/70 bg-muted/25 p-3.5 text-start transition-all hover:border-primary/45 hover:bg-card hover:shadow-xs cursor-pointer"
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105 ${item.accent}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-black text-foreground group-hover:text-primary transition-colors">
                        {item.titleAr}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">
                        {item.subtitleAr}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* My Latest Requests */}
          <section className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
              <div>
                <h2 className="text-sm font-black text-foreground">
                  آخر طلباتي وحالة الاعتماد
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  متابعة حية لمراحل اعتماد طلباتك الشخصية فقط
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onNavigate("/workflows?tab=my_requests")}
                className="text-xs font-bold rounded-full h-8 px-3.5 cursor-pointer"
              >
                سجل طلباتي الكامل
              </Button>
            </div>

            {isRequestsLoading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((idx) => (
                  <div key={idx} className="h-14 rounded-2xl bg-muted animate-pulse" />
                ))}
              </div>
            ) : myRequests.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 py-8 px-4 text-center space-y-2">
                <Send className="mx-auto h-7 w-7 text-primary/50" aria-hidden="true" />
                <p className="text-xs font-bold text-foreground">
                  لم تقدم أي طلبات حتى الآن
                </p>
                <p className="text-[11px] text-muted-foreground">
                  ابدأ بتقديم طلب إجازة أو سلفة أو مرافقين أو خطاب تعريف من مركز الطلبات والاعتمادات
                </p>
                <Button
                  size="sm"
                  onClick={() => onNavigate("/workflows?tab=catalog")}
                  className="mt-1 rounded-full text-xs font-bold h-8 px-4 cursor-pointer"
                >
                  استعراض دليل الطلبات
                </Button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {myRequests.slice(0, 5).map((req) => {
                  const catalog = getRequestCatalogItem(req.type);
                  const badge =
                    REQUEST_STATUS_BADGE[String(req.status)] ??
                    REQUEST_STATUS_BADGE.pending_approval;
                  return (
                    <div
                      key={req.id}
                      onClick={() => onNavigate("/workflows?tab=my_requests")}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 bg-muted/20 px-4 py-3 hover:border-primary/40 hover:bg-card transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[11px] font-bold text-primary">
                            {req.referenceNo}
                          </span>
                          <span className="text-xs font-black text-foreground">
                            {catalog.nameAr}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {String(req.payload?.reason || "—")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-[10px] font-mono text-muted-foreground">
                          مرحلة {req.currentStepIndex}/{req.totalSteps}
                        </span>
                        <Badge className={`rounded-full text-[10px] font-bold ${badge.className}`}>
                          {badge.label}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Left Side Column: My Assigned Schedule + My Personal Documents */}
        <div className="space-y-6">
          {/* My Assigned Shift Schedule */}
          <section className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-foreground">جدول دوامي المعتمد</h2>
                  <p className="text-[10px] text-muted-foreground">مواعيد حضورك وانصرافك</p>
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onNavigate("/attendance")}
                className="text-xs font-bold text-primary h-7 rounded-full px-2.5 cursor-pointer"
              >
                سجل الحضور
              </Button>
            </div>

            <div className="rounded-2xl border border-border/60 bg-muted/25 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">الوردية</span>
                <span className="font-bold text-foreground">
                  {mySchedule.shiftNameAr || "الدوام الرسمي المعتمد"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">أوقات العمل</span>
                <span className="font-mono font-bold text-foreground">
                  {mySchedule.startTimeFormatted} — {mySchedule.endTimeFormatted}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">سماحية التأخير</span>
                <span className="font-bold text-foreground tabular-nums">
                  {mySchedule.graceMinutesArrival} دقيقة
                </span>
              </div>
              {mySchedule.workDays.length > 0 && (
                <div className="pt-1.5 border-t border-border/50 flex flex-wrap gap-1">
                  {mySchedule.workDays.map((dayNum) => {
                    const label =
                      ARABIC_WEEKDAYS.find((w) => w.day === dayNum)?.shortAr ?? String(dayNum);
                    return (
                      <Badge
                        key={dayNum}
                        variant="outline"
                        className="rounded-full text-[10px] bg-card border-border/70 px-2 py-0"
                      >
                        {label}
                      </Badge>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* My Personal Documents Status (Strictly self-only) */}
          <section className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                    myExpiringDocsCount > 0
                      ? "bg-amber-500/10 text-amber-600"
                      : "bg-emerald-500/10 text-emerald-600"
                  }`}
                >
                  {myExpiringDocsCount > 0 ? (
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <h2 className="text-sm font-black text-foreground">وثائقي الشخصية</h2>
                  <p className="text-[10px] text-muted-foreground">
                    حالة الهوية والجواز وعقد العمل
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onNavigate("/documents")}
                className="text-xs font-bold text-primary h-7 rounded-full px-2.5 cursor-pointer"
              >
                <FolderOpen className="h-3.5 w-3.5 me-1" aria-hidden="true" />
                وثائقي
              </Button>
            </div>

            <div className="space-y-2">
              {personalDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-muted/20 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-foreground truncate">{doc.labelAr}</p>
                    <p className="text-[10px] text-muted-foreground font-mono">
                      {doc.expiryDate ? doc.expiryDate.slice(0, 10) : "غير مسجل"}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={`rounded-full text-[10px] font-bold shrink-0 ${
                      doc.status === "expired"
                        ? "border-rose-300 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                        : doc.status === "warning"
                          ? "border-amber-300 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                          : doc.status === "ok"
                            ? "border-emerald-300 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "border-border bg-muted text-muted-foreground"
                    }`}
                  >
                    {doc.status === "expired"
                      ? "منتهية"
                      : doc.status === "warning"
                        ? `متبقي ${doc.daysRemaining} يوم`
                        : doc.status === "ok"
                          ? "سارية"
                          : "—"}
                  </Badge>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
