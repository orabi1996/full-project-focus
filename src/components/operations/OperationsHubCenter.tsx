import React, { lazy, Suspense, useMemo, useState } from "react";
import {
  ArrowLeft,
  Banknote,
  CalendarCheck2,
  ClipboardCheck,
  Gavel,
  Layers,
  Lock,
  Megaphone,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import {
  canAccessOperationScreen,
  getAccessibleOperationScreens,
  getOperationScreenMeta,
  type OperationHubDomain,
  type OperationHubScreenId,
} from "../../lib/domains/operations/operations-hub-config";
import { useCompanyDocs } from "../../lib/data/documents-repository";
import { useErKpis } from "../../lib/data/employee-relations-repository";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

const LeavesView = lazy(() =>
  import("../leaves/LeavesView").then((m) => ({ default: m.LeavesView })),
);
const WorkflowView = lazy(() =>
  import("../workflow/WorkflowView").then((m) => ({ default: m.WorkflowView })),
);
const PayrollView = lazy(() =>
  import("../payroll/PayrollView").then((m) => ({ default: m.PayrollView })),
);
const EmployeeRelationsView = lazy(() =>
  import("../employee-relations/EmployeeRelationsView").then((m) => ({
    default: m.EmployeeRelationsView,
  })),
);
const SurveysAndCircularsPanel = lazy(() =>
  import("./SurveysAndCircularsPanel").then((m) => ({
    default: m.SurveysAndCircularsPanel,
  })),
);

const OPERATION_ICONS: Record<
  OperationHubScreenId,
  React.ComponentType<{ className?: string }>
> = {
  leaves: CalendarCheck2,
  permissions: ClipboardCheck,
  loans: Banknote,
  investigations: Gavel,
  surveys_circulars: Megaphone,
  payroll: Wallet,
};

interface OperationsHubCenterProps {
  activeScreen: OperationHubScreenId;
  deniedRequested?: OperationHubScreenId | null;
  onSelectScreen: (screen: OperationHubScreenId) => void;
}

export const OperationsHubCenter: React.FC<OperationsHubCenterProps> = ({
  activeScreen,
  deniedRequested = null,
  onSelectScreen,
}) => {
  const { company, currentRole, employees, requests, loans, payrollRuns } = useApp();
  const [navLayout, setNavLayout] = useState<"header" | "sidebar">("header");
  const [domainFilter, setDomainFilter] = useState<"all" | OperationHubDomain>("all");

  const accessibleScreens = useMemo(
    () => getAccessibleOperationScreens(currentRole),
    [currentRole],
  );

  const adminScreensCount = useMemo(
    () => accessibleScreens.filter((s) => s.domain === "admin").length,
    [accessibleScreens],
  );
  const financeScreensCount = useMemo(
    () => accessibleScreens.filter((s) => s.domain === "finance").length,
    [accessibleScreens],
  );

  const displayedNavScreens = useMemo(() => {
    if (domainFilter === "all") return accessibleScreens;
    const subset = accessibleScreens.filter((s) => s.domain === domainFilter);
    return subset.length > 0 ? subset : accessibleScreens;
  }, [accessibleScreens, domainFilter]);

  // Zero-trust defense: never render or query a screen the role is not permitted to access
  const safeActiveScreen: OperationHubScreenId | null = useMemo(() => {
    if (canAccessOperationScreen(currentRole, activeScreen)) {
      return activeScreen;
    }
    return accessibleScreens[0]?.id ?? null;
  }, [currentRole, activeScreen, accessibleScreens]);

  const canSeeLoans = canAccessOperationScreen(currentRole, "loans");
  const canSeeInvestigations = canAccessOperationScreen(currentRole, "investigations");
  const canSeeCirculars = canAccessOperationScreen(currentRole, "surveys_circulars");
  const canSeePayroll = canAccessOperationScreen(currentRole, "payroll");

  // Only fire ER / company docs queries when the role is strictly authorized for them
  const { data: erKpis } = useErKpis(canSeeInvestigations ? company?.id || "" : "");
  const { data: companyDocs = [] } = useCompanyDocs(canSeeCirculars ? company?.id : undefined);

  const activeEmployeeIds = useMemo(
    () => new Set(employees.map((e) => e.id)),
    [employees],
  );

  const pendingLeavesCount = useMemo(
    () =>
      requests.filter(
        (r) =>
          r.status === "pending_approval" &&
          String(r.type) === "leave" &&
          Boolean(r.employeeId && activeEmployeeIds.has(r.employeeId)),
      ).length,
    [requests, activeEmployeeIds],
  );

  const pendingPermissionsCount = useMemo(
    () =>
      requests.filter(
        (r) =>
          r.status === "pending_approval" &&
          String(r.type) !== "leave" &&
          String(r.type) !== "attendance_fix" &&
          Boolean((r.employeeId || r.requesterId) && activeEmployeeIds.has(r.employeeId || r.requesterId || "")),
      ).length,
    [requests, activeEmployeeIds],
  );

  const activeLoansCount = useMemo(
    () => (canSeeLoans ? loans.filter((l) => l.status === "active").length : 0),
    [loans, canSeeLoans],
  );

  const openInvestigationsCount = useMemo(
    () => (canSeeInvestigations ? Number(erKpis?.openCases || 0) : 0),
    [erKpis, canSeeInvestigations],
  );

  const activeCircularsCount = useMemo(
    () =>
      canSeeCirculars
        ? companyDocs.filter((d) => d.category === "announcement" && d.docState === "published")
            .length
        : 0,
    [companyDocs, canSeeCirculars],
  );

  const activePayrollRunsCount = useMemo(
    () => (canSeePayroll ? payrollRuns.length : 0),
    [payrollRuns, canSeePayroll],
  );

  const badges: Record<OperationHubScreenId, string> = useMemo(
    () => ({
      leaves: pendingLeavesCount > 0 ? `${pendingLeavesCount} معلق` : "الإجازات",
      permissions: pendingPermissionsCount > 0 ? `${pendingPermissionsCount} معلق` : "البصمة",
      loans: `${activeLoansCount} نشط`,
      investigations: `${openInvestigationsCount} مفتوح`,
      surveys_circulars: `${activeCircularsCount} تعميم`,
      payroll: activePayrollRunsCount > 0 ? `${activePayrollRunsCount} مسير` : "WPS",
    }),
    [
      pendingLeavesCount,
      pendingPermissionsCount,
      activeLoansCount,
      openInvestigationsCount,
      activeCircularsCount,
      activePayrollRunsCount,
    ],
  );

  if (!safeActiveScreen) {
    return (
      <div
        data-testid="operations-hub-denied"
        className="flex flex-col items-center justify-center min-h-[55vh] p-6 text-center"
        dir="rtl"
      >
        <div className="h-16 w-16 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mb-4">
          <ShieldAlert className="h-8 w-8" />
        </div>
        <h2 className="text-lg font-black text-foreground mb-1">
          غير مصرح لك بالوصول إلى المعاملات والإجراءات
        </h2>
        <p className="text-xs text-muted-foreground max-w-md">
          لا يملك دورك الحالي صلاحية على أي إجراء داخل هذه الشاشة.
        </p>
      </div>
    );
  }

  const activeMeta = getOperationScreenMeta(safeActiveScreen);
  const deniedMeta = deniedRequested ? getOperationScreenMeta(deniedRequested) : null;
  const isReadOnlyAuditor = currentRole === "auditor";

  return (
    <div
      data-testid="operations-hub-center"
      className="max-w-7xl mx-auto space-y-5 pb-12"
      dir="rtl"
    >
      {/* Unified Operations Hub Header */}
      <header className="rounded-3xl border border-border/80 bg-card px-6 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-11 w-11 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
            <Layers className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-foreground tracking-tight">
                المعاملات والإجراءات
              </h1>
              <Badge
                variant="outline"
                className={`rounded-full text-[11px] font-bold ${
                  activeMeta.domain === "finance"
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                    : "bg-primary/10 text-primary border-primary/20"
                }`}
              >
                {activeMeta.domain === "finance" ? "الشؤون المالية" : "الشؤون الإدارية"}
              </Badge>
              <Badge
                variant="outline"
                className="rounded-full text-[11px] font-bold bg-muted/40 text-muted-foreground"
              >
                {accessibleScreens.length} إجراءات مترابطة
              </Badge>
              {company?.legalNameAr && (
                <Badge
                  variant="outline"
                  className="rounded-full text-[11px] font-bold bg-muted/40 text-muted-foreground"
                >
                  {company.legalNameAr}
                </Badge>
              )}
              {isReadOnlyAuditor && (
                <Badge
                  variant="outline"
                  className="rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25 gap-1"
                >
                  <Lock className="h-3 w-3" />
                  وضع تدقيق للقراءة فقط
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">
              {activeMeta.titleAr} — {activeMeta.subtitleAr}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
          {adminScreensCount > 0 && financeScreensCount > 0 && (
            <div
              data-testid="operations-domain-filter"
              className="inline-flex items-center rounded-full border border-border/80 bg-muted/40 p-1 gap-1"
            >
              {(
                [
                  { id: "all", label: "الكل" },
                  { id: "admin", label: `إداري (${adminScreensCount})` },
                  { id: "finance", label: `مالي (${financeScreensCount})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDomainFilter(opt.id);
                    if (opt.id !== "all") {
                      const firstInDomain = accessibleScreens.find((s) => s.domain === opt.id);
                      if (firstInDomain && activeMeta.domain !== opt.id) {
                        onSelectScreen(firstInDomain.id);
                      }
                    }
                  }}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                    domainFilter === opt.id
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <div
            data-testid="operations-layout-toggle"
            className="inline-flex items-center rounded-full border border-border/80 bg-muted/40 p-1 gap-1"
          >
            <button
              type="button"
              onClick={() => setNavLayout("header")}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                navLayout === "header"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              شريط علوي
            </button>
            <button
              type="button"
              onClick={() => setNavLayout("sidebar")}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                navLayout === "sidebar"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              قائمة جانبية
            </button>
          </div>
        </div>
      </header>

      {/* Explicit RBAC URL Tampering Protection Banner */}
      {deniedMeta && (
        <div
          data-testid="operations-rbac-denied-banner"
          role="alert"
          className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex items-center gap-3 text-xs text-amber-800 dark:text-amber-200"
        >
          <ShieldAlert className="h-4.5 w-4.5 shrink-0" />
          <span className="font-bold">
            تم حجب الوصول المباشر إلى «{deniedMeta.titleAr}» وفق مصفوفة الصلاحيات (RBAC)، وتم توجيهك تلقائياً إلى الوحدات المصرح لك بها فقط.
          </span>
        </div>
      )}

      {/* Pre-Payroll Operational Readiness & Data-Flow Strip (RBAC-Filtered) */}
      <section
        data-testid="operations-payroll-pipeline"
        aria-label="ترابط العمليات مع مسير الرواتب"
        className="rounded-3xl border border-border/80 bg-gradient-to-l from-primary/5 via-card to-card px-5 py-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-black text-foreground">
              مسار المعاملات اليومية المتكامل ← مسير الرواتب الشهري
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              {activeMeta.payrollImpactAr}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canAccessOperationScreen(currentRole, "leaves") && (
            <button
              type="button"
              onClick={() => onSelectScreen("leaves")}
              className="rounded-full border border-border/70 bg-background px-3 py-1 text-[11px] font-bold text-foreground hover:border-primary/40 transition-colors cursor-pointer"
            >
              إجازات معلقة: <span className="font-mono text-primary">{pendingLeavesCount}</span>
            </button>
          )}
          {canAccessOperationScreen(currentRole, "permissions") && (
            <button
              type="button"
              onClick={() => onSelectScreen("permissions")}
              className="rounded-full border border-border/70 bg-background px-3 py-1 text-[11px] font-bold text-foreground hover:border-primary/40 transition-colors cursor-pointer"
            >
              أذونات وطلبات: <span className="font-mono text-indigo-600">{pendingPermissionsCount}</span>
            </button>
          )}
          {canSeeLoans && (
            <button
              type="button"
              onClick={() => onSelectScreen("loans")}
              className="rounded-full border border-border/70 bg-background px-3 py-1 text-[11px] font-bold text-foreground hover:border-primary/40 transition-colors cursor-pointer"
            >
              سلف نشطة: <span className="font-mono text-emerald-600">{activeLoansCount}</span>
            </button>
          )}
          {canSeeInvestigations && (
            <button
              type="button"
              onClick={() => onSelectScreen("investigations")}
              className="rounded-full border border-border/70 bg-background px-3 py-1 text-[11px] font-bold text-foreground hover:border-primary/40 transition-colors cursor-pointer"
            >
              مساءلات مفتوحة: <span className="font-mono text-rose-600">{openInvestigationsCount}</span>
            </button>
          )}
          {canSeePayroll && safeActiveScreen !== "payroll" && (
            <Button
              size="sm"
              onClick={() => onSelectScreen("payroll")}
              className="rounded-full h-7 px-3 text-[11px] font-bold gap-1 cursor-pointer"
            >
              تجهيز المسير
              <ArrowLeft className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </section>

      {/* Navigation + Isolated Active Operational Canvas */}
      <div
        className={
          navLayout === "sidebar"
            ? "grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-5 items-start"
            : "space-y-5"
        }
      >
        <nav
          data-testid="operations-hub-nav"
          aria-label="قائمة المعاملات والإجراءات"
          className={
            navLayout === "sidebar"
              ? "rounded-3xl border border-border/80 bg-card p-3.5 shadow-2xs lg:sticky lg:top-4 space-y-1.5"
              : "rounded-3xl border border-border/80 bg-card p-3 shadow-2xs flex flex-wrap items-center gap-2"
          }
        >
          {displayedNavScreens.map((screen) => {
            const Icon = OPERATION_ICONS[screen.id];
            const isActive = safeActiveScreen === screen.id;

            return (
              <button
                key={screen.id}
                type="button"
                data-testid={`operations-tab-${screen.id}`}
                onClick={() => onSelectScreen(screen.id)}
                className={`group flex items-center gap-2.5 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                  navLayout === "sidebar" ? "w-full px-3.5 py-2.5 text-start" : "px-3.5 py-2"
                } ${
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-muted/30 text-foreground/80 hover:bg-muted/70 hover:text-foreground"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? "text-primary-foreground" : "text-primary"
                  }`}
                />
                <span className="truncate flex-1">{screen.shortTitleAr}</span>
                <Badge
                  variant="secondary"
                  className={`rounded-full px-2 py-0 text-[10px] font-bold shrink-0 ${
                    isActive
                      ? "bg-white/20 text-white border-0"
                      : "bg-background text-muted-foreground border border-border/60"
                  }`}
                >
                  {badges[screen.id]}
                </Badge>
              </button>
            );
          })}
        </nav>

        {/* Active Module Canvas */}
        <div data-testid="operations-hub-canvas" className="min-w-0">
          <Suspense
            fallback={
              <div className="rounded-3xl border border-border/80 bg-card p-10 text-center text-xs text-muted-foreground">
                جارٍ تحميل وحدة «{activeMeta.titleAr}»…
              </div>
            }
          >
            {safeActiveScreen === "leaves" && <LeavesView />}
            {safeActiveScreen === "permissions" && <WorkflowView />}
            {safeActiveScreen === "loans" && <PayrollView key="operations-loans" section="loans" />}
            {safeActiveScreen === "investigations" && (
              <EmployeeRelationsView companyId={company?.id} />
            )}
            {safeActiveScreen === "surveys_circulars" && <SurveysAndCircularsPanel />}
            {safeActiveScreen === "payroll" && (
              <PayrollView key="operations-payroll" section="payroll" />
            )}
          </Suspense>
        </div>
      </div>
    </div>
  );
};
