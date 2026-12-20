import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "../query/query-keys";
import { useAuth } from "../auth/AuthContext";
import { uploadExpenseReceiptFile, rollbackUploadedFile } from "../storage";


// ============================================================================
// 1. DOMAIN INTERFACES & TYPES
// ============================================================================

export type ExpensePaymentMethod = "employee_paid" | "corporate_card" | "company_paid" | "cash_advance";

export type ExpenseReimbursementStatus =
  | "not_applicable"
  | "unreimbursed"
  | "queued_in_batch"
  | "approved_for_payment"
  | "submitted_to_bank"
  | "reimbursed"
  | "transferred_to_payroll"
  | "failed"
  | "reversed";

export type ExpenseClaimStatus =
  | "draft"
  | "submitted"
  | "pending_approval"
  | "returned"
  | "approved"
  | "rejected"
  | "cancelled";

export type ReimbursementPaymentStatus =
  | "prepared"
  | "approved_for_payment"
  | "submitted"
  | "transferred_to_payroll"
  | "confirmed_paid"
  | "failed"
  | "reversed";

export interface ExpenseCategory {
  id: string;
  companyId?: string;
  code: string;
  nameAr: string;
  nameEn: string;
  maxLimitWarning: number;
  maxLimitBlock: number;
  requiresReceipt: boolean;
  currency: string;
  accountingAccountCode: string;
  isActive: boolean;
  description?: string;
}

export interface ExpensePolicy {
  id: string;
  companyId: string;
  categoryId?: string | null;
  departmentId?: string | null;
  jobGrade?: string | null;
  employeeGroup?: string | null;
  singleTransactionLimit: number;
  monthlyLimit: number;
  annualLimit: number;
  receiptRequiredThreshold: number;
  requiresApproval: boolean;
  approvalChainCode: string;
  allowedPaymentMethods: ExpensePaymentMethod[];
  allowPayrollReimbursement: boolean;
  isActive: boolean;
}

export interface ExpenseClaimItem {
  id: string;
  claimId: string;
  categoryId: string;
  categoryNameAr?: string;
  itemDate: string;
  merchantName: string;
  amount: number;
  currency: string;
  exchangeRate: number;
  convertedAmount: number;
  description: string;
  receiptFileId?: string | null;
  receiptUrl?: string | null;
  receiptHash?: string | null;
  taxAmount: number;
  policyWarningTriggered?: boolean;
  policyWarningNotes?: string | null;
}

export interface ExpenseClaim {
  id: string;
  companyId?: string;
  employeeId: string;
  employeeName?: string;
  employeeNo?: string;
  departmentName?: string;
  categoryId?: string;
  categoryNameAr: string;
  categoryNameEn?: string;
  claimNumber: string;
  title: string;
  businessJustification?: string;
  costCenterId?: string | null;
  projectCode?: string | null;
  paymentMethod: ExpensePaymentMethod;
  isReimbursable: boolean;
  amount: number;
  currency: string;
  exchangeRate: number;
  convertedAmount: number;
  spentAt: string;
  merchantName: string;
  receiptUrl?: string | null;
  receiptFileId?: string | null;
  description: string;
  status: ExpenseClaimStatus;
  policyWarningTriggered: boolean;
  policyWarningReason?: string | null;
  reimbursementBatchId?: string | null;
  reimbursementStatus: ExpenseReimbursementStatus;
  reimbursedAt?: string | null;
  reimbursedAmount?: number | null;
  reimbursementMethod?: string | null;
  duplicateFlag?: boolean;
  workflowRequestId?: string | null;
  version: number;
  createdAt: string;
  items?: ExpenseClaimItem[];
}

