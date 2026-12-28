import React, { useMemo, useState } from "react";
import {
  Banknote,
  BookOpen,
  CalendarCheck,
  Clock,
  Landmark,
  Layers,
  Receipt,
  Scale,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Wand2,
} from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import { Badge } from "../ui/badge";
import { AssetsDocumentsSetupPanel } from "./AssetsDocumentsSetupPanel";
import { ExpensesPolicySetupPanel } from "./ExpensesPolicySetupPanel";
import { LaborLawAutoSetupPanel } from "./LaborLawAutoSetupPanel";
import { LeavePoliciesSetupPanel } from "./LeavePoliciesSetupPanel";
import { OnboardingProbationSetupPanel } from "./OnboardingProbationSetupPanel";
import { WorkflowChainsSetupPanel } from "./WorkflowChainsSetupPanel";
import {
  BankCommissionsSetupPanel,
  DeductionsRegulationPanel,
  EarningsRegulationPanel,
  WorkGroupsSetupPanel,
} from "./OperationalPoliciesSetupPanels";
import { LoanPoliciesSetupPanel } from "./LoanSetupSuitePanel";
import {
  REGULATIONS_SETUP_SCREENS,
  getRegulationScreenMeta,
  useBasicDataSetup,
  type RegulationScreenId,
} from "../../lib/domains/setup/basic-data-setup-store";

const REGULATION_ICONS: Record<RegulationScreenId, React.ComponentType<{ className?: string }>> = {
  labor_law_auto_setup: Wand2,
  earnings_regulation: TrendingUp,
  deductions_regulation: TrendingDown,
  bank_commissions_setup: Landmark,
  leaves_setup: CalendarCheck,
  work_groups_setup: Clock,
  loans_setup: Banknote,
  expenses_setup: Receipt,
  assets_docs_setup: BookOpen,
  onboarding_probation_setup: UserCheck,
  approval_chains_setup: Layers,
};

interface RegulationsSetupCenterProps {
  activeScreen: RegulationScreenId;
  onSelectScreen: (screen: RegulationScreenId) => void;
}

