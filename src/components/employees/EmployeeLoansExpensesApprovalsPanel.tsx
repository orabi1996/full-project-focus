import React, { useMemo } from "react";
import {
  Wallet,
  Receipt,
  GitBranch,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Building2,
} from "lucide-react";
import { Badge } from "../ui/badge";
import type {
  ApprovalChain,
  Employee,
  ExpenseCategory,
  LoanRecord,
  WorkLocation,
} from "../../types";
import type { BasicDataSetupState } from "../../lib/domains/setup/basic-data-setup-store";
import {
  computeEmployeeLoanRegulationSummary,
  getBranchLabelForLocation,
  getExpenseCategoriesSummary,
  resolveEmployeeApprovalPaths,
} from "../../lib/domains/employees/employee-regulations-binding";

interface EmployeeLoansExpensesApprovalsPanelProps {
  employee: Employee;
  employees: Employee[];
  loans: LoanRecord[];
  expenseCategories: ExpenseCategory[];
  approvalChains: ApprovalChain[];
  workLocations: WorkLocation[];
  setupState: BasicDataSetupState;
}

export const EmployeeLoansExpensesApprovalsPanel: React.FC<
  EmployeeLoansExpensesApprovalsPanelProps
> = ({
  employee,
  employees,
  loans,
  expenseCategories,
  approvalChains,
  workLocations,
  setupState,
}) => {
  const loanSummary = useMemo(
    () =>
      computeEmployeeLoanRegulationSummary({
        employee,
        setupState,
        loans,
        employees,
      }),
    [employee, setupState, loans, employees],
  );

  const expenseLimits = useMemo(
    () => getExpenseCategoriesSummary(expenseCategories),
    [expenseCategories],
  );

  const approvalPaths = useMemo(
    () =>
      resolveEmployeeApprovalPaths({
        employee,
        approvalChains,
        loanApprovalStages: loanSummary.loanApprovalStages,
      }),
    [employee, approvalChains, loanSummary.loanApprovalStages],
  );

  const branchLabel = useMemo(
    () => getBranchLabelForLocation(employee, workLocations),
    [employee, workLocations],
  );

  return (
    <div className="space-y-4">
      {/* 1. Loan Eligibility & Branch Budget Card (Linked to «تهيئة السلف») */}
      <div
        data-testid="employee-loans-regulation-card"
        className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-teal-600" />
            <div>
              <h3 className="font-black text-sm text-foreground">
                أهلية السلف ومخصص الفرع (مرتبطة بـ «تهيئة السلف» وم93)
              </h3>
              <span className="text-[11px] text-muted-foreground font-semibold">
                تقييم حيّ للحد الأقصى للسلف المسموح للموظف وفق راتبه ومدة خدمته ومخصص فرعه
              </span>
            </div>
          </div>
          <Badge variant="outline" className="text-[11px] font-bold border-teal-300 text-teal-700 bg-teal-500/10">
            سلف نشطة: {loanSummary.activeLoansCount} • الرصيد المتبقي:{" "}
            {loanSummary.activeLoansRemainingBalance.toLocaleString()} ر.س
          </Badge>
        </div>

        {/* Branch Loan Budget Strip */}
        {loanSummary.branchBudgetSummary && (
          <div className="rounded-2xl border border-teal-300/60 bg-teal-500/5 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-teal-600 shrink-0" />
              <div>
                <span className="font-black text-foreground block">
                  مخصص السلف السنوي لفرع: {branchLabel} ({loanSummary.branchBudgetSummary.budget.fiscalYear})
                </span>
                <span className="text-[11px] text-muted-foreground font-semibold">
                  المعتمد: {loanSummary.branchBudgetSummary.budget.allocatedBudget.toLocaleString()} ر.س •
                  المصروف: {loanSummary.branchBudgetSummary.usedAmount.toLocaleString()} ر.س • المتبقي:{" "}
                  <strong className="text-teal-700">
                    {loanSummary.branchBudgetSummary.remainingAmount.toLocaleString()} ر.س
                  </strong>
                </span>
              </div>
            </div>
            <Badge
              variant="outline"
              className={`font-mono font-bold text-[10px] ${
                loanSummary.branchBudgetSummary.isOverBudget
                  ? "border-rose-400 text-rose-700 bg-rose-500/10"
                  : "border-emerald-400 text-emerald-700 bg-emerald-500/10"
              }`}
            >
              الاستهلاك: {loanSummary.branchBudgetSummary.utilizationPercent}%
            </Badge>
          </div>
        )}

        {/* Per-Policy Eligibility Grid */}
        {loanSummary.policyItems.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {loanSummary.policyItems.map((item) => (
              <div
                key={item.policy.id}
                className={`rounded-2xl border p-3.5 space-y-2 ${
                  item.isEligible
                    ? "border-emerald-300/60 bg-emerald-500/5"
                    : "border-border/70 bg-muted/20"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-black text-foreground text-xs">{item.policy.nameAr}</span>
                  <Badge
                    variant="outline"
                    className={`text-[10px] font-bold shrink-0 ${
                      item.isEligible
                        ? "border-emerald-400 text-emerald-700 bg-card"
                        : "border-rose-300 text-rose-700 bg-rose-500/10"
                    }`}
                  >
                    {item.isEligible ? (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" /> مؤهل
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <AlertCircle className="h-3 w-3" /> غير مؤهل
                      </span>
                    )}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-xl bg-card border border-border/50 p-2">
                    <span className="text-muted-foreground block text-[10px]">السقف المتاح</span>
                    <span className="font-mono font-black text-primary">
                      {item.maxAllowedAmount.toLocaleString()} ر.س
                    </span>
                  </div>
                  <div className="rounded-xl bg-card border border-border/50 p-2">
                    <span className="text-muted-foreground block text-[10px]">أقصى أقساط</span>
                    <span className="font-mono font-black text-foreground">
                      {item.maxInstallments} شهراً
                    </span>
                  </div>
                </div>

                {item.blockers.length > 0 && (
                  <p className="text-[10px] text-rose-700 font-semibold leading-snug">
                    • {item.blockers[0]}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-center text-muted-foreground py-3">
            لا توجد سياسات سلف نشطة في «تهيئة السلف» حالياً
          </p>
        )}
      </div>

      {/* 2. Expenses Limits + Approval Chains Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        {/* Expenses & Per-Diem Regulation Card */}
        <div
          data-testid="employee-expenses-regulation-card"
          className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-amber-600" />
              <h3 className="font-black text-sm text-foreground">
                سقوف المصروفات والانتداب (لائحة المصروفات)
              </h3>
            </div>
            <Badge variant="secondary" className="text-[10px] font-bold">
              {expenseLimits.length} فئات معتمدة
            </Badge>
          </div>

          {expenseLimits.length > 0 ? (
            <div className="space-y-2">
              {expenseLimits.map((cat) => (
                <div
                  key={cat.id}
                  className="rounded-2xl border border-border/60 bg-muted/20 p-3 flex items-center justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <span className="font-bold text-foreground block">{cat.nameAr}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {cat.requiresReceipt ? "يتطلب إرفاق فاتورة ضريبية ✓" : "بدون اشتراط فاتورة"}
                    </span>
                  </div>
                  <div className="text-left font-mono text-[11px]">
                    <span className="text-amber-700 font-bold block">
                      تحذير: {cat.maxLimitWarning.toLocaleString()} ر.س
                    </span>
                    <span className="text-rose-700 font-black block">
                      حد أقصى: {cat.maxLimitBlock.toLocaleString()} ر.س
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center text-muted-foreground py-6">
              لم يتم تفعيل فئات مصروفات في «لائحة المصروفات والانتداب» بعد
            </p>
          )}
        </div>

        {/* Approval Chains Card */}
        <div
          data-testid="employee-approval-chains-card"
          className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
            <div className="flex items-center gap-2">
              <GitBranch className="h-5 w-5 text-purple-600" />
              <h3 className="font-black text-sm text-foreground">
                سلاسل الموافقات ومسار الاعتمادات للموظف
              </h3>
            </div>
            <Badge variant="outline" className="text-[10px] font-bold border-purple-300 text-purple-700">
              <ShieldCheck className="h-3 w-3 ml-1 inline" />
              مرتبط حياً
            </Badge>
          </div>

          <div className="space-y-3">
            {approvalPaths.map((path) => (
              <div
                key={path.requestType}
                className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-foreground">{path.requestTypeLabelAr}</span>
                  <span className="text-[10px] text-muted-foreground font-semibold">
                    {path.chainNameAr}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {path.steps.map((step, idx) => (
                    <React.Fragment key={step.order}>
                      <span className="inline-flex items-center gap-1 rounded-full bg-card border border-purple-300/60 px-2.5 py-1 text-[11px] font-bold text-foreground">
                        <span className="h-4 w-4 rounded-full bg-purple-600 text-white text-[9px] flex items-center justify-center font-mono">
                          {step.order}
                        </span>
                        {step.roleLabelAr}
                      </span>
                      {idx < path.steps.length - 1 && (
                        <span className="text-muted-foreground font-bold">➔</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
