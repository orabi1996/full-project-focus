import React, { useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  Building2,
  GitBranch,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import type { Employee, LoanRecord } from "../../types";
import {
  computeBranchLoanBudgetSummary,
  type BranchLoanBudgetRule,
  type LoanApprovalStageRule,
} from "../../lib/domains/setup/basic-data-setup-store";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { useApp } from "../../lib/context/AppContext";
import { canAccessSetup, canManageModule } from "../../lib/auth/permissions";

interface BranchLoanBudgetsStripProps {
  branchLoanBudgets: readonly BranchLoanBudgetRule[];
  loanApprovalStages: readonly LoanApprovalStageRule[];
  loans: readonly LoanRecord[];
  employees: readonly Employee[];
  currency?: string;
}

export const BranchLoanBudgetsStrip: React.FC<BranchLoanBudgetsStripProps> = ({
  branchLoanBudgets,
  loanApprovalStages,
  loans,
  employees,
  currency = "SAR",
}) => {
  const navigate = useNavigate();
  const { currentRole } = useApp();
  const canViewBudgetsStrip = canManageModule(currentRole, "loans") || canAccessSetup(currentRole);
  const canConfigureLoans = canAccessSetup(currentRole);
  const currentYear = new Date().getFullYear();

  const budgetSummaries = useMemo(() => {
    const activeBudgets = (branchLoanBudgets ?? []).filter(
      (b) => b.fiscalYear === currentYear || b.status === "open",
    );
    return computeBranchLoanBudgetSummary(activeBudgets, [...loans], [...employees]);
  }, [branchLoanBudgets, loans, employees, currentYear]);

  const activeStages = useMemo(
    () =>
      [...(loanApprovalStages ?? [])]
        .filter((s) => s.isActive)
        .sort((a, b) => a.order - b.order),
    [loanApprovalStages],
  );

  if (!canViewBudgetsStrip || (budgetSummaries.length === 0 && activeStages.length === 0)) return null;

  const fmt = (n: number) =>
    `${Math.round(n).toLocaleString("en-US")} ${currency}`;

  return (
    <section
      data-testid="loans-branch-budgets-and-pipeline-strip"
      dir="rtl"
      className="rounded-2xl border border-border/80 bg-card p-4 shadow-2xs space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Building2 className="h-4 w-4 text-primary" />
          <h3 className="text-xs font-black text-foreground">
            اعتمادات السلف السنوية للفروع ({currentYear}) ومسار الموافقات المعتمد
          </h3>
          <Badge variant="outline" className="rounded-full text-[10px] font-bold">
            {budgetSummaries.length} اعتمادات مفعّلة
          </Badge>
        </div>

        {canConfigureLoans && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              navigate({
                to: "/regulations-setup" as never,
                search: { screen: "loans_setup" } as never,
              })
            }
            className="rounded-full text-[11px] font-bold h-7 px-3 gap-1 cursor-pointer"
          >
            <SlidersHorizontal className="h-3 w-3 text-primary" />
            إدارة الميزانيات والمراحل
          </Button>
        )}
      </div>

      {/* Open Fiscal Year Branch Loan Budgets */}
      {budgetSummaries.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {budgetSummaries.slice(0, 6).map((item) => {
            const pct = Math.min(100, Math.round(item.utilizationPercent));
            const isDanger = pct >= 90 || item.isOverBudget;
            const isWarn = (pct >= 70 || item.isNearLimit) && !isDanger;

            return (
              <div
                key={item.budget.id}
                className="rounded-xl border border-border/70 bg-muted/20 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground truncate">
                    {item.budget.branchNameAr}
                  </span>
                  <Badge
                    variant="outline"
                    className={`rounded-full text-[10px] font-mono shrink-0 ${
                      isDanger
                        ? "bg-rose-500/10 text-rose-700 border-rose-500/30"
                        : isWarn
                          ? "bg-amber-500/10 text-amber-700 border-amber-500/30"
                          : "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                    }`}
                  >
                    {pct}% مستهلك
                  </Badge>
                </div>

                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isDanger
                        ? "bg-rose-500"
                        : isWarn
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>المعتمد: <strong className="font-mono text-foreground">{fmt(item.budget.allocatedBudget)}</strong></span>
                  <span>المتبقي: <strong className={`font-mono ${isDanger ? "text-rose-600" : "text-emerald-700"}`}>{fmt(item.remainingAmount)}</strong></span>
                </div>

                {item.isOverBudget && (
                  <div className="flex items-center gap-1 text-[10px] font-bold text-rose-600">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    تم استنفاد مخصص هذا الفرع للسنة المالية
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Active Approval Stages with Assigned Users */}
      {activeStages.length > 0 && (
        <div className="rounded-xl border border-primary/15 bg-primary/[0.03] px-3.5 py-2.5 flex flex-wrap items-center gap-2.5 text-[11px]">
          <span className="font-black text-primary flex items-center gap-1 shrink-0">
            <GitBranch className="h-3.5 w-3.5" />
            مراحل الاعتماد النشطة:
          </span>
          {activeStages.map((stg, idx) => (
            <div
              key={stg.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 py-1"
            >
              <span className="h-4.5 w-4.5 rounded-full bg-primary/10 text-primary font-mono text-[10px] font-black flex items-center justify-center">
                {idx + 1}
              </span>
              <span className="font-bold text-foreground">{stg.nameAr}</span>
              {stg.assignedUsers.length > 0 && (
                <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground">
                  <Users className="h-2.5 w-2.5" />
                  {stg.assignedUsers.map((a) => a.nameAr).slice(0, 2).join("، ")}
                  {stg.assignedUsers.length > 2 ? ` +${stg.assignedUsers.length - 2}` : ""}
                </span>
              )}
              {stg.autoPostToGl && (
                <Badge variant="outline" className="text-[9px] px-1.5 py-0 rounded-full bg-emerald-500/10 text-emerald-700 border-emerald-500/30">
                  ترحيل GL
                </Badge>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