export const RegulationsSetupCenter: React.FC<RegulationsSetupCenterProps> = ({
  activeScreen,
  onSelectScreen,
}) => {
  const { company, shifts, leaveTypes, currentRole } = useApp();
  const canManage = canManageModule(currentRole, "regulations_setup");
  const [navLayout, setNavLayout] = useState<"header" | "sidebar">("header");

  const { state, updateState } = useBasicDataSetup(
    company?.id || "default",
    company?.legalNameAr,
    company?.crNumber,
  );

  const activeMeta = getRegulationScreenMeta(activeScreen);

  const badges: Record<RegulationScreenId, string> = useMemo(
    () => ({
      labor_law_auto_setup: "تلقائي",
      earnings_regulation: `${state.earningsRegulations.length}`,
      deductions_regulation: `${state.deductionsRegulations.length}`,
      bank_commissions_setup: `${state.bankCommissions.length}`,
      leaves_setup: `${leaveTypes.length}`,
      work_groups_setup: `${shifts.length}`,
      loans_setup: `${state.loanPolicies.length}`,
      expenses_setup: "النفقات",
      assets_docs_setup: "العهد",
      onboarding_probation_setup: "التجربة",
      approval_chains_setup: "سلاسل",
    }),
    [
      state.earningsRegulations.length,
      state.deductionsRegulations.length,
      state.bankCommissions.length,
      leaveTypes.length,
      shifts.length,
      state.loanPolicies.length,
    ],
  );

  return (
    <div
      data-testid="regulations-setup-center"
      className="max-w-7xl mx-auto space-y-5 pb-12"
      dir="rtl"
    >
      {/* Dedicated Standalone Header — تهيئة اللوائح */}
      <header className="rounded-3xl border border-border/80 bg-card px-6 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-11 w-11 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
            <Scale className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-foreground tracking-tight">
                تهيئة اللوائح
              </h1>
              <Badge
                variant="outline"
                className="rounded-full text-[11px] font-bold bg-primary/10 text-primary border-primary/20"
              >
                11 لائحة تشغيلية
              </Badge>
              {company?.legalNameAr && (
                <Badge
                  variant="outline"
                  className="rounded-full text-[11px] font-bold bg-muted/40 text-muted-foreground"
                >
                  {company.legalNameAr}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">
              {activeMeta.titleAr} — {activeMeta.subtitleAr}
            </p>
          </div>
        </div>

        <div
          data-testid="regulations-layout-toggle"
          className="inline-flex items-center rounded-full border border-border/80 bg-muted/40 p-1 gap-1 self-start sm:self-center shrink-0"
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
      </header>

      {/* Navigation + Isolated Active Canvas */}
      <div
        className={
          navLayout === "sidebar"
            ? "grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-5 items-start"
            : "space-y-5"
        }
      >
        <nav
          data-testid="regulations-setup-nav"
          aria-label="قائمة تهيئة اللوائح"
          className={
            navLayout === "sidebar"
              ? "rounded-3xl border border-border/80 bg-card p-3.5 shadow-2xs lg:sticky lg:top-4 space-y-1.5"
              : "rounded-3xl border border-border/80 bg-card p-3 shadow-2xs flex flex-wrap items-center gap-2"
          }
        >
          {REGULATIONS_SETUP_SCREENS.map((screen) => {
            const Icon = REGULATION_ICONS[screen.id];
            const isActive = activeScreen === screen.id;
            return (
              <button
                key={screen.id}
                type="button"
                data-testid={`regulations-nav-${screen.id}`}
                onClick={() => onSelectScreen(screen.id)}
                className={`flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-bold transition-all cursor-pointer ${
                  navLayout === "sidebar" ? "w-full text-start" : ""
                } ${
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-muted/25 text-foreground/85 hover:bg-muted/70 hover:text-foreground"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{screen.titleAr}</span>
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full shrink-0 ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-background text-muted-foreground border border-border/60"
                  }`}
                >
                  {badges[screen.id]}
                </span>
              </button>
            );
          })}
        </nav>

        <main className="rounded-3xl border border-border/80 bg-card p-5 sm:p-6 shadow-2xs min-w-0">
          {activeScreen === "labor_law_auto_setup" && (
            <LaborLawAutoSetupPanel
              state={state}
              updateState={updateState}
              canManage={canManage}
              onJumpToRegulation={(screenId) =>
                onSelectScreen(screenId as RegulationScreenId)
              }
            />
          )}

          {activeScreen === "earnings_regulation" && (
            <EarningsRegulationPanel
              state={state}
              updateState={updateState}
              canManage={canManage}
            />
          )}

          {activeScreen === "deductions_regulation" && (
            <DeductionsRegulationPanel
              state={state}
              updateState={updateState}
              canManage={canManage}
            />
          )}

          {activeScreen === "bank_commissions_setup" && (
            <BankCommissionsSetupPanel
              state={state}
              updateState={updateState}
              canManage={canManage}
            />
          )}

          {activeScreen === "leaves_setup" && <LeavePoliciesSetupPanel />}

          {activeScreen === "work_groups_setup" && <WorkGroupsSetupPanel />}

          {activeScreen === "loans_setup" && (
            <LoanPoliciesSetupPanel
              state={state}
              updateState={updateState}
              canManage={canManage}
            />
          )}

          {activeScreen === "expenses_setup" && <ExpensesPolicySetupPanel />}

          {activeScreen === "assets_docs_setup" && <AssetsDocumentsSetupPanel />}

          {activeScreen === "onboarding_probation_setup" && <OnboardingProbationSetupPanel />}

          {activeScreen === "approval_chains_setup" && <WorkflowChainsSetupPanel />}
        </main>
      </div>
    </div>
  );
};
