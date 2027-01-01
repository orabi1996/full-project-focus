import React, { useMemo, useState } from "react";
import {
  Users,
  CheckSquare,
  Clock,
  CalendarDays,
  ArrowUpLeft,
  UserCheck,
  Search,
  Sparkles,
  FileText,
  Smartphone,
  ShieldCheck,
  Timer,
  Landmark,
  AlertCircle,
} from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import { useApprovalInbox } from "../../lib/domains/workflow";
import { useMyLeaveBalances, findPrimaryAnnualLeaveBalance } from "../../lib/domains/leaves";
import { useAttendanceRecords } from "../../lib/domains/attendance";
import { resolveEmployeeWorkSchedule } from "../../lib/domains/shifts/employee-schedule-resolver";
import { getCompanyToday } from "../../lib/utils/timezone-dates";
import { getDefaultHrCartoonAvatar } from "../../lib/utils/hr-cartoon-avatars";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { toast } from "sonner";

interface ManagerTeamDashboardProps {
  onNavigate: (target: string) => void;
}

const REQUEST_TYPE_LABEL_AR: Record<string, string> = {
  leave: "طلب إجازة",
  attendance_correction: "تصحيح بصمة",
  attendance_fix: "تصحيح بصمة",
  overtime: "عمل إضافي",
  permission_request: "استئذان / تصريح",
  loan_advance: "طلب سلفة",
  advance: "طلب سلفة",
  expense_claim: "مطالبة مصروفات",
  expense: "مطالبة مصروفات",
  aid_allowance: "إعانة / بدل",
  dependents_request: "طلب مرافقين",
  salary_certificate: "خطاب تعريف",
  document_request: "طلب وثيقة",
  asset_request: "طلب عهدة",
  shift_swap: "تبديل وردية",
  resignation: "استقالة",
  general: "طلب عام",
};

