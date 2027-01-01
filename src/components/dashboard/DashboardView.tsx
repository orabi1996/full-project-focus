import React, { useState, useMemo, useEffect } from "react";
import { useAuth } from "../../lib/auth/AuthContext";
import { useApp } from "../../lib/context/AppContext";
import { canAccessModule } from "../../lib/auth/permissions";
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
  LogIn,
  LogOut,
  MapPin,
  Scale,
  Database,
  Landmark,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { toast } from "sonner";
import { HrProactiveAlertsRadar } from "./HrProactiveAlertsRadar";
import { ExecutiveComplianceOverviewCard } from "./ExecutiveComplianceOverviewCard";
import { EmployeePersonalDashboard } from "./EmployeePersonalDashboard";
import { ManagerTeamDashboard } from "./ManagerTeamDashboard";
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
import {
  buildWorkforceDistributionSeries,
  mergeDashboardDocumentAlerts,
  resolveEstimatedNitaqatTier,
  resolveSmartQuickPunch,
  type WorkforceDistributionMode,
} from "../../lib/domains/dashboard/dashboard-view-helpers";
import { calculateWeightedNitaqatRate } from "../../lib/domains/country-packs";
import { useBasicDataSetup } from "../../lib/domains/setup/basic-data-setup-store";
import { computeMultiBranchExecutiveAnalytics } from "../../lib/domains/organization/branch-analytics-engine";
import { computeComplianceExpiryRadar } from "../../lib/domains/compliance/expiry-radar-engine";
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

// ─── Main Component (Role-Scoped Dispatcher) ─────────────────────────────────
export const DashboardView: React.FC<{ onNavigate: (tabId: string) => void }> = ({
  onNavigate,
}) => {
  const { currentRole } = useApp();

  // Regular employees see ONLY their personal dashboard; line managers see ONLY their direct-team dashboard —
  // never org-wide 40-branch headcount, Saudization/Nitaqat, org payroll mass, compliance radar, or org audit logs.
  if (currentRole === "employee") {
    return <EmployeePersonalDashboard onNavigate={onNavigate} />;
  }
  if (currentRole === "line_manager") {
    return <ManagerTeamDashboard onNavigate={onNavigate} />;
  }

  return <ExecutiveDashboardView onNavigate={onNavigate} />;
};