export interface ReimbursementBatch {
  id: string;
  companyId: string;
  batchNumber: string;
  periodKey: string;
  paymentMethod: "direct_bank_transfer" | "payroll" | "cash";
  currency: string;
  bankAccountId?: string | null;
  bankAccountName?: string | null;
  totalAmount: number;
  totalClaimsCount: number;
  totalEmployeesCount: number;
  paymentStatus: ReimbursementPaymentStatus;
  preparedBy?: string | null;
  preparedByName?: string | null;
  preparedAt: string;
  approvedBy?: string | null;
  approvedAt?: string | null;
  confirmedBy?: string | null;
  confirmedAt?: string | null;
  reversedBy?: string | null;
  reversedAt?: string | null;
  reversalReason?: string | null;
  bankReference?: string | null;
  idempotencyKey?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface ExpenseKpis {
  totalSubmittedAmount: number;
  totalSubmittedCount: number;
  pendingApprovalCount: number;
  approvedCount: number;
  approvedAmount: number;
  rejectedCount: number;
  returnedCount: number;
  awaitingReimbursementCount: number;
  awaitingReimbursementAmount: number;
  confirmedReimbursedCount: number;
  confirmedReimbursedAmount: number;
  categoriesBreakdown: Array<{
    categoryId: string;
    nameAr: string;
    nameEn: string;
    totalAmount: number;
    count: number;
  }>;
  departmentsBreakdown: Array<{
    departmentId: string;
    departmentName: string;
    totalAmount: number;
    count: number;
  }>;
}

export interface ExpenseFilterParams {
  search?: string;
  status?: string;
  reimbursementStatus?: string;
  paymentMethod?: string;
  categoryId?: string;
  departmentId?: string;
  employeeId?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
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

function roundExpenseMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function defaultExchangeRateToSar(currency?: string | null): number {
  switch (String(currency ?? "SAR").toUpperCase()) {
    case "USD":
      return 3.75;
    case "EUR":
      return 4.1;
    case "GBP":
      return 4.8;
    case "AED":
      return 1.02;
    default:
      return 1.0;
  }
}

async function validateExpenseClaimFallback(params: {
  employeeId: string;
  paymentMethod: ExpensePaymentMethod;
  items: Array<{
    categoryId: string;
    itemDate: string;
    merchantName: string;
    amount: number;
    currency?: string;
    description?: string;
    receiptUrl?: string;
    receiptFileId?: string;
  }>;
}) {
  const { data: emp, error: empErr } = await (supabase as any)
    .from("employees")
    .select("id, status")
    .eq("id", params.employeeId)
    .maybeSingle();
  if (empErr) throw new Error(empErr.message);
  if (!emp) {
    return {
      is_valid: false,
      errors: ["الموظف غير موجود أو غير مصرح له بتقديم مطالبات"],
      warnings: [],
      duplicate_found: false,
      duplicate_claim_id: null,
      total_amount: 0,
      total_converted: 0,
    };
  }

  const errors: string[] = [];
  const warnings: string[] = [];
  if (!["active", "probation"].includes(emp.status)) {
    errors.push("لا يمكن تقديم مصروفات لموظف غير نشط على رأس العمل");
  }

  if (!params.items || params.items.length === 0) {
    return {
      is_valid: false,
      errors: ["يجب أن تحتوي المطالبة على بند مصروفات واحد على الأقل"],
      warnings: [],
      duplicate_found: false,
      duplicate_claim_id: null,
      total_amount: 0,
      total_converted: 0,
    };
  }

  const catIds = Array.from(new Set(params.items.map((i) => i.categoryId).filter(Boolean)));
  const categoryMap = new Map<string, any>();
  if (catIds.length > 0) {
    const { data: cats, error: catErr } = await (supabase as any)
      .from("expense_categories")
      .select("id, name_ar, name_en, max_limit_warning, max_limit_block, requires_receipt")
      .in("id", catIds);
    if (catErr) throw new Error(catErr.message);
    for (const c of cats || []) categoryMap.set(c.id, c);
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  let totalAmount = 0;
  let totalConverted = 0;
  let duplicateFound = false;
  let duplicateClaimId: string | null = null;

  for (const item of params.items) {
    const amount = Number(item.amount ?? 0);
    const currency = item.currency || "SAR";
    const rate = defaultExchangeRateToSar(currency);

    if (!Number.isFinite(amount) || amount <= 0) {
      errors.push("مبلغ البند يجب أن يكون أكبر من الصفر");
    }

    const cat = categoryMap.get(item.categoryId);
    if (!cat) {
      errors.push("فئة المصروف المحددة غير موجودة");
    } else {
      const maxBlock = Number(cat.max_limit_block ?? 5000);
      const maxWarn = Number(cat.max_limit_warning ?? 1000);
      if (amount > maxBlock) {
        errors.push(`المبلغ في فئة (${cat.name_ar}) يتجاوز الحد المانع البالغ ${maxBlock} SAR`);
      } else if (amount > maxWarn) {
        warnings.push(
          `المبلغ في فئة (${cat.name_ar}) يتجاوز سقف التحذير (${maxWarn} SAR) ويتطلب تصعيداً في الاعتماد`,
        );
      }
      if (cat.requires_receipt && !item.receiptUrl && !item.receiptFileId) {
        errors.push(`إرفاق الفاتورة أو الإيصال إلزامي لفئة (${cat.name_ar})`);
      }
    }

    if (item.itemDate && item.itemDate > todayIso) {
      errors.push("تاريخ المصروف لا يمكن أن يكون في المستقبل");
    }

    totalAmount = roundExpenseMoney(totalAmount + amount);
    totalConverted = roundExpenseMoney(totalConverted + amount * rate);

    if (item.merchantName && item.itemDate && amount > 0) {
      const { data: dupRows, error: dupErr } = await (supabase as any)
        .from("expense_claims")
        .select("id")
        .eq("employee_id", params.employeeId)
        .ilike("merchant_name", item.merchantName)
        .eq("spent_at", item.itemDate)
        .eq("amount", amount)
        .not("status", "in", "(rejected,cancelled)")
        .limit(1);
      if (dupErr) throw new Error(dupErr.message);
      if (dupRows && dupRows.length > 0) {
        duplicateFound = true;
        duplicateClaimId = dupRows[0].id;
        warnings.push(
          `تنبيه: تم العثور على مصروف مماثل مسبقاً بنفس المورد والتاريخ والمبلغ (${item.merchantName} - ${amount} ${currency})`,
        );
      }
    }
  }

  return {
    is_valid: errors.length === 0,
    errors,
    warnings,
    duplicate_found: duplicateFound,
    duplicate_claim_id: duplicateClaimId,
    total_amount: totalAmount,
    total_converted: totalConverted,
  };
}

async function findFallbackBatchClaims(batchId: string) {
  const { data: byReportNo, error: reportErr } = await (supabase as any)
    .from("expense_claims")
    .select("id, employee_id, amount, status, claim_no, report_no")
    .eq("report_no", batchId);
  if (reportErr) throw new Error(reportErr.message);
  if (byReportNo && byReportNo.length > 0) return byReportNo;

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(batchId);
  if (!isUuid) return [];

  const { data: byId, error: idErr } = await (supabase as any)
    .from("expense_claims")
    .select("id, employee_id, amount, status, claim_no, report_no")
    .eq("id", batchId);
  if (idErr) throw new Error(idErr.message);
  return byId || [];
}

// ============================================================================
// 2. QUERY HOOKS
// ============================================================================

export function useExpenseCategories() {
  const { session } = useAuth();
  const isLive = Boolean(session);

  return useQuery({
    queryKey: queryKeys.expenses.categories(),
    queryFn: async (): Promise<ExpenseCategory[]> => {
      if (!isLive) return [];

      const { data, error } = await (supabase as any)
        .from("expense_categories")
        .select("*")
        .order("name_ar", { ascending: true });

      if (error) throw new Error(error.message);

      return (data || []).map((r: any) => ({
        id: r.id,
        companyId: r.company_id,
        code: r.code || "EXP",
        nameAr: r.name_ar,
        nameEn: r.name_en || r.name_ar,
        maxLimitWarning: Number(r.max_limit_warning || 1000),
        maxLimitBlock: Number(r.max_limit_block || 5000),
        requiresReceipt: Boolean(r.requires_receipt),
        currency: r.currency || "SAR",
        accountingAccountCode: r.accounting_account_code || "510100",
        isActive: r.is_active ?? true,
        description: r.description,
      }));
    },
    enabled: isLive,
    staleTime: 60_000,
  });
}

export function useExpensePolicies() {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.expenses.policies(),
    queryFn: async (): Promise<ExpensePolicy[]> => {
      if (!isLive) return [];

      const { data, error } = await (supabase as any)
        .from("expense_policies")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        if (isMissingRpcOrTableError(error)) return [];
        throw new Error(error.message);
      }

      return (data || []).map((p: any) => ({
        id: p.id,
        companyId: p.company_id,
        categoryId: p.category_id,
        departmentId: p.department_id,
        jobGrade: p.job_grade,
        employeeGroup: p.employee_group,
        singleTransactionLimit: Number(p.single_transaction_limit || 5000),
        monthlyLimit: Number(p.monthly_limit || 20000),
        annualLimit: Number(p.annual_limit || 100000),
        receiptRequiredThreshold: Number(p.receipt_required_threshold || 0),
        requiresApproval: Boolean(p.requires_approval),
        approvalChainCode: p.approval_chain_code || "expense_claim",
        allowedPaymentMethods: p.allowed_payment_methods || ["employee_paid"],
        allowPayrollReimbursement: Boolean(p.allow_payroll_reimbursement),
        isActive: Boolean(p.is_active),
      }));
    },
    enabled: isLive,
    staleTime: 60_000,
  });
}

