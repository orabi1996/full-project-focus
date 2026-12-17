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
      .filter((sec) => sec.id !== "overview");
  }, [searchQuery]);

  const functionalHubs = useMemo(
    () =>
      SETUP_HUBS.filter(
        (hub) =>
          hub.id !== "launch_hub" &&
          (hubTierFilter === "all" || hub.tier === hubTierFilter),
      ),
    [hubTierFilter],
  );

  const nextRecommendedSection = useMemo(
    () => (readiness.nextRecommendedTab ? getSettingsSection(readiness.nextRecommendedTab) : null),
    [readiness.nextRecommendedTab],
  );

  const companyName = company?.legalNameAr || "المنشأة الحالية";
  const ActiveHubIcon = HUB_ICONS[activeHub.id];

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
          className="rounded-xl px-3.5 py-2 text-xs font-bold gap-2 text-muted-foreground hover:text-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs transition-all cursor-pointer"
        >
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span>{sec.shortTitleAr}</span>
          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-primary/15 text-primary data-[state=active]:bg-white/20">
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
        className="rounded-xl px-3.5 py-2 text-xs font-bold gap-2 text-muted-foreground hover:text-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-xs transition-all cursor-pointer"
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span>{sec.shortTitleAr}</span>
        <span className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`} title={statusInfo.badgeText} />
      </TabsTrigger>
    );
  };

  return (
    <div className="space-y-5 pb-12" dir="rtl" data-testid="focus-hrms-settings-center">
      {/* Compact Executive Header */}
      <section
        data-testid="settings-center-header"
        className="relative overflow-hidden rounded-3xl border border-border/80 bg-card shadow-xs"
      >
        <div className="bg-gradient-to-l from-primary/10 via-primary/5 to-emerald-500/10 px-6 py-5">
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
                    className="rounded-full text-[11px] font-bold bg-card/85 border-primary/30 text-primary"
                  >
                    {companyName}
                  </Badge>
                  <Badge
                    variant={progress.isFullyConfigured ? "default" : "secondary"}
                    className="rounded-full text-[11px] font-bold"
                  >
                    {progress.isFullyConfigured
                      ? "جاهز للتشغيل 100%"
                      : `التأسيس ${readiness.coreCompletedCount}/${readiness.coreTotalCount} (${progress.percentage}%)`}
                  </Badge>
                </div>
                <p className="text-xs md:text-sm text-muted-foreground">
                  هيكلة مبسّطة من 6 مراكز موحّدة تفصل خطوات التأسيس الإلزامي عن الإعدادات المتقدمة بدون تشتّت.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                size="sm"
                data-testid="open-quick-setup-wizard-btn"
                onClick={() => handleWizardOpenChange(true)}
                className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 bg-gradient-to-l from-emerald-600 to-primary hover:opacity-95 text-white shadow-xs cursor-pointer"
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
                className="rounded-full text-xs font-bold gap-1.5 h-9 px-3 bg-card/90 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin text-primary" : ""}`} />
                تحديث
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate({ to: "/dashboard" })}
                className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
              >
                العمليات
                <ArrowLeft className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </section>

      {!canManage && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>أنت تستعرض مركز الإعدادات بوضع القراءة فقط؛ التعديل محصور بصلاحيات مدير النظام ومدير الموارد البشرية.</span>
        </div>
      )}

      {/* 2-Column Clean 6-Hub Workspace */}
      <Tabs value={activeSetupTab} onValueChange={handleTabChange} className="w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* RIGHT RAIL (RTL): ONLY 6 CLEAN HUBS + INSTANT SEARCH */}
          <aside
            data-testid="settings-navigation-rail"
            className="lg:col-span-3 lg:sticky lg:top-4 rounded-3xl border border-border/80 bg-card p-4 shadow-xs space-y-4"
          >
            {/* Instant Search across all 18 sub-panels */}
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="settings-search-input"
                placeholder="بحث سريع في الإعدادات (WPS، إجازات، قوى...)"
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

            {/* Search Results Mode vs 6-Hub Clean Navigation */}
            {searchQuery.trim() ? (
              <div data-testid="settings-search-results" className="space-y-1.5">
                <div className="flex items-center justify-between px-1 text-[11px] font-bold text-muted-foreground">
                  <span>نتائج البحث ({searchMatches.length})</span>
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="text-primary hover:underline cursor-pointer"
                  >
                    عرض المراكز
                  </button>
                </div>
                {searchMatches.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    لا توجد إعدادات مطابقة للبحث «{searchQuery}»
                  </div>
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
                        className="w-full text-start rounded-2xl border border-border/60 bg-muted/20 hover:bg-primary/10 hover:border-primary/40 px-3 py-2.5 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <SecIcon className="h-4 w-4 text-primary shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-foreground truncate">{sec.titleAr}</p>
                            <p className="text-[10px] text-muted-foreground truncate">{parentHub.shortTitleAr}</p>
                          </div>
                        </div>
                        <ChevronLeft className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      </button>
                    );
                  })
                )}
              </div>
            ) : (
              <nav aria-label="مراكز تهيئة النظام" className="space-y-1.5">
                {SETUP_HUBS.map((hub) => {
                  const Icon = HUB_ICONS[hub.id];
                  const isActive = activeHub.id === hub.id;
                  const summary = getHubStatusSummary(hub.id, readiness.statusMap);

                  return (
                    <button
                      key={hub.id}
                      type="button"
                      data-testid={`setup-hub-nav-${hub.id}`}
                      onClick={() => handleSelectHub(hub.id)}
                      className={`w-full text-start rounded-2xl px-3.5 py-3 transition-all flex items-center justify-between gap-2.5 cursor-pointer border ${
                        isActive
                          ? "bg-primary text-primary-foreground border-primary shadow-sm"
                          : "bg-card hover:bg-muted/60 text-foreground border-transparent hover:border-border/70"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isActive
                              ? "bg-white/15 text-white"
                              : "bg-muted/70 text-primary"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-black truncate">{hub.shortTitleAr}</p>
                          <p
                            className={`text-[10px] truncate mt-0.5 ${
                              isActive ? "text-primary-foreground/80" : "text-muted-foreground"
                            }`}
                          >
                            {hub.subtitleAr}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {hub.id === "launch_hub" ? (
                          <span
                            className={`text-[10px] font-mono font-black px-2 py-0.5 rounded-full ${
                              isActive
                                ? "bg-white/20 text-white"
                                : "bg-primary/10 text-primary"
                            }`}
                          >
                            {progress.percentage}%
                          </span>
                        ) : summary.needsSetupCount > 0 ? (
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              isActive ? "bg-amber-300" : "bg-amber-500"
                            }`}
                            title="يتطلب استكمال"
                          />
                        ) : summary.configuredCount > 0 ? (
                          <CheckCircle2
                            className={`h-4 w-4 ${
                              isActive ? "text-emerald-200" : "text-emerald-600"
                            }`}
                          />
                        ) : (
                          <span
                            className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full ${
                              isActive
                                ? "bg-white/20 text-white"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {hub.tabs.length}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </nav>
            )}

            {/* Compact Launch Readiness Box at bottom of Rail */}
            <div className="rounded-2xl border border-border/70 bg-muted/30 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-foreground">جاهزية الانطلاق</span>
                <span className="font-mono font-black text-primary">{progress.percentage}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-primary transition-all duration-500"
                  style={{ width: `${progress.percentage}%` }}
                />
              </div>
              {nextRecommendedSection ? (
                <button
                  type="button"
                  data-testid="settings-next-recommended-action"
                  onClick={() => handleTabChange(nextRecommendedSection.id)}
                  className="w-full rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 px-3 py-2 text-start transition-colors cursor-pointer"
                >
                  <span className="text-[10px] font-bold text-amber-700 block">
                    الخطوة التالية المطلوبة:
                  </span>
                  <span className="text-xs font-black text-foreground flex items-center justify-between mt-0.5">
                    <span className="truncate">{nextRecommendedSection.shortTitleAr}</span>
                    <ChevronLeft className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  </span>
                </button>
              ) : (
                <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  اكتملت جميع الخطوات الإلزامية الأربعة
                </p>
              )}
            </div>
          </aside>

          {/* LEFT CONTENT CANVAS (RTL): Launch Roadmap OR Active Hub + Horizontal Sub-Tabs */}
          <main
            data-testid="settings-content-canvas"
            className="lg:col-span-9 space-y-5 min-w-0"
          >
            {/* Active Hub Header + Clean Internal Sub-Tabs (shown inside the 5 functional Hubs) */}
            {activeHub.id !== "launch_hub" && (
              <div
                data-testid="settings-active-section-header"
                className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="h-11 w-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <ActiveHubIcon className="h-5 w-5" />
                    </div>
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleSelectHub("launch_hub")}
                          className="hover:text-primary transition-colors cursor-pointer"
                        >
                          التأسيس والانطلاق
                        </button>
                        <span>/</span>
                        <span className="text-primary">{activeHub.titleAr}</span>
                        <Badge variant="outline" className="rounded-full text-[10px] font-bold ms-1">
                          {activeHub.tierLabelAr}
                        </Badge>
                      </div>
                      <h2 className="text-base font-black text-foreground">
                        {activeSection.titleAr}
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        {activeSection.descriptionAr}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!activeHubNav.prev}
                      onClick={() => activeHubNav.prev && handleSelectHub(activeHubNav.prev.id)}
                      className="rounded-full text-xs font-bold h-8 px-3 gap-1 cursor-pointer"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                      المركز السابق
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!activeHubNav.next}
                      onClick={() => activeHubNav.next && handleSelectHub(activeHubNav.next.id)}
                      className="rounded-full text-xs font-bold h-8 px-3 gap-1 cursor-pointer"
                    >
                      المركز التالي
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Clean Horizontal Sub-Tabs for ONLY this Hub's 2..6 modules */}
                <div className="pt-3 border-t border-border/60 overflow-x-auto">
                  <TabsList
                    data-testid="hub-subtabs-bar"
                    className="inline-flex flex-wrap h-auto bg-muted/50 p-1.5 rounded-2xl gap-1.5 border border-border/60"
                  >
                    {activeHub.tabs.map((tabId) => renderSubTabTrigger(tabId))}
                  </TabsList>
                </div>
              </div>
            )}

            {/* ===================== HUB 1: LAUNCH ROADMAP + 5-HUB DIRECTORY ===================== */}
            <TabsContent value="overview" className="mt-0 space-y-6">
              {/* Section 1: 4 Mandatory Launch Steps ONLY */}
              <section
                data-testid="mandatory-launch-roadmap"
                className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border/60">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Rocket className="h-5 w-5 text-primary" />
                      <h2 className="text-base font-black text-foreground">
                        مسار التأسيس الإلزامي للانطلاق (4 خطوات فقط)
                      </h2>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      أكمل هذه الخطوات الأربع الأساسية ليصبح النظام جاهزاً لتشغيل الموظفين والحضور والرواتب فوراً.
                    </p>
                  </div>
                  <Badge
                    variant={readiness.coreCompletedCount === 4 ? "default" : "secondary"}
                    className="rounded-full text-xs font-bold self-start sm:self-center px-3 py-1"
                  >
                    مكتمل {readiness.coreCompletedCount} من 4
                  </Badge>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {MANDATORY_LAUNCH_STEPS.map((tabId, index) => {
                    const sec = getSettingsSection(tabId);
                    const SecIcon = SECTION_ICONS[tabId];
                    const statusInfo = readiness.statusMap[tabId];
                    const isDone = statusInfo.status === "configured";

                    return (
                      <div
                        key={tabId}
                        data-testid={`mandatory-step-card-${tabId}`}
                        className={`rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                          isDone
                            ? "border-emerald-500/30 bg-emerald-500/5"
                            : "border-amber-500/35 bg-amber-500/5 hover:border-primary/50"
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-3">
                              <div
                                className={`h-10 w-10 rounded-2xl flex items-center justify-center font-black text-sm shrink-0 ${
                                  isDone
                                    ? "bg-emerald-600 text-white"
                                    : "bg-primary text-primary-foreground"
                                }`}
                              >
                                {isDone ? <CheckCircle2 className="h-5 w-5" /> : index + 1}
                              </div>
                              <div>
                                <h3 className="text-sm font-black text-foreground">{sec.titleAr}</h3>
                                <p className="text-[11px] text-muted-foreground">{sec.subtitleAr}</p>
                              </div>
                            </div>
                            <Badge
                              variant="outline"
                              className={`rounded-full text-[10px] font-bold shrink-0 ${
                                isDone
                                  ? "bg-emerald-500/15 text-emerald-700 border-emerald-300"
                                  : "bg-amber-500/15 text-amber-800 border-amber-300"
                              }`}
                            >
                              {statusInfo.badgeText}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {sec.descriptionAr}
                          </p>
                        </div>

                        <div className="pt-2 border-t border-border/50 flex items-center justify-between">
                          <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1">
                            <SecIcon className="h-3.5 w-3.5 text-primary" />
                            الخطوة {index + 1} من 4
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant={isDone ? "outline" : "default"}
                            onClick={() => handleTabChange(tabId)}
                            className="rounded-full text-xs font-bold h-8 px-4 gap-1.5 cursor-pointer"
                          >
                            {isDone ? "مراجعة وتعديل" : "تجهيز الآن"}
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Section 2: Clean 5-Hub Unified Directory (No more 18 scattered cards!) */}
              <section
                data-testid="unified-hubs-directory"
                className="space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-black text-foreground">
                      المراكز الموحّدة لإعدادات النظام (5 مراكز)
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      كل مركز يجمع الإعدادات المترابطة معاً في مكان واحد بتبويبات داخلية واضحة.
                    </p>
                  </div>

                  <div
                    data-testid="settings-category-filter-pills"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {(
                      [
                        { id: "all", label: "الكل (5)" },
                        { id: "mandatory", label: "إلزامي للانطلاق" },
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

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {functionalHubs.map((hub) => {
                    const HubIcon = HUB_ICONS[hub.id];
                    const summary = getHubStatusSummary(hub.id, readiness.statusMap);

                    return (
                      <div
                        key={hub.id}
                        data-testid={`unified-hub-card-${hub.id}`}
                        className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs hover:border-primary/40 transition-all flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-3">
                              <div
                                className={`h-10 w-10 rounded-2xl border flex items-center justify-center shrink-0 ${hub.accentClass}`}
                              >
                                <HubIcon className="h-5 w-5" />
                              </div>
                              <div>
                                <h3 className="text-sm font-black text-foreground">{hub.titleAr}</h3>
                                <p className="text-[11px] text-muted-foreground">{hub.subtitleAr}</p>
                              </div>
                            </div>
                            <Badge variant="outline" className="rounded-full text-[10px] font-bold shrink-0">
                              {hub.tierLabelAr}
                            </Badge>
                          </div>

                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {hub.descriptionAr}
                          </p>

                          {/* Direct clickable sub-module chips inside the Hub */}
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {hub.tabs.map((tabId) => {
                              const sec = getSettingsSection(tabId);
                              const st = readiness.statusMap[tabId];
                              return (
                                <button
                                  key={tabId}
                                  type="button"
                                  onClick={() => handleTabChange(tabId)}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 hover:bg-primary/10 hover:border-primary/40 px-2.5 py-1 text-[11px] font-bold text-foreground transition-colors cursor-pointer"
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      st.status === "configured"
                                        ? "bg-emerald-500"
                                        : st.status === "needs_setup"
                                          ? "bg-amber-500"
                                          : "bg-primary/50"
                                    }`}
                                  />
                                  {sec.shortTitleAr}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="pt-3 border-t border-border/60 flex items-center justify-between">
                          <span className="text-[11px] text-muted-foreground font-semibold">
                            {summary.totalTabs} وحدات إعداد مترابطة
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleSelectHub(hub.id)}
                            className="rounded-full text-xs font-bold h-8 px-4 gap-1.5 hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer"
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

            {/* ===================== DETAIL SETTINGS PANELS (ALL 18 MOUNTED CLEANLY) ===================== */}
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