const ExecutiveDashboardView: React.FC<{ onNavigate: (tabId: string) => void }> = ({
  onNavigate,
}) => {
  const {
    t,
    language,
    company,
    currentUser,
    currentRole,
    employees,
    orgUnits,
    workLocations,
    loans,
    companyDocs,
    attendanceRecords,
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
  const todayIso = useMemo(() => getCompanyToday(companyTimezone), [companyTimezone]);

  const { state: basicDataSetupState } = useBasicDataSetup(
    company?.id || "default",
    company?.legalNameAr,
    company?.crNumber,
  );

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

  // ── Unified Live Branch Analytics, 90/60/30 Compliance Radar & Smart Punch ─
  const branchAnalytics = useMemo(
    () =>
      computeMultiBranchExecutiveAnalytics({
        workLocations,
        employees,
        loans,
        basicDataSetupState,
        referenceDateIso: todayIso,
      }),
    [workLocations, employees, loans, basicDataSetupState, todayIso],
  );

  const expiryRadar = useMemo(
    () =>
      computeComplianceExpiryRadar({
        employees,
        workLocations,
        basicDataSetupState,
        companyDocs,
        companyNameAr: company?.legalNameAr,
        referenceDateIso: todayIso,
      }),
    [employees, workLocations, basicDataSetupState, companyDocs, company?.legalNameAr, todayIso],
  );

  const unifiedDocs = useMemo(
    () =>
      mergeDashboardDocumentAlerts({
        serverDocuments: documents,
        expiryRadar,
      }),
    [documents, expiryRadar],
  );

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

  const [manualDistributionMode, setManualDistributionMode] =
    useState<WorkforceDistributionMode | null>(null);
  const distributionMode: WorkforceDistributionMode =
    manualDistributionMode ?? (workLocations.length > 0 ? "branches" : "departments");

  const distributionChartData = useMemo(
    () =>
      buildWorkforceDistributionSeries({
        mode: distributionMode,
        branchAnalytics,
        orgUnits,
        language,
        maxBranches: 10,
      }),
    [distributionMode, branchAnalytics, orgUnits, language],
  );

  const estimatedNitaqatTier = useMemo(
    () =>
      resolveEstimatedNitaqatTier(
        weightedNitaqat.totalEmployees > 0
          ? weightedNitaqat.weightedRate
          : Number(saudizationRate),
      ),
    [weightedNitaqat.totalEmployees, weightedNitaqat.weightedRate, saudizationRate],
  );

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
        <div className="flex flex-col justify-between gap-4 bg-linear-to-br from-primary/10 via-transparent to-transparent p-4 sm:p-5 xl:flex-row xl:items-center">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs sm:text-sm font-bold text-primary">
                {language === "ar" ? company.legalNameAr : company.legalNameEn || company.legalNameAr}
              </p>
              {workLocations.length > 0 && (
                <Badge
                  variant="outline"
                  className="h-5 rounded-full border-primary/25 bg-primary/8 px-2 text-[10px] font-bold text-primary tabular-nums"
                >
                  {workLocations.length} فرعاً · {branchAnalytics.totalEmployees} موظف
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="focus-dashboard-title text-2xl font-bold leading-tight text-foreground sm:text-3xl">
                {language === "ar" ? "لوحة المؤشرات" : "HR dashboard"}
              </h1>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                {todayFormatted}
              </p>
            </div>
          </div>

          {/* Period Selector + Quick Launchers */}
          <div className="flex flex-col items-start xl:items-end gap-2.5">
            {/* Period Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              {PERIOD_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => handlePreset(p.value)}
                  aria-pressed={filters.preset === p.value}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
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

            <div className="flex flex-wrap items-center gap-2">
              <Button
                data-testid="dashboard-smart-punch-btn"
                onClick={() => handleQuickPunch(smartPunch.nextPunchType)}
                disabled={isSaving}
                className={`rounded-2xl font-bold text-xs gap-2 shadow-sm px-3.5 h-9.5 cursor-pointer transition-all hover:scale-[1.01] ${
                  smartPunch.status === "ready_to_check_out"
                    ? "bg-amber-600 hover:bg-amber-700 text-white"
                    : smartPunch.status === "day_completed"
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-primary hover:bg-primary/90 text-primary-foreground"
                }`}
              >
                {smartPunch.status === "ready_to_check_out" ? (
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                ) : smartPunch.status === "day_completed" ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {language === "ar" ? smartPunch.labelAr : smartPunch.labelEn}
              </Button>

              <Button
                onClick={() => onNavigate("workflow")}
                variant="outline"
                className="rounded-2xl font-bold text-xs gap-1.5 px-3.5 h-9.5 border-border/80 hover:bg-muted/70 cursor-pointer shadow-2xs relative"
              >
                <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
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
                className="rounded-2xl font-bold text-xs gap-1.5 px-3.5 h-9.5 border-border/80 hover:bg-muted/70 cursor-pointer shadow-2xs text-purple-700 dark:text-purple-400 hover:text-purple-800"
              >
                <Wallet className="h-3.5 w-3.5" />
                {language === "ar" ? "مسير الرواتب" : "Payroll"}
              </Button>

              <Button
                onClick={() => onNavigate("employees")}
                variant="ghost"
                className="rounded-2xl font-bold text-xs gap-1.5 px-3 h-9.5 hover:bg-muted/70 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <Users className="h-3.5 w-3.5" />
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
              <span className="text-xl md:text-2xl font-black text-foreground tabular-nums">
                {(payroll.netTotal / 1000).toFixed(1)}K{" "}
                <span className="text-xs font-normal text-muted-foreground">{t.currency}</span>
              </span>
            ) : payroll?.available === false ? (
              <Unavailable reason={payroll?.reasonUnavailable} />
            ) : branchAnalytics.totalMonthlyGross > 0 ? (
              <span className="text-xl md:text-2xl font-black text-foreground tabular-nums">
                {(branchAnalytics.totalMonthlyGross / 1000).toFixed(1)}K{" "}
                <span className="text-xs font-normal text-muted-foreground">{t.currency}</span>
              </span>
            ) : (
              <span className="text-lg font-black text-muted-foreground">—</span>
            )}
          </div>
          <p className="mt-1 text-[10px] text-purple-600 font-bold truncate">
            {payroll?.available && payrollPeriodLabel
              ? `${payrollPeriodLabel} • ${payroll.status === "paid" ? "مدفوع" : payroll.status === "confirmed_locked" ? "معتمد ومقفل" : "قيد المراجعة"}`
              : payroll?.available !== false && branchAnalytics.totalMonthlyGross > 0
                ? "الكتلة الشهرية الحية • بدون مسير مغلق"
                : "صافي مسير الرواتب"}
          </p>
        </div>

        {/* Metric 6: Compliance & Document Alerts (Unified 90/60/30 Radar) */}
        <div
          hidden={hiddenMetrics.includes("documents")}
          onClick={() => onNavigate("/documents?tab=radar")}
          className="classera-kpi-card group p-4 md:p-5 shadow-xs transition-all duration-200 cursor-pointer hover:border-rose-500/50"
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
            ) : unifiedDocs.available ? (
              <>
                <span
                  className={`text-2xl md:text-3xl font-black tabular-nums ${
                    unifiedDocs.total90d > 0 ? "text-rose-600" : "text-emerald-600"
                  }`}
                >
                  {unifiedDocs.total90d}
                </span>
                {unifiedDocs.urgentTotal > 0 ? (
                  <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30 rounded-full text-[9px] px-1.5 font-black">
                    {unifiedDocs.urgentTotal} عاجل
                  </Badge>
                ) : (
                  <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 rounded-full text-[9px] px-1.5 font-bold">
                    سليم ✓
                  </Badge>
                )}
              </>
            ) : (
              <Unavailable reason={unifiedDocs.reasonUnavailable} />
            )}
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground font-medium truncate tabular-nums">
            {unifiedDocs.available
              ? `منتهية: ${unifiedDocs.expired} • ≤30 يوم: ${unifiedDocs.critical30} • 60-90: ${unifiedDocs.warning60 + unifiedDocs.upcoming90}`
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

          {/* Card B: Multi-Branch (40 Branches) / Cities / Departments Distribution */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-600">
                  {distributionMode === "cities" ? (
                    <MapPin className="h-5 w-5" />
                  ) : (
                    <Building2 className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h2 className="text-sm md:text-base font-black text-foreground">
                    {distributionMode === "branches"
                      ? `توزيع الكوادر عبر الفروع (${workLocations.length} فرعاً)`
                      : distributionMode === "cities"
                        ? `توزيع الكوادر عبر المدن (${branchAnalytics.cities.length} مدن)`
                        : "توزيع الكوادر الوظيفية عبر الإدارات"}
                  </h2>
                  <p className="text-[11px] text-muted-foreground font-medium">
                    {distributionMode === "branches"
                      ? `أعلى 10 فروع كثافة من إجمالي ${branchAnalytics.activeBranchesWithStaff} فرع نشط`
                      : distributionMode === "cities"
                        ? "تجميع الموظفين والفروع حسب التوزيع الجغرافي للمملكة"
                        : "متابعة توزيع الملاكات الوظيفية لكل إدارة وقطاع"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  data-testid="dashboard-distribution-toggle"
                  className="inline-flex rounded-full border border-border/70 bg-muted/40 p-0.5 text-[11px] font-bold"
                >
                  <button
                    type="button"
                    onClick={() => setManualDistributionMode("branches")}
                    aria-pressed={distributionMode === "branches"}
                    className={`rounded-full px-2.5 py-1 transition-all cursor-pointer ${
                      distributionMode === "branches"
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    الفروع
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualDistributionMode("cities")}
                    aria-pressed={distributionMode === "cities"}
                    className={`rounded-full px-2.5 py-1 transition-all cursor-pointer ${
                      distributionMode === "cities"
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    المدن
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualDistributionMode("departments")}
                    aria-pressed={distributionMode === "departments"}
                    className={`rounded-full px-2.5 py-1 transition-all cursor-pointer ${
                      distributionMode === "departments"
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    الإدارات
                  </button>
                </div>

                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    onNavigate(
                      distributionMode === "departments"
                        ? "organization"
                        : "/reports?tab=branches",
                    )
                  }
                  className="text-xs text-primary font-bold hover:bg-secondary h-8 rounded-full px-3 cursor-pointer"
                >
                  {distributionMode === "departments"
                    ? "الهيكل التنظيمي"
                    : "تحليل الفروع الكامل"}
                </Button>
              </div>
            </div>

            {distributionChartData.length === 0 ? (
              <div className="h-60 w-full flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border/70 bg-muted/20 text-muted-foreground">
                <Building2 className="h-8 w-8 opacity-30" />
                <p className="text-xs font-bold">
                  {distributionMode === "departments"
                    ? "لا توجد إدارات مرتبطة بموظفين حالياً"
                    : "لا توجد فروع نشطة مرتبطة بموظفين حالياً"}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onNavigate(
                      distributionMode === "departments" ? "organization" : "data-update",
                    )
                  }
                  className="rounded-full text-xs h-7 px-3 cursor-pointer"
                >
                  {distributionMode === "departments"
                    ? "إدارة الهيكل التنظيمي"
                    : "تهيئة الفروع والبيانات"}
                </Button>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={distributionChartData}
                    margin={{ top: 10, right: 10, left: -10, bottom: 26 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10.5 }}
                      interval={0}
                      angle={-18}
                      textAnchor="end"
                    />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      labelFormatter={(_label, payload) =>
                        (payload?.[0]?.payload as { fullName?: string } | undefined)?.fullName ||
                        String(_label ?? "")
                      }
                      formatter={(value: unknown, _name, item) => {
                        const row = item?.payload as
                          | { saudiCount?: number; branchCount?: number }
                          | undefined;
                        if (typeof row?.branchCount === "number") {
                          return [`${value} موظف (${row.branchCount} فرع)`, "التوزيع الجغرافي"];
                        }
                        if (typeof row?.saudiCount === "number") {
                          return [`${value} موظف (${row.saudiCount} سعودي)`, "كوادر الفرع"];
                        }
                        return [`${value} موظف`, "عدد الكوادر"];
                      }}
                      contentStyle={{
                        backgroundColor: "rgba(255, 255, 255, 0.96)",
                        borderRadius: "12px",
                        border: "1px solid #e2e8f0",
                        fontSize: "12px",
                        boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
                      }}
                    />
                    <Bar
                      dataKey="count"
                      name="عدد الكوادر"
                      fill={distributionMode === "cities" ? "#10b981" : "#004BCE"}
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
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
                <div className="rounded-xl bg-muted/50 border border-border/50 p-2.5 text-[11px] space-y-1.5 mt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground font-semibold">النطاق التقديري (نطاقات 2026):</span>
                    <Badge
                      data-testid="dashboard-nitaqat-tier-badge"
                      variant="outline"
                      className={`h-5 rounded-full px-2 text-[10px] font-bold ${estimatedNitaqatTier.badgeClass}`}
                    >
                      {language === "ar" ? estimatedNitaqatTier.labelAr : estimatedNitaqatTier.labelEn}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                    <span className="truncate">تقدير داخلي وفق الأوزان الموزونة لحين الربط بـ قوى</span>
                    <button
                      type="button"
                      onClick={() => onNavigate("/reports?tab=branches")}
                      className="shrink-0 font-bold text-primary hover:underline cursor-pointer"
                    >
                      نطاقات الفروع ←
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Card F: Critical Document Expiry Watch (Unified 90/60/30 Radar, Protected RBAC) */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600">
                  <ShieldAlert className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-foreground">منبه الوثائق والامتثال</h2>
                  <span className="text-[10px] text-muted-foreground font-medium">
                    رصد موحّد (90 / 60 / 30 يوماً) للهويات والعقود والتراخيص
                  </span>
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                data-testid="dashboard-docs-card-radar-btn"
                onClick={() => onNavigate("/documents?tab=radar")}
                className="text-xs text-primary font-bold h-7 rounded-full px-2.5 cursor-pointer"
              >
                رادار الانتهاء
              </Button>
            </div>

            {analyticsLoading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded-2xl bg-muted animate-pulse" />
                ))}
              </div>
            ) : !unifiedDocs.available ? (
              <div className="py-6 text-center text-muted-foreground">
                <Unavailable reason={unifiedDocs.reasonUnavailable} />
              </div>
            ) : unifiedDocs.total90d === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 gap-2 text-muted-foreground">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 opacity-60" />
                <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                  جميع الوثائق والتراخيص سارية خلال 90 يوماً
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {unifiedDocs.expired > 0 && (
                  <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-3 text-xs space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-destructive">وثائق وتراخيص منتهية</span>
                      <Badge className="bg-destructive text-destructive-foreground text-[9px] rounded-full px-2 tabular-nums">
                        {unifiedDocs.expired}
                      </Badge>
                    </div>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => onNavigate("/documents?tab=radar")}
                      className="w-full text-xs h-7 rounded-xl font-bold mt-1 cursor-pointer"
                    >
                      فتح الرادار للمراجعة الفورية
                    </Button>
                  </div>
                )}
                {unifiedDocs.critical30 > 0 && (
                  <div className="rounded-2xl border border-amber-400/40 bg-amber-500/5 p-3 text-xs space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-amber-800 dark:text-amber-300">حرجة خلال 30 يوماً</span>
                      <Badge className="bg-amber-600 text-white text-[9px] rounded-full px-2 tabular-nums">
                        {unifiedDocs.critical30}
                      </Badge>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onNavigate("/documents?tab=radar")}
                      className="w-full text-xs h-7 rounded-xl font-bold mt-1 cursor-pointer"
                    >
                      بدء إجراءات التجديد
                    </Button>
                  </div>
                )}
                {(unifiedDocs.warning60 > 0 || unifiedDocs.upcoming90 > 0) && (
                  <div className="rounded-2xl border border-border/60 bg-muted/30 p-3 text-xs space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-foreground">استباقية خلال 60–90 يوماً</span>
                      <Badge className="bg-muted text-muted-foreground text-[9px] rounded-full px-2 border tabular-nums">
                        {unifiedDocs.warning60 + unifiedDocs.upcoming90}
                      </Badge>
                    </div>
                    <p className="text-[10px] text-muted-foreground tabular-nums">
                      خلال 60 يوماً: {unifiedDocs.warning60} • خلال 90 يوماً: {unifiedDocs.upcoming90}
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onNavigate("/documents?tab=radar")}
                      className="w-full text-xs h-7 rounded-xl font-bold mt-1 cursor-pointer"
                    >
                      عرض تفاصيل الرادار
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

      {/* 4. Bottom Executive Quick Launchpad Dock (Curated Non-Duplicated Shortcuts — RBAC Filtered) */}
      {(() => {
        const launchpadCards = [
          {
            moduleId: "regulations_setup",
            onClick: () => onNavigate("/regulations-setup?screen=labor_law_auto_setup"),
            hoverBorder: "hover:border-primary/50",
            iconBg: "bg-primary/10 text-primary",
            icon: <Scale className="h-5 w-5" />,
            title: "تهيئة اللوائح والقانون",
            subtitle: "11 لائحة + التهيئة الآلية",
          },
          {
            moduleId: "reports",
            onClick: () => onNavigate("/reports?tab=branches"),
            hoverBorder: "hover:border-emerald-500/50",
            iconBg: "bg-emerald-500/10 text-emerald-600",
            icon: <FileSpreadsheet className="h-5 w-5" />,
            title: "تحليلات الفروع",
            subtitle: `التوطين والرواتب لـ ${workLocations.length || 40} فرعاً`,
          },
          {
            moduleId: "documents",
            onClick: () => onNavigate("/documents?tab=radar"),
            hoverBorder: "hover:border-rose-500/50",
            iconBg: "bg-rose-500/10 text-rose-600",
            icon: <FolderOpen className="h-5 w-5" />,
            title: "رادار الوثائق",
            subtitle: "تنبيهات 90 / 60 / 30 يوماً",
          },
          {
            moduleId: "data_update",
            onClick: () => onNavigate("/data-update"),
            hoverBorder: "hover:border-amber-500/50",
            iconBg: "bg-amber-500/10 text-amber-600",
            icon: <Database className="h-5 w-5" />,
            title: "تحديث البيانات",
            subtitle: "استيراد Excel وتهيئة الموظفين",
          },
          {
            moduleId: "loans",
            onClick: () => onNavigate("/loans"),
            hoverBorder: "hover:border-purple-500/50",
            iconBg: "bg-purple-500/10 text-purple-600",
            icon: <Landmark className="h-5 w-5" />,
            title: "السلف والمخالصات",
            subtitle: currentRole === "employee" ? "طلباتي وأقساط السلف" : "الأقساط وميزانيات الفروع",
          },
          {
            moduleId: "organization",
            onClick: () => onNavigate("organization"),
            hoverBorder: "hover:border-indigo-500/50",
            iconBg: "bg-indigo-500/10 text-indigo-600",
            icon: <Building2 className="h-5 w-5" />,
            title: "الهيكل والفروع",
            subtitle: "الإدارات والمواقع الجغرافية",
          },
        ].filter((card) => canAccessModule(currentRole, card.moduleId));

        if (launchpadCards.length === 0) return null;

        return (
          <div
            data-testid="dashboard-quick-launchpad"
            className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <Layers className="h-5 w-5 text-primary" />
                <div>
                  <h2 className="text-sm md:text-base font-black text-foreground">
                    {currentRole === "employee" ? "اختصارات الوصول السريع" : "منصة الوصول السريع للوحدات المتقدمة"}
                  </h2>
                  <p className="text-[11px] text-muted-foreground font-medium">
                    {currentRole === "employee"
                      ? "انتقال سريع إلى خدماتك ومستنداتك وسلفك"
                      : "اختصارات مباشرة للوائح القانونية وتحليلات الفروع ورادار الوثائق والتحديث الجماعي"}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {launchpadCards.map((card) => (
                <div
                  key={card.moduleId}
                  onClick={card.onClick}
                  className={`group rounded-2xl border border-border/70 bg-muted/30 hover:bg-card ${card.hoverBorder} p-4 transition-all duration-200 cursor-pointer text-center space-y-2 hover:shadow-xs`}
                >
                  <div className={`mx-auto h-10 w-10 rounded-2xl ${card.iconBg} flex items-center justify-center group-hover:scale-110 transition-transform`}>
                    {card.icon}
                  </div>
                  <h3 className="text-xs font-bold text-foreground">{card.title}</h3>
                  <p className="text-[10px] text-muted-foreground">{card.subtitle}</p>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
