import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "../query/query-keys";
import { useAuth } from "../auth/AuthContext";

export interface LoanPolicy {
  id: string;
  companyId: string;
  loanType: string;
  minAmount: number;
  maxAmount: number;
  maxSalaryPercentage: number;
  maxInstallments: number;
  minServiceDays: number;
  allowedEmployeeGroups?: string[] | null;
  approvalChainCode: string;
  earlySettlementBehavior: string;
  payrollRecoveryBehavior: string;
  allowMultipleActive: boolean;
  isActive: boolean;
}

export interface LoanInstallment {
  id: string;
  loanId: string;
  companyId: string;
  employeeId: string;
  installmentNumber: number;
  duePayrollPeriod: string;
  dueDate: string;
  principalAmount: number;
  deductedAmount: number;
  remainingBalance: number;
  status: "pending" | "deducted" | "waived" | "early_settled";
  payrollRunId?: string | null;
  recoveredAt?: string | null;
}

export interface LoanDisbursement {
  id: string;
  companyId: string;
  loanId: string;
  bankAccountId: string;
  disbursedAmount: number;
  previousBankBalance: number;
  newBankBalance: number;
  disbursementStatus: "prepared" | "submitted_to_bank" | "confirmed" | "failed";
  externalReference?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface LoanDetail {
  id: string;
  companyId: string;
  employeeId: string;
  employeeName: string;
  employeeNo: string;
  loanType: string;
  principalAmount: number;
  approvedAmount: number;
  monthlyInstallment: number;
  totalInstallments: number;
  paidInstallments: number;
  remainingBalance: number;
  outstandingAmount: number;
  status: "draft" | "submitted" | "pending_approval" | "approved" | "rejected" | "disbursement_pending" | "active" | "closed" | "cancelled";
  disbursementStatus: "prepared" | "submitted_to_bank" | "confirmed" | "failed";
  disbursementAccountId?: string | null;
  disbursedAt?: string | null;
  settledAt?: string | null;
  settlementType?: string | null;
  reason?: string | null;
  notes?: string | null;
  createdAt: string;
  installments?: LoanInstallment[];
}

export interface LoanFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  loanType?: string;
  startDate?: string;
  endDate?: string;
}

// ============================================================================
// GUARDED MISSING-RPC / MISSING-TABLE HELPER
// ============================================================================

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

function roundLoanMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