export function useExpenseClaims(filters: ExpenseFilterParams = {}) {
  const { session } = useAuth();
  const isLive = Boolean(session);

  return useQuery({
    queryKey: queryKeys.expenses.claims(filters as Record<string, unknown>),
    queryFn: async (): Promise<{
      data: ExpenseClaim[];
      total: number;
      page: number;
      pageSize: number;
      totalPages: number;
    }> => {
      if (!isLive) {
        return {
          data: [],
          total: 0,
          page: 1,
          pageSize: filters.pageSize || 50,
          totalPages: 0,
        };
      }

      const page = filters.page || 1;
      const pageSize = filters.pageSize || 50;
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      let query = (supabase as any)
        .from("expense_claims")
        .select(
          `
          *,
          employee:employee_id(id, first_name_ar, last_name_ar, employee_no, department:department_id(name_ar)),
          category:category_id(id, name_ar, name_en)
        `,
          { count: "exact" }
        )
        .order("created_at", { ascending: false })
        .range(from, to);

      if (filters.status && filters.status !== "all") {
        query = query.eq("status", filters.status);
      }
      if (filters.reimbursementStatus && filters.reimbursementStatus !== "all") {
        query = query.eq("reimbursement_status", filters.reimbursementStatus);
      }
      if (filters.paymentMethod && filters.paymentMethod !== "all") {
        query = query.eq("payment_method", filters.paymentMethod);
      }
      if (filters.categoryId && filters.categoryId !== "all") {
        query = query.eq("category_id", filters.categoryId);
      }
      if (filters.employeeId) {
        query = query.eq("employee_id", filters.employeeId);
      }
      if (filters.dateFrom) {
        query = query.gte("spent_at", filters.dateFrom);
      }
      if (filters.dateTo) {
        query = query.lte("spent_at", filters.dateTo);
      }

      const { data, count, error } = await query;
      if (error) throw new Error(error.message);

      let mapped: ExpenseClaim[] = (data || []).map((row: any) => ({
        id: row.id,
        companyId: row.company_id,
        employeeId: row.employee_id,
        employeeName: row.employee
          ? `${row.employee.first_name_ar || ""} ${row.employee.last_name_ar || ""}`.trim()
          : "موظف",
        employeeNo: row.employee?.employee_no || "",
        departmentName: row.employee?.department?.name_ar || "",
        categoryId: row.category_id,
        categoryNameAr: row.category?.name_ar || "مصروفات عامة",
        categoryNameEn: row.category?.name_en || "General",
        claimNumber: row.claim_number || `EXP-${row.id.slice(0, 8)}`,
        title: row.title || `مطالبة ${row.merchant_name}`,
        businessJustification: row.business_justification || row.description,
        costCenterId: row.cost_center_id,
        projectCode: row.project_code,
        paymentMethod: row.payment_method || "employee_paid",
        isReimbursable: Boolean(row.is_reimbursable),
        amount: Number(row.amount),
        currency: row.currency || "SAR",
        exchangeRate: Number(row.exchange_rate || 1),
        convertedAmount: Number(row.converted_amount || row.amount),
        spentAt: row.spent_at,
        merchantName: row.merchant_name,
        receiptUrl: row.receipt_url,
        receiptFileId: row.receipt_file_id,
        description: row.description || "",
        status: row.status,
        policyWarningTriggered: Boolean(row.policy_warning_triggered),
        policyWarningReason: row.policy_warning_reason,
        reimbursementBatchId: row.reimbursement_batch_id,
        reimbursementStatus: row.reimbursement_status || "unreimbursed",
        reimbursedAt: row.reimbursed_at,
        reimbursedAmount: row.reimbursed_amount ? Number(row.reimbursed_amount) : null,
        reimbursementMethod: row.reimbursement_method,
        duplicateFlag: Boolean(row.duplicate_flag),
        workflowRequestId: row.workflow_request_id,
        version: row.version || 1,
        createdAt: row.created_at,
      }));

      if (filters.search) {
        const q = filters.search.toLowerCase();
        mapped = mapped.filter(
          (m) =>
            m.claimNumber.toLowerCase().includes(q) ||
            m.employeeName?.toLowerCase().includes(q) ||
            m.merchantName.toLowerCase().includes(q) ||
            m.description.toLowerCase().includes(q)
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
    enabled: true,
    staleTime: 15_000,
  });
}

export function useExpenseClaimItems(claimId?: string | null) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo && claimId);

  return useQuery({
    queryKey: queryKeys.expenses.items(claimId || ""),
    queryFn: async (): Promise<ExpenseClaimItem[]> => {
      if (!isLive || !claimId) return [];

      const { data, error } = await (supabase as any)
        .from("expense_claim_items")
        .select(`
          *,
          category:category_id(id, name_ar, name_en)
        `)
        .eq("claim_id", claimId)
        .order("item_date", { ascending: true });

      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: claim, error: claimErr } = await (supabase as any)
          .from("expense_claims")
          .select("id, category_id, spent_at, merchant_name, amount, currency, description, receipt_url, policy_warning_triggered, category:category_id(id, name_ar, name_en)")
          .eq("id", claimId)
          .maybeSingle();
        if (claimErr) throw new Error(claimErr.message);
        if (!claim) return [];

        const rate = defaultExchangeRateToSar(claim.currency);
        const amount = Number(claim.amount ?? 0);
        return [
          {
            id: claim.id,
            claimId: claim.id,
            categoryId: claim.category_id || "",
            categoryNameAr: claim.category?.name_ar || "",
            itemDate: claim.spent_at,
            merchantName: claim.merchant_name || "",
            amount,
            currency: claim.currency || "SAR",
            exchangeRate: rate,
            convertedAmount: roundExpenseMoney(amount * rate),
            description: claim.description || "",
            receiptFileId: null,
            receiptUrl: claim.receipt_url,
            receiptHash: null,
            taxAmount: 0,
            policyWarningTriggered: Boolean(claim.policy_warning_triggered),
            policyWarningNotes: null,
          },
        ];
      }

      return (data || []).map((i: any) => ({
        id: i.id,
        claimId: i.claim_id,
        categoryId: i.category_id,
        categoryNameAr: i.category?.name_ar || "",
        itemDate: i.item_date,
        merchantName: i.merchant_name,
        amount: Number(i.amount),
        currency: i.currency || "SAR",
        exchangeRate: Number(i.exchange_rate || 1),
        convertedAmount: Number(i.converted_amount || i.amount),
        description: i.description || "",
        receiptFileId: i.receipt_file_id,
        receiptUrl: i.receipt_url,
        receiptHash: i.receipt_hash,
        taxAmount: Number(i.tax_amount || 0),
        policyWarningTriggered: Boolean(i.policy_warning_triggered),
        policyWarningNotes: i.policy_warning_notes,
      }));
    },
    enabled: isLive,
    staleTime: 30_000,
  });
}

