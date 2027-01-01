import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileCheck,
  Filter,
  Globe,
  Hourglass,
  MapPin,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import { useBasicDataSetup } from "../../lib/domains/setup/basic-data-setup-store";
import {
  computeComplianceExpiryRadar,
  EXPIRY_CATEGORY_LABELS_AR,
  EXPIRY_SEVERITY_LABELS_AR,
  EXPIRY_SOURCE_TYPE_LABELS_AR,
  filterComplianceExpiryItems,
  formatExpiryDaysRemainingAr,
  type ComplianceExpiryAlertItem,
  type ExpiryAlertCategory,
  type ExpiryAlertSeverity,
  type ExpiryTimeWindowFilter,
} from "../../lib/domains/compliance/expiry-radar-engine";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

const SEVERITY_BADGE_STYLE: Record<
  ExpiryAlertSeverity,
  { labelAr: string; badgeClass: string; daysClass: string }
> = {
  expired: {
    labelAr: EXPIRY_SEVERITY_LABELS_AR.expired,
    badgeClass: "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30",
    daysClass: "text-rose-700 dark:text-rose-400",
  },
  critical_30d: {
    labelAr: EXPIRY_SEVERITY_LABELS_AR.critical_30d,
    badgeClass: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35",
    daysClass: "text-amber-700 dark:text-amber-400",
  },
  warning_60d: {
    labelAr: EXPIRY_SEVERITY_LABELS_AR.warning_60d,
    badgeClass: "bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 border-yellow-500/35",
    daysClass: "text-yellow-800 dark:text-yellow-300",
  },
  upcoming_90d: {
    labelAr: EXPIRY_SEVERITY_LABELS_AR.upcoming_90d,
    badgeClass: "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30",
    daysClass: "text-sky-700 dark:text-sky-400",
  },
};

const CATEGORY_ICON_MAP: Record<
  ExpiryAlertCategory,
  React.ComponentType<{ className?: string }>
> = {
  iqama_id: CreditCard,
  passport: Globe,
  probation: Hourglass,
  contract: FileCheck,
  branch_license: Building2,
};

const ALL_CATEGORIES: readonly ExpiryAlertCategory[] = [
  "iqama_id",
  "passport",
  "probation",
  "contract",
  "branch_license",
] as const;

export interface ComplianceExpiryRadarPanelProps {
  /** Optional deterministic reference date (YYYY-MM-DD) for testing/auditing */
  referenceDateIso?: string;
}