export const ManagerTeamDashboard: React.FC<ManagerTeamDashboardProps> = ({ onNavigate }) => {
  const {
    company,
    currentUser,
    employees,
    shifts,
    workLocations,
    attendanceRecords: contextAttendance,
    punchInOut,
    openEmployeeProfile,
    isSaving,
  } = useApp();

  const [teamSearch, setTeamSearch] = useState("");
  const companyTz = company?.timezone || "Asia/Riyadh";
  const todayIso = useMemo(() => getCompanyToday(companyTz), [companyTz]);

  // Direct reports strictly scoped to employees whose managerId === currentUser.id
  const directReports = useMemo(() => {
    if (!currentUser?.id) return [];
    return employees.filter(
      (e) =>
        e.managerId === currentUser.id &&
        e.id !== currentUser.id &&
        e.status !== "terminated",
    );
  }, [employees, currentUser?.id]);

  const directReportIds = useMemo(() => new Set(directReports.map((e) => e.id)), [directReports]);

  // Authoritative approval inbox assigned to this manager
  const { data: inboxData, isLoading: isInboxLoading } = useApprovalInbox({
    page: 1,
    pageSize: 10,
  });
  const pendingInbox = inboxData?.data || [];
  const pendingInboxCount = inboxData?.totalCount ?? pendingInbox.length;

  // Today's attendance scoped to direct reports + self
  const { records: liveTodayAttendance } = useAttendanceRecords({
    fromDate: todayIso,
    toDate: todayIso,
  });

  const effectiveTodayRecords = useMemo(() => {
    const source = liveTodayAttendance.length > 0 ? liveTodayAttendance : contextAttendance;
    return source.filter((r) => r.workDate === todayIso && directReportIds.has(r.employeeId));
  }, [liveTodayAttendance, contextAttendance, todayIso, directReportIds]);

  const teamPresentToday = effectiveTodayRecords.filter(
    (r) => r.status === "present" || r.status === "remote",
  ).length;
  const teamLateToday = effectiveTodayRecords.filter((r) => r.status === "late").length;
  const teamOnLeaveCount = directReports.filter((e) => e.status === "on_leave").length;
  const teamProbationCount = directReports.filter((e) => e.status === "probation").length;

  // Manager's own personal shift & leave balance
  const mySchedule = useMemo(
    () =>
      resolveEmployeeWorkSchedule({
        employee: currentUser,
        shifts,
        workLocations,
        company,
      }),
    [currentUser, shifts, workLocations, company],
  );

  const { balances: myLeaveBalances } = useMyLeaveBalances(undefined, currentUser?.id);
  const myAnnualBalance = useMemo(
    () => findPrimaryAnnualLeaveBalance(myLeaveBalances),
    [myLeaveBalances],
  );

  const myTodayRecord = useMemo(() => {
    const source = liveTodayAttendance.length > 0 ? liveTodayAttendance : contextAttendance;
    return source.find((r) => r.workDate === todayIso && r.employeeId === currentUser?.id);
  }, [liveTodayAttendance, contextAttendance, todayIso, currentUser?.id]);

  const filteredTeam = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    if (!q) return directReports.slice(0, 8);
    return directReports
      .filter(
        (e) =>
          `${e.firstNameAr} ${e.lastNameAr}`.toLowerCase().includes(q) ||
          (e.employeeNo || "").toLowerCase().includes(q) ||
          (e.jobTitleAr || "").toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [directReports, teamSearch]);

  const handleQuickPunch = async (type: "in" | "out") => {
    if (isSaving) return;
    const res = await punchInOut(type);
    if (res.success) {
      toast.success(res.message);
    }
  };

  const displayName = currentUser
    ? `${currentUser.firstNameAr || ""} ${currentUser.lastNameAr || ""}`.trim() || "المدير المباشر"
    : "المدير المباشر";

  return (
    <div className="space-y-5" dir="rtl" data-testid="manager-team-dashboard">
      {/* Calm Manager Header */}
      <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <img
            src={
              currentUser?.avatarUrl ||
              getDefaultHrCartoonAvatar(currentUser?.gender, currentUser?.id)
            }
            alt={displayName}
            className="h-13 w-13 rounded-2xl border border-border/70 object-cover shrink-0 bg-muted"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-foreground truncate">
                أهلاً بك، {displayName}
              </h1>
              <Badge
                variant="outline"
                className="rounded-full text-[11px] font-bold bg-primary/10 text-primary border-primary/25"
              >
                لوحة المدير المباشر
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground font-medium mt-0.5 truncate">
              {currentUser?.jobTitleAr || "مدير مباشر"} •{" "}
              {currentUser?.departmentName || company?.legalNameAr || "مدارس الأندلس"} •{" "}
              <span className="font-bold text-foreground">
                فريقك المباشر: {directReports.length} موظف
              </span>
            </p>
          </div>
        </div>

        {/* Personal Quick Punch + Schedule */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground">
            <Timer className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>
              ورديتك: {mySchedule.startTimeFormatted} – {mySchedule.endTimeFormatted}
            </span>
          </div>
          {!myTodayRecord?.actualIn ? (
            <Button
              size="sm"
              disabled={isSaving}
              onClick={() => void handleQuickPunch("in")}
              className="rounded-full text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white h-9 px-4 cursor-pointer"
            >
              تسجيل حضوري
            </Button>
          ) : !myTodayRecord?.actualOut ? (
            <Button
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={() => void handleQuickPunch("out")}
              className="rounded-full text-xs font-bold border-amber-500/40 text-amber-700 dark:text-amber-300 h-9 px-4 cursor-pointer"
            >
              تسجيل انصرافي
            </Button>
          ) : (
            <Badge className="rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 h-9 px-3.5 text-[11px] font-bold">
              تم تسجيل حضورك وانصرافك اليوم
            </Badge>
          )}
          <Button
            size="sm"
            onClick={() => onNavigate("/workflows?tab=inbox")}
            className="rounded-full text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer"
          >
            <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
            صندوق الاعتمادات ({pendingInboxCount})
          </Button>
        </div>
      </div>

      {/* 4 Team-Only KPI Cards (Zero org payroll / Saudization / 40-branch financials) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate("/employees")}
          data-testid="manager-kpi-team-count"
          className="classera-kpi-card p-4 text-start hover:border-primary/40 transition-colors cursor-pointer flex items-center justify-between"
        >
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">فريقي المباشر</span>
            <p className="text-2xl font-black text-foreground mt-0.5 font-mono">
              {directReports.length}
            </p>
            <span className="text-[10px] text-muted-foreground">موظف تحت إشرافك</span>
          </div>
          <div className="h-10 w-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("/workflows?tab=inbox")}
          data-testid="manager-kpi-pending-approvals"
          className="classera-kpi-card p-4 text-start hover:border-amber-500/40 transition-colors cursor-pointer flex items-center justify-between"
        >
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">بانتظار اعتمادك</span>
            <p className="text-2xl font-black text-amber-600 mt-0.5 font-mono">
              {pendingInboxCount}
            </p>
            <span className="text-[10px] text-muted-foreground">طلبات فريقك المعلّقة</span>
          </div>
          <div className="h-10 w-10 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
            <CheckSquare className="h-5 w-5" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("/attendance")}
          data-testid="manager-kpi-team-attendance"
          className="classera-kpi-card p-4 text-start hover:border-emerald-500/40 transition-colors cursor-pointer flex items-center justify-between"
        >
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">حضور الفريق اليوم</span>
            <p className="text-2xl font-black text-emerald-600 mt-0.5 font-mono">
              {teamPresentToday + teamLateToday}
            </p>
            <span className="text-[10px] text-muted-foreground">
              {teamLateToday > 0 ? `منهم ${teamLateToday} تأخير` : "سجل حضور اليوم"}
            </span>
          </div>
          <div className="h-10 w-10 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("/leaves")}
          data-testid="manager-kpi-team-leaves"
          className="classera-kpi-card p-4 text-start hover:border-sky-500/40 transition-colors cursor-pointer flex items-center justify-between"
        >
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">
              إجازات وتجربة الفريق
            </span>
            <p className="text-2xl font-black text-sky-600 mt-0.5 font-mono">
              {teamOnLeaveCount + teamProbationCount}
            </p>
            <span className="text-[10px] text-muted-foreground">
              {teamOnLeaveCount} في إجازة • {teamProbationCount} فترة تجربة
            </span>
          </div>
          <div className="h-10 w-10 rounded-2xl bg-sky-500/10 text-sky-600 flex items-center justify-center">
            <CalendarDays className="h-5 w-5" aria-hidden="true" />
          </div>
        </button>
      </div>

      {/* Main 2-Column Workspace: Pending Approvals Inbox + Direct Team Roster */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Pending Team Approvals Inbox */}
        <section
          className="xl:col-span-6 rounded-3xl border border-border/80 bg-card p-5 shadow-2xs space-y-4"
          data-testid="manager-pending-inbox-card"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
                <CheckSquare className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-black text-foreground">صندوق اعتمادات فريقي</h2>
                <p className="text-[11px] text-muted-foreground">
                  الطلبات الموجهة لك للاعتماد ومعاينة المرفقات
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onNavigate("/workflows?tab=inbox")}
              className="rounded-full text-xs font-bold text-primary gap-1 cursor-pointer"
            >
              عرض الكل
              <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>

          {isInboxLoading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 rounded-2xl bg-muted/50 animate-pulse" />
              ))}
            </div>
          ) : pendingInbox.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/70 bg-muted/20 py-10 px-4 text-center space-y-1.5">
              <ShieldCheck className="h-8 w-8 text-emerald-500 mx-auto" aria-hidden="true" />
              <p className="text-xs font-bold text-foreground">
                لا توجد طلبات معلّقة بانتظار اعتمادك حالياً
              </p>
              <p className="text-[11px] text-muted-foreground">
                بمجرد رفع أي عضو من فريقك المباشر لطلب إجازة أو عمل إضافي أو تصحيح بصمة سيظهر هنا فوراً.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {pendingInbox.slice(0, 6).map((req) => (
                <div
                  key={req.id}
                  className="py-3 flex items-center justify-between gap-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-foreground truncate">
                        {req.requesterName || "موظف"}
                      </span>
                      <Badge
                        variant="outline"
                        className="rounded-full text-[10px] font-bold bg-primary/5 text-primary border-primary/20"
                      >
                        {REQUEST_TYPE_LABEL_AR[String(req.type)] || String(req.type)}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {req.referenceNo} •{" "}
                      {String(req.payload?.reason || req.payload?.serviceTitleAr || "طلب قيد الاعتماد")}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onNavigate("/workflows?tab=inbox")}
                    className="rounded-full text-[11px] font-bold h-8 px-3 shrink-0 cursor-pointer"
                  >
                    مراجعة
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Direct Reports Quick Roster */}
        <section
          className="xl:col-span-6 rounded-3xl border border-border/80 bg-card p-5 shadow-2xs space-y-4"
          data-testid="manager-direct-reports-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <UserCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-black text-foreground">
                  دليل فريقي المباشر ({directReports.length})
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  بيانات وظيفية وتشغيلية فقط — الرواتب والبيانات البنكية محمية
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative w-full sm:w-44">
                <Search
                  className="absolute start-2.5 top-2 h-3.5 w-3.5 text-muted-foreground pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={teamSearch}
                  onChange={(e) => setTeamSearch(e.target.value)}
                  placeholder="ابحث بالاسم أو الرقم..."
                  className="w-full h-8 rounded-full border border-border/80 bg-muted/30 ps-8 pe-3 text-[11px] focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onNavigate("/employees")}
                className="rounded-full text-xs font-bold text-primary gap-1 shrink-0 cursor-pointer"
              >
                عرض الكل
                <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {filteredTeam.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/70 bg-muted/20 py-10 text-center text-xs text-muted-foreground">
              <AlertCircle className="h-6 w-6 mx-auto mb-1.5 opacity-60" aria-hidden="true" />
              لا توجد نتائج مطابقة داخل فريقك المباشر
            </div>
          ) : (
            <div className="divide-y divide-border/50 max-h-[340px] overflow-y-auto pe-1">
              {filteredTeam.map((emp) => (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => onNavigate(`/employees/${emp.id}`)}
                  className="w-full py-2.5 px-2 -mx-2 rounded-2xl hover:bg-muted/50 transition-colors flex items-center justify-between gap-3 text-start cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={emp.avatarUrl || getDefaultHrCartoonAvatar(emp.gender, emp.id)}
                      alt={emp.firstNameAr}
                      className="h-8 w-8 rounded-full border border-border/70 object-cover shrink-0 bg-muted"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">
                        {emp.firstNameAr} {emp.lastNameAr}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        <span className="font-mono">{emp.employeeNo}</span> •{" "}
                        {emp.jobTitleAr || "موظف"}
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className={`rounded-full text-[10px] font-bold shrink-0 ${
                      emp.status === "on_leave"
                        ? "bg-amber-500/10 text-amber-700 border-amber-300"
                        : emp.status === "probation"
                          ? "bg-sky-500/10 text-sky-700 border-sky-300"
                          : "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                    }`}
                  >
                    {emp.status === "on_leave"
                      ? "في إجازة"
                      : emp.status === "probation"
                        ? "فترة تجربة"
                        : "نشط"}
                  </Badge>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Manager's Own Personal Quick Access Strip */}
      <section className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-2xl bg-sky-500/10 text-sky-600 flex items-center justify-center">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-black text-foreground">
                خدماتي الشخصية كموظف
              </h3>
              <p className="text-[11px] text-muted-foreground">
                رصيد إجازتك السنوية المتاح:{" "}
                <span className="font-mono font-bold text-foreground">
                  {myAnnualBalance ? Number(myAnnualBalance.availableBalance ?? 0) : 0} يوم
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigate("/workflows?tab=catalog")}
              className="rounded-full text-xs font-bold gap-1.5 h-8 px-3.5 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              تقديم طلب شخصي
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigate("/workflows?tab=loans")}
              className="rounded-full text-xs font-bold gap-1.5 h-8 px-3.5 cursor-pointer"
            >
              <Landmark className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              سلفي الشخصية
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigate("/ess")}
              className="rounded-full text-xs font-bold gap-1.5 h-8 px-3.5 cursor-pointer"
            >
              <Smartphone className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
              الخدمة الذاتية (ESS)
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
};