export function useReimbursementBatches(filters: Record<string, unknown> = {}) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.expenses.batches(filters),
    queryFn: async (): Promise<ReimbursementBatch[]> => {
      if (!isLive) return [];

      const { data, error } = await (supabase as any)
        .from("reimbursement_batches")
        .select(`
          *,
          bank_account:bank_account_id(bank_name, account_name)
        `)
        .order("created_at", { ascending: false });

      if (error) {
        if (isMissingRpcOrTableError(error)) return [];
        throw new Error(error.message);
      }

      return (data || []).map((b: any) => ({
        id: b.id,
        companyId: b.company_id,
        batchNumber: b.batch_number,
        periodKey: b.period_key,
        paymentMethod: b.payment_method,
        currency: b.currency || "SAR",
        bankAccountId: b.bank_account_id,
        bankAccountName: b.bank_account
          ? `${b.bank_account.bank_name} - ${b.bank_account.account_name}`
          : undefined,
        totalAmount: Number(b.total_amount),
        totalClaimsCount: Number(b.total_claims_count || 0),
        totalEmployeesCount: Number(b.total_employees_count || 0),
        paymentStatus: b.payment_status,
        preparedBy: b.prepared_by,
        preparedAt: b.prepared_at,
        approvedBy: b.approved_by,
        approvedAt: b.approved_at,
        confirmedBy: b.confirmed_by,
        confirmedAt: b.confirmed_at,
        reversedBy: b.reversed_by,
        reversedAt: b.reversed_at,
        reversalReason: b.reversal_reason,
        bankReference: b.bank_reference,
        idempotencyKey: b.idempotency_key,
        notes: b.notes,
        createdAt: b.created_at,
      }));
    },
    enabled: isLive,
    staleTime: 15_000,
  });
}

