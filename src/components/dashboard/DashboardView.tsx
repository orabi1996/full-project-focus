import React, { useState, useMemo, useEffect } from "react";
import { useAuth } from "../../lib/auth/AuthContext";
import { useApp } from "../../lib/context/AppContext";
import {
  Users,
  UserCheck,
  CalendarDays,
  Clock,
  Wallet,
  AlertCircle,
  CheckCircle2,
  ArrowUpRight,
  Layers,
  Activity,
  ShieldCheck,
  ShieldAlert,
  XCircle,
  Search,
  RefreshCw,
  FolderOpen,
  Calendar,
  Building2,
  Globe,
  FileSpreadsheet,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { toast } from "sonner";
import { HrProactiveAlertsRadar } from "./HrProactiveAlertsRadar";
import { ExecutiveComplianceOverviewCard } from "./ExecutiveComplianceOverviewCard";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import {
  useDashboardAnalytics,
  getDefaultDashboardFilters,
  getCompanyToday,
} from "../../lib/domains/dashboard";
import { calculateWeightedNitaqatRate } from "../../lib/domains/country-packs";
import type {
  DashboardFilters,
  DashboardPeriodPreset,
} from "../../lib/domains/dashboard/dashboard-types";

// ─── Period Presets ─────────────────────────────────────────────────────────
const PERIOD_PRESETS: { value: DashboardPeriodPreset; labelAr: string; labelEn: string }[] = [
  { value: "today",     labelAr: "اليوم", labelEn: "Today" },
  { value: "last7",     labelAr: "آخر 7 أيام", labelEn: "Last 7 days" },
  { value: "last30",    labelAr: "آخر 30 يوم", labelEn: "Last 30 days" },
  { value: "thisMonth", labelAr: "هذا الشهر", labelEn: "This month" },
  { value: "prevMonth", labelAr: "الشهر الماضي", labelEn: "Last month" },
];

function buildFiltersFromPreset(
  preset: DashboardPeriodPreset,
  timezone: string = "Asia/Riyadh",
): DashboardFilters {
  const todayStr = getCompanyToday(timezone);
  const today = new Date(todayStr + "T00:00:00Z");
  const fmt = (d: Date) => d.toISOString().split("T")[0]!;

  switch (preset) {
    case "today":
      return { preset, startDate: todayStr, endDate: todayStr };
    case "last7": {
      const s = new Date(today);
      s.setUTCDate(today.getUTCDate() - 6);
      return { preset, startDate: fmt(s), endDate: todayStr };
    }
    case "last30": {
      const s = new Date(today);
      s.setUTCDate(today.getUTCDate() - 29);
      return { preset, startDate: fmt(s), endDate: todayStr };
    }
    case "thisMonth": {
      const s = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
      return { preset, startDate: fmt(s), endDate: todayStr };
    }
    case "prevMonth": {
      const s = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
      const e = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
      return { preset, startDate: fmt(s), endDate: fmt(e) };
    }
    default:
      return getDefaultDashboardFilters(timezone);
  }
}

// ─── Unavailability indicator ───────────────────────────────────────────────
const Unavailable: React.FC<{ reason?: string }> = ({ reason }) => (
  <span className="text-muted-foreground font-medium text-xs">
    {reason === "unauthorized" ? "غير مخوّل" : "غير متاح"}
  </span>
);

// ─── Loading skeleton ────────────────────────────────────────────────────────
const MetricSkeleton: React.FC = () => (
  <div className="h-7 w-20 rounded-lg bg-muted animate-pulse" />
);

const DASHBOARD_METRICS = [
  { id: "employees", ar: "الموظفون", en: "Employees" },
  { id: "attendance", ar: "الحضور", en: "Attendance" },
  { id: "localization", ar: "التوطين", en: "Localization" },
  { id: "approvals", ar: "الاعتمادات", en: "Approvals" },
  { id: "payroll", ar: "الرواتب", en: "Payroll" },
  { id: "documents", ar: "تنبيهات الوثائق", en: "Document alerts" },
] as const;
type DashboardMetricId = (typeof DASHBOARD_METRICS)[number]["id"];

// ─── Main Component ──────────────────────────────────────────────────────────
export const DashboardView: React.FC<{ onNavigate: (tabId: string) => void }> = ({
  onNavigate,
}) => {
  const {
    t,
    language,
    company,
    employees,
    orgUnits,
    auditLogs,
    punchInOut,
    openEmployeeProfile,
    approveRequest,
    rejectRequest,
    isSaving,
  } = useApp();

  const { user, isDemo } = useAuth();
  const preferenceKey = isDemo
    ? "focus:dashboard-metrics:v1:demo"
    : user?.id && company?.id
      ? `focus:dashboard-metrics:v1:${user.id}:${company.id}`
      : null;
  const [preferences, setPreferences] = useState<{
    key: string | null;
    hidden: DashboardMetricId[];
  }>({ key: null, hidden: [] });
  const hiddenMetrics = preferences.key === preferenceKey ? preferences.hidden : [];

  useEffect(() => {
    let hidden: DashboardMetricId[] = [];
    if (preferenceKey) {
      try {
        const saved: unknown = JSON.parse(localStorage.getItem(preferenceKey) ?? "[]");
        if (Array.isArray(saved)) {
          hidden = DASHBOARD_METRICS.filter(({ id }) => saved.includes(id)).map(({ id }) => id);
        }
      } catch {
        // The dashboard still works when storage is blocked or corrupted.
      }
    }
    setPreferences({ key: preferenceKey, hidden });
  }, [preferenceKey]);

  function saveMetrics(hidden: DashboardMetricId[]) {
    setPreferences({ key: preferenceKey, hidden });
    if (preferenceKey) {
      try {
        localStorage.setItem(preferenceKey, JSON.stringify(hidden));
      } catch {
        // Keep the selection for this visit even when storage is blocked.
      }
    }
  }

  const companyTimezone = company?.timezone || "Asia/Riyadh";

  // ── Period Filter State ────────────────────────────────────────────────────
  const [filters, setFilters] = useState<DashboardFilters>(() =>
    getDefaultDashboardFilters(companyTimezone),
  );

  const handlePreset = (preset: DashboardPeriodPreset) => {
    setFilters(buildFiltersFromPreset(preset, companyTimezone));
  };

  // ── Analytics from server-side RPCs ───────────────────────────────────────
  const {
    data: analytics,
    trend: trendData,
    integrationHealth,
    isLoading: analyticsLoading,
    isError: analyticsError,
    isRefreshing,
    refetch,
  } = useDashboardAnalytics(filters, companyTimezone);

  // ── Search & Filter for Approvals Stream ──────────────────────────────────
  const [taskSearch, setTaskSearch] = useState("");
  const [taskCategoryFilter, setTaskCategoryFilter] = useState("all");

  // Pending approvals & actionable items: derived directly from server analytics
  const pendingApprovalsData = analytics?.pendingApprovals;
  const pendingCount = pendingApprovalsData?.count ?? 0;
  const actionableRequests = useMemo(
    () => pendingApprovalsData?.items ?? [],
    [pendingApprovalsData?.items],
  );

  const filteredPendingTasks = useMemo(() => {
    return actionableRequests.filter((r) => {
      const matchesSearch =
        r.requesterName.toLowerCase().includes(taskSearch.toLowerCase()) ||
        r.referenceNo.toLowerCase().includes(taskSearch.toLowerCase());
      const matchesCat = taskCategoryFilter === "all" || r.type === taskCategoryFilter;
      return matchesSearch && matchesCat;
    });
  }, [actionableRequests, taskSearch, taskCategoryFilter]);

  // ── Derived from analytics ─────────────────────────────────────────────────
  const headcount = analytics?.headcount;
  const attendance = analytics?.attendance;
  const payroll = analytics?.payroll;
  const documents = analytics?.documents;
  const leaveRoster = analytics?.leaveRoster ?? [];

  // Saudization: from authoritative nationality data — NO Nitaqat band label
  const saudiCount = headcount?.saudiCount ?? 0;
  const nonSaudiCount = headcount?.nonSaudiCount ?? 0;
  const unknownNationalityCount = headcount?.unknownNationalityCount ?? 0;
  const activeCount = headcount?.activeCount ?? 0;

  const saudizationRate =
    activeCount > 0 ? ((saudiCount / activeCount) * 100).toFixed(1) : "0";

  // 2026 MHRSD Weighted Nitaqat metric (4,000+ SAR = 1.0, 3,000–3,999 SAR = 0.5, <3,000 SAR = 0.0)
  const weightedNitaqat = useMemo(() => {
    const employedActive = employees.filter((e) =>
      ["active", "probation", "on_leave"].includes(e.status),
    );
    return calculateWeightedNitaqatRate(
      employedActive.map((e) => ({
        nationality: e.nationality,
        basicSalary: e.basicSalary,
        housingAllowance: e.housingAllowance,
        totalSalary: e.totalSalary,
      })),
    );
  }, [employees]);

  // Real pie data: Never mutate 0 to 1
  const saudizationPieData = useMemo(() => {
    const data = [
      { name: "موظفون سعوديون", value: saudiCount, color: "#004BCE" },
      { name: "موظفون مقيمون", value: nonSaudiCount, color: "#10b981" },
    ];
    if (unknownNationalityCount > 0) {
      data.push({ name: "جنسية غير محددة", value: unknownNationalityCount, color: "#94a3b8" });
    }
    return data.filter((d) => d.value > 0);
  }, [saudiCount, nonSaudiCount, unknownNationalityCount]);

  // Attendance trend chart data
  const attendanceTrendData = useMemo(() => {
    if (!trendData?.available || !trendData.trend.length) return [];
    return trendData.trend.map((d) => ({
      day: d.dayLabelAr.trim(),
      present: d.present,
      late: d.late,
      absent: d.absent,
    }));
  }, [trendData]);

  // Department distribution: real headcount only, no fabricated budget amounts
  const departmentDistributionData = orgUnits.map((unit) => ({
    name:
      language === "ar"
        ? unit.nameAr.replace("قطاع ", "").replace("إدارة ", "").replace("الإدارة العامة لـ", "")
        : unit.nameEn,
    count: unit.employeeCount,
  }));

  // Document alert total for KPI badge (only when authorized)
  const docAlertTotal = documents?.available
    ? documents.expired + documents.within7d + documents.within30d
    : 0;
  const docCriticalTotal = documents?.available
    ? documents.expired + documents.within7d
    : 0;

  // Integration health: directly sourced from integrationHealth query
  const integrationPlatforms = integrationHealth?.platforms ?? [];

  // Attendance rate display
  const attendanceRateFormatted =
    attendance?.available && attendance.eligible && attendance.eligible > 0
      ? `${Math.round(((attendance.present ?? 0) / attendance.eligible) * 100)}%`
      : null;

  // ── Quick Action Handlers ─────────────────────────────────────────────────
  const handleQuickPunch = async (type: "in" | "out") => {
    if (isSaving) return;
    const res = await punchInOut(type);
    if (res.success) toast.success(res.message);
  };

  const handleDirectApprove = async (id: string, requesterName: string) => {
    if (isSaving) return;
    const saved = await approveRequest(id, "تم الاعتماد الفوري عبر لوحة القيادة التنفيذية");
    if (!saved) return;
    toast.success(`تم اعتماد طلب (${requesterName}) بنجاح`);
    refetch();
  };

  const handleDirectReject = async (id: string, requesterName: string) => {
    if (isSaving) return;
    const saved = await rejectRequest(id, "تم الرفض عبر لوحة القيادة لعدم استيفاء الشروط");
    if (!saved) return;
    toast.info(`تم رفض طلب (${requesterName})`);
    refetch();
  };

  // ── Date display ──────────────────────────────────────────────────────────
  const todayFormatted = new Date().toLocaleDateString(language === "ar" ? "ar-SA" : "en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: companyTimezone,
  });

  const payrollPeriodLabel = payroll?.period
    ? new Date(payroll.period + "-01").toLocaleDateString(language === "ar" ? "ar-SA" : "en-US", {
        year: "numeric",
        month: "long",
      })
    : null;

  return (
    <div className="focus-dashboard min-w-0 w-full space-y-6">
      <header className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
        <div className="flex flex-col justify-between gap-6 bg-linear-to-br from-primary/10 via-transparent to-transparent p-5 sm:p-8 xl:flex-row xl:items-end">
          <div className="min-w-0 space-y-3">
            <p className="text-sm font-semibold text-primary">
              {language === "ar" ? company.legalNameAr : company.legalNameEn || company.legalNameAr}
            </p>
            <h1 className="focus-dashboard-title text-3xl font-bold leading-tight text-foreground sm:text-5xl">
              {language === "ar" ? "لوحة المؤشرات" : "HR dashboard"}
            </h1>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Calendar className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              {todayFormatted}
            </p>
          </div>

          {/* Period Selector + Quick Launchers */}
          <div className="flex flex-col items-start xl:items-end gap-3">
            {/* Period Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              {PERIOD_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => handlePreset(p.value)}
                  aria-pressed={filters.preset === p.value}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                    filters.preset === p.value
                      ? "bg-primary text-primary-foreground border-primary shadow-sm"
                      : "bg-muted/60 text-muted-foreground border-border/70 hover:bg-muted"
                  }`}
                >
                  {language === "ar" ? p.labelAr : p.labelEn}
                </button>
              ))}
              <button
                type="button"
                onClick={refetch}
                className="p-1.5 rounded-full border border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted transition-all cursor-pointer"
                title="تحديث البيانات"
                aria-label={language === "ar" ? "تحديث البيانات" : "Refresh dashboard"}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                onClick={() => handleQuickPunch("in")}
                className="rounded-2xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs gap-2 shadow-sm px-4 h-11 cursor-pointer transition-all hover:scale-[1.02]"
              >
                <Clock className="h-4 w-4" />
                {language === "ar" ? "تسجيل حضور وانصراف" : "Record attendance"}
              </Button>

              <Button
                onClick={() => onNavigate("workflow")}
                variant="outline"
                className="rounded-2xl font-bold text-xs gap-2 px-4 h-11 border-border/80 hover:bg-muted/70 cursor-pointer shadow-2xs relative"
              >
                <AlertCircle className="h-4 w-4 text-amber-500" />
                {language === "ar" ? "الطلبات المعلقة" : "Pending requests"}
                {pendingCount > 0 && (
                  <span className="rounded-full bg-amber-500 text-white font-mono text-[10px] font-black px-1.5 py-0.2">
                    {pendingCount}
                  </span>
                )}
              </Button>

              <Button
                onClick={() => onNavigate("payroll")}
                variant="outline"
                className="rounded-2xl font-bold text-xs gap-2 px-4 h-11 border-border/80 hover:bg-muted/70 cursor-pointer shadow-2xs text-purple-700 dark:text-purple-400 hover:text-purple-800"
              >
                <Wallet className="h-4 w-4" />
                {language === "ar" ? "مسير الرواتب" : "Payroll"}
              </Button>

              <Button
                onClick={() => onNavigate("employees")}
                variant="ghost"
                className="rounded-2xl font-bold text-xs gap-2 px-3.5 h-11 hover:bg-muted/70 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Users className="h-4 w-4" />
                {language === "ar" ? "دليل الموظفين" : "Employee directory"}
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* Executive Compliance, Branches, Payroll, GOSI & 90-Day Document Radar Overview */}
      <ExecutiveComplianceOverviewCard />

      {/* Executive Proactive HR Compliance & Payroll-Hold Alerts Radar */}
      <HrProactiveAlertsRadar employees={employees} />

      {analyticsError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-foreground">
          <span>{language === "ar" ? "تعذّر تحميل بعض مؤشرات اللوحة." : "Some dashboard metrics could not be loaded."}</span>
          <Button variant="outline" size="sm" disabled={isRefreshing} onClick={refetch}>
            {language === "ar" ? "إعادة المحاولة" : "Try again"}
          </Button>
        </div>
      )}

      <section aria-labelledby="dashboard-metrics-heading" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id="dashboard-metrics-heading" className="text-lg font-bold">
            {language === "ar" ? "المؤشرات الرئيسية" : "Key metrics"}
          </h2>
          <details className="rounded-xl border border-border bg-card px-3 py-2 text-sm">
            <summary className="cursor-pointer font-semibold">
              <SlidersHorizontal className="me-2 inline size-4" aria-hidden="true" />
              {language === "ar" ? "تخصيص المؤشرات" : "Customize metrics"}
            </summary>
            <div className="mt-3 grid gap-2">
              {DASHBOARD_METRICS.map(({ id, ar, en }) => {
                const hidden = hiddenMetrics.includes(id);
                return (
                  <label key={id} className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={!hidden}
                      onChange={() => saveMetrics(
                        hidden ? hiddenMetrics.filter((metric) => metric !== id) : [...hiddenMetrics, id],
                      )}
                    />
                    {language === "ar" ? ar : en}
                  </label>
                );
              })}
              <Button variant="outline" size="sm" onClick={() => saveMetrics([])}>
                {language === "ar" ? "إعادة الافتراضي" : "Restore defaults"}
              </Button>
            </div>
          </details>
        </div>
        {hiddenMetrics.length === DASHBOARD_METRICS.length && (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            {language === "ar" ? "اختر مؤشرات من قائمة التخصيص لعرضها هنا." : "Choose metrics in Customize metrics to show them here."}
          </p>
        )}
      {/* 2. 6-Column High-Impact KPI Metric Grid */}
      <div className="dashboard-metrics grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-4">
        {/* Metric 1: Total Employees */}
        <div
          hidden={hiddenMetrics.includes("employees")}
          onClick={() => onNavigate("employees")}
          className="classera-kpi-card group p-4 md:p-5 shadow-xs transition-all duration-200 cursor-pointer hover:border-primary/50"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted-foreground">
              {t.dashboard.totalEmployees}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary group-hover:scale-110 transition-transform">
              <Users className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            {analyticsLoading ? (
              <MetricSkeleton />
            ) : headcount?.available ? (
              <>
                <span className="text-2xl md:text-3xl font-black text-foreground">{headcount.activeCount ?? 0}</span>
                {headcount.newHires != null && headcount.newHires > 0 && (
                  <span className="text-[10px] font-bold text-emerald-600 flex items-center bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded-full">
                    <ArrowUpRight className="h-3 w-3" /> +{headcount.newHires}
                  </span>
                )}
              </>
            ) : (
              <Unavailable reason={headcount?.reasonUnavailable} />
            )}
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground font-medium truncate">
            {headcount?.available && headcount.newHires != null
              ? `${headcount.newHires} تعيين جديد في الفترة`
              : "إجمالي الكوادر الموظفة"}
          </p>
        </div>

        {/* Metric 2: Live Attendance */}
        <div
          hidden={hiddenMetrics.includes("attendance")}
          onClick={() => onNavigate("attendance")}
          className="classera-kpi-card group p-4 md:p-5 shadow-xs transition-all duration-200 cursor-pointer hover:border-emerald-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted-foreground">الانضباط والحضور اليوم</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 group-hover:scale-110 transition-transform">
              <UserCheck className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            {analyticsLoading ? (
              <MetricSkeleton />
            ) : attendance?.available ? (
              <>
                <span className="text-2xl md:text-3xl font-black text-foreground">
                  {attendance.present ?? 0} / {attendance.eligible ?? 0}
                </span>
                {attendanceRateFormatted && (
                  <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded-full">
                    {attendanceRateFormatted}
                  </span>
                )}
              </>
            ) : (
              <Unavailable reason={attendance?.reasonUnavailable} />
            )}
          </div>
          <p className="mt-1 text-[10px] text-amber-600 font-bold truncate">
            {attendance?.available
              ? `${attendance.late ?? 0} متأخرين • ${attendance.absent ?? 0} غياب`
              : "—"}
          </p>
        </div>

        {/* Metric 3: Saudization Rate (no Nitaqat band) */}
        <div
          hidden={hiddenMetrics.includes("localization")}
          onClick={() => onNavigate("reports")}
          className="classera-kpi-card group p-4 md:p-5 shadow-xs transition-all duration-200 cursor-pointer hover:border-emerald-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted-foreground">نسبة التوطين</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 group-hover:scale-110 transition-transform">
              <ShieldCheck className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            {analyticsLoading ? (
              <MetricSkeleton />
            ) : headcount?.available ? (
              <span className="text-2xl md:text-3xl font-black text-emerald-600">{saudizationRate}%</span>
            ) : (
              <Unavailable reason={headcount?.reasonUnavailable} />
            )}
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground font-medium truncate">
            {headcount?.available
              ? `${saudiCount} مواطن • ${nonSaudiCount} مقيم`
              : "نسبة السعوديين"}
          </p>
          {headcount?.available && weightedNitaqat.totalEmployees > 0 && (
            <p
              className="mt-1 text-[10px] font-bold text-primary font-mono truncate"
              title="نسبة التوطين الموزونة وفق أوزان نطاقات 2026: أجر ≥ 4,000 ر.س = 1.0 | 3,000–3,999 ر.س = 0.5 | أقل من 3,000 ر.س = 0.0"
            >
              نطاقات الموزون 2026: {weightedNitaqat.weightedRate.toFixed(1)}%
            </p>
          )}
        </div>

        {/* Metric 4: Urgent Approvals */}
        <div
          hidden={hiddenMetrics.includes("approvals")}
          onClick={() => onNavigate("workflow")}
          className="classera-kpi-card group p-4 md:p-5 shadow-xs transition-all duration-200 cursor-pointer hover:border-amber-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted-foreground">طلبات بانتظار القرار</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 group-hover:scale-110 transition-transform">
              <AlertCircle className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl md:text-3xl font-black text-amber-600">{pendingCount}</span>
            {pendingCount > 0 && (
              <Badge variant="destructive" className="text-[9px] h-4.5 rounded-full px-1.5 font-black">
                عاجل
              </Badge>
            )}
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground font-medium truncate">
            تتطلب تدخلك واتخاذ قرار
          </p>
        </div>

        {/* Metric 5: Payroll & WPS */}
        <div
          hidden={hiddenMetrics.includes("payroll")}
          onClick={() => onNavigate("payroll")}
          className="classera-kpi-card group p-4 md:p-5 shadow-xs transition-all duration-200 cursor-pointer hover:border-purple-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted-foreground">مسير الرواتب (WPS)</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/10 text-purple-600 group-hover:scale-110 transition-transform">
              <Wallet className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            {analyticsLoading ? (
              <MetricSkeleton />
            ) : payroll?.available && payroll.netTotal != null ? (
              <span className="text-xl md:text-2xl font-black text-foreground">
                {(payroll.netTotal / 1000).toFixed(1)}K{" "}
                <span className="text-xs font-normal text-muted-foreground">{t.currency}</span>
              </span>
            ) : payroll?.available === false ? (
              <Unavailable reason={payroll?.reasonUnavailable} />
            ) : (
              <span className="text-lg font-black text-muted-foreground">—</span>
            )}
          </div>
          <p className="mt-1 text-[10px] text-purple-600 font-bold truncate">
            {payroll?.available && payrollPeriodLabel
              ? `${payrollPeriodLabel} • ${payroll.status === "paid" ? "مدفوع" : payroll.status === "confirmed_locked" ? "معتمد ومقفل" : "قيد المراجعة"}`
              : "صافي مسير الرواتب"}
          </p>
        </div>

        {/* Metric 6: Compliance & Document Alerts */}
        <div
          hidden={hiddenMetrics.includes("documents")}
          onClick={() => onNavigate("documents")}
          className="classera-kpi-card group p-4 md:p-5 shadow-xs transition-all duration-200 cursor-pointer hover:border-amber-500/50"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-muted-foreground">رادار الامتثال والوثائق</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 group-hover:scale-110 transition-transform">
              <ShieldAlert className="h-4.5 w-4.5" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            {analyticsLoading ? (
              <MetricSkeleton />
            ) : documents?.available ? (
              <>
                <span className={`text-2xl md:text-3xl font-black ${docAlertTotal > 0 ? "text-rose-600" : "text-muted-foreground"}`}>
                  {docAlertTotal}
                </span>
                {docCriticalTotal > 0 && (
                  <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 rounded-full text-[9px] px-1.5 font-black">
                    {docCriticalTotal} حرجة
                  </Badge>
                )}
              </>
            ) : (
              <Unavailable reason={documents?.reasonUnavailable} />
            )}
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground font-medium truncate">
            {documents?.available
              ? `منتهية: ${documents.expired} • تنتهي قريباً: ${documents.within30d}`
              : "وثائق تستحق المتابعة"}
          </p>
        </div>
      </div>

      </section>

      {/* 3. Master 12-Column Responsive Workspace Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left / Main Operational Stream (8 Columns) */}
        <div className="xl:col-span-8 space-y-6">
          {/* Card A: 7-Day Attendance Performance Trends */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Activity className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm md:text-base font-black text-foreground">
                    مؤشر الالتزام بالحضور والانصراف
                  </h2>
                  <p className="text-[11px] text-muted-foreground font-medium">
                    {trendData?.available
                      ? `آخر ${trendData.days ?? 7} أيام — بيانات فعلية مسجلة`
                      : "بيانات حضور يومية"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onNavigate("attendance")}
                  className="rounded-full text-xs font-bold h-8 px-3.5 border-border/80 cursor-pointer"
                >
                  السجل التفصيلي
                </Button>
              </div>
            </div>

            {analyticsLoading ? (
              <div className="h-64 w-full flex items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : !trendData?.available ? (
              <div className="h-64 w-full flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <ShieldAlert className="h-8 w-8 opacity-30" />
                <p className="text-sm font-medium">
                  {trendData?.reasonUnavailable === "unauthorized"
                    ? "غير مخوّل لعرض بيانات الحضور التنظيمية"
                    : "بيانات الحضور غير متاحة"}
                </p>
              </div>
            ) : attendanceTrendData.length === 0 ? (
              <div className="h-64 w-full flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <Activity className="h-8 w-8 opacity-30" />
                <p className="text-sm font-medium">لا توجد سجلات حضور مسجلة في الفترة المحددة</p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={attendanceTrendData}
                    margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="presentGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#004BCE" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#004BCE" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="lateGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(255, 255, 255, 0.95)",
                        borderRadius: "12px",
                        border: "1px solid #e2e8f0",
                        fontSize: "12px",
                        boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px", paddingTop: "8px" }} />
                    <Area
                      type="monotone"
                      dataKey="present"
                      name="حضور في الموعد"
                      stroke="#004BCE"
                      fillOpacity={1}
                      fill="url(#presentGrad)"
                      strokeWidth={2.5}
                    />
                    <Area
                      type="monotone"
                      dataKey="late"
                      name="تأخير"
                      stroke="#f59e0b"
                      fillOpacity={1}
                      fill="url(#lateGrad)"
                      strokeWidth={2.5}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Card B: Department Headcount Distribution (NO fake budget) */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-600">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm md:text-base font-black text-foreground">
                    توزيع الكوادر الوظيفية عبر الإدارات
                  </h2>
                  <p className="text-[11px] text-muted-foreground font-medium">
                    متابعة توزيع الملاكات الوظيفية لكل قطاع
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onNavigate("organization")}
                className="text-xs text-primary font-bold hover:bg-secondary h-8 rounded-full px-3.5 self-start sm:self-auto cursor-pointer"
              >
                الهيكل التنظيمي الكامل
              </Button>
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={departmentDistributionData}
                  margin={{ top: 10, right: 10, left: -10, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(value: unknown) => [`${value} موظف`, "عدد الكوادر"]}
                    contentStyle={{
                      backgroundColor: "rgba(255, 255, 255, 0.95)",
                      borderRadius: "12px",
                      border: "1px solid #e2e8f0",
                      fontSize: "12px",
                      boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
                    }}
                  />
                  <Bar dataKey="count" name="عدد الكوادر" fill="#004BCE" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Card C: Actionable Decision Center (Directly Aligned with Server Authorization) */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-border/60 pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600">
                    <AlertCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm md:text-base font-black text-foreground flex items-center gap-2">
                      صندوق المعاملات والقرارات الفورية
                      {pendingCount > 0 && (
                        <Badge className="bg-amber-500 text-white rounded-full text-[10px] h-5 px-2">
                          {pendingCount} بانتظار الاعتماد
                        </Badge>
                      )}
                    </h2>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      اتخاذ قرار مباشر (اعتماد أو رفض فوري) وتحديث مسار الطلب لحظياً
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-44">
                  <Search className="absolute right-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <input
                    type="text"
                    value={taskSearch}
                    onChange={(e) => setTaskSearch(e.target.value)}
                    placeholder="بحث باسم أو رقم..."
                    className="w-full h-8 rounded-full border border-border/80 bg-muted/40 pr-8 pl-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <select
                  value={taskCategoryFilter}
                  onChange={(e) => setTaskCategoryFilter(e.target.value)}
                  className="h-8 rounded-full border border-border/80 bg-muted/40 px-3 text-xs font-medium focus:bg-card focus:outline-none"
                >
                  <option value="all">كل الأنواع</option>
                  <option value="leave">إجازات</option>
                  <option value="attendance_fix">تصحيح بصمة</option>
                  <option value="expense">مصروفات</option>
                  <option value="advance">سلف رواتب</option>
                </select>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onNavigate("workflow")}
                  className="rounded-full text-xs font-bold h-8 px-3 border-border/80 cursor-pointer"
                >
                  كل الطلبات
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs">
                <thead className="border-b border-border/60 bg-muted/40 font-bold text-muted-foreground">
                  <tr>
                    <th className="py-3 px-4 text-start">رقم الطلب والنوع</th>
                    <th className="py-3 px-4 text-start">مقدم الطلب</th>
                    <th className="py-3 px-4 text-start">التفاصيل والمبرر</th>
                    <th className="py-3 px-4 text-center">تاريخ التقديم</th>
                    <th className="py-3 px-4 text-center">الإجراء المباشر</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredPendingTasks.map((req) => (
                    <tr key={req.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-primary">
                        {req.referenceNo}
                        <Badge variant="outline" className="text-[10px] rounded-full mr-2">
                          {req.type === "leave"
                            ? "طلب إجازة"
                            : req.type === "expense" || req.type === "expense_claim"
                              ? "مطالبة مالية"
                              : req.type === "attendance_fix" || req.type === "attendance_correction"
                                ? "تصحيح بصمة"
                                : req.type === "advance" || req.type === "loan_advance"
                                  ? "سلفة راتب"
                                  : "طلب إداري"}
                        </Badge>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => openEmployeeProfile(req.requesterId)}
                          className="font-bold text-foreground hover:text-primary hover:underline cursor-pointer"
                        >
                          {req.requesterName}
                        </button>
                        {req.departmentName && (
                          <span className="text-[10px] text-muted-foreground block">
                            {req.departmentName}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 max-w-xs truncate text-muted-foreground font-medium">
                        {req.reason || "طلب معتمد في مسار الخدمة"}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-[10px] text-muted-foreground">
                        {new Date(req.submittedAt).toLocaleDateString("ar-SA")}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <Button
                            size="sm"
                            onClick={() => handleDirectApprove(req.id, req.requesterName)}
                            className="rounded-full text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white h-7 px-3.5 cursor-pointer shadow-2xs"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                            اعتماد
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDirectReject(req.id, req.requesterName)}
                            className="rounded-full text-xs font-bold text-destructive hover:bg-destructive/10 border-destructive/30 h-7 px-3 cursor-pointer shadow-2xs"
                          >
                            <XCircle className="h-3.5 w-3.5 mr-1" />
                            رفض
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredPendingTasks.length === 0 && (
                    <tr>
                      <td colSpan={5} className="text-center py-8 text-muted-foreground font-medium">
                        🎉 لا توجد طلبات معلقة تطابق البحث حالياً - كافة المعاملات منجزة
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Card D: Who is on leave today */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600">
                  <CalendarDays className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm md:text-base font-black text-foreground">
                    الموظفون في إجازة اليوم
                  </h2>
                  <p className="text-[11px] text-muted-foreground font-medium">
                    متابعة الغياب المأذون وتغطية المهام وجاهزية الفرق الميدانية
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onNavigate("leaves")}
                className="rounded-full text-xs font-bold h-8 px-3.5 border-border/80 self-start sm:self-auto cursor-pointer"
              >
                جدول الإجازات الكامل
              </Button>
            </div>

            {analyticsLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="rounded-2xl border border-border/70 bg-muted/30 h-24 animate-pulse" />
                ))}
              </div>
            ) : leaveRoster.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 gap-2 text-muted-foreground">
                <CalendarDays className="h-8 w-8 opacity-30" />
                <p className="text-sm font-medium">لا يوجد موظفون في إجازة اليوم</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {leaveRoster.slice(0, 3).map((emp, idx) => (
                  <div
                    key={emp.id || idx}
                    className="rounded-2xl border border-border/70 bg-muted/30 p-3.5 flex flex-col justify-between space-y-2 hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                          {emp.firstNameAr ? emp.firstNameAr.charAt(0) : "م"}
                        </div>
                        <div>
                          <h4 className="text-xs font-bold text-foreground">
                            {emp.firstNameAr} {emp.lastNameAr}
                          </h4>
                          <span className="text-[10px] text-muted-foreground block truncate">
                            {emp.jobTitleAr || "أخصائي"}
                          </span>
                        </div>
                      </div>
                      <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[9px] rounded-full">
                        {emp.leaveType}
                      </Badge>
                    </div>

                    <div className="pt-2 border-t border-border/50 flex items-center justify-between text-[10px] text-muted-foreground">
                      <span>تاريخ العودة:</span>
                      <span className="font-mono font-bold text-foreground">
                        {emp.endDate
                          ? new Date(emp.endDate).toLocaleDateString("ar-SA")
                          : "—"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right / Side Command Tower (4 Columns) */}
        <div className="xl:col-span-4 space-y-6">
          {/* Card E: Saudization Radar Donut (Real values, no 1-padding, no Nitaqat tier) */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600">
                  <ShieldCheck className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-foreground">رادار التوطين والكوادر الوطنية</h2>
                  <span className="text-[10px] text-muted-foreground font-medium">
                    نسبة السعوديين من إجمالي الموظفين
                  </span>
                </div>
              </div>
              {headcount?.available && (
                <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  {saudizationRate}%
                </span>
              )}
            </div>

            {analyticsLoading ? (
              <div className="h-44 w-full flex items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : !headcount?.available ? (
              <div className="h-44 w-full flex items-center justify-center text-muted-foreground">
                <Unavailable reason={headcount?.reasonUnavailable} />
              </div>
            ) : activeCount === 0 || saudizationPieData.length === 0 ? (
              <div className="h-44 w-full flex flex-col items-center justify-center text-muted-foreground text-xs gap-1">
                <ShieldCheck className="h-6 w-6 opacity-30" />
                <span>لا توجد بيانات موظفين مسجلة</span>
              </div>
            ) : (
              <div className="h-44 w-full flex items-center justify-center relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={saudizationPieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={72}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {saudizationPieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-black text-foreground font-mono">{saudizationRate}%</span>
                  <span className="text-[10px] text-muted-foreground font-bold">سعوديون</span>
                </div>
              </div>
            )}

            {headcount?.available && (
              <div className="space-y-2 text-xs border-t border-border/60 pt-3">
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <span className="h-2.5 w-2.5 rounded-full bg-primary" />
                    الموظفون السعوديون:
                  </span>
                  <span className="font-bold text-foreground font-mono">
                    {saudiCount} ({saudizationRate}%)
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    الموظفون المقيمون:
                  </span>
                  <span className="font-bold text-foreground font-mono">
                    {nonSaudiCount} ({activeCount > 0 ? ((nonSaudiCount / activeCount) * 100).toFixed(1) : 0}%)
                  </span>
                </div>
                {unknownNationalityCount > 0 && (
                  <div className="flex justify-between items-center">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
                      جنسية غير محددة:
                    </span>
                    <span className="font-bold text-foreground font-mono">
                      {unknownNationalityCount}
                    </span>
                  </div>
                )}
                {weightedNitaqat.totalEmployees > 0 && (
                  <div
                    className="rounded-xl bg-primary/5 border border-primary/20 p-2.5 space-y-1.5 mt-2"
                    title="أوزان نطاقات المطور 2026: أجر ≥ 4,000 ر.س = 1.0 | 3,000–3,999 ر.س = 0.5 | أقل من 3,000 ر.س = 0.0"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-foreground">التوطين الموزون (نطاقات 2026):</span>
                      <span className="font-black font-mono text-primary">
                        {weightedNitaqat.weightedRate.toFixed(1)}% ({weightedNitaqat.weightedSaudiCount}/{weightedNitaqat.totalEmployees})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground font-mono">
                      <span>وزن 1.0 (≥4,000 ر.س): {weightedNitaqat.fullWeightSaudiCount}</span>
                      <span>•</span>
                      <span>وزن 0.5 (3,000–3,999): {weightedNitaqat.halfWeightSaudiCount}</span>
                      <span>•</span>
                      <span>وزن 0.0 (&lt;3,000): {weightedNitaqat.zeroWeightSaudiCount}</span>
                    </div>
                  </div>
                )}
                <div className="rounded-xl bg-muted/50 border border-border/50 p-2.5 text-[11px] text-muted-foreground flex items-center justify-between mt-2">
                  <span>تصنيف نطاقات:</span>
                  <span className="font-bold font-mono text-foreground">غير محدد (يتطلب ربط وزارة الموارد)</span>
                </div>
              </div>
            )}
          </div>

          {/* Card F: Critical Document Expiry Watch (Protected RBAC) */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600">
                  <ShieldAlert className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-foreground">منبه الوثائق والامتثال</h2>
                  <span className="text-[10px] text-muted-foreground font-medium">
                    رصد الصلاحيات قبل الغرامات
                  </span>
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onNavigate("documents")}
                className="text-xs text-primary font-bold h-7 rounded-full px-2.5 cursor-pointer"
              >
                المستودع
              </Button>
            </div>

            {analyticsLoading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded-2xl bg-muted animate-pulse" />
                ))}
              </div>
            ) : !documents?.available ? (
              <div className="py-6 text-center text-muted-foreground">
                <Unavailable reason={documents?.reasonUnavailable} />
              </div>
            ) : docAlertTotal === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 gap-2 text-muted-foreground">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 opacity-60" />
                <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">جميع الوثائق سارية</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {documents.expired > 0 && (
                  <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-3 text-xs space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-destructive">وثائق منتهية الصلاحية</span>
                      <Badge className="bg-destructive text-destructive-foreground text-[9px] rounded-full px-2">
                        {documents.expired}
                      </Badge>
                    </div>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => onNavigate("documents")}
                      className="w-full text-xs h-7 rounded-xl font-bold mt-1 cursor-pointer"
                    >
                      مراجعة فورية
                    </Button>
                  </div>
                )}
                {documents.within7d > 0 && (
                  <div className="rounded-2xl border border-amber-400/40 bg-amber-500/5 p-3 text-xs space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-amber-800 dark:text-amber-300">تنتهي خلال 7 أيام</span>
                      <Badge className="bg-amber-600 text-white text-[9px] rounded-full px-2">
                        {documents.within7d}
                      </Badge>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onNavigate("documents")}
                      className="w-full text-xs h-7 rounded-xl font-bold mt-1 cursor-pointer"
                    >
                      بدء التجديد
                    </Button>
                  </div>
                )}
                {documents.within30d > 0 && (
                  <div className="rounded-2xl border border-border/60 bg-muted/30 p-3 text-xs space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-foreground">تنتهي خلال 30 يوم</span>
                      <Badge className="bg-muted text-muted-foreground text-[9px] rounded-full px-2 border">
                        {documents.within30d}
                      </Badge>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onNavigate("documents")}
                      className="w-full text-xs h-7 rounded-xl font-bold mt-1 cursor-pointer"
                    >
                      عرض التفاصيل
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Card G: Government Platforms Health Monitor (Wired directly to integrationHealth) */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-500/10 text-primary">
                  <Globe className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-foreground">حالة الربط والمنصات الحكومية</h2>
                  <span className="text-[10px] text-muted-foreground font-medium">
                    حالة التكاملات مع المنصات الرسمية
                  </span>
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onNavigate("integrations")}
                className="text-xs text-primary font-bold h-7 rounded-full px-2.5 cursor-pointer"
              >
                الإعدادات
              </Button>
            </div>

            {analyticsLoading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-10 rounded-xl bg-muted animate-pulse" />
                ))}
              </div>
            ) : integrationPlatforms.length === 0 ? (
              <div className="py-4 text-center text-muted-foreground text-xs">
                لم يتم إعداد التكاملات بعد
              </div>
            ) : (
              <div className="space-y-2">
                {integrationPlatforms.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2.5 rounded-xl border border-border/60 bg-muted/30 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          item.status === "online"
                            ? "bg-emerald-500 animate-pulse"
                            : item.status === "offline"
                              ? "bg-red-500"
                              : "bg-muted-foreground/40"
                        }`}
                      />
                      <span className="font-bold text-foreground">{item.name}</span>
                    </div>
                    <div className="text-end">
                      <span
                        className={`font-bold block text-[11px] ${
                          item.status === "online"
                            ? "text-emerald-600"
                            : item.status === "offline"
                              ? "text-destructive"
                              : "text-muted-foreground"
                        }`}
                      >
                        {item.status === "online"
                          ? "متصل"
                          : item.status === "offline"
                            ? "غير متصل"
                            : "غير مهيأ"}
                      </span>
                      {item.lastSyncAt && (
                        <span className="text-[9px] text-muted-foreground font-mono">
                          {new Date(item.lastSyncAt).toLocaleTimeString("ar-SA", {
                            timeZone: companyTimezone,
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card H: Live Operational Audit Timeline */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600">
                  <Clock className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-foreground">شريط الأحداث المباشرة</h2>
                  <span className="text-[10px] text-muted-foreground font-medium">
                    سجل العمليات الإدارية الحية
                  </span>
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onNavigate("reports")}
                className="text-xs text-primary font-bold h-7 rounded-full px-2.5 cursor-pointer"
              >
                تقرير التدقيق
              </Button>
            </div>

            <div className="space-y-3">
              {auditLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="flex gap-2.5 text-xs items-start">
                  <div className="h-2 w-2 rounded-full bg-primary mt-1.5 shrink-0" />
                  <div className="space-y-0.5 flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-foreground truncate">{log.actorName}</span>
                      <span className="text-[9px] text-muted-foreground font-mono">
                        {new Date(log.timestamp).toLocaleTimeString("ar-SA", {
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: companyTimezone,
                        })}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {log.action}: {log.details || log.changesSummary || "تعديل بيانات نظامية"}
                    </p>
                  </div>
                </div>
              ))}
              {auditLogs.length === 0 && (
                <p className="text-xs text-center text-muted-foreground py-4">
                  لا توجد عمليات جديدة مسجلة في شريط الأحداث
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. Bottom Executive Quick Launchpad Dock */}
      <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5">
            <Layers className="h-5 w-5 text-primary" />
            <div>
              <h2 className="text-sm md:text-base font-black text-foreground">
                منصة الوصول السريع للأنظمة التشغيلية
              </h2>
              <p className="text-[11px] text-muted-foreground font-medium">
                اختصارات سريعة ومباشرة لأهم الوحدات التنفيذية بالنظام
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div
            onClick={() => onNavigate("employees")}
            className="group rounded-2xl border border-border/70 bg-muted/30 hover:bg-card hover:border-primary/50 p-4 transition-all duration-200 cursor-pointer text-center space-y-2 hover:shadow-xs"
          >
            <div className="mx-auto h-10 w-10 rounded-2xl bg-blue-500/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform">
              <Users className="h-5 w-5" />
            </div>
            <h3 className="text-xs font-bold text-foreground">شؤون الموظفين</h3>
            <p className="text-[10px] text-muted-foreground">الملفات والعقود</p>
          </div>

          <div
            onClick={() => onNavigate("attendance")}
            className="group rounded-2xl border border-border/70 bg-muted/30 hover:bg-card hover:border-emerald-500/50 p-4 transition-all duration-200 cursor-pointer text-center space-y-2 hover:shadow-xs"
          >
            <div className="mx-auto h-10 w-10 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Clock className="h-5 w-5" />
            </div>
            <h3 className="text-xs font-bold text-foreground">الحضور والدوام</h3>
            <p className="text-[10px] text-muted-foreground">البصمة والمناوبات</p>
          </div>

          <div
            onClick={() => onNavigate("payroll")}
            className="group rounded-2xl border border-border/70 bg-muted/30 hover:bg-card hover:border-purple-500/50 p-4 transition-all duration-200 cursor-pointer text-center space-y-2 hover:shadow-xs"
          >
            <div className="mx-auto h-10 w-10 rounded-2xl bg-purple-500/10 text-purple-600 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Wallet className="h-5 w-5" />
            </div>
            <h3 className="text-xs font-bold text-foreground">مسيرات الرواتب</h3>
            <p className="text-[10px] text-muted-foreground">WPS وحماية الأجور</p>
          </div>

          <div
            onClick={() => onNavigate("workflow")}
            className="group rounded-2xl border border-border/70 bg-muted/30 hover:bg-card hover:border-amber-500/50 p-4 transition-all duration-200 cursor-pointer text-center space-y-2 hover:shadow-xs"
          >
            <div className="mx-auto h-10 w-10 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center group-hover:scale-110 transition-transform">
              <AlertCircle className="h-5 w-5" />
            </div>
            <h3 className="text-xs font-bold text-foreground">مسارات الاعتماد</h3>
            <p className="text-[10px] text-muted-foreground">التفويض والقرارات</p>
          </div>

          <div
            onClick={() => onNavigate("documents")}
            className="group rounded-2xl border border-border/70 bg-muted/30 hover:bg-card hover:border-blue-500/50 p-4 transition-all duration-200 cursor-pointer text-center space-y-2 hover:shadow-xs"
          >
            <div className="mx-auto h-10 w-10 rounded-2xl bg-blue-500/10 text-blue-600 flex items-center justify-center group-hover:scale-110 transition-transform">
              <FolderOpen className="h-5 w-5" />
            </div>
            <h3 className="text-xs font-bold text-foreground">مستودع الوثائق</h3>
            <p className="text-[10px] text-muted-foreground">الأرشفة والشهادات</p>
          </div>

          <div
            onClick={() => onNavigate("reports")}
            className="group rounded-2xl border border-border/70 bg-muted/30 hover:bg-card hover:border-emerald-500/50 p-4 transition-all duration-200 cursor-pointer text-center space-y-2 hover:shadow-xs"
          >
            <div className="mx-auto h-10 w-10 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center group-hover:scale-110 transition-transform">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <h3 className="text-xs font-bold text-foreground">التقارير التنفيذية</h3>
            <p className="text-[10px] text-muted-foreground">تحليلات الأداء والـ KPI</p>
          </div>
        </div>
      </div>
    </div>
  );
};
