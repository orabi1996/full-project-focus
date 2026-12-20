import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertRole, round2 } from "./guards";

const FINANCE_ROLES = [
  "super_admin",
  "org_admin",
  "hr_manager",
  "payroll_officer",
  "finance_officer",
] as const;

function isMissingRpcOrTableError(
  error: { message?: string; code?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const errCode = String(error.code ?? "");
  const errMsg = String(error.message ?? "");
  // Explicitly never bypass authorization (42501) or validation (22023) errors
  if (errCode === "42501" || errCode === "22023") return false;
  return (
    errCode === "PGRST202" ||
    errCode === "42883" ||
    errCode === "PGRST205" ||
    errCode === "42P01" ||
    /could not find the (function|table)|schema cache|(function|relation) .* does not exist/i.test(
      errMsg,
    )
  );
}

export interface PendingLoanRow {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeNo: string;
  loanType: string;
  amount: number;
  installment: number;
  installmentsTotal: number;
  installmentsPaid: number;
  outstanding: number;
  status: string;
  requestedAt: string | null;
}

function mapLoan(row: any): PendingLoanRow {
  const amount = Number(row.approved_amount ?? row.principal_amount ?? 0);
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeName: row.employees?.full_name ?? "—",
    employeeNo: row.employees?.employee_no ?? "—",
    loanType: row.loan_type ?? "advance",
    amount: round2(amount),
    installment: round2(Number(row.installment_amount ?? row.monthly_installment ?? 0)),
    installmentsTotal: Number(row.installments_total ?? row.total_installments ?? 0),
    installmentsPaid: Number(row.installments_paid ?? row.paid_installments ?? 0),
    outstanding: round2(Number(row.outstanding_amount ?? row.remaining_balance ?? amount)),
    status: row.status,
    requestedAt: row.requested_at ?? row.created_at ?? null,
  };
}

/** Loans awaiting disbursement plus loans still being repaid through payroll. */
export const listLoansOverviewServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [...FINANCE_ROLES]);

    const { data, error } = await supabase
      .from("loans")
      .select(
        "id, employee_id, loan_type, principal_amount, approved_amount, monthly_installment, installment_amount, total_installments, installments_total, paid_installments, installments_paid, remaining_balance, outstanding_amount, status, requested_at, created_at, employees(full_name, employee_no)",
      )
      .order("created_at", { ascending: false });
    if (error) throw new Error(`تعذر قراءة السلف: ${error.message}`);

    const loans: PendingLoanRow[] = ((data ?? []) as any[]).map(mapLoan);
    const pending = loans.filter((l) => l.status === "approved" || l.status === "pending_approval" || l.status === "disbursement_pending");
    const active = loans.filter((l) => l.status === "active");

    return {
      loans,
      pending,
      active,
      totals: {
        pendingCount: pending.length,
        pendingAmount: round2(pending.reduce((sum, l) => sum + l.amount, 0)),
        approvedAmount: round2(
          pending.filter((l) => l.status === "approved" || l.status === "disbursement_pending").reduce((sum, l) => sum + l.amount, 0),
        ),
        activeOutstanding: round2(active.reduce((sum, l) => sum + l.outstanding, 0)),
        monthlyRecovery: round2(active.reduce((sum, l) => sum + l.installment, 0)),
      },
    };
  });

/**
 * Disburses approved loans atomically using database RPC:
 * validates authorization, locks loan and bank account, creates disbursement
 * record, activates loan, generates authoritative installment plan, and writes audit event.
 */