export function useExpenseKpis() {
  const { session } = useAuth();
  const isLive = Boolean(session);

  return useQuery({
    queryKey: queryKeys.expenses.kpis(),
    queryFn: async (): Promise<ExpenseKpis> => {
      if (!isLive) {
        return {
          totalSubmittedAmount: 0,
          totalSubmittedCount: 0,
          pendingApprovalCount: 0,
          approvedCount: 0,
          approvedAmount: 0,
          rejectedCount: 0,
          returnedCount: 0,
          awaitingReimbursementCount: 0,
          awaitingReimbursementAmount: 0,
          confirmedReimbursedCount: 0,
          confirmedReimbursedAmount: 0,
          categoriesBreakdown: [],
          departmentsBreakdown: [],
        };
      }

      const { data, error } = await (supabase as any).rpc("get_expense_kpis_atomic");
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const [{ data: claims, error: claimsErr }, { data: categories, error: catsErr }] = await Promise.all([
          (supabase as any)
            .from("expense_claims")
            .select(
              "id, employee_id, category_id, amount, currency, status, employee:employee_id(id, department_id, department:department_id(id, name_ar))",
            ),
          (supabase as any).from("expense_categories").select("id, name_ar, name_en"),
        ]);
        if (claimsErr) throw new Error(claimsErr.message);
        if (catsErr) throw new Error(catsErr.message);

        const allClaims = claims || [];
        let totalSubmittedAmount = 0;
        let pendingApprovalCount = 0;
        let approvedCount = 0;
        let approvedAmount = 0;
        let rejectedCount = 0;
        let returnedCount = 0;
        let awaitingReimbursementCount = 0;
        let awaitingReimbursementAmount = 0;
        let confirmedReimbursedCount = 0;
        let confirmedReimbursedAmount = 0;

        const catAgg = new Map<string, { categoryId: string; nameAr: string; nameEn: string; totalAmount: number; count: number }>();
        for (const c of categories || []) {
          catAgg.set(c.id, {
            categoryId: c.id,
            nameAr: c.name_ar || "",
            nameEn: c.name_en || c.name_ar || "",
            totalAmount: 0,
            count: 0,
          });
        }
        const deptAgg = new Map<string, { departmentId: string; departmentName: string; totalAmount: number; count: number }>();

        for (const claim of allClaims) {
          const amt = roundExpenseMoney(Number(claim.amount ?? 0) * defaultExchangeRateToSar(claim.currency));
          totalSubmittedAmount = roundExpenseMoney(totalSubmittedAmount + amt);
          if (["submitted", "pending", "pending_approval"].includes(claim.status)) {
            pendingApprovalCount += 1;
          } else if (claim.status === "approved") {
            approvedCount += 1;
            approvedAmount = roundExpenseMoney(approvedAmount + amt);
            awaitingReimbursementCount += 1;
            awaitingReimbursementAmount = roundExpenseMoney(awaitingReimbursementAmount + amt);
          } else if (claim.status === "reimbursed" || claim.status === "paid") {
            approvedCount += 1;
            approvedAmount = roundExpenseMoney(approvedAmount + amt);
            confirmedReimbursedCount += 1;
            confirmedReimbursedAmount = roundExpenseMoney(confirmedReimbursedAmount + amt);
          } else if (claim.status === "rejected") {
            rejectedCount += 1;
          } else if (claim.status === "returned") {
            returnedCount += 1;
          }

          if (claim.category_id && catAgg.has(claim.category_id)) {
            const entry = catAgg.get(claim.category_id)!;
            entry.totalAmount = roundExpenseMoney(entry.totalAmount + amt);
            entry.count += 1;
          }

          const dept = claim.employee?.department;
          if (dept?.id) {
            const existing = deptAgg.get(dept.id) ?? {
              departmentId: dept.id,
              departmentName: dept.name_ar || "",
              totalAmount: 0,
              count: 0,
            };
            existing.totalAmount = roundExpenseMoney(existing.totalAmount + amt);
            existing.count += 1;
            deptAgg.set(dept.id, existing);
          }
        }

        return {
          totalSubmittedAmount,
          totalSubmittedCount: allClaims.length,
          pendingApprovalCount,
          approvedCount,
          approvedAmount,
          rejectedCount,
          returnedCount,
          awaitingReimbursementCount,
          awaitingReimbursementAmount,
          confirmedReimbursedCount,
          confirmedReimbursedAmount,
          categoriesBreakdown: Array.from(catAgg.values()),
          departmentsBreakdown: Array.from(deptAgg.values()),
        };
      }

      return data as ExpenseKpis;
    },
    staleTime: 15_000,
  });
}

// ============================================================================
// 3. MUTATIONS HOOK
// ============================================================================