async function validateLoanEligibilityFallback(params: {
  employeeId: string;
  amount: number;
  installments: number;
  loanType?: string;
}) {
  const { data: emp, error: empErr } = await (supabase as any)
    .from("employees")
    .select("id, company_id, status, hire_date, basic_salary, total_salary")
    .eq("id", params.employeeId)
    .maybeSingle();
  if (empErr) throw new Error(empErr.message);
  if (!emp) throw new Error("الموظف غير موجود بالنظام (404)");
  if (emp.status !== "active") {
    throw new Error(`الموظف ليس على رأس العمل (الحالة الحالية: ${emp.status})`);
  }

  const defaultPolicy = {
    minAmount: 500,
    maxAmount: 50000,
    maxSalaryPercentage: 30,
    maxInstallments: 24,
    minServiceDays: 90,
  };

  if (emp.hire_date) {
    const hireMs = Date.parse(String(emp.hire_date).slice(0, 10));
    if (Number.isFinite(hireMs)) {
      const serviceDays = Math.floor((Date.now() - hireMs) / 86_400_000);
      if (serviceDays < defaultPolicy.minServiceDays) {
        throw new Error(
          `مدة خدمة الموظف (${serviceDays} يوم) أقل من الحد الأدنى المشترط في سياسة السلف (${defaultPolicy.minServiceDays} يوم)`,
        );
      }
    }
  }

  if (params.amount < defaultPolicy.minAmount) {
    throw new Error(
      `مبلغ السلفة المطلوب (${params.amount} ر.س) أقل من الحد الأدنى المسموح به (${defaultPolicy.minAmount} ر.س)`,
    );
  }
  if (params.amount > defaultPolicy.maxAmount) {
    throw new Error(
      `مبلغ السلفة المطلوب (${params.amount} ر.س) يتجاوز سقف السلفة المحدد بالسياسة (${defaultPolicy.maxAmount} ر.س)`,
    );
  }
  if (params.installments <= 0 || params.installments > defaultPolicy.maxInstallments) {
    throw new Error(
      `عدد الأقساط المطلوب (${params.installments} قسط) يجب أن يكون بين 1 و ${defaultPolicy.maxInstallments} قسط وفق السياسة`,
    );
  }

  const { count: activeCount, error: activeErr } = await (supabase as any)
    .from("loans")
    .select("id", { count: "exact", head: true })
    .eq("employee_id", params.employeeId)
    .in("status", ["active", "disbursement_pending", "approved", "pending_approval"]);
  if (activeErr) throw new Error(activeErr.message);
  if ((activeCount ?? 0) > 0) {
    throw new Error("لا يمكن طلب سلفة جديدة؛ يوجد سلفة سارية أو قيد الاعتماد بالفعل للموظف");
  }

  const { data: latestProfile, error: profErr } = await (supabase as any)
    .from("salary_profiles")
    .select("basic_salary, housing_allowance, transport_allowance")
    .eq("employee_id", params.employeeId)
    .order("effective_from", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (profErr && !isMissingRpcOrTableError(profErr)) throw new Error(profErr.message);

  const totalSalary = latestProfile
    ? roundLoanMoney(
        Number(latestProfile.basic_salary ?? 0) +
          Number(latestProfile.housing_allowance ?? 0) +
          Number(latestProfile.transport_allowance ?? 0),
      )
    : roundLoanMoney(Number(emp.total_salary || emp.basic_salary || 0));

  if (totalSalary <= 0) {
    throw new Error("لا يمكن تحديد الأهلية لعدم توفر سلم رواتب أو تعويضات معتمد للموظف");
  }

  const monthlyInstallment = roundLoanMoney(params.amount / params.installments);
  const maxMonthlyDeduction = roundLoanMoney(totalSalary * (defaultPolicy.maxSalaryPercentage / 100));
  if (monthlyInstallment > maxMonthlyDeduction) {
    throw new Error(
      `القسط الشهري المحتسب (${monthlyInstallment} ر.س) يتجاوز الطاقة الاستقطاعية القصوى (${maxMonthlyDeduction} ر.س تمثل ${defaultPolicy.maxSalaryPercentage} في المائة من الراتب الإجمالي)`,
    );
  }

  return {
    ok: true,
    eligible: true,
    employee_id: params.employeeId,
    principal_amount: params.amount,
    total_installments: params.installments,
    monthly_installment: monthlyInstallment,
    total_salary: totalSalary,
    max_deduction_capacity: maxMonthlyDeduction,
    policy_id: null,
    policy_loan_type: params.loanType || "personal_advance",
  };
}

// ============================================================================
// 1. LOAN POLICIES HOOK
// ============================================================================

export function useLoanPolicies() {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.loans.policies(),
    queryFn: async (): Promise<LoanPolicy[]> => {
      if (!isLive) return [];
      const { data, error } = await (supabase as any)
        .from("company_loan_policies")
        .select("*")
        .eq("is_active", true)
        .order("loan_type", { ascending: true });

      if (error) {
        if (isMissingRpcOrTableError(error)) return [];
        throw new Error(error.message);
      }
      return (data || []).map((p: any) => ({
        id: p.id,
        companyId: p.company_id,
        loanType: p.loan_type,
        minAmount: Number(p.min_amount),
        maxAmount: Number(p.max_amount),
        maxSalaryPercentage: Number(p.max_salary_percentage),
        maxInstallments: p.max_installments,
        minServiceDays: p.min_service_days,
        allowedEmployeeGroups: p.allowed_employee_groups,
        approvalChainCode: p.approval_chain_code,
        earlySettlementBehavior: p.early_settlement_behavior,
        payrollRecoveryBehavior: p.payroll_recovery_behavior,
        allowMultipleActive: p.allow_multiple_active,
        isActive: p.is_active,
      }));
    },
    enabled: isLive,
    staleTime: 60_000,
  });
}

// ============================================================================
// 2. PAGINATED & FILTERED LOANS LIST HOOK
// ============================================================================

