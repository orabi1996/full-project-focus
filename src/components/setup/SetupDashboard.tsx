import React, { useMemo, useState } from "react";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import { useNavigate } from "@tanstack/react-router";
import {
  Building2,
  Network,
  Clock,
  CalendarCheck,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  RefreshCw,
  Sparkles,
  Layers,
  Wallet,
  DollarSign,
  Receipt,
  UserPlus,
  BookOpen,
  Target,
  GraduationCap,
  Smile,
  Bot,
  UserCheck,
  CreditCard,
  Search,
  X,
  SlidersHorizontal,
  LayoutGrid,
  ChevronLeft,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { CompanyProfilePanel } from "../organization/CompanyProfilePanel";
import { OrganizationView } from "../organization/OrganizationView";
import { ShiftDefinitionsSetupPanel } from "./ShiftDefinitionsSetupPanel";
import { LeavePoliciesSetupPanel } from "./LeavePoliciesSetupPanel";
import { UserCompanyAccessPanel } from "./UserCompanyAccessPanel";
import { AttendancePolicySetupPanel } from "./AttendancePolicySetupPanel";
import { PayrollStatutorySetupPanel } from "./PayrollStatutorySetupPanel";
import { WorkflowChainsSetupPanel } from "./WorkflowChainsSetupPanel";
import { CompensationSetupPanel } from "./CompensationSetupPanel";
import { ExpensesPolicySetupPanel } from "./ExpensesPolicySetupPanel";
import { OnboardingProbationSetupPanel } from "./OnboardingProbationSetupPanel";
import { AssetsDocumentsSetupPanel } from "./AssetsDocumentsSetupPanel";
import { PerformanceTalentSetupPanel } from "./PerformanceTalentSetupPanel";
import { LearningErSetupPanel } from "./LearningErSetupPanel";
import { RecruitmentSetupPanel } from "./RecruitmentSetupPanel";
import { EngagementSetupPanel } from "./EngagementSetupPanel";
import { AiGovernanceSetupPanel } from "./AiGovernanceSetupPanel";
import { SubscriptionPlanPanel } from "./SubscriptionPlanPanel";
import { GuidedSystemSetupWizard } from "./GuidedSystemSetupWizard";
import { calculateSetupProgress } from "../../lib/domains/setup/setup-progress";
import {
  SETTINGS_CATEGORIES,
  SETTINGS_SECTIONS,
  evaluateSetupSectionStatuses,
  filterSettingsCatalog,
  getAdjacentSettingsSection,
  getSettingsSection,
  isValidSetupTab,
  type SettingsCategoryId,
  type SettingsSectionMeta,
  type SetupTabId,
} from "../../lib/domains/setup/settings-catalog";
import { toast } from "sonner";

const SECTION_ICONS: Record<SetupTabId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutGrid,
  company: Building2,
  org: Network,
  shifts: Clock,
  attendance_policy: SlidersHorizontal,
  leaves: CalendarCheck,
  payroll_statutory: Wallet,
  compensation_setup: DollarSign,
  expenses_setup: Receipt,
  recruitment_setup: UserPlus,
  onboarding_setup: UserCheck,
  assets_docs_setup: BookOpen,
  performance_talent_setup: Target,
  learning_er_setup: GraduationCap,
  engagement_setup: Smile,
  users: ShieldCheck,
  workflows: Layers,
  ai_governance: Bot,
  subscription_plan: CreditCard,
};

const CATEGORY_ICONS: Record<SettingsCategoryId, React.ComponentType<{ className?: string }>> = {
  foundation: Building2,
  time_attendance: Clock,
  payroll_finance: Wallet,
  lifecycle_talent: Target,
  governance_saas: ShieldCheck,
};