export function useExpenseMutations() {
  const queryClient = useQueryClient();
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  const validateClaim = useCallback(
    async (params: {
      employeeId: string;
      paymentMethod: ExpensePaymentMethod;
      items: Array<{
        categoryId: string;
        itemDate: string;
        merchantName: string;
        amount: number;
        currency?: string;
        description?: string;
        receiptUrl?: string;
        receiptFileId?: string;
      }>;
    }) => {
      if (!isLive) {
        return { is_valid: true, errors: [], warnings: [], total_amount: 0, total_converted: 0 };
      }

      const { data, error } = await (supabase as any).rpc("validate_expense_claim_atomic", {
        p_employee_id: params.employeeId,
        p_payment_method: params.paymentMethod,
        p_items: params.items,
      });

      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);
        return validateExpenseClaimFallback(params);
      }
      return data;
    },
    [isLive]
  );

  const submitClaimMutation = useMutation({
    mutationFn: async (params: {
      title?: string;
      justification?: string;
      costCenterId?: string;
      projectCode?: string;
      paymentMethod: ExpensePaymentMethod;
      items: Array<{
        categoryId: string;
        itemDate: string;
        merchantName: string;
        amount: number;
        currency?: string;
        description?: string;
        receiptFile?: File;
        receiptUrl?: string;
        receiptFileId?: string;
        taxAmount?: number;
      }>;
      idempotencyKey?: string;
    }) => {
      // 1. Process files upload securely
      const preparedItems = [];
      const uploadedFileIds: string[] = [];

      for (const item of params.items) {
        let receiptFileId = item.receiptFileId;
        let receiptUrl = item.receiptUrl;

        if (item.receiptFile && isLive) {
          try {
            const expId = crypto.randomUUID();
            const uploaded = await uploadExpenseReceiptFile({
              employeeId: session?.user?.id || "temp",
              expenseId: expId,
              file: item.receiptFile,
            });
            receiptFileId = uploaded.id;
            receiptUrl = uploaded.object_path;
            uploadedFileIds.push(uploaded.id);
          } catch (err: any) {
            // Rollback already uploaded files on failure
            for (const fId of uploadedFileIds) {
              await rollbackUploadedFile({ fileId: fId }).catch(() => null);
            }
            throw new Error(`فشل رفع إيصال المصروف: ${err.message || ""}`);
          }
        }

        preparedItems.push({
          categoryId: item.categoryId,
          itemDate: item.itemDate,
          merchantName: item.merchantName,
          amount: item.amount,
          currency: item.currency || "SAR",
          description: item.description || "",
          receiptUrl,
          receiptFileId,
          taxAmount: item.taxAmount || 0,
        });
      }

      // Live RPC
      const { data, error } = await (supabase as any).rpc("submit_expense_claim_atomic", {
        p_title: params.title || null,
        p_justification: params.justification || null,
        p_cost_center_id: params.costCenterId || null,
        p_project_code: params.projectCode || null,
        p_payment_method: params.paymentMethod,
        p_items: preparedItems,
        p_idempotency_key: params.idempotencyKey || null,
      });

      if (error) {
        if (!isMissingRpcOrTableError(error)) {
          // Rollback uploaded files if DB insert failed
          for (const fId of uploadedFileIds) {
            await rollbackUploadedFile({ fileId: fId }).catch(() => null);
          }
          throw new Error(error.message);
        }

        try {
          const { data: userRes, error: authErr } = await supabase.auth.getUser();
          if (authErr || !userRes?.user?.id) {
            throw new Error("المستخدم غير مصرح له (يرجى تسجيل الدخول)");
          }
          const { data: emp, error: empErr } = await (supabase as any)
            .from("employees")
            .select("id")
            .eq("user_id", userRes.user.id)
            .maybeSingle();
          if (empErr) throw new Error(empErr.message);
          if (!emp?.id) throw new Error("لم يتم العثور على سجل موظف مرتبط بهذا الحساب");

          const validation = await validateExpenseClaimFallback({
            employeeId: emp.id,
            paymentMethod: params.paymentMethod,
            items: preparedItems,
          });
          if (!validation.is_valid) {
            throw new Error(`فشل التحقق من المطالبة: ${validation.errors[0] || "بيانات غير صالحة"}`);
          }

          const firstItem = preparedItems[0];
          const claimId = crypto.randomUUID();
          const nowDate = new Date();
          const ym = `${nowDate.getUTCFullYear()}${String(nowDate.getUTCMonth() + 1).padStart(2, "0")}`;
          const claimNo = `EXP-${ym}-${claimId.slice(0, 6)}`;
          const spentAt = firstItem?.itemDate || nowDate.toISOString().slice(0, 10);
          const merchantName = firstItem?.merchantName || "مورد متعدد";
          const currency = firstItem?.currency || "SAR";

          const { data: insertedClaim, error: insErr } = await (supabase as any)
            .from("expense_claims")
            .insert({
              id: claimId,
              employee_id: emp.id,
              category_id: firstItem?.categoryId || null,
              claim_no: claimNo,
              amount: validation.total_amount,
              currency,
              spent_at: spentAt,
              expense_date: spentAt,
              merchant: merchantName,
              merchant_name: merchantName,
              receipt_url: firstItem?.receiptUrl || null,
              receipt_attached: Boolean(firstItem?.receiptUrl || firstItem?.receiptFileId),
              description: params.justification || params.title || firstItem?.description || "مصروف أعمال",
              notes: params.title ? `${params.title}${params.projectCode ? ` | ${params.projectCode}` : ""}` : null,
              policy_warning_triggered: validation.warnings.length > 0,
              status: "submitted",
            })
            .select("id, claim_no")
            .single();
          if (insErr) throw new Error(insErr.message);

          const { data: reqRow, error: reqErr } = await (supabase as any)
            .from("requests")
            .insert({
              employee_id: emp.id,
              type: "expense",
              status: "pending",
              amount: validation.total_amount,
              start_date: spentAt,
              end_date: spentAt,
              reason: params.justification || params.title || merchantName,
              reference: claimNo,
              current_step_index: 0,
              total_steps: 1,
            })
            .select("id")
            .single();
          if (reqErr && !isMissingRpcOrTableError(reqErr)) {
            throw new Error(reqErr.message);
          }

          return {
            ok: true,
            claim_id: insertedClaim.id,
            claim_number: insertedClaim.claim_no || claimNo,
            amount: validation.total_amount,
            currency,
            converted_amount: validation.total_converted,
            workflow_request_id: reqRow?.id ?? null,
            warnings: validation.warnings,
          };
        } catch (fallbackErr: any) {
          for (const fId of uploadedFileIds) {
            await rollbackUploadedFile({ fileId: fId }).catch(() => null);
          }
          throw fallbackErr instanceof Error ? fallbackErr : new Error(String(fallbackErr));
        }
      }

      return data;
    },
    onSuccess: (data) => {
      toast.success("تم إرسال مطالبة المصروفات بنجاح إلى مسار الاعتماد");
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.workflow.all });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر تقديم مطالبة المصروفات");
    },
  });

  const prepareBatchMutation = useMutation({
    mutationFn: async (params: {
      periodKey: string;
      claimIds: string[];
      paymentMethod?: "direct_bank_transfer" | "payroll" | "cash";
      bankAccountId?: string;
      notes?: string;
      idempotencyKey?: string;
    }) => {
      const { data, error } = await (supabase as any).rpc("prepare_reimbursement_batch_atomic", {
        p_period_key: params.periodKey,
        p_claim_ids: params.claimIds,
        p_payment_method: params.paymentMethod || "direct_bank_transfer",
        p_bank_account_id: params.bankAccountId || null,
        p_notes: params.notes || null,
        p_idempotency_key: params.idempotencyKey || null,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        if (!params.claimIds?.length) {
          throw new Error("يجب تحديد مطالبة واحدة على الأقل لإدراجها في دفعة الصرف");
        }
        const { data: claims, error: claimsErr } = await (supabase as any)
          .from("expense_claims")
          .select("id, employee_id, amount, status")
          .in("id", params.claimIds);
        if (claimsErr) throw new Error(claimsErr.message);

        const eligible = (claims || []).filter((c: any) => c.status === "approved");
        if (!eligible.length) {
          throw new Error("لا توجد مطالبات معتمدة وجاهزة للصرف ضمن الاختيارات");
        }

        const batchNumber = `REIMB-${params.periodKey}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
        const eligibleIds = eligible.map((c: any) => c.id);
        const { error: updErr } = await (supabase as any)
          .from("expense_claims")
          .update({
            report_no: batchNumber,
            decision_note: params.notes || null,
          })
          .in("id", eligibleIds);
        if (updErr) throw new Error(updErr.message);

        const totalAmount = roundExpenseMoney(
          eligible.reduce((sum: number, c: any) => sum + Number(c.amount ?? 0), 0),
        );
        const distinctEmployees = new Set(eligible.map((c: any) => c.employee_id).filter(Boolean));
        return {
          ok: true,
          batch_id: batchNumber,
          batch_number: batchNumber,
          total_amount: totalAmount,
          total_claims_count: eligible.length,
          total_employees_count: distinctEmployees.size,
        };
      }
      return data;
    },
    onSuccess: (data) => {
      toast.success(
        `تم تجهيز دفعة الصرف رقم (${data.batch_number}) بنجاح بقيمة إجمالية ${Number(data.total_amount).toLocaleString()} ر.س`
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر تجهيز دفعة الصرف");
    },
  });

  const approveBatchForPaymentMutation = useMutation({
    mutationFn: async (params: { batchId: string; notes?: string }) => {
      const { data, error } = await (supabase as any).rpc(
        "approve_reimbursement_batch_for_payment_atomic",
        {
          p_batch_id: params.batchId,
          p_notes: params.notes || null,
        }
      );
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const claims = await findFallbackBatchClaims(params.batchId);
        if (!claims.length) throw new Error("دفعة الصرف غير موجودة");

        const { error: updErr } = await (supabase as any)
          .from("expense_claims")
          .update({ decision_note: params.notes || "تم اعتماد دفعة الصرف المالي" })
          .in("id", claims.map((c: any) => c.id));
        if (updErr) throw new Error(updErr.message);

        return { ok: true, batch_id: params.batchId, status: "approved_for_payment" };
      }
      return data;
    },
    onSuccess: () => {
      toast.success("تم اعتماد دفعة الصرف المالي بنجاح وجاهزة للتنفيذ المصرفي");
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر اعتماد دفعة الصرف");
    },
  });

  const confirmPaymentMutation = useMutation({
    mutationFn: async (params: { batchId: string; bankReference: string; notes?: string }) => {
      const { data, error } = await (supabase as any).rpc("confirm_reimbursement_payment_atomic", {
        p_batch_id: params.batchId,
        p_bank_reference: params.bankReference,
        p_notes: params.notes || null,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const claims = await findFallbackBatchClaims(params.batchId);
        if (!claims.length) throw new Error("دفعة الصرف غير موجودة");

        const totalPaid = roundExpenseMoney(
          claims.reduce((sum: number, c: any) => sum + Number(c.amount ?? 0), 0),
        );
        const noteText = [
          `مرجع الصرف البنكي: ${params.bankReference}`,
          params.notes || null,
        ]
          .filter(Boolean)
          .join(" - ");

        const { error: updErr } = await (supabase as any)
          .from("expense_claims")
          .update({
            status: "reimbursed",
            decided_at: new Date().toISOString(),
            decision_note: noteText,
          })
          .in("id", claims.map((c: any) => c.id));
        if (updErr) throw new Error(updErr.message);

        return {
          ok: true,
          batch_id: params.batchId,
          payment_status: "confirmed_paid",
          bank_reference: params.bankReference,
          journal_id: null,
          total_paid: totalPaid,
        };
      }
      return data;
    },
    onSuccess: (data) => {
      toast.success(`تم تأكيد صرف الدفعة بنجاح وقيد السداد بالبنك برقم مرجعي: ${data.bank_reference}`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.company.bankAccounts() });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر تأكيد سداد دفعة المصروفات");
    },
  });

  const reverseBatchMutation = useMutation({
    mutationFn: async (params: { batchId: string; reason: string }) => {
      const { data, error } = await (supabase as any).rpc("reverse_reimbursement_batch_atomic", {
        p_batch_id: params.batchId,
        p_reason: params.reason,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const claims = await findFallbackBatchClaims(params.batchId);
        if (!claims.length) throw new Error("دفعة الصرف غير موجودة");

        const { error: updErr } = await (supabase as any)
          .from("expense_claims")
          .update({
            status: "approved",
            report_no: null,
            decision_note: `تم عكس الدفعة: ${params.reason}`,
          })
          .in("id", claims.map((c: any) => c.id));
        if (updErr) throw new Error(updErr.message);

        return { ok: true, batch_id: params.batchId, status: "reversed" };
      }
      return data;
    },
    onSuccess: () => {
      toast.success("تم عكس دفعة المصروفات وإعادة المطالبات لقائمة المستحقات غير المصروفة بنجاح");
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.company.bankAccounts() });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر عكس دفعة المصروفات");
    },
  });

  const transferToPayrollMutation = useMutation({
    mutationFn: async (params: { batchId: string; payrollRunId: string }) => {
      const { data, error } = await (supabase as any).rpc(
        "transfer_reimbursement_to_payroll_atomic",
        {
          p_batch_id: params.batchId,
          p_payroll_run_id: params.payrollRunId,
        }
      );
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: run, error: runErr } = await (supabase as any)
          .from("payroll_runs")
          .select("id, status")
          .eq("id", params.payrollRunId)
          .maybeSingle();
        if (runErr) throw new Error(runErr.message);
        if (!run) throw new Error("مسير الرواتب المحدد غير موجود");
        if (run.status === "paid") {
          throw new Error("لا يمكن ترحيل تعويضات لمسير رواتب تم صرفه بالفعل وإغلاقه");
        }

        const claims = await findFallbackBatchClaims(params.batchId);
        if (!claims.length) throw new Error("دفعة المصروفات غير موجودة");

        for (const claim of claims) {
          if (claim.employee_id) {
            const { data: detail, error: detReadErr } = await (supabase as any)
              .from("payroll_details")
              .select("id, bonus_amount, gross_salary, net_salary")
              .eq("payroll_run_id", params.payrollRunId)
              .eq("employee_id", claim.employee_id)
              .maybeSingle();
            if (detReadErr) throw new Error(detReadErr.message);

            if (detail?.id) {
              const claimAmt = roundExpenseMoney(Number(claim.amount ?? 0));
              const { error: detUpdErr } = await (supabase as any)
                .from("payroll_details")
                .update({
                  bonus_amount: roundExpenseMoney(Number(detail.bonus_amount ?? 0) + claimAmt),
                  gross_salary: roundExpenseMoney(Number(detail.gross_salary ?? 0) + claimAmt),
                  net_salary: roundExpenseMoney(Number(detail.net_salary ?? 0) + claimAmt),
                })
                .eq("id", detail.id);
              if (detUpdErr) throw new Error(detUpdErr.message);
            }
          }
        }

        const { error: claimUpdErr } = await (supabase as any)
          .from("expense_claims")
          .update({
            status: "reimbursed",
            decided_at: new Date().toISOString(),
            decision_note: `تم الترحيل لمسير الرواتب: ${params.payrollRunId}`,
          })
          .in("id", claims.map((c: any) => c.id));
        if (claimUpdErr) throw new Error(claimUpdErr.message);

        return {
          ok: true,
          batch_id: params.batchId,
          payroll_run_id: params.payrollRunId,
          transferred_count: claims.length,
        };
      }
      return data;
    },
    onSuccess: (data) => {
      toast.success(`تم ترحيل ${data.transferred_count} بنود تعويض إلى مسير الرواتب بنجاح`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.payroll.all });
    },
    onError: (err: any) => {
      toast.error(err.message || "فشل ترحيل التعويضات لمسير الرواتب");
    },
  });

  const resubmitClaimMutation = useMutation({
    mutationFn: async (params: {
      claimId: string;
      items: any[];
      justification?: string;
      note?: string;
    }) => {
      const { data, error } = await (supabase as any).rpc("resubmit_expense_claim_atomic", {
        p_claim_id: params.claimId,
        p_items: params.items,
        p_justification: params.justification || null,
        p_note: params.note || null,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: claim, error: claimReadErr } = await (supabase as any)
          .from("expense_claims")
          .select("id, employee_id, status, category_id, merchant_name, spent_at, receipt_url, description")
          .eq("id", params.claimId)
          .maybeSingle();
        if (claimReadErr) throw new Error(claimReadErr.message);
        if (!claim) throw new Error("المطالبة غير موجودة");
        if (claim.status !== "returned") {
          throw new Error(
            `لا يمكن إعادة تقديم مطالبة إلا إذا كانت معادة للموظف للتعديل (حالتها: ${claim.status})`,
          );
        }

        const items = Array.isArray(params.items) ? params.items : [];
        if (items.length === 0) {
          throw new Error("يجب أن تحتوي المطالبة على بند مصروفات واحد على الأقل");
        }
        const totalAmount = roundExpenseMoney(
          items.reduce((sum: number, item: any) => sum + Number(item.amount ?? 0), 0),
        );
        const first = items[0];

        const { error: updErr } = await (supabase as any)
          .from("expense_claims")
          .update({
            amount: totalAmount,
            category_id: first?.categoryId ?? claim.category_id,
            merchant_name: first?.merchantName ?? claim.merchant_name,
            merchant: first?.merchantName ?? claim.merchant_name,
            spent_at: first?.itemDate ?? claim.spent_at,
            expense_date: first?.itemDate ?? claim.spent_at,
            receipt_url: first?.receiptUrl ?? claim.receipt_url,
            receipt_attached: Boolean(first?.receiptUrl ?? claim.receipt_url),
            description: params.justification || first?.description || claim.description,
            decision_note: params.note || null,
            status: "submitted",
          })
          .eq("id", params.claimId);
        if (updErr) throw new Error(updErr.message);

        return {
          ok: true,
          claim_id: params.claimId,
          version: 2,
          amount: totalAmount,
        };
      }
      return data;
    },
    onSuccess: () => {
      toast.success("تمت إعادة تقديم المطالبة بنجاح وإرسالها للموافقة");
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر إعادة تقديم المطالبة");
    },
  });

  const addCategoryMutation = useMutation({
    mutationFn: async (params: {
      nameAr: string;
      nameEn?: string;
      code?: string;
      warningLimit: number;
      blockLimit: number;
      requiresReceipt?: boolean;
      accountingAccountCode?: string;
      description?: string;
    }) => {
      const { data, error } = await (supabase as any).from("expense_categories").insert({
        name_ar: params.nameAr,
        name_en: params.nameEn || params.nameAr,
        code: params.code || params.nameEn?.toUpperCase().replace(/\s+/g, "_") || "EXP",
        max_limit_warning: params.warningLimit,
        max_limit_block: params.blockLimit,
        requires_receipt: params.requiresReceipt ?? true,
        accounting_account_code: params.accountingAccountCode || "510100",
        description: params.description || null,
      }).select().single();

      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: () => {
      toast.success("تمت إضافة فئة المصروفات وتعيين حدودها المالية بنجاح");
      void queryClient.invalidateQueries({ queryKey: queryKeys.expenses.categories() });
    },
    onError: (err: any) => {
      toast.error(err.message || "فشلت إضافة فئة المصروفات");
    },
  });

  return {
    validateClaim,
    submitClaim: submitClaimMutation.mutateAsync,
    isSubmitting: submitClaimMutation.isPending,
    prepareBatch: prepareBatchMutation.mutateAsync,
    isPreparingBatch: prepareBatchMutation.isPending,
    approveBatchForPayment: approveBatchForPaymentMutation.mutateAsync,
    isApprovingBatch: approveBatchForPaymentMutation.isPending,
    confirmPayment: confirmPaymentMutation.mutateAsync,
    isConfirmingPayment: confirmPaymentMutation.isPending,
    reverseBatch: reverseBatchMutation.mutateAsync,
    isReversingBatch: reverseBatchMutation.isPending,
    transferToPayroll: transferToPayrollMutation.mutateAsync,
    isTransferringToPayroll: transferToPayrollMutation.isPending,
    resubmitClaim: resubmitClaimMutation.mutateAsync,
    isResubmitting: resubmitClaimMutation.isPending,
    addCategory: addCategoryMutation.mutateAsync,
    isAddingCategory: addCategoryMutation.isPending,
  };
}
