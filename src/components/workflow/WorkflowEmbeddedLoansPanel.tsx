import React, { useMemo, useState } from "react";
import { CheckCircle2, Landmark, Plus, Send, ShieldCheck, Wallet } from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import {
  useLoans,
  useLoanMutations,
  LOAN_STATUS_LABELS,
  LOAN_TYPE_LABELS,
} from "../../lib/domains/loans";
import {
  useBasicDataSetup,
  evaluateEmployeeLoanAgainstPolicy,
  LOAN_CATEGORY_LABELS_AR,
} from "../../lib/domains/setup/basic-data-setup-store";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { toast } from "sonner";

export const WorkflowEmbeddedLoansPanel: React.FC = () => {
  const { company, currentUser, loans: contextLoans, t, isSaving } = useApp();
  const { state: setupState } = useBasicDataSetup(
    company?.id || "default",
    company?.legalNameAr,
    company?.crNumber,
  );
  const { data: liveLoansRes, isLoading, refetch } = useLoans({ page: 1, pageSize: 50 });
  const { submitLoan, isSubmitting } = useLoanMutations();

  const myLoans = useMemo(() => {
    const source = liveLoansRes?.data?.length ? liveLoansRes.data : contextLoans;
    if (!currentUser?.id) return [];
    return source.filter((l) => l.employeeId === currentUser.id);
  }, [liveLoansRes?.data, contextLoans, currentUser?.id]);

  const activePolicies = useMemo(
    () => (setupState.loanPolicies ?? []).filter((p) => p.isActive !== false),
    [setupState.loanPolicies],
  );

  const [selectedPolicyId, setSelectedPolicyId] = useState<string>("");
  const [amount, setAmount] = useState<number | "">("");
  const [installments, setInstallments] = useState<number>(6);
  const [reason, setReason] = useState<string>("");

  const activePolicy = useMemo(() => {
    if (activePolicies.length === 0) return null;
    return activePolicies.find((p) => p.id === selectedPolicyId) ?? activePolicies[0];
  }, [activePolicies, selectedPolicyId]);

  const myActiveLoansCount = useMemo(
    () =>
      myLoans.filter((l) =>
        ["active", "approved", "disbursement_pending", "pending_approval", "submitted"].includes(
          String(l.status),
        ),
      ).length,
    [myLoans],
  );

  const policyEvaluation = useMemo(() => {
    if (!activePolicy || !currentUser) return null;
    return evaluateEmployeeLoanAgainstPolicy({
      policy: activePolicy,
      employeeBasicSalary: Number(currentUser.basicSalary || 0),
      employeeGrossSalary: Number(currentUser.totalSalary || currentUser.basicSalary || 0),
      hireDate: currentUser.hireDate,
      activeLoansCount: myActiveLoansCount,
      requestedAmount: Number(amount) || 0,
      requestedInstallments: installments,
      employeeId: currentUser.id,
    });
  }, [activePolicy, currentUser, myActiveLoansCount, amount, installments]);

  const monthlyInstallmentPreview = useMemo(() => {
    if (policyEvaluation && Number(amount) > 0) return policyEvaluation.monthlyInstallment;
    if (!amount || Number(amount) <= 0 || installments <= 0) return 0;
    return Math.round((Number(amount) / installments) * 100) / 100;
  }, [policyEvaluation, amount, installments]);

  const totalRemaining = useMemo(
    () =>
      myLoans
        .filter((l) => ["active", "approved", "disbursement_pending"].includes(String(l.status)))
        .reduce(
          (sum, l) => sum + Number((l as any).remainingBalance ?? (l as any).outstandingAmount ?? 0),
          0,
        ),
    [myLoans],
  );

  const handleSubmitLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isSaving) return;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("يرجى إدخال مبلغ سلفة صالح أكبر من صفر");
      return;
    }
    if (!reason.trim()) {
      toast.error("يرجى كتابة سبب طلب السلفة");
      return;
    }

    try {
      await submitLoan({
        loanType: policyEvaluation?.backendLoanType || "personal_advance",
        amount: numericAmount,
        installments,
        reason: reason.trim(),
        employeeId: currentUser?.id,
      });
      setAmount("");
      setInstallments(6);
      setReason("");
      await refetch();
    } catch {
      // Error feedback handled via mutation toast
    }
  };

  return (
    <div className="space-y-5" data-testid="workflow-embedded-loans-panel">
      {/* 1. Personal Loan Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground">إجمالي سلف حسابي</span>
          <p className="text-2xl font-black text-foreground mt-1 tabular-nums">{myLoans.length}</p>
          <span className="text-[10px] text-muted-foreground">
            كافة الطلبات والسلف السابقة والنشطة
          </span>
        </div>
        <div className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground">الرصيد المتبقي للسداد</span>
          <p className="text-2xl font-black text-indigo-600 mt-1 tabular-nums">
            {totalRemaining.toLocaleString("en-US")}{" "}
            <span className="text-xs font-semibold text-muted-foreground">{t.currency}</span>
          </p>
          <span className="text-[10px] text-muted-foreground">
            يُستقطع آلياً من مسير الرواتب الشهري
          </span>
        </div>
        <div className="rounded-2xl border border-border/70 bg-card p-4 shadow-xs">
          <span className="text-[11px] font-bold text-muted-foreground">سقف الأهلية المعتمد</span>
          <p className="text-lg font-black text-foreground mt-1 tabular-nums">
            {policyEvaluation?.maxAllowedAmount
              ? `${policyEvaluation.maxAllowedAmount.toLocaleString("en-US")} ${t.currency}`
              : activePolicy?.nameAr || "وفق لائحة السلف"}
          </p>
          <span className="text-[10px] text-emerald-600 font-bold">
            حتى {activePolicy?.maxInstallments ?? 12} قسطاً شهرياً
          </span>
        </div>
      </div>

      {/* 2. Loan Submission Form + My Loans Table */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        <form
          onSubmit={handleSubmitLoan}
          className="xl:col-span-2 rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4"
        >
          <div className="border-b border-border/60 pb-3">
            <h3 className="text-sm font-black text-foreground flex items-center gap-2">
              <Plus className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              تقديم طلب سلفة مالية جديدة
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              مرتبط تلقائياً بضوابط لائحة السلف وسلسلة الاعتماد المالي
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <label htmlFor="wf-loan-policy" className="block font-bold">
                نوع السلفة (وفق لائحة المنشأة) *
              </label>
              <select
                id="wf-loan-policy"
                value={activePolicy?.id || ""}
                onChange={(e) => setSelectedPolicyId(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {activePolicies.length > 0 ? (
                  activePolicies.map((pol) => (
                    <option key={pol.id} value={pol.id}>
                      {pol.nameAr} — {LOAN_CATEGORY_LABELS_AR[pol.loanCategory] || pol.loanCategory}{" "}
                      (حتى {pol.maxInstallments} قسطاً)
                    </option>
                  ))
                ) : (
                  Object.entries(LOAN_TYPE_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="wf-loan-amount" className="block font-bold">
                  المبلغ المطلوب ({t.currency}) *
                </label>
                <input
                  id="wf-loan-amount"
                  type="number"
                  min={500}
                  max={policyEvaluation?.maxAllowedAmount || 100000}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value ? Number(e.target.value) : "")}
                  placeholder="مثال: 5000"
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="wf-loan-installments" className="block font-bold">
                  عدد الأقساط الشهرية *
                </label>
                <input
                  id="wf-loan-installments"
                  type="number"
                  min={1}
                  max={activePolicy?.maxInstallments ?? 24}
                  value={installments}
                  onChange={(e) =>
                    setInstallments(
                      Math.max(
                        1,
                        Math.min(activePolicy?.maxInstallments ?? 24, Number(e.target.value) || 1),
                      ),
                    )
                  }
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            {monthlyInstallmentPreview > 0 && (
              <div className="rounded-xl bg-indigo-500/8 border border-indigo-500/20 px-3 py-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-muted-foreground">القسط الشهري التقديري</span>
                <span className="font-black text-indigo-700 dark:text-indigo-300 font-mono">
                  {monthlyInstallmentPreview.toLocaleString("en-US")} {t.currency} / شهر
                </span>
              </div>
            )}

            {policyEvaluation && Number(amount) > 0 && (
              <div
                className={`rounded-xl border px-3 py-2 text-[11px] space-y-1 ${
                  policyEvaluation.isEligible
                    ? "border-emerald-500/25 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {policyEvaluation.isEligible
                    ? `الطلب مطابق للائحة السلف (${policyEvaluation.salaryDeductionPercent}% من الراتب)`
                    : "ملاحظات الأهلية وفق لائحة السلف:"}
                </div>
                {policyEvaluation.blockers.length > 0 && (
                  <ul className="list-disc ps-4 space-y-0.5">
                    {policyEvaluation.blockers.map((v, i) => (
                      <li key={i}>{v}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="wf-loan-reason" className="block font-bold">
                مبرر طلب السلفة *
              </label>
              <textarea
                id="wf-loan-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="اذكر الغرض من السلفة المالية..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <Button
              type="submit"
              disabled={isSubmitting || isSaving || !amount || Number(amount) <= 0 || !reason.trim()}
              className="w-full rounded-full h-10 text-xs font-bold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {isSubmitting ? "جاري إرسال طلب السلفة..." : "إرسال طلب السلفة للاعتماد"}
            </Button>
          </div>
        </form>

        {/* 3. My Loans & Installments List */}
        <div className="xl:col-span-3 rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <div>
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <Landmark className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                سجل سلفي وأقساطي الشخصية ({myLoans.length})
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                متابعة حالة الاعتماد والصرف والأقساط المستقطعة من الراتب
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border/60">
            <table className="w-full text-xs">
              <thead className="border-b border-border/60 bg-muted/40 font-bold text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3 text-start">النوع</th>
                  <th className="py-2.5 px-3 text-center">المبلغ</th>
                  <th className="py-2.5 px-3 text-center">الأقساط</th>
                  <th className="py-2.5 px-3 text-center">المتبقي</th>
                  <th className="py-2.5 px-3 text-center">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-muted-foreground">
                      جاري تحميل سجل السلف...
                    </td>
                  </tr>
                ) : myLoans.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-muted-foreground">
                      <Wallet className="mx-auto h-7 w-7 text-indigo-500/50 mb-1.5" />
                      لا توجد سلف مسجلة على حسابك حالياً
                    </td>
                  </tr>
                ) : (
                  myLoans.map((loan) => {
                    const statusInfo = LOAN_STATUS_LABELS[String(loan.status)] ?? {
                      label: String(loan.status),
                      color: "bg-muted text-muted-foreground",
                    };
                    const principal = Number((loan as any).principalAmount ?? (loan as any).amount ?? 0);
                    const remaining = Number(
                      (loan as any).remainingBalance ?? (loan as any).outstandingAmount ?? principal,
                    );
                    const paidInst = Number((loan as any).paidInstallments ?? 0);
                    const totalInst = Number((loan as any).totalInstallments ?? 1);
                    return (
                      <tr key={loan.id} className="hover:bg-muted/20">
                        <td className="py-2.5 px-3 font-bold text-foreground">
                          {LOAN_TYPE_LABELS[String((loan as any).loanType || "general")] ||
                            String((loan as any).loanType || "سلفة مالية")}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums">
                          {principal.toLocaleString("en-US")} {t.currency}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono">
                          {paidInst} / {totalInst}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-indigo-600 tabular-nums">
                          {remaining.toLocaleString("en-US")} {t.currency}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <Badge className={`rounded-full text-[10px] font-bold ${statusInfo.color}`}>
                            {statusInfo.label}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {myLoans.length > 0 && (
            <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              يتم استقطاع الأقساط تلقائياً ضمن مسير الرواتب الشهري دون أي إدخال يدوي.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