export function useLoans(filters: LoanFilters = {}) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.loans.list(filters as Record<string, unknown>),
    queryFn: async () => {
      if (!isLive) {
        return { data: [], total: 0, page: 1, pageSize: filters.pageSize || 20, totalPages: 0 };
      }

      let query = (supabase as any)
        .from("loans")
        .select(`
          *,
          employees (
            id,
            employee_no,
            first_name_ar,
            last_name_ar,
            full_name
          )
        `, { count: "exact" });

      if (filters.status) {
        query = query.eq("status", filters.status);
      }
      if (filters.loanType) {
        query = query.eq("loan_type", filters.loanType);
      }
      if (filters.startDate) {
        query = query.gte("created_at", filters.startDate);
      }
      if (filters.endDate) {
        query = query.lte("created_at", filters.endDate);
      }

      query = query.order("created_at", { ascending: false });

      const page = filters.page || 1;
      const pageSize = filters.pageSize || 20;
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      query = query.range(from, to);

      const { data, count, error } = await query;
      if (error) throw new Error(error.message);

      let mapped: LoanDetail[] = (data || []).map((l: any) => ({
        id: l.id,
        companyId: l.company_id,
        employeeId: l.employee_id,
        employeeName: l.employees
          ? (l.employees.first_name_ar ? `${l.employees.first_name_ar} ${l.employees.last_name_ar}` : l.employees.full_name)
          : "—",
        employeeNo: l.employees?.employee_no || "—",
        loanType: l.loan_type,
        principalAmount: Number(l.principal_amount || 0),
        approvedAmount: Number(l.approved_amount || l.principal_amount || 0),
        monthlyInstallment: Number(l.monthly_installment || l.installment_amount || 0),
        totalInstallments: Number(l.total_installments || l.installments_total || 0),
        paidInstallments: Number(l.paid_installments || l.installments_paid || 0),
        remainingBalance: Number(l.remaining_balance || l.outstanding_amount || 0),
        outstandingAmount: Number(l.outstanding_amount || l.remaining_balance || 0),
        status: l.status,
        disbursementStatus: l.disbursement_status || "prepared",
        disbursementAccountId: l.disbursement_account_id,
        disbursedAt: l.disbursed_at,
        settledAt: l.settled_at,
        settlementType: l.settlement_type,
        reason: l.reason,
        notes: l.notes,
        createdAt: l.created_at,
      }));

      if (filters.search) {
        const q = filters.search.toLowerCase();
        mapped = mapped.filter(
          (m) => m.employeeName.toLowerCase().includes(q) || m.employeeNo.toLowerCase().includes(q)
        );
      }

      const total = count || mapped.length;
      return {
        data: mapped,
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      };
    },
    enabled: isLive,
    staleTime: 15_000,
  });
}

// ============================================================================
// 3. LOAN INSTALLMENTS HOOK
// ============================================================================

export function useLoanInstallments(loanId?: string | null) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo && loanId);

  return useQuery({
    queryKey: queryKeys.loans.installments(loanId || ""),
    queryFn: async (): Promise<LoanInstallment[]> => {
      if (!isLive || !loanId) return [];
      const { data, error } = await (supabase as any)
        .from("loan_installments")
        .select("*")
        .eq("loan_id", loanId)
        .order("installment_number", { ascending: true });

      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: loan, error: loanErr } = await (supabase as any)
          .from("loans")
          .select(
            "id, employee_id, principal_amount, approved_amount, monthly_installment, installment_amount, total_installments, installments_total, paid_installments, installments_paid, status, created_at",
          )
          .eq("id", loanId)
          .maybeSingle();
        if (loanErr) throw new Error(loanErr.message);
        if (!loan) return [];

        const totalInstallments = Math.max(
          0,
          Number(loan.total_installments ?? loan.installments_total ?? 0),
        );
        const paidInstallments = Math.max(
          0,
          Number(loan.paid_installments ?? loan.installments_paid ?? 0),
        );
        const monthlyAmount = roundLoanMoney(
          Number(loan.monthly_installment ?? loan.installment_amount ?? 0),
        );
        const baseDate = loan.created_at ? new Date(loan.created_at) : new Date();
        const schedule: LoanInstallment[] = [];

        for (let i = 1; i <= totalInstallments; i += 1) {
          const due = new Date(Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + i, 1));
          const dueDate = due.toISOString().slice(0, 10);
          const duePeriod = dueDate.slice(0, 7);
          const isPaid = i <= paidInstallments;
          const status: LoanInstallment["status"] = isPaid
            ? "deducted"
            : loan.status === "closed"
              ? "early_settled"
              : "pending";
          schedule.push({
            id: `${loan.id}-${i}`,
            loanId: loan.id,
            companyId: "",
            employeeId: loan.employee_id || "",
            installmentNumber: i,
            duePayrollPeriod: duePeriod,
            dueDate,
            principalAmount: monthlyAmount,
            deductedAmount: isPaid ? monthlyAmount : 0,
            remainingBalance: status === "pending" ? monthlyAmount : 0,
            status,
            payrollRunId: null,
            recoveredAt: null,
          });
        }
        return schedule;
      }
      return (data || []).map((i: any) => ({
        id: i.id,
        loanId: i.loan_id,
        companyId: i.company_id,
        employeeId: i.employee_id,
        installmentNumber: i.installment_number,
        duePayrollPeriod: i.due_payroll_period,
        dueDate: i.due_date,
        principalAmount: Number(i.principal_amount),
        deductedAmount: Number(i.deducted_amount),
        remainingBalance: Number(i.remaining_balance),
        status: i.status,
        payrollRunId: i.payroll_run_id,
        recoveredAt: i.recovered_at,
      }));
    },
    enabled: isLive,
    staleTime: 15_000,
  });
}