export const SetupDashboard: React.FC = () => {
  const {
    company,
    orgUnits,
    workLocations,
    costCenters,
    jobPositions,
    shifts,
    leaveTypes,
    currentRole,
    refreshCoreData,
  } = useApp();

  const navigate = useNavigate();
  const canManage = canManageModule(currentRole, "setup");

  const [activeSetupTab, setActiveSetupTab] = useState<SetupTabId>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      if (isValidSetupTab(tabParam)) {
        return tabParam;
      }
    }
    return "overview";
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [overviewCategoryFilter, setOverviewCategoryFilter] = useState<
    SettingsCategoryId | "all"
  >("all");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isWizardOpen, setIsWizardOpen] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("wizard") === "1";
    }
    return false;
  });

  const handleWizardOpenChange = (open: boolean) => {
    setIsWizardOpen(open);
    if (!open && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("wizard")) {
        url.searchParams.delete("wizard");
        window.history.replaceState({}, "", url.toString());
      }
    }
  };

  const handleTabChange = (newTab: string) => {
    const resolved: SetupTabId = isValidSetupTab(newTab) ? newTab : "overview";
    setActiveSetupTab(resolved);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", resolved);
      window.history.replaceState({}, "", url.toString());
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshCoreData();
      toast.success("تم تحديث حالة إعدادات Focus HRMS بنجاح");
    } catch {
      toast.error("حدث خطأ أثناء تحديث البيانات");
    } finally {
      setIsRefreshing(false);
    }
  };

  const progress = useMemo(
    () =>
      calculateSetupProgress({
        company,
        orgUnits,
        workLocations,
        costCenters,
        jobPositions,
        shifts,
        leaveTypes,
      }),
    [company, orgUnits, workLocations, costCenters, jobPositions, shifts, leaveTypes],
  );

  const readiness = useMemo(
    () =>
      evaluateSetupSectionStatuses({
        company,
        orgUnits,
        workLocations,
        costCenters,
        jobPositions,
        shifts,
        leaveTypes,
      }),
    [company, orgUnits, workLocations, costCenters, jobPositions, shifts, leaveTypes],
  );

  const navGroups = useMemo(() => filterSettingsCatalog(searchQuery, "all"), [searchQuery]);
  const overviewGroups = useMemo(
    () => filterSettingsCatalog(searchQuery, overviewCategoryFilter),
    [searchQuery, overviewCategoryFilter],
  );

  const navigationMeta = useMemo(
    () => getAdjacentSettingsSection(activeSetupTab),
    [activeSetupTab],
  );

  const nextRecommendedSection = useMemo(
    () => (readiness.nextRecommendedTab ? getSettingsSection(readiness.nextRecommendedTab) : null),
    [readiness.nextRecommendedTab],
  );

  const companyName = company?.legalNameAr || "المنشأة الحالية";
  const ActiveSectionIcon = SECTION_ICONS[navigationMeta.current.id];

  const renderSidebarTrigger = (sec: SettingsSectionMeta) => {
    const Icon = SECTION_ICONS[sec.id];
    const statusInfo = readiness.statusMap[sec.id];
    const dotClass =
      statusInfo.status === "configured"
        ? "bg-emerald-500"
        : statusInfo.status === "needs_setup"
          ? "bg-amber-500"
          : "bg-primary/40";

    if (sec.id === "subscription_plan") {
      return (
        <TabsTrigger value="subscription_plan"
          key={sec.id}
          data-testid="settings-nav-item-subscription_plan"
          className="w-full justify-between rounded-xl px-3 py-2.5 text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-muted/70 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs transition-all cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{sec.shortTitleAr}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 shrink-0">
            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-primary/15 text-primary data-[state=active]:bg-white/20">
              SaaS
            </span>
          </span>
        </TabsTrigger>
      );
    }

    return (
      <TabsTrigger
        key={sec.id}
        value={sec.id}
        data-testid={`settings-nav-item-${sec.id}`}
        className="w-full justify-between rounded-xl px-3 py-2.5 text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-muted/70 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs transition-all cursor-pointer"
      >
        <span className="flex items-center gap-2 truncate">
          <Icon className="h-4 w-4 shrink-0" />
          <span className="truncate">{sec.shortTitleAr}</span>
        </span>
        <span
          className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`}
          title={statusInfo.badgeText}
        />
      </TabsTrigger>
    );
  };

  return (
    <div className="space-y-5 pb-12" dir="rtl" data-testid="focus-hrms-settings-center">
      {/* Compact Executive Settings Center Header */}
      <section
        data-testid="settings-center-header"
        className="relative overflow-hidden rounded-3xl border border-border/80 bg-card shadow-xs"
      >
        <div className="bg-gradient-to-l from-primary/10 via-primary/5 to-emerald-500/10 px-6 py-5 border-b border-border/60">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="h-12 w-12 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center shadow-sm shrink-0">
                <SlidersHorizontal className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl md:text-2xl font-black text-foreground tracking-tight">
                    مركز إعدادات نظام Focus HRMS
                  </h1>
                  <Badge
                    variant="outline"
                    className="rounded-full text-[11px] font-bold bg-card/80 border-primary/30 text-primary"
                  >
                    {companyName}
                  </Badge>
                  <Badge
                    variant={progress.isFullyConfigured ? "default" : "secondary"}
                    className="rounded-full text-[11px] font-bold"
                  >
                    {progress.isFullyConfigured ? "جاهز للتشغيل الكامل" : `الجاهزية ${progress.percentage}%`}
                  </Badge>
                </div>
                <p className="text-xs md:text-sm text-muted-foreground">
                  إدارة منظّمة لجميع إعدادات وسياسات الموارد البشرية ضمن 5 فئات واضحة مع بحث فوري ومسار تهيئة إرشادي.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                onClick={() => handleWizardOpenChange(true)}
                data-testid="open-quick-setup-wizard-btn"
                className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 bg-gradient-to-l from-primary to-emerald-600 text-white hover:opacity-95 shadow-xs cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                معالج التهيئة السريعة (5 خطوات)
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleTabChange("subscription_plan")}
                className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 bg-card/90 cursor-pointer"
              >
                <CreditCard className="h-3.5 w-3.5 text-primary" />
                الباقة والاشتراك
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleRefresh}
                disabled={isRefreshing}
                className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 bg-card/90 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin text-primary" : ""}`} />
                تحديث
              </Button>
              <Button
                size="sm"
                onClick={() => navigate({ to: "/dashboard" })}
                className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
              >
                الانتقال للعمليات
                <ArrowLeft className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {/* Readiness Progress Bar + Smart Next Recommended Action */}
        <div className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-card">
          <div className="flex-1 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5 text-foreground">
                <Sparkles className="h-4 w-4 text-amber-500" />
                تقدّم تهيئة المتطلبات الأساسية ({readiness.coreCompletedCount} من {readiness.coreTotalCount})
              </span>
              <span className="font-mono font-black text-primary">{progress.percentage}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-primary transition-all duration-500"
                style={{ width: `${progress.percentage}%` }}
              />
            </div>
            {progress.missingFields.length > 0 && (
              <p className="text-[11px] text-muted-foreground">
                <span className="font-bold text-amber-600">متطلبات متبقية: </span>
                {progress.missingFields.join(" • ")}
              </p>
            )}
          </div>

          {nextRecommendedSection && (
            <div
              data-testid="settings-next-recommended-action"
              className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 px-4 py-2.5 shrink-0"
            >
              <div className="text-xs">
                <span className="text-[10px] font-bold text-amber-700 block">
                  الخطوة التالية الموصى بها
                </span>
                <span className="font-black text-foreground">{nextRecommendedSection.titleAr}</span>
              </div>
              <Button
                size="sm"
                onClick={() => handleTabChange(nextRecommendedSection.id)}
                className="rounded-full text-xs font-bold h-8 px-3.5 gap-1 cursor-pointer"
              >
                استكمال الآن
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
      </section>

      {!canManage && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>أنت تستعرض مركز الإعدادات بوضع القراءة فقط؛ التعديل محصور بصلاحيات مدير النظام ومدير الموارد البشرية.</span>
        </div>
      )}

      {/* 2-Column Enterprise Settings Workspace */}
      <Tabs
        value={activeSetupTab}
        onValueChange={handleTabChange}
        orientation="vertical"
        className="w-full"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* RIGHT SIDEBAR RAIL (RTL): Search + 5 Categorized Groups */}
          <aside
            data-testid="settings-navigation-rail"
            className="lg:col-span-3 lg:sticky lg:top-4 rounded-3xl border border-border/80 bg-card p-4 shadow-xs space-y-4"
          >
            {/* Live Instant Search */}
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="settings-search-input"
                placeholder="ابحث في الإعدادات (رواتب، قوى، إجازات...)"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 ps-9 pe-8 text-xs font-semibold text-foreground placeholder:text-muted-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="مسح البحث"
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Mobile Quick Jump Select */}
            <div className="lg:hidden">
              <label htmlFor="mobile-settings-jump" className="text-[11px] font-bold text-muted-foreground block mb-1.5">
                الانتقال السريع إلى قسم الإعدادات
              </label>
              <select
                id="mobile-settings-jump"
                value={activeSetupTab}
                onChange={(e) => handleTabChange(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-background px-3 text-xs font-bold text-foreground"
              >
                {SETTINGS_CATEGORIES.map((cat) => (
                  <optgroup key={cat.id} label={cat.titleAr}>
                    {SETTINGS_SECTIONS.filter((s) => s.categoryId === cat.id).map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.titleAr}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            {/* Grouped Vertical TabsList */}
            <TabsList className="hidden lg:flex flex-col items-stretch h-auto w-full bg-transparent p-0 gap-4">
              {navGroups.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-4 text-center space-y-2">
                  <p className="text-xs font-bold text-muted-foreground">
                    لا توجد إعدادات مطابقة للبحث «{searchQuery}»
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setSearchQuery("")}
                    className="rounded-full text-[11px] h-7 px-3 cursor-pointer"
                  >
                    إظهار جميع الإعدادات
                  </Button>
                </div>
              ) : (
                navGroups.map(({ category, sections }) => {
                  const CatIcon = CATEGORY_ICONS[category.id];
                  return (
                    <div key={category.id} className="space-y-1">
                      <div className="flex items-center justify-between px-2 pb-1">
                        <span className="text-[11px] font-black text-foreground/80 flex items-center gap-1.5">
                          <CatIcon className="h-3.5 w-3.5 text-primary" />
                          {category.titleAr}
                        </span>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {sections.length}
                        </span>
                      </div>
                      <div className="space-y-1">
                        {sections.map((sec) => renderSidebarTrigger(sec))}
                      </div>
                    </div>
                  );
                })
              )}
            </TabsList>
          </aside>

          {/* LEFT CONTENT CANVAS (RTL): Active Section Context + Panel Content */}
          <main
            data-testid="settings-content-canvas"
            className="lg:col-span-9 space-y-4 min-w-0"
          >
            {/* Active Section Breadcrumb & Prev/Next Bar (shown on detail tabs) */}
            {activeSetupTab !== "overview" && (
              <div
                data-testid="settings-active-section-header"
                className="rounded-3xl border border-border/80 bg-card px-5 py-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <ActiveSectionIcon className="h-5 w-5" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleTabChange("overview")}
                        className="hover:text-primary transition-colors cursor-pointer"
                      >
                        مركز الإعدادات
                      </button>
                      <span>/</span>
                      <span className="text-primary">{navigationMeta.category.titleAr}</span>
                      {navigationMeta.stepNumber && (
                        <>
                          <span>•</span>
                          <span className="font-mono">
                            القسم {navigationMeta.stepNumber} من {navigationMeta.totalSteps}
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="text-base font-black text-foreground">
                      {navigationMeta.current.titleAr}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {navigationMeta.current.descriptionAr}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!navigationMeta.prev}
                    onClick={() => navigationMeta.prev && handleTabChange(navigationMeta.prev.id)}
                    className="rounded-full text-xs font-bold h-8 px-3 gap-1 cursor-pointer"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    السابق
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!navigationMeta.next}
                    onClick={() => navigationMeta.next && handleTabChange(navigationMeta.next.id)}
                    className="rounded-full text-xs font-bold h-8 px-3 gap-1 cursor-pointer"
                  >
                    التالي
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}

            {/* ===================== OVERVIEW: 5 CATEGORIZED LAUNCHPAD ===================== */}
            <TabsContent value="overview" className="mt-0 space-y-5">
              {/* Category Filter Pills */}
              <div
                data-testid="settings-category-filter-pills"
                className="flex flex-wrap items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => setOverviewCategoryFilter("all")}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition-colors cursor-pointer ${
                    overviewCategoryFilter === "all"
                      ? "bg-primary text-primary-foreground border-primary shadow-xs"
                      : "bg-card text-muted-foreground border-border/80 hover:text-foreground"
                  }`}
                >
                  جميع الفئات ({SETTINGS_SECTIONS.length - 1})
                </button>
                {SETTINGS_CATEGORIES.map((cat) => {
                  const CatIcon = CATEGORY_ICONS[cat.id];
                  const count = SETTINGS_SECTIONS.filter(
                    (s) => s.categoryId === cat.id && s.id !== "overview",
                  ).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setOverviewCategoryFilter(cat.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold border transition-colors cursor-pointer ${
                        overviewCategoryFilter === cat.id
                          ? "bg-primary text-primary-foreground border-primary shadow-xs"
                          : "bg-card text-muted-foreground border-border/80 hover:text-foreground"
                      }`}
                    >
                      <CatIcon className="h-3.5 w-3.5" />
                      <span>{cat.titleAr}</span>
                      <span className="font-mono text-[10px] opacity-80">({count})</span>
                    </button>
                  );
                })}
              </div>

              {/* Categorized Settings Cards */}
              {overviewGroups.map(({ category, sections }) => {
                const detailSections = sections.filter((s) => s.id !== "overview");
                if (detailSections.length === 0) return null;
                const CatIcon = CATEGORY_ICONS[category.id];

                return (
                  <section
                    key={category.id}
                    data-testid={`settings-category-group-${category.id}`}
                    className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border/60">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`h-9 w-9 rounded-2xl border flex items-center justify-center shrink-0 ${category.accentClass}`}
                        >
                          <CatIcon className="h-4 w-4" />
                        </div>
                        <div>
                          <h2 className="text-sm font-black text-foreground">{category.titleAr}</h2>
                          <p className="text-[11px] text-muted-foreground">{category.descriptionAr}</p>
                        </div>
                      </div>
                      <Badge variant="secondary" className="rounded-full text-[10px] font-bold self-start sm:self-center">
                        {detailSections.length} أقسام
                      </Badge>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {detailSections.map((sec) => {
                        const SecIcon = SECTION_ICONS[sec.id];
                        const statusInfo = readiness.statusMap[sec.id];
                        return (
                          <div
                            key={sec.id}
                            data-testid={`settings-card-${sec.id}`}
                            className="rounded-2xl border border-border/70 bg-muted/20 hover:bg-muted/35 hover:border-primary/40 p-4 transition-all flex flex-col justify-between gap-3"
                          >
                            <div className="space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="h-9 w-9 rounded-xl bg-card border border-border/80 text-primary flex items-center justify-center shrink-0">
                                    <SecIcon className="h-4 w-4" />
                                  </div>
                                  <div className="min-w-0">
                                    <h3 className="text-xs font-black text-foreground truncate">
                                      {sec.titleAr}
                                    </h3>
                                    <p className="text-[11px] text-muted-foreground truncate">
                                      {sec.subtitleAr}
                                    </p>
                                  </div>
                                </div>
                                <Badge
                                  variant="outline"
                                  className={`rounded-full text-[10px] font-bold shrink-0 ${
                                    statusInfo.status === "configured"
                                      ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                                      : statusInfo.status === "needs_setup"
                                        ? "bg-amber-500/10 text-amber-700 border-amber-300"
                                        : "bg-card text-muted-foreground border-border"
                                  }`}
                                >
                                  {statusInfo.status === "configured" && (
                                    <CheckCircle2 className="h-3 w-3 ms-1" />
                                  )}
                                  {statusInfo.badgeText}
                                </Badge>
                              </div>
                              <p className="text-[11px] text-muted-foreground leading-relaxed">
                                {sec.descriptionAr}
                              </p>
                            </div>

                            <div className="pt-2 border-t border-border/50 flex justify-end">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleTabChange(sec.id)}
                                className="rounded-full text-[11px] font-bold h-8 px-3.5 gap-1.5 bg-card hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer"
                              >
                                {sec.ctaLabelAr}
                                <ArrowLeft className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </TabsContent>

            {/* ===================== DETAIL SETTINGS PANELS (ALL 18) ===================== */}
            <TabsContent value="company" className="mt-0">
              <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs">
                <CompanyProfilePanel />
              </div>
            </TabsContent>

            <TabsContent value="org" className="mt-0">
              <OrganizationView />
            </TabsContent>

            <TabsContent value="shifts" className="mt-0">
              <ShiftDefinitionsSetupPanel />
            </TabsContent>

            <TabsContent value="attendance_policy" className="mt-0">
              <AttendancePolicySetupPanel />
            </TabsContent>

            <TabsContent value="leaves" className="mt-0">
              <LeavePoliciesSetupPanel />
            </TabsContent>

            <TabsContent value="payroll_statutory" className="mt-0">
              <PayrollStatutorySetupPanel />
            </TabsContent>

            <TabsContent value="compensation_setup" className="mt-0">
              <CompensationSetupPanel />
            </TabsContent>

            <TabsContent value="expenses_setup" className="mt-0">
              <ExpensesPolicySetupPanel />
            </TabsContent>

            <TabsContent value="recruitment_setup" className="mt-0">
              <RecruitmentSetupPanel />
            </TabsContent>

            <TabsContent value="onboarding_setup" className="mt-0">
              <OnboardingProbationSetupPanel />
            </TabsContent>

            <TabsContent value="assets_docs_setup" className="mt-0">
              <AssetsDocumentsSetupPanel />
            </TabsContent>

            <TabsContent value="performance_talent_setup" className="mt-0">
              <PerformanceTalentSetupPanel />
            </TabsContent>

            <TabsContent value="learning_er_setup" className="mt-0">
              <LearningErSetupPanel />
            </TabsContent>

            <TabsContent value="engagement_setup" className="mt-0">
              <EngagementSetupPanel />
            </TabsContent>

            <TabsContent value="users" className="mt-0">
              <UserCompanyAccessPanel />
            </TabsContent>

            <TabsContent value="workflows" className="mt-0">
              <WorkflowChainsSetupPanel />
            </TabsContent>

            <TabsContent value="ai_governance" className="mt-0">
              <AiGovernanceSetupPanel />
            </TabsContent>

            <TabsContent value="subscription_plan" className="mt-0">
              <SubscriptionPlanPanel />
            </TabsContent>
          </main>
        </div>
      </Tabs>

      <GuidedSystemSetupWizard
        open={isWizardOpen}
        onOpenChange={handleWizardOpenChange}
        onJumpToTab={(tab) => {
          handleWizardOpenChange(false);
          handleTabChange(tab);
        }}
        onGoToDashboard={() => {
          handleWizardOpenChange(false);
          navigate({ to: "/dashboard" });
        }}
      />
    </div>
  );
};