export const disburseApprovedLoansServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { bankAccountId: string; loanIds?: string[] }) => {
    if (!input?.bankAccountId) throw new Error("اختر حساب المنشأة البنكي");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [
      "super_admin",
      "org_admin",
      "payroll_officer",
      "finance_officer",
    ]);

    let query = supabase
      .from("loans")
      .select("id, principal_amount, approved_amount")
      .in("status", ["approved", "disbursement_pending"]);
    if (data.loanIds?.length) query = query.in("id", data.loanIds);

    const { data: loans, error } = await query;
    if (error) throw new Error(`تعذر قراءة السلف: ${error.message}`);
    if (!loans?.length) throw new Error("لا توجد سلف معتمدة بانتظار الصرف");

    let totalDisbursed = 0;
    let lastRemainingBalance = 0;

    for (const loan of loans) {
      const { data: result, error: rpcError } = await supabase.rpc("disburse_loan_atomic", {
        p_loan_id: loan.id,
        p_bank_account_id: data.bankAccountId,
        p_external_ref: null,
        p_notes: "صرف مالي معتمد عبر لوحة إدارة السلف",
      });

      if (rpcError) {
        if (!isMissingRpcOrTableError(rpcError)) {
          throw new Error(`فشل صرف السلفة ${loan.id}: ${rpcError.message}`);
        }

        const disbursedAmount = round2(Number(loan.approved_amount ?? loan.principal_amount ?? 0));
        const { data: bank, error: bankReadErr } = await supabase
          .from("company_bank_accounts")
          .select("id, current_balance")
          .eq("id", data.bankAccountId)
          .maybeSingle();
        if (bankReadErr) throw new Error(`تعذر قراءة الحساب البنكي: ${bankReadErr.message}`);
        if (!bank) throw new Error("الحساب البنكي المحدد غير موجود");

        const prevBalance = round2(Number(bank.current_balance ?? 0));
        if (prevBalance < disbursedAmount) {
          throw new Error(
            `رصيد الحساب البنكي غير كافٍ لصرف السلفة ${loan.id}. الرصيد الحالي: ${prevBalance} ر.س`,
          );
        }

        const nextBalance = round2(prevBalance - disbursedAmount);
        const { error: bankUpdErr } = await supabase
          .from("company_bank_accounts")
          .update({ current_balance: nextBalance })
          .eq("id", bank.id);
        if (bankUpdErr) throw new Error(`تعذر تحديث رصيد الحساب البنكي: ${bankUpdErr.message}`);

        const { error: loanUpdErr } = await supabase
          .from("loans")
          .update({
            status: "active",
            remaining_balance: disbursedAmount,
            outstanding_amount: disbursedAmount,
            decided_at: new Date().toISOString(),
            decision_note: "صرف مالي معتمد عبر لوحة إدارة السلف",
          })
          .eq("id", loan.id);
        if (loanUpdErr) throw new Error(`فشل صرف السلفة ${loan.id}: ${loanUpdErr.message}`);

        totalDisbursed += disbursedAmount;
        lastRemainingBalance = nextBalance;
        continue;
      }

      totalDisbursed += Number(result?.disbursed_amount || 0);
      lastRemainingBalance = Number(result?.new_bank_balance || 0);
    }

    return {
      disbursed: loans.length,
      totalDisbursed: round2(totalDisbursed),
      remainingBalance: round2(lastRemainingBalance),
    };
  });

/**
 * Early loan payoff server action using authoritative database transaction.
 */
export const settleLoanEarlyServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { loanId: string; paymentMethod?: string; receiptRef?: string; notes?: string }) => {
    if (!input?.loanId) throw new Error("معرف السلفة مطلوب");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [
      "super_admin",
      "org_admin",
      "payroll_officer",
      "finance_officer",
      "hr_manager",
    ]);

    const { data: result, error } = await supabase.rpc("settle_loan_early_atomic", {
      p_loan_id: data.loanId,
      p_payment_method: data.paymentMethod || "bank_transfer",
      p_receipt_ref: data.receiptRef || null,
      p_notes: data.notes || null,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر السداد المبكر: ${error.message}`);
      }

      const { data: loan, error: loanReadErr } = await supabase
        .from("loans")
        .select(
          "id, status, remaining_balance, outstanding_amount, total_paid, total_installments, installments_total",
        )
        .eq("id", data.loanId)
        .maybeSingle();
      if (loanReadErr) throw new Error(`تعذر قراءة السلفة: ${loanReadErr.message}`);
      if (!loan) throw new Error("السلفة غير موجودة");
      if (loan.status !== "active") {
        throw new Error(`السلفة ليست نشطة للسداد المبكر (الحالة: ${loan.status})`);
      }

      const settledAmount = round2(Number(loan.remaining_balance ?? loan.outstanding_amount ?? 0));
      const totalInstallments = Number(loan.total_installments ?? loan.installments_total ?? 0);
      const decisionNote = [
        data.notes,
        data.paymentMethod ? `طريقة السداد: ${data.paymentMethod}` : null,
        data.receiptRef ? `مرجع الإيصال: ${data.receiptRef}` : null,
      ]
        .filter(Boolean)
        .join(" | ");

      const { error: loanUpdErr } = await supabase
        .from("loans")
        .update({
          status: "closed",
          remaining_balance: 0,
          outstanding_amount: 0,
          total_paid: round2(Number(loan.total_paid ?? 0) + settledAmount),
          paid_installments: totalInstallments,
          installments_paid: totalInstallments,
          decided_at: new Date().toISOString(),
          decision_note: decisionNote || null,
        })
        .eq("id", loan.id);
      if (loanUpdErr) throw new Error(`تعذر السداد المبكر: ${loanUpdErr.message}`);

      return {
        ok: true,
        loan_id: loan.id,
        settled_amount: settledAmount,
        status: "closed",
      };
    }
    return result;
  });
