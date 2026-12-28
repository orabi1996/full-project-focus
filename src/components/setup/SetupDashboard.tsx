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
  Rocket,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { CompanyProfilePanel } from "../organization/CompanyProfilePanel";
import { OrganizationView } from "../organization/OrganizationView";
import { UserCompanyAccessPanel } from "./UserCompanyAccessPanel";
import { PayrollStatutorySetupPanel } from "./PayrollStatutorySetupPanel";
import { CompensationSetupPanel } from "./CompensationSetupPanel";
import { PerformanceTalentSetupPanel } from "./PerformanceTalentSetupPanel";
import { LearningErSetupPanel } from "./LearningErSetupPanel";
import { RecruitmentSetupPanel } from "./RecruitmentSetupPanel";
import { EngagementSetupPanel } from "./EngagementSetupPanel";
import { AiGovernanceSetupPanel } from "./AiGovernanceSetupPanel";
import { SubscriptionPlanPanel } from "./SubscriptionPlanPanel";
import { GuidedSystemSetupWizard } from "./GuidedSystemSetupWizard";
import { calculateSetupProgress } from "../../lib/domains/setup/setup-progress";
import {
  MANDATORY_LAUNCH_STEPS,
  SETUP_HUBS,
  evaluateSetupSectionStatuses,
  filterSettingsCatalog,
  getAdjacentSetupHub,
  getHubForTab,
  getHubStatusSummary,
  getSettingsSection,
  isValidSetupTab,
  type SetupHubId,
  type SetupHubTier,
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

const HUB_ICONS: Record<SetupHubId, React.ComponentType<{ className?: string }>> = {
  launch_hub: Rocket,
  org_hub: Building2,
  time_hub: Clock,
  finance_hub: Wallet,
  talent_hub: Target,
  governance_hub: ShieldCheck,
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

  const [isWizardOpen, setIsWizardOpen] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("wizard") === "1";
    }
    return false;
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [hubTierFilter, setHubTierFilter] = useState<SetupHubTier | "all">("all");
  const [isRefreshing, setIsRefreshing] = useState(false);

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

  const handleSelectHub = (hubId: SetupHubId) => {
    const hub = SETUP_HUBS.find((h) => h.id === hubId) ?? SETUP_HUBS[0];
    setSearchQuery("");
    handleTabChange(hub.defaultTab);
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshCoreData();
      toast.success("تم تحديث حالة تهيئة Focus HRMS بنجاح");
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

  const activeHub = useMemo(() => getHubForTab(activeSetupTab), [activeSetupTab]);
  const activeHubNav = useMemo(() => getAdjacentSetupHub(activeHub.id), [activeHub.id]);
  const activeSection = useMemo(() => getSettingsSection(activeSetupTab), [activeSetupTab]);

  const searchMatches = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return filterSettingsCatalog(searchQuery, "all")
      .flatMap((group) => group.sections)
      .filter(
        (sec) =>
          sec.id !== "overview" &&
          sec.id !== "shifts" &&
          sec.id !== "attendance_policy" &&
          sec.id !== "leaves" &&
          sec.id !== "onboarding_setup" &&
          sec.id !== "expenses_setup" &&
          sec.id !== "assets_docs_setup" &&
          sec.id !== "workflows",
      );
  }, [searchQuery]);

  const functionalHubs = useMemo(
    () =>
      SETUP_HUBS.filter(
        (hub) =>
          hub.id !== "launch_hub" &&
          hub.id !== "time_hub" &&
          (hubTierFilter === "all" || hub.tier === hubTierFilter),
      ),
    [hubTierFilter],
  );

  const nextRecommendedSection = useMemo(
    () => (readiness.nextRecommendedTab ? getSettingsSection(readiness.nextRecommendedTab) : null),
    [readiness.nextRecommendedTab],
  );

  const companyName = company?.legalNameAr || "المنشأة الحالية";

  const renderSubTabTrigger = (tabId: SetupTabId) => {
    const sec = getSettingsSection(tabId);
    const Icon = SECTION_ICONS[tabId];
    const statusInfo = readiness.statusMap[tabId];
    const dotClass =
      statusInfo.status === "configured"
        ? "bg-emerald-500"
        : statusInfo.status === "needs_setup"
          ? "bg-amber-500"
          : "bg-primary/40";

    if (tabId === "subscription_plan") {
      return (
        <TabsTrigger value="subscription_plan"
          key={tabId}
          data-testid="settings-nav-item-subscription_plan"
          className="rounded-xl px-4 py-2 text-xs font-bold gap-2 text-muted-foreground hover:text-foreground data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs transition-all cursor-pointer"
        >
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span>{sec.shortTitleAr}</span>
          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-primary/10 text-primary">
            SaaS
          </span>
        </TabsTrigger>
      );
    }

    return (
      <TabsTrigger
        key={tabId}
        value={tabId}
        data-testid={`settings-nav-item-${tabId}`}
        className="rounded-xl px-4 py-2 text-xs font-bold gap-2 text-muted-foreground hover:text-foreground data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs transition-all cursor-pointer"
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span>{sec.shortTitleAr}</span>
        <span className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`} title={statusInfo.badgeText} />
      </TabsTrigger>
    );
  };

  return (
    <div
      className="max-w-7xl mx-auto space-y-5 pb-12"
      dir="rtl"
      data-testid="focus-hrms-settings-center"
    >
      {/* Slim, Airy Single-Row Top Header (Zero Double-Sidebar Crush!) */}
      <header
        data-testid="settings-center-header"
        className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-11 w-11 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-foreground tracking-tight">
                مركز إعدادات نظام Focus HRMS
              </h1>
              <Badge
                variant="outline"
                className="rounded-full text-[11px] font-bold bg-card border-border/80 text-muted-foreground"
              >
                {companyName}
              </Badge>
              <Badge
                variant={progress.isFullyConfigured ? "default" : "secondary"}
                className="rounded-full text-[11px] font-bold"
              >
                {progress.isFullyConfigured ? "مكتمل 100%" : `الجاهزية ${progress.percentage}%`}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              تنظيم موحّد من 6 مراكز بعرض الصفحة الكامل لإدارة التأسيس والسياسات بسلاسة.
            </p>
          </div>
        </div>

        {/* Right/End Compact Controls: Search + Quick Wizard + Refresh */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Instant Search with Popover Results */}
          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              data-testid="settings-search-input"
              placeholder="بحث سريع (رواتب، إجازات، قوى...)"
              className="w-full h-9 rounded-full border border-border/80 bg-card ps-9 pe-8 text-xs font-semibold text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 shadow-2xs"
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

            {/* Instant Search Dropdown */}
            {searchQuery.trim() && (
              <div
                data-testid="settings-search-results"
                className="absolute top-11 start-0 end-0 z-40 rounded-2xl border border-border bg-card p-2 shadow-xl space-y-1 max-h-72 overflow-y-auto"
              >
                {searchMatches.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    لا توجد إعدادات مطابقة لـ «{searchQuery}»
                  </p>
                ) : (
                  searchMatches.map((sec) => {
                    const SecIcon = SECTION_ICONS[sec.id];
                    const parentHub = getHubForTab(sec.id);
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => {
                          handleTabChange(sec.id);
                          setSearchQuery("");
                        }}
                        className="w-full text-start rounded-xl hover:bg-primary/10 px-3 py-2 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <SecIcon className="h-4 w-4 text-primary shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-foreground truncate">{sec.titleAr}</p>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {parentHub.shortTitleAr}
                            </p>
                          </div>
                        </div>
                        <ChevronLeft className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          <Button
            size="sm"
            data-testid="open-quick-setup-wizard-btn"
            onClick={() => handleWizardOpenChange(true)}
            className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            معالج التهيئة السريعة
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => handleTabChange("subscription_plan")}
            className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 bg-card cursor-pointer"
          >
            <CreditCard className="h-3.5 w-3.5 text-primary" />
            الباقة
          </Button>

          <Button
            variant="outline"
            size="icon"
            onClick={handleRefresh}
            disabled={isRefreshing}
            title="تحديث حالة التهيئة"
            aria-label="تحديث حالة التهيئة"
            className="rounded-full h-9 w-9 bg-card cursor-pointer shrink-0"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin text-primary" : ""}`} />
          </Button>
        </div>
      </header>

      {!canManage && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>أنت تستعرض مركز الإعدادات بوضع القراءة فقط؛ التعديل محصور بصلاحيات مدير النظام ومدير الموارد البشرية.</span>
        </div>
      )}

      {/* Full-Width 6-Hub Horizontal Top Navigation Strip (Zero Second Sidebar!) */}
      <Tabs value={activeSetupTab} onValueChange={handleTabChange} className="w-full space-y-5">
        <nav
          data-testid="settings-navigation-rail"
          aria-label="مراكز تهيئة النظام"
          className="rounded-2xl border border-border/80 bg-card p-1.5 shadow-2xs overflow-x-auto"
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 min-w-[540px] lg:min-w-0">
            {SETUP_HUBS.filter((hub) => hub.id !== "time_hub").map((hub) => {
              const Icon = HUB_ICONS[hub.id];
              const isActive = activeHub.id === hub.id;
              const summary = getHubStatusSummary(hub.id, readiness.statusMap);

              return (
                <button
                  key={hub.id}
                  type="button"
                  data-testid={`setup-hub-nav-${hub.id}`}
                  onClick={() => handleSelectHub(hub.id)}
                  className={`rounded-xl px-3 py-2.5 transition-all flex items-center justify-center gap-2 cursor-pointer text-xs font-bold ${
                    isActive
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{hub.shortTitleAr}</span>
                  {hub.id === "launch_hub" ? (
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                        isActive ? "bg-white/20 text-white" : "bg-primary/10 text-primary"
                      }`}
                    >
                      {progress.percentage}%
                    </span>
                  ) : summary.needsSetupCount > 0 ? (
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        isActive ? "bg-amber-300" : "bg-amber-500"
                      }`}
                      title="يتطلب استكمال"
                    />
                  ) : summary.configuredCount > 0 ? (
                    <CheckCircle2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isActive ? "text-emerald-200" : "text-emerald-600"
                      }`}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Full-Width Focused Content Canvas (100% Breathable Width!) */}
        <div data-testid="settings-content-canvas" className="space-y-4">
          {/* Whisper-Clean Attached Sub-Tab Strip (ONLY when inside Hubs 2..6) */}
          {activeHub.id !== "launch_hub" && (
            <div
              data-testid="settings-active-section-header"
              className="rounded-2xl border border-border/70 bg-card/90 px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 overflow-x-auto">
                <TabsList
                  data-testid="hub-subtabs-bar"
                  className="inline-flex h-auto bg-muted/60 p-1 rounded-xl gap-1 border border-border/50"
                >
                  {activeHub.tabs
                    .filter(
                      (tabId) =>
                        tabId !== "shifts" &&
                        tabId !== "attendance_policy" &&
                        tabId !== "leaves" &&
                        tabId !== "onboarding_setup" &&
                        tabId !== "expenses_setup" &&
                        tabId !== "assets_docs_setup" &&
                        tabId !== "workflows",
                    )
                    .map((tabId) => renderSubTabTrigger(tabId))}
                </TabsList>
              </div>

              <div className="flex items-center justify-between md:justify-end gap-2 shrink-0">
                <span className="text-[11px] text-muted-foreground font-semibold hidden xl:inline">
                  {activeSection.subtitleAr}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={!activeHubNav.prev}
                    onClick={() => activeHubNav.prev && handleSelectHub(activeHubNav.prev.id)}
                    className="rounded-full text-[11px] font-bold h-8 px-2.5 gap-1 cursor-pointer"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    السابق
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={!activeHubNav.next}
                    onClick={() => activeHubNav.next && handleSelectHub(activeHubNav.next.id)}
                    className="rounded-full text-[11px] font-bold h-8 px-2.5 gap-1 cursor-pointer"
                  >
                    التالي
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ===================== HUB 1: CLEAN 4-STEP HORIZONTAL LAUNCH TRACK + 5-HUB BENTO ===================== */}
          <TabsContent value="overview" className="mt-0 space-y-6">
            {/* Section 1: 4 Mandatory Launch Steps in ONE Balanced Horizontal Row */}
            <section
              data-testid="mandatory-launch-roadmap"
              className="rounded-3xl border border-border/80 bg-card p-6 shadow-2xs space-y-5"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-black text-foreground">
                      مسار التأسيس الإلزامي للانطلاق (4 خطوات فقط)
                    </h2>
                    <Badge
                      variant={readiness.coreCompletedCount === 4 ? "default" : "secondary"}
                      className="rounded-full text-[11px] font-bold"
                    >
                      {readiness.coreCompletedCount} / 4 مكتمل
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    أكمل هذه الخطوات الأربع الأساسية ليصبح نظام Focus HRMS جاهزاً للتشغيل اليومي والرواتب.
                  </p>
                </div>

                {nextRecommendedSection ? (
                  <Button
                    type="button"
                    size="sm"
                    data-testid="settings-next-recommended-action"
                    onClick={() => handleTabChange(nextRecommendedSection.id)}
                    className="rounded-full text-xs font-bold h-9 px-4 gap-1.5 self-start md:self-center cursor-pointer"
                  >
                    استكمال: {nextRecommendedSection.shortTitleAr}
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => navigate({ to: "/dashboard" })}
                    className="rounded-full text-xs font-bold h-9 px-4 gap-1.5 border-emerald-300 text-emerald-700 bg-emerald-500/10 self-start md:self-center cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    جاهز — الانتقال للعمليات
                  </Button>
                )}
              </div>

              {/* Clean Progress Strip */}
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-primary transition-all duration-500"
                  style={{ width: `${progress.percentage}%` }}
                />
              </div>

              {/* Equal-Height Launch Cards Side-by-Side (excluding Leaves & Shifts moved to Regulations Setup) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {MANDATORY_LAUNCH_STEPS.filter((t) => t !== "leaves" && t !== "shifts").map((tabId, index) => {
                  const sec = getSettingsSection(tabId);
                  const SecIcon = SECTION_ICONS[tabId];
                  const statusInfo = readiness.statusMap[tabId];
                  const isDone = statusInfo.status === "configured";

                  return (
                    <button
                      key={tabId}
                      type="button"
                      data-testid={`mandatory-step-card-${tabId}`}
                      onClick={() => handleTabChange(tabId)}
                      className={`group text-start rounded-2xl border p-4 transition-all flex flex-col justify-between gap-4 cursor-pointer ${
                        isDone
                          ? "border-emerald-500/30 bg-emerald-500/[0.04] hover:border-emerald-500/60"
                          : "border-border/80 bg-muted/20 hover:bg-card hover:border-primary/50 hover:shadow-sm"
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`h-8 w-8 rounded-xl flex items-center justify-center text-xs font-black ${
                              isDone
                                ? "bg-emerald-600 text-white"
                                : "bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors"
                            }`}
                          >
                            {isDone ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
                          </span>
                          <Badge
                            variant="outline"
                            className={`rounded-full text-[10px] font-bold ${
                              isDone
                                ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                                : "bg-amber-500/10 text-amber-800 border-amber-300"
                            }`}
                          >
                            {statusInfo.badgeText}
                          </Badge>
                        </div>

                        <div className="space-y-1">
                          <h3 className="text-sm font-black text-foreground flex items-center gap-1.5">
                            <SecIcon className="h-4 w-4 text-primary shrink-0" />
                            <span className="truncate">{sec.shortTitleAr}</span>
                          </h3>
                          <p className="text-[11px] text-muted-foreground leading-relaxed line-clamp-2">
                            {sec.subtitleAr}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-bold text-primary pt-2 border-t border-border/50">
                        <span>{isDone ? "مراجعة الإعداد" : "تجهيز الخطوة"}</span>
                        <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Section 2: Airy 3-Column Bento Grid for the 5 Unified Settings Hubs */}
            <section data-testid="unified-hubs-directory" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
                <div>
                  <h2 className="text-sm font-black text-foreground">
                    المراكز الموحّدة لإعدادات النظام (5 مراكز)
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    اختر المركز لفتح جميع إعداداته المترابطة بعرض الشاشة الكامل.
                  </p>
                </div>

                <div
                  data-testid="settings-category-filter-pills"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {(
                    [
                      { id: "all", label: "الكل (5)" },
                      { id: "mandatory", label: "التأسيس الأساسي" },
                      { id: "operations", label: "التشغيل والحوكمة" },
                      { id: "advanced", label: "إعدادات متقدمة" },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setHubTierFilter(pill.id)}
                      className={`rounded-full px-3 py-1.5 text-[11px] font-bold border transition-colors cursor-pointer ${
                        hubTierFilter === pill.id
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-card text-muted-foreground border-border/80 hover:text-foreground"
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {functionalHubs.map((hub) => {
                  const HubIcon = HUB_ICONS[hub.id];

                  return (
                    <div
                      key={hub.id}
                      data-testid={`unified-hub-card-${hub.id}`}
                      className="rounded-3xl border border-border/80 bg-card p-5 shadow-2xs hover:border-primary/40 hover:shadow-sm transition-all flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`h-10 w-10 rounded-2xl border flex items-center justify-center shrink-0 ${hub.accentClass}`}
                            >
                              <HubIcon className="h-5 w-5" />
                            </div>
                            <div className="min-w-0">
                              <h3 className="text-sm font-black text-foreground truncate">
                                {hub.titleAr}
                              </h3>
                              <p className="text-[11px] text-muted-foreground truncate">
                                {hub.subtitleAr}
                              </p>
                            </div>
                          </div>
                          <Badge
                            variant="outline"
                            className="rounded-full text-[10px] font-bold shrink-0"
                          >
                            {hub.tierLabelAr}
                          </Badge>
                        </div>

                        <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                          {hub.descriptionAr}
                        </p>

                        {/* Compact Sub-Module Quick Links */}
                        <div className="flex flex-wrap gap-1.5">
                          {hub.tabs
                            .filter(
                              (tabId) =>
                                tabId !== "shifts" &&
                                tabId !== "attendance_policy" &&
                                tabId !== "leaves" &&
                                tabId !== "onboarding_setup" &&
                                tabId !== "expenses_setup" &&
                                tabId !== "assets_docs_setup" &&
                                tabId !== "workflows",
                            )
                            .map((tabId) => {
                              const sec = getSettingsSection(tabId);
                              return (
                                <button
                                  key={tabId}
                                  type="button"
                                  onClick={() => handleTabChange(tabId)}
                                  className="rounded-lg bg-muted/50 hover:bg-primary/10 hover:text-primary px-2.5 py-1 text-[11px] font-semibold text-foreground/80 transition-colors cursor-pointer"
                                >
                                  {sec.shortTitleAr}
                                </button>
                              );
                            })}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-border/50 flex items-center justify-between">
                        <span className="text-[11px] text-muted-foreground font-semibold">
                          {
                            hub.tabs.filter(
                              (tabId) =>
                                tabId !== "shifts" &&
                                tabId !== "attendance_policy" &&
                                tabId !== "leaves" &&
                                tabId !== "onboarding_setup" &&
                                tabId !== "expenses_setup" &&
                                tabId !== "assets_docs_setup" &&
                                tabId !== "workflows",
                            ).length
                          }{" "}
                          أقسام داخلية
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleSelectHub(hub.id)}
                          className="rounded-full text-xs font-bold h-8 px-3 gap-1 text-primary hover:bg-primary/10 cursor-pointer"
                        >
                          فتح المركز
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </TabsContent>

          {/* ===================== FULL-WIDTH DETAIL SETTINGS PANELS (ALL 18) ===================== */}
          <TabsContent value="company" className="mt-0 space-y-3">
            <div className="rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="text-foreground">
                <span className="font-black text-primary">موحّدة داخل «إعدادات النظام»: </span>
                <span>هذه الشاشة مرتبطة مباشرة بنفس ملف تهيئة بيانات الشركة في إعدادات النظام (بدون تكرار للبيانات).</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => navigate({ to: "/basic-data-setup", search: { screen: "company_profile" } as never })}
                className="rounded-full text-[11px] font-bold h-8 px-3.5 shrink-0 cursor-pointer"
              >
                فتح في إعدادات النظام
              </Button>
            </div>
            <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-2xs">
              <CompanyProfilePanel />
            </div>
          </TabsContent>

          <TabsContent value="org" className="mt-0 space-y-3">
            <div className="rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="text-foreground">
                <span className="font-black text-primary">موحّدة داخل «إعدادات النظام»: </span>
                <span>أصبح الهيكل التنظيمي والمقار والفروع متاحاً مباشرة بجانب تهيئة بيانات الشركة ومستندات الأفرع.</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => navigate({ to: "/basic-data-setup", search: { screen: "org_structure" } as never })}
                className="rounded-full text-[11px] font-bold h-8 px-3.5 shrink-0 cursor-pointer"
              >
                فتح في إعدادات النظام
              </Button>
            </div>
            <OrganizationView />
          </TabsContent>

          <TabsContent value="shifts" className="mt-0">
            <div
              data-testid="shifts-moved-to-regulations-card"
              className="rounded-3xl border border-primary/25 bg-card p-8 text-center space-y-4 shadow-2xs"
            >
              <div className="mx-auto h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <Clock className="h-6 w-6" />
              </div>
              <div className="space-y-1 max-w-lg mx-auto">
                <h3 className="text-base font-black text-foreground">
                  تم نقل ودمج الورديات وسياسات الحضور في «لائحة جداول الدوام»
                </h3>
                <p className="text-xs text-muted-foreground">
                  أصبحت الورديات وجداول الدوام وساعات العمل وسياسات الحضور والبصمة موحّدة بالكامل في شاشة واحدة داخل قسم «تهيئة اللوائح» المستقل.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  navigate({
                    to: "/regulations-setup" as never,
                    search: { screen: "work_groups_setup" } as never,
                  })
                }
                className="rounded-full text-xs font-bold h-10 px-6 gap-2 cursor-pointer"
              >
                فتح لائحة جداول الدوام في تهيئة اللوائح
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="attendance_policy" className="mt-0">
            <div
              data-testid="attendance-policy-moved-to-regulations-card"
              className="rounded-3xl border border-primary/25 bg-card p-8 text-center space-y-4 shadow-2xs"
            >
              <div className="mx-auto h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <SlidersHorizontal className="h-6 w-6" />
              </div>
              <div className="space-y-1 max-w-lg mx-auto">
                <h3 className="text-base font-black text-foreground">
                  تم نقل ودمج سياسات الحضور والورديات في «لائحة جداول الدوام»
                </h3>
                <p className="text-xs text-muted-foreground">
                  تجد سياسات الحضور والبصمة والعمل الإضافي بجانب الورديات مباشرة داخل «لائحة جداول الدوام» في قسم «تهيئة اللوائح».
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  navigate({
                    to: "/regulations-setup" as never,
                    search: { screen: "work_groups_setup" } as never,
                  })
                }
                className="rounded-full text-xs font-bold h-10 px-6 gap-2 cursor-pointer"
              >
                فتح لائحة جداول الدوام في تهيئة اللوائح
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="leaves" className="mt-0">
            <div
              data-testid="leaves-moved-to-regulations-card"
              className="rounded-3xl border border-primary/25 bg-card p-8 text-center space-y-4 shadow-2xs"
            >
              <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-500/10 text-emerald-700 flex items-center justify-center">
                <CalendarCheck className="h-6 w-6" />
              </div>
              <div className="space-y-1 max-w-lg mx-auto">
                <h3 className="text-base font-black text-foreground">
                  تم دمج وتوحيد كافة إعدادات الإجازات في «لائحة الإجازات»
                </h3>
                <p className="text-xs text-muted-foreground">
                  تُدار أنواع الإجازات، الاستحقاقات، الترحيل السنوي، والضوابط النظامية الآن حصرياً من مكان واحد داخل «لائحة الإجازات» في قسم تهيئة اللوائح دون أي تكرار.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  navigate({
                    to: "/regulations-setup" as never,
                    search: { screen: "leaves_setup" } as never,
                  })
                }
                className="rounded-full text-xs font-bold h-10 px-6 gap-2 cursor-pointer"
              >
                فتح لائحة الإجازات في تهيئة اللوائح
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="payroll_statutory" className="mt-0">
            <PayrollStatutorySetupPanel />
          </TabsContent>

          <TabsContent value="compensation_setup" className="mt-0">
            <CompensationSetupPanel />
          </TabsContent>

          <TabsContent value="expenses_setup" className="mt-0">
            <div
              data-testid="expenses-moved-to-regulations-card"
              className="rounded-3xl border border-primary/25 bg-card p-8 text-center space-y-4 shadow-2xs"
            >
              <div className="mx-auto h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <Receipt className="h-6 w-6" />
              </div>
              <div className="space-y-1 max-w-lg mx-auto">
                <h3 className="text-base font-black text-foreground">
                  تم نقل «لائحة المصروفات والانتداب» إلى «تهيئة اللوائح»
                </h3>
                <p className="text-xs text-muted-foreground">
                  تُدار فئات النفقات والسقوف الائتمانية وضريبة القيمة المضافة والربط المحاسبي الآن حصرياً داخل «لائحة المصروفات والانتداب» في قسم تهيئة اللوائح دون أي تكرار.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  navigate({
                    to: "/regulations-setup" as never,
                    search: { screen: "expenses_setup" } as never,
                  })
                }
                className="rounded-full text-xs font-bold h-10 px-6 gap-2 cursor-pointer"
              >
                فتح لائحة المصروفات والانتداب في تهيئة اللوائح
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="recruitment_setup" className="mt-0">
            <RecruitmentSetupPanel />
          </TabsContent>

          <TabsContent value="onboarding_setup" className="mt-0">
            <div
              data-testid="onboarding-moved-to-regulations-card"
              className="rounded-3xl border border-primary/25 bg-card p-8 text-center space-y-4 shadow-2xs"
            >
              <div className="mx-auto h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <UserCheck className="h-6 w-6" />
              </div>
              <div className="space-y-1 max-w-lg mx-auto">
                <h3 className="text-base font-black text-foreground">
                  تم نقل إعدادات «التهيئة وفترة التجربة» إلى «تهيئة اللوائح»
                </h3>
                <p className="text-xs text-muted-foreground">
                  تُدار قوالب المباشرة، مكتبة المهام القياسية، ولوائح فترة التجربة (90 / 180 يوماً) الآن حصرياً داخل «لائحة التهيئة وفترة التجربة» في قسم تهيئة اللوائح المستقل دون أي تكرار.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  navigate({
                    to: "/regulations-setup" as never,
                    search: { screen: "onboarding_probation_setup" } as never,
                  })
                }
                className="rounded-full text-xs font-bold h-10 px-6 gap-2 cursor-pointer"
              >
                فتح لائحة التهيئة وفترة التجربة في تهيئة اللوائح
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="assets_docs_setup" className="mt-0">
            <div
              data-testid="assets-docs-moved-to-regulations-card"
              className="rounded-3xl border border-primary/25 bg-card p-8 text-center space-y-4 shadow-2xs"
            >
              <div className="mx-auto h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <BookOpen className="h-6 w-6" />
              </div>
              <div className="space-y-1 max-w-lg mx-auto">
                <h3 className="text-base font-black text-foreground">
                  تم نقل «لائحة العهد والوثائق» إلى «تهيئة اللوائح»
                </h3>
                <p className="text-xs text-muted-foreground">
                  تُدار تصنيفات العهد والأصول المؤسسية والوثائق الرسمية وإخلاء الطرف الآن حصرياً داخل «لائحة العهد والوثائق» في قسم تهيئة اللوائح دون أي تكرار.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  navigate({
                    to: "/regulations-setup" as never,
                    search: { screen: "assets_docs_setup" } as never,
                  })
                }
                className="rounded-full text-xs font-bold h-10 px-6 gap-2 cursor-pointer"
              >
                فتح لائحة العهد والوثائق في تهيئة اللوائح
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </div>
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
            <div
              data-testid="workflows-moved-to-regulations-card"
              className="rounded-3xl border border-primary/25 bg-card p-8 text-center space-y-4 shadow-2xs"
            >
              <div className="mx-auto h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <Layers className="h-6 w-6" />
              </div>
              <div className="space-y-1 max-w-lg mx-auto">
                <h3 className="text-base font-black text-foreground">
                  تم توحيد «سلاسل الموافقات والتفويض» حصرياً في «تهيئة اللوائح»
                </h3>
                <p className="text-xs text-muted-foreground">
                  تُدار مسارات الاعتماد للإجازات والسلف والنفقات والرواتب وقواعد التفويض الآن من مكان واحد داخل «تهيئة سلاسل الموافقات» في قسم تهيئة اللوائح دون تكرار.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  navigate({
                    to: "/regulations-setup" as never,
                    search: { screen: "approval_chains_setup" } as never,
                  })
                }
                className="rounded-full text-xs font-bold h-10 px-6 gap-2 cursor-pointer"
              >
                فتح تهيئة سلاسل الموافقات في تهيئة اللوائح
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="ai_governance" className="mt-0">
            <AiGovernanceSetupPanel />
          </TabsContent>

          <TabsContent value="subscription_plan" className="mt-0">
            <SubscriptionPlanPanel />
          </TabsContent>
        </div>
      </Tabs>

      {/* Guided 5-Step Quick-Start Setup Wizard */}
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