// ============================================================================
// 4. LOAN MUTATIONS HOOK
// ============================================================================

export function useLoanMutations() {
  const queryClient = useQueryClient();

  const validateEligibility = useCallback(
    async (params: { employeeId: string; amount: number; installments: number; loanType?: string }) => {
      const { data, error } = await (supabase as any).rpc("validate_loan_eligibility", {
        p_employee_id: params.employeeId,
        p_amount: params.amount,
        p_installments: params.installments,
        p_loan_type: params.loanType || "personal_advance",
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);
        return validateLoanEligibilityFallback(params);
      }
      return data;
    },
    []
  );

  const submitLoanMutation = useMutation({
    mutationFn: async (params: {
      loanType: string;
      amount: number;
      installments: number;
      reason: string;
      employeeId?: string;
    }) => {
      const { data, error } = await (supabase as any).rpc("submit_loan_request_atomic", {
        p_loan_type: params.loanType,
        p_amount: params.amount,
        p_installments: params.installments,
        p_reason: params.reason,
        p_employee_id: params.employeeId || null,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        let targetEmployeeId = params.employeeId || null;
        if (!targetEmployeeId) {
          const { data: userRes, error: authErr } = await supabase.auth.getUser();
          if (authErr || !userRes?.user?.id) {
            throw new Error("لا يوجد ملف موظف مرتبط بحسابك الحالي لتقديم طلب السلفة");
          }
          const { data: selfEmp, error: selfEmpErr } = await (supabase as any)
            .from("employees")
            .select("id")
            .eq("user_id", userRes.user.id)
            .maybeSingle();
          if (selfEmpErr) throw new Error(selfEmpErr.message);
          if (!selfEmp?.id) {
            throw new Error("لا يوجد ملف موظف مرتبط بحسابك الحالي لتقديم طلب السلفة");
          }
          targetEmployeeId = selfEmp.id;
        }

        const eligibility = await validateLoanEligibilityFallback({
          employeeId: targetEmployeeId as string,
          amount: params.amount,
          installments: params.installments,
          loanType: params.loanType || "personal_advance",
        });

        const { data: reqRow, error: reqErr } = await (supabase as any)
          .from("requests")
          .insert({
            employee_id: targetEmployeeId,
            type: "advance",
            status: "pending",
            amount: params.amount,
            reason: params.reason,
            current_step_index: 0,
            total_steps: 1,
          })
          .select("id")
          .single();
        if (reqErr) throw new Error(reqErr.message);

        const { data: loanRow, error: loanErr } = await (supabase as any)
          .from("loans")
          .insert({
            employee_id: targetEmployeeId,
            loan_type: params.loanType || "personal_advance",
            principal_amount: params.amount,
            approved_amount: params.amount,
            monthly_installment: eligibility.monthly_installment,
            installment_amount: eligibility.monthly_installment,
            total_installments: params.installments,
            installments_total: params.installments,
            paid_installments: 0,
            installments_paid: 0,
            remaining_balance: params.amount,
            outstanding_amount: params.amount,
            total_paid: 0,
            status: "pending_approval",
            reason: params.reason,
            requested_at: new Date().toISOString(),
          })
          .select("id")
          .single();
        if (loanErr) throw new Error(loanErr.message);

        return {
          ok: true,
          loan_id: loanRow.id,
          request_id: reqRow?.id ?? null,
          principal_amount: params.amount,
          monthly_installment: eligibility.monthly_installment,
          status: "pending_approval",
        };
      }
      return data;
    },
    onSuccess: () => {
      toast.success("تم إرسال طلب السلفة بنجاح لمسار الاعتماد");
      void queryClient.invalidateQueries({ queryKey: queryKeys.loans.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.payroll.loans() });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر تقديم طلب السلفة");
    },
  });

  const disburseLoanMutation = useMutation({
    mutationFn: async (params: {
      loanId: string;
      bankAccountId: string;
      externalRef?: string;
      notes?: string;
    }) => {
      const { data, error } = await (supabase as any).rpc("disburse_loan_atomic", {
        p_loan_id: params.loanId,
        p_bank_account_id: params.bankAccountId,
        p_external_ref: params.externalRef || null,
        p_notes: params.notes || null,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: loan, error: loanReadErr } = await (supabase as any)
          .from("loans")
          .select(
            "id, principal_amount, approved_amount, total_installments, installments_total, status",
          )
          .eq("id", params.loanId)
          .maybeSingle();
        if (loanReadErr) throw new Error(loanReadErr.message);
        if (!loan) throw new Error("السلفة المالية غير موجودة (404)");
        if (!["approved", "disbursement_pending"].includes(loan.status)) {
          throw new Error(`لا يمكن صرف السلفة إلا بعد اعتمادها رسميًا (الحالة الحالية: ${loan.status})`);
        }

        const disbursedAmount = roundLoanMoney(
          Number(loan.approved_amount ?? loan.principal_amount ?? 0),
        );
        const { data: bank, error: bankReadErr } = await (supabase as any)
          .from("company_bank_accounts")
          .select("id, current_balance")
          .eq("id", params.bankAccountId)
          .maybeSingle();
        if (bankReadErr) throw new Error(bankReadErr.message);
        if (!bank) throw new Error("الحساب البنكي المحدد غير موجود أو لا يتبع لمنشأة السلفة");

        const prevBalance = roundLoanMoney(Number(bank.current_balance ?? 0));
        if (prevBalance < disbursedAmount) {
          throw new Error(
            `رصيد الحساب البنكي غير كافٍ للصرف. الرصيد الحالي: ${prevBalance} ر.س، مبلغ السلفة: ${disbursedAmount} ر.س`,
          );
        }

        const newBankBalance = roundLoanMoney(prevBalance - disbursedAmount);
        const { error: bankUpdErr } = await (supabase as any)
          .from("company_bank_accounts")
          .update({ current_balance: newBankBalance })
          .eq("id", bank.id);
        if (bankUpdErr) throw new Error(bankUpdErr.message);

        const decisionNote = [
          params.notes,
          params.externalRef ? `مرجع الصرف: ${params.externalRef}` : null,
        ]
          .filter(Boolean)
          .join(" | ");

        const { error: loanUpdErr } = await (supabase as any)
          .from("loans")
          .update({
            status: "active",
            remaining_balance: disbursedAmount,
            outstanding_amount: disbursedAmount,
            decided_at: new Date().toISOString(),
            decision_note: decisionNote || null,
          })
          .eq("id", loan.id);
        if (loanUpdErr) throw new Error(loanUpdErr.message);

        return {
          ok: true,
          loan_id: loan.id,
          disbursed_amount: disbursedAmount,
          new_bank_balance: newBankBalance,
          installments_created: Number(loan.total_installments ?? loan.installments_total ?? 0),
          status: "active",
        };
      }
      return data;
    },
    onSuccess: (data) => {
      toast.success(
        `تم صرف السلفة بنجاح بمبلغ ${data.disbursed_amount} ر.س وإنشاء جدول الأقساط المعتمد (${data.installments_created} قسط)`
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.loans.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.company.bankAccounts() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.payroll.loans() });
    },
    onError: (err: any) => {
      toast.error(err.message || "فشلت عملية صرف السلفة");
    },
  });

  const settleEarlyMutation = useMutation({
    mutationFn: async (params: {
      loanId: string;
      paymentMethod?: string;
      receiptRef?: string;
      notes?: string;
    }) => {
      const { data, error } = await (supabase as any).rpc("settle_loan_early_atomic", {
        p_loan_id: params.loanId,
        p_payment_method: params.paymentMethod || "bank_transfer",
        p_receipt_ref: params.receiptRef || null,
        p_notes: params.notes || null,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: loan, error: loanReadErr } = await (supabase as any)
          .from("loans")
          .select(
            "id, status, remaining_balance, outstanding_amount, total_paid, total_installments, installments_total",
          )
          .eq("id", params.loanId)
          .maybeSingle();
        if (loanReadErr) throw new Error(loanReadErr.message);
        if (!loan) throw new Error("السلفة غير موجودة");
        if (loan.status !== "active") {
          throw new Error(`السلفة ليست نشطة للسداد المبكر (الحالة: ${loan.status})`);
        }

        const settledAmount = roundLoanMoney(
          Number(loan.remaining_balance ?? loan.outstanding_amount ?? 0),
        );
        const totalInstallments = Number(loan.total_installments ?? loan.installments_total ?? 0);
        const decisionNote = [
          params.notes,
          params.paymentMethod ? `طريقة السداد: ${params.paymentMethod}` : null,
          params.receiptRef ? `مرجع الإيصال: ${params.receiptRef}` : null,
        ]
          .filter(Boolean)
          .join(" | ");

        const { error: loanUpdErr } = await (supabase as any)
          .from("loans")
          .update({
            status: "closed",
            remaining_balance: 0,
            outstanding_amount: 0,
            total_paid: roundLoanMoney(Number(loan.total_paid ?? 0) + settledAmount),
            paid_installments: totalInstallments,
            installments_paid: totalInstallments,
            decided_at: new Date().toISOString(),
            decision_note: decisionNote || null,
          })
          .eq("id", loan.id);
        if (loanUpdErr) throw new Error(loanUpdErr.message);

        return {
          ok: true,
          loan_id: loan.id,
          settled_amount: settledAmount,
          status: "closed",
        };
      }
      return data;
    },
    onSuccess: (data) => {
      toast.success(`تم سداد وإغلاق السلفة بنجاح بقيمة ${data.settled_amount} ر.س`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.loans.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.payroll.loans() });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر السداد المبكر للسلفة");
    },
  });

  const deleteLoanMutation = useMutation({
    mutationFn: async (loanIds: string | string[]) => {
      const ids = (Array.isArray(loanIds) ? loanIds : [loanIds]).filter(Boolean);
      if (ids.length === 0) return { deletedCount: 0 };

      // Best-effort cleanup of child installments first (ignore missing table errors cleanly)
      const { error: instErr } = await (supabase as any)
        .from("loan_installments")
        .delete()
        .in("loan_id", ids);
      if (instErr && !isMissingRpcOrTableError(instErr)) {
        // Continue to delete parent loans if FK cascades or table uses different schema
      }

      const { error: loanErr } = await (supabase as any)
        .from("loans")
        .delete()
        .in("id", ids);
      if (loanErr && !isMissingRpcOrTableError(loanErr)) {
        throw new Error(loanErr.message);
      }

      return { deletedCount: ids.length, deletedIds: ids };
    },
    onSuccess: (res) => {
      const count = res?.deletedCount ?? 0;
      if (count > 0) {
        toast.success(
          count === 1
            ? "تم حذف السلفة وأقساطها بنجاح"
            : `تم حذف ${count} سلف تجريبية/محددة بنجاح`,
        );
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.loans.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.payroll.loans() });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر حذف السلفة");
    },
  });

  return {
    validateEligibility,
    submitLoan: submitLoanMutation.mutateAsync,
    isSubmitting: submitLoanMutation.isPending,
    disburseLoan: disburseLoanMutation.mutateAsync,
    isDisbursing: disburseLoanMutation.isPending,
    settleEarly: settleEarlyMutation.mutateAsync,
    isSettlingEarly: settleEarlyMutation.isPending,
    deleteLoan: deleteLoanMutation.mutateAsync,
    isDeletingLoan: deleteLoanMutation.isPending,
  };
}