export const ComplianceExpiryRadarPanel: React.FC<ComplianceExpiryRadarPanelProps> = ({
  referenceDateIso,
}) => {
  const {
    company,
    employees,
    workLocations,
    companyDocs,
    currentRole,
    currentUser,
  } = useApp();

  const { state: basicDataSetupState } = useBasicDataSetup(
    company?.id || "default",
    company?.legalNameAr,
    company?.crNumber,
  );

  const canViewOrganizationWide =
    canManageModule(currentRole, "documents") || currentRole === "auditor";

  const currentUserId = currentUser?.id;

  const scopedEmployees = useMemo(() => {
    if (canViewOrganizationWide) return employees;
    if (!currentUserId) return [];
    return employees.filter((e) => e.id === currentUserId);
  }, [canViewOrganizationWide, employees, currentUserId]);

  const [windowFilter, setWindowFilter] = useState<ExpiryTimeWindowFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<ExpiryAlertCategory | "all">("all");
  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const summary = useMemo(
    () =>
      computeComplianceExpiryRadar({
        employees: scopedEmployees,
        workLocations: canViewOrganizationWide ? workLocations : [],
        basicDataSetupState: canViewOrganizationWide ? basicDataSetupState : undefined,
        companyDocs: canViewOrganizationWide ? companyDocs : [],
        companyNameAr: company?.legalNameAr,
        referenceDateIso,
      }),
    [
      canViewOrganizationWide,
      scopedEmployees,
      workLocations,
      basicDataSetupState,
      companyDocs,
      company?.legalNameAr,
      referenceDateIso,
    ],
  );

  const filteredItems = useMemo(
    () =>
      filterComplianceExpiryItems(summary.items, {
        window: windowFilter,
        category: categoryFilter,
        branchId: branchFilter,
        search: searchQuery,
      }),
    [summary.items, windowFilter, categoryFilter, branchFilter, searchQuery],
  );

  const branchOptions = useMemo(() => {
    const options: Array<{ id: string; labelAr: string; count: number }> = [];
    const seen = new Set<string>();

    if ((summary.byBranch["company_hq"] ?? 0) > 0) {
      const hqEntry = summary.branchBreakdown.find((b) => b.branchId === "company_hq");
      options.push({
        id: "company_hq",
        labelAr: hqEntry?.branchNameAr || "المقر الرئيسي للمنشأة",
        count: summary.byBranch["company_hq"] ?? 0,
      });
      seen.add("company_hq");
    }

    for (const loc of workLocations) {
      if (!loc?.id || seen.has(loc.id)) continue;
      seen.add(loc.id);
      options.push({
        id: loc.id,
        labelAr: loc.nameAr,
        count: summary.byBranch[loc.id] ?? 0,
      });
    }

    for (const extra of summary.branchBreakdown) {
      if (seen.has(extra.branchId)) continue;
      seen.add(extra.branchId);
      options.push({
        id: extra.branchId,
        labelAr: extra.branchNameAr,
        count: extra.total,
      });
    }

    return options;
  }, [workLocations, summary.byBranch, summary.branchBreakdown]);

  const hasActiveFilters =
    windowFilter !== "all" ||
    categoryFilter !== "all" ||
    branchFilter !== "all" ||
    searchQuery.trim().length > 0;

  const resetFilters = () => {
    setWindowFilter("all");
    setCategoryFilter("all");
    setBranchFilter("all");
    setSearchQuery("");
  };

  const toggleSeverityCard = (target: ExpiryAlertSeverity) => {
    setWindowFilter((prev) => (prev === target ? "all" : target));
  };

  const handleExportExcel = async () => {
    if (filteredItems.length === 0) {
      toast.info("لا توجد تنبيهات مطابقة للتصدير حالياً");
      return;
    }

    try {
      const XLSX = await import("xlsx");
      const headers = [
        "نوع التنبيه",
        "التصنيف",
        "المصدر",
        "صاحب الوثيقة / المنشأة",
        "التفاصيل الوظيفية / الجهة",
        "الفرع",
        "رقم الوثيقة",
        "تاريخ الانتهاء",
        "الأيام المتبقية",
        "المتبقي بالأيام (وصف)",
        "حالة الشدة",
      ];

      const rowsData = filteredItems.map((item: ComplianceExpiryAlertItem) => [
        item.categoryLabelAr,
        EXPIRY_CATEGORY_LABELS_AR[item.category],
        EXPIRY_SOURCE_TYPE_LABELS_AR[item.sourceType],
        item.ownerNameAr,
        item.ownerSubLabel,
        item.branchNameAr,
        item.documentNumber,
        item.expiryDate,
        item.daysRemaining,
        formatExpiryDaysRemainingAr(item.daysRemaining),
        EXPIRY_SEVERITY_LABELS_AR[item.severity],
      ]);

      const ws = XLSX.utils.aoa_to_sheet([headers, ...rowsData]);
      ws["!cols"] = [
        { wch: 24 },
        { wch: 24 },
        { wch: 14 },
        { wch: 28 },
        { wch: 28 },
        { wch: 28 },
        { wch: 18 },
        { wch: 14 },
        { wch: 14 },
        { wch: 22 },
        { wch: 18 },
      ];

      const wb = XLSX.utils.book_new();
      wb.Workbook = { Views: [{ RTL: true }] } as typeof wb.Workbook;
      XLSX.utils.book_append_sheet(wb, ws, "رادار الانتهاء 90-60-30");

      const safeCompany = (company?.legalNameAr || "المنشأة").replace(/[\\/:*?"<>|]/g, "_");
      XLSX.writeFile(wb, `رادار_انتهاء_الوثائق_${safeCompany}_${summary.referenceDate}.xlsx`);
      toast.success(`تم تصدير ${filteredItems.length} تنبيهاً بصيغة Excel بنجاح`);
    } catch {
      toast.error("تعذر تصدير تقرير رادار الانتهاء بصيغة Excel");
    }
  };

  const windowPills: Array<{
    key: ExpiryTimeWindowFilter;
    labelAr: string;
    count: number;
  }> = [
    { key: "all", labelAr: "الكل", count: summary.totalAlerts },
    { key: "expired", labelAr: "منتهي", count: summary.expiredCount },
    { key: "critical_30d", labelAr: "30 يوماً", count: summary.critical30Count },
    { key: "warning_60d", labelAr: "60 يوماً", count: summary.warning60Count },
    { key: "upcoming_90d", labelAr: "90 يوماً", count: summary.upcoming90Count },
  ];

  return (
    <div data-testid="compliance-expiry-radar-panel" dir="rtl" className="space-y-5">
      {/* Executive Radar Header */}
      <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-black text-foreground">
                رادار انتهاء الوثائق والتراخيص (90 / 60 / 30 يوماً)
              </h2>
              <Badge
                variant="outline"
                className="rounded-full text-[11px] font-bold bg-primary/10 text-primary border-primary/20"
              >
                {summary.totalAlerts} تنبيه نشط
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              رصد استباقي موحّد لانتهاء الهويات والإقامات، جوازات السفر، فترات التجربة، عقود العمل، وتراخيص الفروع والمنشأة (CR، ZATCA، GOSI، قوى، بلدي).
            </p>
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="expiry-radar-export-btn"
          onClick={handleExportExcel}
          className="rounded-full text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer self-start sm:self-center shrink-0"
        >
          <Download className="h-3.5 w-3.5 text-primary" />
          تصدير Excel (.xlsx)
        </Button>
      </div>

      {/* 4 Severity KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => toggleSeverityCard("expired")}
          className={`text-right rounded-2xl border p-4 transition-all cursor-pointer ${
            windowFilter === "expired"
              ? "border-rose-500 bg-rose-500/[0.08] ring-2 ring-rose-500/20"
              : "border-rose-500/25 bg-rose-500/[0.04] hover:border-rose-500/50"
          }`}
        >
          <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            منتهي بالفعل
          </div>
          <div className="text-2xl font-black font-mono text-rose-700 dark:text-rose-400 mt-1">
            {summary.expiredCount}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">
            تجاوز الصلاحية — يتطلب تجديداً فورياً
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleSeverityCard("critical_30d")}
          className={`text-right rounded-2xl border p-4 transition-all cursor-pointer ${
            windowFilter === "critical_30d"
              ? "border-amber-500 bg-amber-500/[0.09] ring-2 ring-amber-500/20"
              : "border-amber-500/25 bg-amber-500/[0.04] hover:border-amber-500/50"
          }`}
        >
          <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            حرج ≤ 30 يوماً
          </div>
          <div className="text-2xl font-black font-mono text-amber-700 dark:text-amber-400 mt-1">
            {summary.critical30Count}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">
            تنتهي خلال 0 إلى 30 يوماً قادمة
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleSeverityCard("warning_60d")}
          className={`text-right rounded-2xl border p-4 transition-all cursor-pointer ${
            windowFilter === "warning_60d"
              ? "border-yellow-500 bg-yellow-500/[0.09] ring-2 ring-yellow-500/20"
              : "border-yellow-500/25 bg-yellow-500/[0.04] hover:border-yellow-500/50"
          }`}
        >
          <div className="text-[11px] font-bold text-yellow-800 dark:text-yellow-300 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            تحذير ≤ 60 يوماً
          </div>
          <div className="text-2xl font-black font-mono text-yellow-800 dark:text-yellow-300 mt-1">
            {summary.warning60Count}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">
            تنتهي خلال 31 إلى 60 يوماً قادمة
          </div>
        </button>

        <button
          type="button"
          onClick={() => toggleSeverityCard("upcoming_90d")}
          className={`text-right rounded-2xl border p-4 transition-all cursor-pointer ${
            windowFilter === "upcoming_90d"
              ? "border-sky-500 bg-sky-500/[0.09] ring-2 ring-sky-500/20"
              : "border-sky-500/25 bg-sky-500/[0.04] hover:border-sky-500/50"
          }`}
        >
          <div className="text-[11px] font-bold text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            قريب ≤ 90 يوماً
          </div>
          <div className="text-2xl font-black font-mono text-sky-700 dark:text-sky-400 mt-1">
            {summary.upcoming90Count}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">
            تنتهي خلال 61 إلى 90 يوماً قادمة
          </div>
        </button>
      </div>

      {/* Instant Filters Bar */}
      <div className="rounded-2xl border border-border/80 bg-card p-3.5 space-y-3">
        {/* Time Window Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="تصفية حسب النافذة الزمنية">
            <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 ms-1">
              <Filter className="h-3.5 w-3.5 text-primary" />
              النافذة الزمنية:
            </span>
            {windowPills.map((pill) => {
              const isActive = windowFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setWindowFilter(pill.key)}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold border transition-colors cursor-pointer ${
                    isActive
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-muted/30 text-muted-foreground border-border/80 hover:text-foreground"
                  }`}
                >
                  {pill.labelAr} ({pill.count})
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-muted-foreground font-semibold">
            <span>
              المعروض:{" "}
              <strong className="font-mono text-foreground">{filteredItems.length}</strong> من{" "}
              <strong className="font-mono text-foreground">{summary.totalAlerts}</strong>
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-[11px] font-bold text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                إعادة ضبط
              </button>
            )}
          </div>
        </div>

        {/* Search + Category Select + Branch Select */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="relative md:col-span-5">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم الموظف، الفرع، رقم الهوية/الإقامة، الجواز، أو رقم السجل..."
              className="w-full h-9 rounded-xl border border-border bg-background ps-9 pe-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="تصفية حسب التصنيف"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as ExpiryAlertCategory | "all")}
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="all">جميع التصنيفات ({summary.totalAlerts})</option>
              {ALL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {EXPIRY_CATEGORY_LABELS_AR[cat]} ({summary.byCategory[cat]})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="تصفية حسب الفرع"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="w-full h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="all">جميع الفروع والمواقع ({summary.totalAlerts})</option>
              {branchOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.labelAr} ({opt.count})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Responsive RTL Alerts Table */}
      <div className="rounded-3xl border border-border/80 bg-card overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="classera-table-head">
                <th className="py-3 px-3 text-right whitespace-nowrap">نوع التنبيه</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">صاحب الوثيقة / الفرع</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">رقم الوثيقة</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">تاريخ الانتهاء</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">المتبقي بالأيام</th>
                <th className="py-3 px-3 text-center whitespace-nowrap">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-4 text-center">
                    {summary.totalAlerts === 0 ? (
                      <div className="flex flex-col items-center gap-2 text-emerald-700 dark:text-emerald-400">
                        <div className="h-11 w-11 rounded-2xl bg-emerald-500/10 flex items-center justify-center">
                          <CheckCircle2 className="h-6 w-6" />
                        </div>
                        <p className="font-black text-sm text-foreground">
                          جميع الوثائق والتراخيص سارية المفعول
                        </p>
                        <p className="text-xs text-muted-foreground max-w-md">
                          لم يتم رصد أي هويات أو جوازات أو عقود أو فترات تجربة أو تراخيص فروع منتهية أو قريبة الانتهاء خلال الـ 90 يوماً القادمة.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-muted-foreground">
                        <ShieldCheck className="h-7 w-7 text-muted-foreground/60" />
                        <p className="font-bold text-foreground">
                          لا توجد تنبيهات مطابقة لمعايير التصفية الحالية
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={resetFilters}
                          className="rounded-full text-xs font-bold h-8 px-4 gap-1.5 cursor-pointer mt-1"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          إظهار جميع التنبيهات ({summary.totalAlerts})
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const Icon = CATEGORY_ICON_MAP[item.category];
                  const sevStyle = SEVERITY_BADGE_STYLE[item.severity];
                  return (
                    <tr key={item.id} className="hover:bg-muted/25 transition-colors">
                      {/* Alert Type */}
                      <td className="py-2.5 px-3 min-w-[180px]">
                        <div className="flex items-center gap-2">
                          <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="font-bold text-foreground leading-snug">
                              {item.categoryLabelAr}
                            </div>
                            <span className="text-[10px] text-muted-foreground font-semibold">
                              {EXPIRY_SOURCE_TYPE_LABELS_AR[item.sourceType]}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Owner & Branch */}
                      <td className="py-2.5 px-3 min-w-[230px]">
                        <div className="font-bold text-foreground">{item.ownerNameAr}</div>
                        <div className="text-[10px] text-muted-foreground mt-0.5">
                          {item.ownerSubLabel}
                        </div>
                        <div className="inline-flex items-center gap-1 text-[10px] text-primary font-semibold mt-0.5">
                          <MapPin className="h-3 w-3 shrink-0" />
                          {item.branchNameAr}
                        </div>
                      </td>

                      {/* Document Number */}
                      <td className="py-2.5 px-3 font-mono font-semibold text-foreground whitespace-nowrap">
                        {item.documentNumber}
                      </td>

                      {/* Expiry Date */}
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-foreground whitespace-nowrap">
                        {item.expiryDate}
                      </td>

                      {/* Days Remaining */}
                      <td
                        className={`py-2.5 px-3 text-center font-bold whitespace-nowrap ${sevStyle.daysClass}`}
                      >
                        <div>{formatExpiryDaysRemainingAr(item.daysRemaining)}</div>
                        <div className="text-[10px] font-mono opacity-80">
                          ({item.daysRemaining >= 0 ? `+${item.daysRemaining}` : item.daysRemaining}d)
                        </div>
                      </td>

                      {/* Severity Badge */}
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <Badge
                          variant="outline"
                          className={`rounded-full text-[10px] font-bold px-2.5 py-0.5 ${sevStyle.badgeClass}`}
                        >
                          {sevStyle.labelAr}
                        </Badge>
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
  );
};
