import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "../query/query-keys";
import { useAuth } from "../auth/AuthContext";
import type {
  CompanyPayrollConfig,
  EmployeeCompensationVersion,
  FinalSettlementRecord,
  LoanRecord,
  PayrollException,
  PayrollGroup,
  PayrollKpis,
  PayrollPaymentBatch,
  PayrollRun,
  PayrollRunEmployee,
  PayrollRunLine,
  SalaryComponent,
  SalaryStructure,
} from "../../types";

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

const SAUDI_NATIONALITY_MARKERS = new Set([
  "SA",
  "SAU",
  "SAUDI",
  "SAUDI ARABIA",
  "السعودية",
  "سعودي",
  "سعودية",
]);

function isSaudiNationality(nationality?: string | null): boolean {
  return SAUDI_NATIONALITY_MARKERS.has(String(nationality ?? "").trim().toUpperCase());
}

function roundMoney2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function mapPayrollDetailToRunEmployee(row: any, runStatus?: string): PayrollRunEmployee {
  const emp = row.employees;
  const empName =
    row.employee_name_ar ||
    row.employee_name ||
    (emp?.first_name_ar ? `${emp.first_name_ar} ${emp.last_name_ar ?? ""}`.trim() : emp?.full_name) ||
    "";
  const nationality = row.nationality || emp?.nationality || "";
  const workingDays = Number(row.working_days ?? 0);
  const absentDays = Number(row.absent_days ?? row.absence_days ?? 0);

  return {
    id: row.id,
    payrollRunId: row.payroll_run_id,
    employeeId: row.employee_id,
    compensationVersionId: row.compensation_version_id,
    employeeNo: row.employee_no || emp?.employee_no || "",
    employeeName: empName,
    departmentName: row.department_name_ar || row.department_name || "",
    nationality,
    isSaudi: typeof row.is_saudi === "boolean" ? row.is_saudi : isSaudiNationality(nationality),
    bankName: row.bank_name || emp?.bank_name || "",
    iban: row.iban || emp?.iban || "",
    eligibleDays: Number(row.eligible_days ?? workingDays + absentDays),
    daysInPeriod: Number(row.days_in_period ?? 30),
    basicSalary: Number(row.basic_salary ?? 0),
    housingAllowance: Number(row.housing_allowance ?? 0),
    transportAllowance: Number(row.transport_allowance ?? 0),
    overtimeHours: Number(row.overtime_hours ?? 0),
    overtimeAmount: Number(row.overtime_amount ?? 0),
    bonusAmount: Number(row.bonus_amount ?? 0),
    unpaidLeaveDays: Number(row.unpaid_leave_days ?? 0),
    unpaidLeaveDeduction: Number(row.unpaid_leave_deduction ?? 0),
    absenceDays: absentDays,
    absenceDeduction: Number(row.absence_deduction ?? row.absence_late_deduction ?? 0),
    loanDeduction: Number(row.loan_installment ?? row.loan_deduction ?? row.loan_deductions ?? 0),
    gosiEmployee: Number(row.statutory_employee ?? row.gosi_employee_deduction ?? row.gosi_employee ?? 0),
    gosiEmployer: Number(row.statutory_employer ?? row.gosi_employer ?? 0),
    otherDeductions: Number(row.other_deductions ?? 0),
    incomeTax: Number(row.income_tax ?? 0),
    grossSalary: Number(row.gross_salary ?? 0),
    totalDeductions: Number(row.total_deductions ?? 0),
    netSalary: Number(row.net_salary ?? 0),
    hasBlockingException: Boolean(row.has_blocking_exception),
    status: row.status || runStatus || "calculated",
  };
}

// ============================================================================
// 1. COMPANY CONFIG HOOK
// ============================================================================

export function usePayrollConfig() {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.payroll.config(),
    queryFn: async (): Promise<CompanyPayrollConfig | null> => {
      if (!isLive) return null;
      const { data, error } = await (supabase as any)
        .from("company_payroll_configs")
        .select("*")
        .maybeSingle();

      if (error) {
        if (isMissingRpcOrTableError(error)) return null;
        throw new Error(error.message);
      }
      if (!data) return null;

      return {
        companyId: data.company_id,
        currency: data.currency,
        timezone: data.timezone,
        payFrequency: data.pay_frequency,
        payrollCutoffDay: data.payroll_cutoff_day,
        payday: data.payday,
        calculationBasis: data.calculation_basis,
        workingDaysPerMonth: data.working_days_per_month,
        roundingRule: data.rounding_rule,
        prorationPolicy: data.proration_policy,
        overtimeTreatment: data.overtime_treatment,
        overtimeCustomMultiplier: data.overtime_custom_multiplier,
        unpaidLeaveTreatment: data.unpaid_leave_treatment,
        statutoryRegime: data.statutory_regime,
        status: data.status,
      };
    },
    enabled: isLive,
    staleTime: 60_000,
  });
}

// ============================================================================
// 2. PAYROLL GROUPS HOOK
// ============================================================================

export function usePayrollGroups() {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.payroll.groups(),
    queryFn: async (): Promise<PayrollGroup[]> => {
      if (!isLive) return [];
      const { data, error } = await (supabase as any)
        .from("payroll_groups")
        .select("*")
        .order("name_ar", { ascending: true });

      if (error) throw new Error(error.message);
      return (data || []).map((g: any) => ({
        id: g.id,
        companyId: g.company_id,
        nameAr: g.name_ar,
        nameEn: g.name_en,
        code: g.code,
        calculationBasis: g.calculation_basis,
        cutoffDay: g.cutoff_day,
        payday: g.payday,
        currency: g.currency,
        status: g.status,
      }));
    },
    enabled: isLive,
    staleTime: 30_000,
  });
}

// ============================================================================
// 3. SALARY COMPONENTS MASTER HOOK
// ============================================================================

export function useSalaryComponents() {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.payroll.components(),
    queryFn: async (): Promise<SalaryComponent[]> => {
      if (!isLive) return [];
      const { data, error } = await (supabase as any)
        .from("salary_components")
        .select("*")
        .order("display_order", { ascending: true });

      if (error) {
        if (isMissingRpcOrTableError(error)) return [];
        throw new Error(error.message);
      }
      return (data || []).map((c: any) => ({
        id: c.id,
        companyId: c.company_id,
        code: c.code,
        nameAr: c.name_ar,
        nameEn: c.name_en,
        type: c.type,
        calculationMethod: c.calculation_method,
        formulaExpression: c.formula_expression,
        isTaxable: c.is_taxable,
        isStatutoryInsurable: c.is_statutory_insurable,
        isRecurring: c.is_recurring,
        effectiveFrom: c.effective_from,
        effectiveTo: c.effective_to,
        rounding: c.rounding,
        displayOrder: c.display_order,
        status: c.status,
      }));
    },
    enabled: isLive,
    staleTime: 30_000,
  });
}

// ============================================================================
// 4. SALARY STRUCTURES HOOK
// ============================================================================

export function useSalaryStructures() {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.payroll.structures(),
    queryFn: async (): Promise<SalaryStructure[]> => {
      if (!isLive) return [];
      const { data, error } = await (supabase as any)
        .from("salary_structures")
        .select(`
          *,
          salary_structure_components (
            id,
            structure_id,
            component_id,
            default_amount,
            percentage_of_basic,
            is_mandatory
          )
        `)
        .order("version", { ascending: false });

      if (error) {
        if (isMissingRpcOrTableError(error)) return [];
        throw new Error(error.message);
      }
      return (data || []).map((s: any) => ({
        id: s.id,
        companyId: s.company_id,
        code: s.code,
        nameAr: s.name_ar,
        nameEn: s.name_en,
        description: s.description,
        version: s.version,
        effectiveFrom: s.effective_from,
        effectiveTo: s.effective_to,
        status: s.status,
        components: (s.salary_structure_components || []).map((sc: any) => ({
          id: sc.id,
          structureId: sc.structure_id,
          componentId: sc.component_id,
          defaultAmount: sc.default_amount,
          percentageOfBasic: sc.percentage_of_basic,
          isMandatory: sc.is_mandatory,
        })),
      }));
    },
    enabled: isLive,
    staleTime: 30_000,
  });
}

// ============================================================================
// 5. EMPLOYEE COMPENSATION VERSION HOOK
// ============================================================================

export function useEmployeeCompensation(employeeId?: string) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo && employeeId);

  return useQuery({
    queryKey: queryKeys.payroll.compensation(employeeId),
    queryFn: async (): Promise<EmployeeCompensationVersion[]> => {
      if (!isLive || !employeeId) return [];
      const { data, error } = await (supabase as any)
        .from("employee_compensation_versions")
        .select("*")
        .eq("employee_id", employeeId)
        .order("effective_from", { ascending: false });

      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);
        const { data: profiles, error: profError } = await (supabase as any)
          .from("salary_profiles")
          .select("*")
          .eq("employee_id", employeeId)
          .order("effective_from", { ascending: false });
        if (profError) {
          if (isMissingRpcOrTableError(profError)) return [];
          throw new Error(profError.message);
        }
        return (profiles || []).map((p: any, idx: number) => ({
          id: p.id,
          employeeId: p.employee_id,
          companyId: "",
          salaryStructureId: undefined,
          version: (profiles || []).length - idx,
          effectiveFrom: p.effective_from,
          effectiveTo: undefined,
          basicSalary: Number(p.basic_salary ?? 0),
          housingAllowance: Number(p.housing_allowance ?? 0),
          transportAllowance: Number(p.transport_allowance ?? 0),
          otherAllowances: Number(p.other_allowances ?? 0) > 0 ? [{ code: "OTHER", amount: Number(p.other_allowances) }] : [],
          currency: "SAR",
          bankName: undefined,
          iban: undefined,
          payrollGroupId: undefined,
          statutoryApplicable: Boolean(p.gosi_registered ?? true),
          statutoryScheme: "saudi_gosi",
          gosiSchemeTier: undefined,
          reason: p.notes || undefined,
          approvedBy: p.created_by || undefined,
          approvedAt: p.created_at || undefined,
          status: "approved",
        }));
      }
      return (data || []).map((v: any) => ({
        id: v.id,
        employeeId: v.employee_id,
        companyId: v.company_id,
        salaryStructureId: v.salary_structure_id,
        version: v.version,
        effectiveFrom: v.effective_from,
        effectiveTo: v.effective_to,
        basicSalary: Number(v.basic_salary),
        housingAllowance: Number(v.housing_allowance),
        transportAllowance: Number(v.transport_allowance),
        otherAllowances: v.other_allowances || [],
        currency: v.currency,
        bankName: v.bank_name,
        iban: v.iban,
        payrollGroupId: v.payroll_group_id,
        statutoryApplicable: v.statutory_applicable,
        statutoryScheme: v.statutory_scheme,
        gosiSchemeTier: v.gosi_scheme_tier,
        reason: v.reason,
        approvedBy: v.approved_by,
        approvedAt: v.approved_at,
        status: v.status,
      }));
    },
    enabled: isLive,
    staleTime: 15_000,
  });
}

// ============================================================================
// 6. PAYROLL RUNS HOOK
// ============================================================================

export function usePayrollRuns(filters?: Record<string, unknown>) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.payroll.runs(filters),
    queryFn: async (): Promise<PayrollRun[]> => {
      if (!isLive) return [];
      let query = (supabase as any)
        .from("payroll_runs")
        .select(`
          *,
          payroll_groups ( name_ar )
        `)
        .order("period_year", { ascending: false })
        .order("period_month", { ascending: false });

      if (filters?.year) {
        query = query.eq("period_year", filters.year);
      }
      if (filters?.status) {
        query = query.eq("status", filters.status);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);

      return (data || []).map((r: any) => ({
        id: r.id,
        companyId: r.company_id,
        countryCode: r.country_code, countryPolicyId: r.country_policy_id,
        payrollGroupId: r.payroll_group_id,
        payrollGroupName: r.payroll_groups?.name_ar || "المجموعة الرئيسية",
        periodYear: r.period_year,
        periodMonth: r.period_month,
        periodId: r.period_id,
        calculationBasis: r.calculation_basis,
        status: r.status,
        paymentStatus: r.payment_status,
        currency: r.currency || "SAR",
        totalEmployees: r.total_employees || 0,
        totalBasicSalary: Number(r.total_basic_salary || 0),
        totalAllowances: Number(r.total_allowances || 0),
        totalOvertimeAmount: Number(r.total_overtime_amount || 0),
        totalDeductions: Number(r.total_deductions || 0),
        totalNetSalary: Number(r.total_net_salary || 0),
        totalEmployerGosi: Number(r.total_employer_gosi || 0),
        blockingExceptionsCount: r.blocking_exceptions_count || 0,
        warningsCount: r.warnings_count || 0,
        lockedAt: r.locked_at,
        lockedBy: r.locked_by,
        approvedAt: r.approved_at,
        approvedBy: r.approved_by,
        reopenedAt: r.reopened_at,
        reopenReason: r.reopen_reason,
        paidAt: r.paid_at,
      }));
    },
    enabled: isLive,
    staleTime: 10_000,
  });
}

// ============================================================================
// 7. SINGLE PAYROLL RUN HOOK
// ============================================================================

export function usePayrollRun(id?: string | null) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo && id);

  return useQuery({
    queryKey: queryKeys.payroll.run(id || ""),
    queryFn: async (): Promise<PayrollRun | null> => {
      if (!isLive || !id) return null;
      const { data, error } = await (supabase as any)
        .from("payroll_runs")
        .select(`
          *,
          payroll_groups ( name_ar )
        `)
        .eq("id", id)
        .maybeSingle();

      if (error) {
        if (isMissingRpcOrTableError(error)) return null;
        throw new Error(error.message);
      }
      if (!data) return null;

      return {
        id: data.id,
        companyId: data.company_id,
        payrollGroupId: data.payroll_group_id,
        payrollGroupName: data.payroll_groups?.name_ar || "المجموعة الرئيسية",
        periodYear: data.period_year,
        periodMonth: data.period_month,
        periodId: data.period_id,
        calculationBasis: data.calculation_basis,
        status: data.status,
        paymentStatus: data.payment_status,
        currency: data.currency || "SAR",
        totalEmployees: data.total_employees || 0,
        totalBasicSalary: Number(data.total_basic_salary || 0),
        totalAllowances: Number(data.total_allowances || 0),
        totalOvertimeAmount: Number(data.total_overtime_amount || 0),
        totalDeductions: Number(data.total_deductions || 0),
        totalNetSalary: Number(data.total_net_salary || 0),
        totalEmployerGosi: Number(data.total_employer_gosi || 0),
        blockingExceptionsCount: data.blocking_exceptions_count || 0,
        warningsCount: data.warnings_count || 0,
        lockedAt: data.locked_at,
        lockedBy: data.locked_by,
        approvedAt: data.approved_at,
        approvedBy: data.approved_by,
        reopenedAt: data.reopened_at,
        reopenReason: data.reopen_reason,
        paidAt: data.paid_at,
      };
    },
    enabled: isLive,
    staleTime: 5_000,
  });
}

// ============================================================================
// 8. PAGINATED RUN EMPLOYEES HOOK
// ============================================================================

export function usePayrollEmployees(
  runId?: string | null,
  filters: {
    page?: number;
    pageSize?: number;
    search?: string;
    departmentId?: string;
    status?: string;
  } = {}
) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo && runId);

  return useQuery({
    queryKey: queryKeys.payroll.employees(runId || "", filters),
    queryFn: async () => {
      if (!isLive || !runId) return { data: [], total: 0, page: 1, pageSize: 25, totalPages: 0 };

      const { data, error } = await (supabase as any).rpc("get_payroll_run_employees_paginated", {
        p_params: {
          run_id: runId,
          search: filters.search || "",
          department_id: filters.departmentId || null,
          status: filters.status || "",
          page: filters.page || 1,
          page_size: filters.pageSize || 25,
        },
      });

      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const [{ data: runRow, error: runErr }, { data: detailRows, error: detailErr }] = await Promise.all([
          (supabase as any).from("payroll_runs").select("status").eq("id", runId).maybeSingle(),
          (supabase as any)
            .from("payroll_details")
            .select(
              "*, employees(id, employee_no, full_name, first_name_ar, last_name_ar, department_id, nationality, bank_name, iban)",
            )
            .eq("payroll_run_id", runId)
            .order("id", { ascending: true }),
        ]);

        if (runErr) throw new Error(runErr.message);
        if (detailErr) throw new Error(detailErr.message);

        const runStatus = runRow?.status || "calculated";
        const searchTerm = (filters.search || "").trim().toLowerCase();
        const filtered = (detailRows || [])
          .filter((row: any) => {
            if (filters.departmentId && row.employees?.department_id !== filters.departmentId) {
              return false;
            }
            const mappedStatus = row.status || runStatus;
            if (filters.status && mappedStatus !== filters.status) {
              return false;
            }
            if (searchTerm) {
              const empNo = String(row.employees?.employee_no ?? "").toLowerCase();
              const fullName = String(
                row.employees?.full_name ||
                  `${row.employees?.first_name_ar ?? ""} ${row.employees?.last_name_ar ?? ""}`.trim(),
              ).toLowerCase();
              const iban = String(row.employees?.iban ?? "").toLowerCase();
              if (!empNo.includes(searchTerm) && !fullName.includes(searchTerm) && !iban.includes(searchTerm)) {
                return false;
              }
            }
            return true;
          })
          .map((row: any) => mapPayrollDetailToRunEmployee(row, runStatus))
          .sort((a: PayrollRunEmployee, b: PayrollRunEmployee) =>
            String(a.employeeNo || "").localeCompare(String(b.employeeNo || "")),
          );

        const page = Math.max(1, filters.page || 1);
        const pageSize = Math.min(100, Math.max(1, filters.pageSize || 25));
        const total = filtered.length;
        const offset = (page - 1) * pageSize;

        return {
          data: filtered.slice(offset, offset + pageSize),
          total,
          page,
          pageSize,
          totalPages: Math.ceil(total / pageSize),
        };
      }
      return data as {
        data: PayrollRunEmployee[];
        total: number;
        page: number;
        pageSize: number;
        totalPages: number;
      };
    },
    enabled: isLive,
    staleTime: 10_000,
  });
}

// ============================================================================
// 9. PAYROLL EXCEPTIONS HOOK
// ============================================================================

export function usePayrollExceptions(runId?: string | null) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo && runId);

  return useQuery({
    queryKey: queryKeys.payroll.exceptions(runId || ""),
    queryFn: async (): Promise<PayrollException[]> => {
      if (!isLive || !runId) return [];
      const { data, error } = await (supabase as any)
        .from("payroll_exceptions")
        .select(`
          *,
          employees (
            full_name,
            first_name_ar,
            last_name_ar
          )
        `)
        .eq("payroll_run_id", runId)
        .order("severity", { ascending: true }) // blocking first
        .order("created_at", { ascending: false });

      if (error) {
        if (isMissingRpcOrTableError(error)) return [];
        throw new Error(error.message);
      }
      return (data || []).map((ex: any) => ({
        id: ex.id,
        payrollRunId: ex.payroll_run_id,
        employeeId: ex.employee_id,
        employeeName: ex.employees ? (ex.employees.first_name_ar + " " + ex.employees.last_name_ar) : "النظام العام",
        code: ex.code,
        titleAr: ex.title_ar,
        messageAr: ex.message_ar,
        severity: ex.severity,
        details: ex.details,
        isResolved: ex.is_resolved,
        resolvedAt: ex.resolved_at,
      }));
    },
    enabled: isLive,
    staleTime: 5_000,
  });
}

// ============================================================================
// 10. PAYROLL KPIS HOOK
// ============================================================================

export function usePayrollKpis() {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.payroll.kpis(),
    queryFn: async (): Promise<PayrollKpis | null> => {
      if (!isLive) return null;
      const { data, error } = await (supabase as any).rpc("get_payroll_kpis");
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const [{ data: runs, error: runsErr }, { data: loans, error: loansErr }] = await Promise.all([
          (supabase as any)
            .from("payroll_runs")
            .select("id, period_year, period_month, status, total_net_salary, total_employer_gosi, created_at")
            .order("period_year", { ascending: false })
            .order("period_month", { ascending: false })
            .order("created_at", { ascending: false }),
          (supabase as any)
            .from("loans")
            .select("id, remaining_balance, outstanding_amount, status")
            .eq("status", "active"),
        ]);

        if (runsErr) throw new Error(runsErr.message);
        if (loansErr) throw new Error(loansErr.message);

        const latestRun = (runs || [])[0] ?? null;
        const activeLoans = loans || [];
        const pendingApprovalRunsCount = (runs || []).filter((r: any) =>
          ["draft", "calculated", "under_review", "ready_for_review"].includes(r.status),
        ).length;

        return {
          latestRunId: latestRun?.id ?? null,
          latestPeriod: latestRun
            ? `${latestRun.period_year}-${String(latestRun.period_month).padStart(2, "0")}`
            : "",
          latestRunStatus: latestRun?.status ?? "draft",
          latestPaymentStatus: latestRun?.status === "paid" ? "paid" : "not_processed",
          totalMonthlyNet: roundMoney2(Number(latestRun?.total_net_salary ?? 0)),
          totalMonthlyEmployerGosi: roundMoney2(Number(latestRun?.total_employer_gosi ?? 0)),
          activeLoansCount: activeLoans.length,
          activeLoansBalance: roundMoney2(
            activeLoans.reduce(
              (sum: number, l: any) => sum + Number(l.remaining_balance ?? l.outstanding_amount ?? 0),
              0,
            ),
          ),
          pendingApprovalRunsCount,
          blockingExceptionsCount: 0,
        };
      }
      return data as PayrollKpis;
    },
    enabled: isLive,
    staleTime: 15_000,
  });
}

// ============================================================================
// 11. EMPLOYEE PAYSLIP HOOK
// ============================================================================

export function useEmployeePayslip(runEmployeeId?: string | null) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo && runEmployeeId);

  return useQuery({
    queryKey: queryKeys.payroll.payslip(runEmployeeId || ""),
    queryFn: async () => {
      if (!isLive || !runEmployeeId) return null;
      const { data, error } = await (supabase as any).rpc("get_payroll_employee_payslip", {
        p_run_employee_id: runEmployeeId,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: detail, error: detailErr } = await (supabase as any)
          .from("payroll_details")
          .select(
            "*, employees(id, employee_no, full_name, first_name_ar, last_name_ar, bank_name, iban), payroll_runs(period_year, period_month, currency)",
          )
          .eq("id", runEmployeeId)
          .maybeSingle();

        if (detailErr) throw new Error(detailErr.message);
        if (!detail) throw new Error("قسيمة الراتب غير موجودة");

        const emp = detail.employees;
        const run = detail.payroll_runs;
        const empName =
          emp?.first_name_ar
            ? `${emp.first_name_ar} ${emp.last_name_ar ?? ""}`.trim()
            : emp?.full_name || "";
        const period = run
          ? `${run.period_year}-${String(run.period_month).padStart(2, "0")}`
          : "";

        const lines: Array<{
          code: string;
          nameAr: string;
          type: string;
          quantity: number;
          rate: number;
          amount: number;
          trace: Record<string, unknown>;
        }> = [];

        const pushLine = (code: string, nameAr: string, type: string, amount: number, qty = 1) => {
          const val = roundMoney2(Number(amount ?? 0));
          if (val > 0) {
            lines.push({ code, nameAr, type, quantity: qty, rate: val, amount: val, trace: {} });
          }
        };

        pushLine("BASIC", "الراتب الأساسي", "earning", detail.basic_salary);
        pushLine("HOUSING", "بدل السكن", "earning", detail.housing_allowance);
        pushLine("TRANSPORT", "بدل النقل", "earning", detail.transport_allowance);
        pushLine("OTHER_ALLOW", "بدلات أخرى", "earning", detail.other_allowances);
        pushLine("OVERTIME", "أجر العمل الإضافي", "earning", detail.overtime_amount, Number(detail.overtime_hours ?? 1) || 1);
        pushLine("BONUS", "مكافآت وحوافز", "earning", detail.bonus_amount);
        pushLine("GOSI_EMPLOYEE", "حصة الموظف في التأمينات (GOSI)", "deduction", detail.gosi_employee_deduction ?? detail.gosi_employee);
        pushLine("LOAN", "قسط سلفة / قرض شخصي", "deduction", detail.loan_deduction ?? detail.loan_deductions);
        pushLine("ABSENCE", "خصم الغياب والتأخير", "deduction", detail.absence_late_deduction ?? detail.absence_deductions);
        pushLine("UNPAID_LEAVE", "خصم الإجازة غير مدفوعة الأجر", "deduction", detail.unpaid_leave_deduction);
        pushLine("OTHER_DED", "استقطاعات أخرى", "deduction", detail.other_deductions);

        return {
          ok: true,
          payslipId: detail.id,
          employeeId: detail.employee_id,
          employeeNo: emp?.employee_no || "",
          employeeName: empName,
          department: "",
          period,
          currency: run?.currency || "SAR",
          bankName: emp?.bank_name || "",
          iban: emp?.iban || "",
          eligibleDays: Number(detail.working_days ?? 0) + Number(detail.absent_days ?? 0),
          grossSalary: Number(detail.gross_salary ?? 0),
          totalDeductions: Number(detail.total_deductions ?? 0),
          netSalary: Number(detail.net_salary ?? 0),
          employerGosi: Number(detail.gosi_employer ?? 0),
          lines,
        };
      }
      return data;
    },
    enabled: isLive,
    staleTime: 60_000,
  });
}

// ============================================================================
// 12. RUN EMPLOYEES (ALL FOR RUN) HOOK
// ============================================================================

export function usePayrollRunEmployees(runId?: string | null) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo && runId);

  return useQuery({
    queryKey: queryKeys.payroll.employees(runId || "", { all: true }),
    queryFn: async (): Promise<PayrollRunEmployee[]> => {
      if (!isLive || !runId) return [];
      const legacy = await (supabase as any).from("payroll_details")
        .select("*, employees(employee_no,full_name,nationality,bank_name,iban)")
        .eq("payroll_run_id", runId).order("id");
      if (legacy.error) throw new Error(legacy.error.message);
      let data = (legacy.data || []).map((row: any) => ({ ...row,
        employee_no: row.employees?.employee_no, employee_name: row.employees?.full_name,
        nationality: row.employees?.nationality,
        is_saudi: ["SA", "SAU", "SAUDI", "SAUDI ARABIA", "السعودية", "سعودي", "سعودية"]
          .includes(String(row.employees?.nationality ?? "").trim().toUpperCase()), bank_name: row.employees?.bank_name,
        iban: row.employees?.iban, eligible_days: Number(row.working_days) + Number(row.absent_days),
        absence_days: row.absent_days, absence_deduction: row.absence_late_deduction,
        loan_installment: row.loan_deduction ?? row.loan_deductions,
        statutory_employee: row.gosi_employee_deduction ?? row.gosi_employee,
        statutory_employer: row.gosi_employer,
      }));
      // Retain read access to historical runs produced by the enterprise engine.
      if (!data.length) {
        const enterprise = await (supabase as any).from("payroll_run_employees").select("*")
          .eq("payroll_run_id", runId).order("employee_no", { ascending: true });
        if (enterprise.error && !isMissingRpcOrTableError(enterprise.error)) {
          throw new Error(enterprise.error.message);
        }
        data = enterprise.data || [];
      }
      return (data || []).map((pre: any) => ({
        id: pre.id,
        payrollRunId: pre.payroll_run_id,
        employeeId: pre.employee_id,
        compensationVersionId: pre.compensation_version_id,
        employeeNo: pre.employee_no,
        employeeName: pre.employee_name_ar || pre.employee_name || "",
        departmentName: pre.department_name_ar || pre.department_name || "",
        nationality: pre.nationality || "",
        isSaudi: Boolean(pre.is_saudi),
        bankName: pre.bank_name || "",
        iban: pre.iban || "",
        eligibleDays: Number(pre.eligible_days || 0),
        daysInPeriod: Number(pre.days_in_period || 0),
        basicSalary: Number(pre.basic_salary || 0),
        housingAllowance: Number(pre.housing_allowance || 0),
        transportAllowance: Number(pre.transport_allowance || 0),
        overtimeHours: Number(pre.overtime_hours || 0),
        overtimeAmount: Number(pre.overtime_amount || 0),
        bonusAmount: Number(pre.bonus_amount || 0),
        unpaidLeaveDays: Number(pre.unpaid_leave_days || 0),
        unpaidLeaveDeduction: Number(pre.unpaid_leave_deduction || 0),
        absenceDays: Number(pre.absence_days || 0),
        absenceDeduction: Number(pre.absence_deduction || 0),
        loanDeduction: Number(pre.loan_installment || 0),
        gosiEmployee: Number(pre.statutory_employee || 0),
        gosiEmployer: Number(pre.statutory_employer || 0),
        otherDeductions: Number(pre.other_deductions || 0),
        incomeTax: Number(pre.income_tax || 0),
        grossSalary: Number(pre.gross_salary || 0),
        totalDeductions: Number(pre.total_deductions || 0),
        netSalary: Number(pre.net_salary || 0),
        hasBlockingException: Boolean(pre.has_blocking_exception),
        status: pre.status || "calculated",
      }));
    },
    enabled: isLive,
    staleTime: 10_000,
  });
}

// ============================================================================
// 13. PAYROLL LOANS HOOK (LIVE DB)
// ============================================================================

export function usePayrollLoans() {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.payroll.loans(),
    queryFn: async (): Promise<LoanRecord[]> => {
      if (!isLive) return [];
      const { data, error } = await (supabase as any)
        .from("loans")
        .select(`
          *,
          employees (
            employee_no,
            first_name_ar,
            last_name_ar,
            full_name
          )
        `)
        .order("created_at", { ascending: false });

      if (error) throw new Error(error.message);
      return (data || []).map((l: any) => ({
        id: l.id,
        employeeId: l.employee_id,
        employeeName: l.employees
          ? (l.employees.first_name_ar ? `${l.employees.first_name_ar} ${l.employees.last_name_ar}` : l.employees.full_name)
          : "موظف",
        loanType: l.loan_type || "personal_advance",
        principalAmount: Number(l.principal_amount || 0),
        monthlyInstallment: Number(l.monthly_installment || 0),
        totalInstallments: Number(l.total_installments || 0),
        paidInstallments: Number(l.paid_installments || 0),
        remainingBalance: Number(l.remaining_balance || 0),
        startDate: l.start_date || (l.created_at ? l.created_at.split("T")[0] : ""),
        reason: l.reason || "",
        status: l.status || "active",
      }));
    },
    enabled: isLive,
    staleTime: 15_000,
  });
}

// ============================================================================
// 14. PAYROLL SETTLEMENTS HOOK (LIVE DB)
// ============================================================================

export function usePayrollSettlements() {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.payroll.settlements(),
    queryFn: async (): Promise<FinalSettlementRecord[]> => {
      if (!isLive) return [];
      const { data, error } = await (supabase as any)
        .from("settlements")
        .select(`
          *,
          employees (
            employee_no,
            first_name_ar,
            last_name_ar,
            full_name
          )
        `)
        .order("created_at", { ascending: false });

      if (error) {
        if (isMissingRpcOrTableError(error)) return [];
        throw new Error(error.message);
      }
      return (data || []).map((s: any) => ({
        id: s.id,
        employeeId: s.employee_id,
        employeeName: s.employees
          ? (s.employees.first_name_ar ? `${s.employees.first_name_ar} ${s.employees.last_name_ar}` : s.employees.full_name)
          : "موظف",
        terminationDate: s.termination_date,
        noticePeriodServed: s.notice_period_served ?? true,
        serviceYears: Number(s.service_years || 0),
        serviceMonths: Number(s.service_months || 0),
        eosbAmount: Number(s.eosb_amount || 0),
        leaveBalancePayoutDays: Number(s.leave_balance_payout_days || 0),
        leaveBalancePayoutAmount: Number(s.leave_payout_amount || 0),
        pendingSalaryAmount: Number(s.pending_salary_amount || 0),
        loanDeductionAmount: Number(s.loan_deduction_amount || 0),
        assetClearanceComplete: Boolean(s.asset_clearance_complete),
        netSettlementAmount: Number(s.net_settlement_amount || 0),
        eosbNotes: s.notes || (s.calculation_snapshot?.statutory_policy ? `سياسة الاحتساب: ${s.calculation_snapshot.statutory_policy}` : ""),
        status: s.status || "draft",
      }));
    },
    enabled: isLive,
    staleTime: 15_000,
  });
}

// ============================================================================
// 15. COMPANY BANK ACCOUNTS HOOK (FOR WPS & DISBURSEMENTS)
// ============================================================================

export interface CompanyBankAccountRecord {
  id: string;
  companyId: string;
  bankName: string;
  accountName: string;
  iban: string;
  bankCode: string;
  swiftCode: string;
  currency: string;
  currentBalance: number;
  isPrimary: boolean;
}

export function useCompanyBankAccounts() {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.company.bankAccounts(),
    queryFn: async (): Promise<CompanyBankAccountRecord[]> => {
      if (!isLive) return [];
      const { data, error } = await (supabase as any)
        .from("company_bank_accounts")
        .select("*")
        .order("is_primary", { ascending: false });

      if (error) throw new Error(error.message);
      return (data || []).map((a: any) => ({
        id: a.id,
        companyId: a.company_id,
        bankName: a.bank_name || "",
        accountName: a.account_name || "",
        iban: a.iban || "",
        bankCode: a.bank_code || "",
        swiftCode: a.swift_code || "",
        currency: a.currency || "SAR",
        currentBalance: Number(a.current_balance || 0),
        isPrimary: Boolean(a.is_primary),
      }));
    },
    enabled: isLive,
    staleTime: 60_000,
  });
}

// ============================================================================
// 16. AUTHORITATIVE PAYROLL MUTATIONS HOOK
// ============================================================================

export function usePayrollEngineMutations() {
  const queryClient = useQueryClient();

  const initConfig = useCallback(
    async (companyId: string, config: Partial<CompanyPayrollConfig>) => {
      const { data, error } = await (supabase as any).rpc("init_company_payroll_config", {
        p_company_id: companyId,
        p_config: config,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const cutoff = Number((config as any).payroll_cutoff_day ?? config.payrollCutoffDay ?? 25);
        const payday = Number((config as any).payday ?? config.payday ?? 28);
        if (!Number.isInteger(cutoff) || cutoff < 1 || cutoff > 31) {
          throw new Error("يوم الإقفال الشهري غير صالح (يجب أن يكون بين 1 و 31)");
        }
        if (!Number.isInteger(payday) || payday < 1 || payday > 31) {
          throw new Error("يوم الصرف الشهري غير صالح (يجب أن يكون بين 1 و 31)");
        }

        const settingKey = `payroll_config:${companyId}`;
        const settingValue = {
          company_id: companyId,
          currency: config.currency ?? "SAR",
          timezone: config.timezone ?? "Asia/Riyadh",
          pay_frequency: config.payFrequency ?? "monthly",
          payroll_cutoff_day: cutoff,
          payday,
          calculation_basis: config.calculationBasis ?? "fixed_30_days",
          working_days_per_month: config.workingDaysPerMonth ?? 22,
          rounding_rule: config.roundingRule ?? "round_2",
          proration_policy: config.prorationPolicy ?? "fixed_30",
          overtime_treatment: config.overtimeTreatment ?? "statutory_article_107",
          unpaid_leave_treatment: config.unpaidLeaveTreatment ?? "fixed_30_basis",
          statutory_regime: config.statutoryRegime ?? "saudi_gosi",
          status: "active",
        };

        const { data: existingSetting, error: readSettingErr } = await (supabase as any)
          .from("org_settings")
          .select("id")
          .eq("key", settingKey)
          .maybeSingle();

        if (readSettingErr && !isMissingRpcOrTableError(readSettingErr)) {
          throw new Error(readSettingErr.message);
        }

        if (!readSettingErr) {
          const { error: writeSettingErr } = existingSetting?.id
            ? await (supabase as any)
                .from("org_settings")
                .update({ value: settingValue, updated_at: new Date().toISOString() })
                .eq("id", existingSetting.id)
            : await (supabase as any)
                .from("org_settings")
                .insert({ key: settingKey, value: settingValue });

          if (writeSettingErr) throw new Error(writeSettingErr.message);
        }

        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.config() });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.components() });
        return { ok: true, company_id: companyId };
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.config() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.components() });
      return data;
    },
    [queryClient]
  );

  const setEmployeeCompensation = useCallback(
    async (employeeId: string, compensation: Record<string, unknown>) => {
      const { data, error } = await (supabase as any).rpc("set_employee_compensation_atomic", {
        p_employee_id: employeeId,
        p_compensation: compensation,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: emp, error: empReadErr } = await (supabase as any)
          .from("employees")
          .select("id, bank_name, iban, payroll_group_id")
          .eq("id", employeeId)
          .maybeSingle();
        if (empReadErr) throw new Error(empReadErr.message);
        if (!emp) throw new Error("الموظف غير موجود");

        const effectiveFrom = String(
          compensation.effective_from ?? compensation.effectiveFrom ?? "",
        ).trim();
        if (!effectiveFrom) throw new Error("تاريخ سريان الراتب إلزامي");

        const basic = Number(compensation.basic_salary ?? compensation.basicSalary ?? NaN);
        const housing = Number(compensation.housing_allowance ?? compensation.housingAllowance ?? 0);
        const transport = Number(compensation.transport_allowance ?? compensation.transportAllowance ?? 0);
        const rawOther = compensation.other_allowances ?? compensation.otherAllowances ?? 0;
        const otherTotal = Array.isArray(rawOther)
          ? rawOther.reduce((sum: number, item: any) => sum + Number(item?.amount ?? 0), 0)
          : Number(rawOther || 0);

        if (!Number.isFinite(basic) || basic < 0) {
          throw new Error("الراتب الأساسي غير صالح أو سالب");
        }

        const { data: profile, error: profErr } = await (supabase as any)
          .from("salary_profiles")
          .insert({
            employee_id: employeeId,
            basic_salary: roundMoney2(basic),
            housing_allowance: roundMoney2(housing),
            transport_allowance: roundMoney2(transport),
            other_allowances: roundMoney2(otherTotal),
            effective_from: effectiveFrom,
            gosi_registered: Boolean(compensation.statutory_applicable ?? true),
            notes: typeof compensation.reason === "string" ? compensation.reason : "تحديث حزمة الراتب",
          })
          .select("id")
          .single();
        if (profErr) throw new Error(profErr.message);

        const totalSalary = roundMoney2(basic + housing + transport + otherTotal);
        const employeeUpdate: Record<string, unknown> = {
          basic_salary: roundMoney2(basic),
          total_salary: totalSalary,
          updated_at: new Date().toISOString(),
        };
        if (typeof compensation.bank_name === "string" && compensation.bank_name.trim()) {
          employeeUpdate.bank_name = compensation.bank_name.trim();
        }
        if (typeof compensation.iban === "string" && compensation.iban.trim()) {
          employeeUpdate.iban = compensation.iban.trim();
        }
        if (typeof compensation.payroll_group_id === "string" && compensation.payroll_group_id.trim()) {
          employeeUpdate.payroll_group_id = compensation.payroll_group_id.trim();
        }

        const { error: empUpdErr } = await (supabase as any)
          .from("employees")
          .update(employeeUpdate)
          .eq("id", employeeId);
        if (empUpdErr) throw new Error(empUpdErr.message);

        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.compensation(employeeId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.employees.detail(employeeId) });
        return {
          ok: true,
          compensation_version_id: profile?.id ?? null,
          version: 1,
          employee_id: employeeId,
        };
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.compensation(employeeId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.employees.detail(employeeId) });
      return data;
    },
    [queryClient]
  );

  const createRun = useCallback(
    async (companyId: string, payrollGroupId: string, year: number, month: number) => {
      const { data, error } = await (supabase as any).rpc("create_payroll_run_atomic", {
        p_company_id: companyId,
        p_payroll_group_id: payrollGroupId,
        p_year: year,
        p_month: month,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        if (year < 2000 || year > 2100 || month < 1 || month > 12) {
          throw new Error(`فترة الرواتب المحددة غير صالحة (${year}-${month})`);
        }

        let existingQuery = (supabase as any)
          .from("payroll_runs")
          .select("id, status")
          .eq("company_id", companyId)
          .eq("period_year", year)
          .eq("period_month", month);
        existingQuery = payrollGroupId
          ? existingQuery.eq("payroll_group_id", payrollGroupId)
          : existingQuery.is("payroll_group_id", null);

        const { data: existing, error: exErr } = await existingQuery.maybeSingle();
        if (exErr) throw new Error(exErr.message);

        if (existing?.id) {
          if (existing.status === "locked" || existing.status === "paid") {
            throw new Error("مسيّر الرواتب لهذا الشهر مقفل بالفعل ولا يمكن إعادة إنشائه");
          }
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
          return { ok: true, payroll_run_id: existing.id, status: existing.status, already_exists: true };
        }

        let calculationBasis = "fixed_30_days";
        let currency = "SAR";
        if (payrollGroupId) {
          const { data: group, error: groupErr } = await (supabase as any)
            .from("payroll_groups")
            .select("calculation_basis, currency")
            .eq("id", payrollGroupId)
            .maybeSingle();
          if (groupErr) throw new Error(groupErr.message);
          if (group?.calculation_basis) calculationBasis = group.calculation_basis;
          if (group?.currency) currency = group.currency;
        }

        const daysInPeriod = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const periodEnd = `${year}-${String(month).padStart(2, "0")}-${String(daysInPeriod).padStart(2, "0")}`;

        const { data: created, error: createErr } = await (supabase as any)
          .from("payroll_runs")
          .insert({
            company_id: companyId,
            payroll_group_id: payrollGroupId || null,
            period_year: year,
            period_month: month,
            period_end: periodEnd,
            calculation_basis: calculationBasis,
            currency,
            status: "draft",
          })
          .select("id, status")
          .single();
        if (createErr) throw new Error(createErr.message);

        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
        return { ok: true, payroll_run_id: created.id, status: created.status || "draft", already_exists: false };
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
      return data;
    },
    [queryClient]
  );

  const calculateRun = useCallback(
    async (runId: string) => {
      const { data, error } = await (supabase as any).rpc("calculate_payroll_run_atomic", {
        p_payroll_run_id: runId,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: run, error: runErr } = await (supabase as any)
          .from("payroll_runs")
          .select("id, company_id, payroll_group_id, period_year, period_month, status")
          .eq("id", runId)
          .maybeSingle();
        if (runErr) throw new Error(runErr.message);
        if (!run) throw new Error("مسيّر الرواتب غير موجود");
        if (run.status === "locked" || run.status === "paid") {
          throw new Error("المسير مقفل أو مدفوع؛ لا يمكن إعادة احتسابه");
        }

        let empQuery = (supabase as any)
          .from("employees")
          .select("id, basic_salary, total_salary, nationality, status")
          .in("status", ["active", "on_leave"]);
        if (run.company_id) empQuery = empQuery.eq("company_id", run.company_id);
        if (run.payroll_group_id) empQuery = empQuery.eq("payroll_group_id", run.payroll_group_id);

        const { data: employees, error: empErr } = await empQuery;
        if (empErr) throw new Error(empErr.message);

        const empIds = (employees || []).map((e: any) => e.id);
        let profilesByEmp = new Map<string, any>();
        let loansByEmp = new Map<string, number>();

        if (empIds.length > 0) {
          const [{ data: profiles, error: profErr }, { data: activeLoans, error: loanErr }] = await Promise.all([
            (supabase as any)
              .from("salary_profiles")
              .select("employee_id, basic_salary, housing_allowance, transport_allowance, other_allowances, effective_from")
              .in("employee_id", empIds)
              .order("effective_from", { ascending: false }),
            (supabase as any)
              .from("loans")
              .select("employee_id, monthly_installment, remaining_balance")
              .in("employee_id", empIds)
              .eq("status", "active"),
          ]);
          if (profErr) throw new Error(profErr.message);
          if (loanErr) throw new Error(loanErr.message);

          for (const p of profiles || []) {
            if (!profilesByEmp.has(p.employee_id)) profilesByEmp.set(p.employee_id, p);
          }
          for (const l of activeLoans || []) {
            const inst = Math.min(Number(l.monthly_installment ?? 0), Number(l.remaining_balance ?? 0));
            if (inst > 0) {
              loansByEmp.set(l.employee_id, roundMoney2((loansByEmp.get(l.employee_id) ?? 0) + inst));
            }
          }
        }

        const detailRows: Record<string, unknown>[] = [];
        let totalBasic = 0;
        let totalAllowances = 0;
        let totalDeductions = 0;
        let totalNet = 0;
        let totalEmployerGosi = 0;

        for (const emp of employees || []) {
          const prof = profilesByEmp.get(emp.id);
          const basic = roundMoney2(Number(prof?.basic_salary ?? emp.basic_salary ?? 0));
          const housing = roundMoney2(Number(prof?.housing_allowance ?? 0));
          const transport = roundMoney2(Number(prof?.transport_allowance ?? 0));
          const other = roundMoney2(
            Number(prof?.other_allowances ?? Math.max(0, Number(emp.total_salary ?? 0) - basic - housing - transport)),
          );
          const gross = roundMoney2(basic + housing + transport + other);
          const gosiBase = Math.min(45000, basic + housing);
          const saudi = isSaudiNationality(emp.nationality);
          const gosiEmployee = saudi ? roundMoney2(gosiBase * 0.0975) : 0;
          const gosiEmployer = saudi ? roundMoney2(gosiBase * 0.1175) : roundMoney2(gosiBase * 0.02);
          const loanDed = roundMoney2(loansByEmp.get(emp.id) ?? 0);
          const empDeductions = roundMoney2(gosiEmployee + loanDed);
          const net = roundMoney2(Math.max(0, gross - empDeductions));

          totalBasic = roundMoney2(totalBasic + basic);
          totalAllowances = roundMoney2(totalAllowances + housing + transport + other);
          totalDeductions = roundMoney2(totalDeductions + empDeductions);
          totalNet = roundMoney2(totalNet + net);
          totalEmployerGosi = roundMoney2(totalEmployerGosi + gosiEmployer);

          detailRows.push({
            payroll_run_id: runId,
            employee_id: emp.id,
            basic_salary: basic,
            housing_allowance: housing,
            transport_allowance: transport,
            other_allowances: other,
            overtime_amount: 0,
            overtime_hours: 0,
            bonus_amount: 0,
            gosi_employee: gosiEmployee,
            gosi_employee_deduction: gosiEmployee,
            gosi_employer: gosiEmployer,
            loan_deduction: loanDed,
            loan_deductions: loanDed,
            absence_deductions: 0,
            absence_late_deduction: 0,
            unpaid_leave_deduction: 0,
            other_deductions: 0,
            income_tax: 0,
            total_deductions: empDeductions,
            gross_salary: gross,
            net_salary: net,
            working_days: 30,
            absent_days: 0,
          });
        }

        const { error: delErr } = await (supabase as any)
          .from("payroll_details")
          .delete()
          .eq("payroll_run_id", runId);
        if (delErr) throw new Error(delErr.message);

        if (detailRows.length > 0) {
          const { error: insErr } = await (supabase as any)
            .from("payroll_details")
            .insert(detailRows);
          if (insErr) throw new Error(insErr.message);
        }

        const { error: updErr } = await (supabase as any)
          .from("payroll_runs")
          .update({
            status: "calculated",
            total_employees: detailRows.length,
            total_basic_salary: totalBasic,
            total_allowances: totalAllowances,
            total_overtime_amount: 0,
            total_deductions: totalDeductions,
            total_net_salary: totalNet,
            total_employer_gosi: totalEmployerGosi,
          })
          .eq("id", runId);
        if (updErr) throw new Error(updErr.message);

        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.employees(runId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.exceptions(runId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
        return {
          ok: true,
          payroll_run_id: runId,
          status: "calculated",
          total_employees: detailRows.length,
          total_net_salary: totalNet,
        };
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.employees(runId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.exceptions(runId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
      return data;
    },
    [queryClient]
  );

  const approveRun = useCallback(
    async (runId: string, note: string = "") => {
      const { data, error } = await (supabase as any).rpc("approve_payroll_run_atomic", {
        p_payroll_run_id: runId,
        p_note: note,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: run, error: runErr } = await (supabase as any)
          .from("payroll_runs")
          .select("id, status")
          .eq("id", runId)
          .maybeSingle();
        if (runErr) throw new Error(runErr.message);
        if (!run) throw new Error("مسيّر الرواتب غير موجود");
        if (!["draft", "calculated", "under_review", "ready_for_review"].includes(run.status)) {
          throw new Error(`لا يمكن اعتماد مسيّر في الحالة الحالية (${run.status})`);
        }

        const { error: updErr } = await (supabase as any)
          .from("payroll_runs")
          .update({ status: "approved" })
          .eq("id", runId);
        if (updErr) throw new Error(updErr.message);

        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
        return { ok: true, payroll_run_id: runId, status: "approved" };
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
      return data;
    },
    [queryClient]
  );

  const lockRun = useCallback(
    async (runId: string) => {
      const { data, error } = await (supabase as any).rpc("lock_payroll_run_atomic", {
        p_payroll_run_id: runId,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: run, error: runErr } = await (supabase as any)
          .from("payroll_runs")
          .select("id, status, locked_at")
          .eq("id", runId)
          .maybeSingle();
        if (runErr) throw new Error(runErr.message);
        if (!run) throw new Error("مسيّر الرواتب غير موجود");
        if (run.status === "paid") {
          throw new Error("لا يمكن قفل مسيّر تم صرفه بالفعل");
        }

        const { count: detailsCount, error: detErr } = await (supabase as any)
          .from("payroll_details")
          .select("id", { count: "exact", head: true })
          .eq("payroll_run_id", runId);
        if (detErr) throw new Error(detErr.message);
        if (!detailsCount) throw new Error("المسيّر لا يحتوي تفاصيل");

        const { error: updErr } = await (supabase as any)
          .from("payroll_runs")
          .update({ status: "locked", locked_at: run.locked_at || new Date().toISOString() })
          .eq("id", runId);
        if (updErr) throw new Error(updErr.message);

        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.loans() });
        return { ok: true, payroll_run_id: runId, status: "locked" };
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.loans() });
      return data;
    },
    [queryClient]
  );

  const reopenRun = useCallback(
    async (runId: string, reason: string) => {
      const { data, error } = await (supabase as any).rpc("reopen_payroll_run_atomic", {
        p_payroll_run_id: runId,
        p_reason: reason,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        if (!reason || reason.trim().length < 10) {
          throw new Error("يرجى تقديم سبب توضيحي واضح لإعادة فتح المسيّر المقفل (10 أحرف على الأقل)");
        }
        const { data: run, error: runErr } = await (supabase as any)
          .from("payroll_runs")
          .select("id, status")
          .eq("id", runId)
          .maybeSingle();
        if (runErr) throw new Error(runErr.message);
        if (!run) throw new Error("مسيّر الرواتب غير موجود");
        if (run.status === "paid") {
          throw new Error("لا يمكن إعادة فتح مسيّر تم صرفه بنكياً وتسويته بالكامل");
        }

        const { error: updErr } = await (supabase as any)
          .from("payroll_runs")
          .update({ status: "draft", locked_at: null })
          .eq("id", runId);
        if (updErr) throw new Error(updErr.message);

        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
        return { ok: true, payroll_run_id: runId, status: "draft" };
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
      return data;
    },
    [queryClient]
  );

  const prepareBankBatch = useCallback(
    async (runId: string, bankAccountId: string) => {
      const { data, error } = await (supabase as any).rpc("prepare_bank_transfer_batch_atomic", {
        p_payroll_run_id: runId,
        p_bank_account_id: bankAccountId,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: run, error: runErr } = await (supabase as any)
          .from("payroll_runs")
          .select("id, status, period_year, period_month")
          .eq("id", runId)
          .maybeSingle();
        if (runErr) throw new Error(runErr.message);
        if (!run) throw new Error("مسيّر الرواتب غير موجود");
        if (!["approved", "locked", "confirmed_locked"].includes(run.status)) {
          throw new Error(
            `لا يمكن إعداد ملف التحويل البنكي إلا بعد اعتماد المسيّر أو قفله رسمياً (الحالة الحالية: ${run.status})`,
          );
        }

        const [{ data: details, error: detErr }, { data: existingPayments, error: payReadErr }] = await Promise.all([
          (supabase as any)
            .from("payroll_details")
            .select("employee_id, net_salary, employees(iban, bank_name)")
            .eq("payroll_run_id", runId),
          (supabase as any)
            .from("payroll_payments")
            .select("employee_id, status")
            .eq("payroll_run_id", runId),
        ]);
        if (detErr) throw new Error(detErr.message);
        if (payReadErr) throw new Error(payReadErr.message);

        const paidEmployees = new Set(
          (existingPayments || []).filter((p: any) => p.status === "paid").map((p: any) => p.employee_id),
        );
        const batchNo = `WPS-${run.period_year}-${String(run.period_month).padStart(2, "0")}-${crypto.randomUUID().slice(0, 6)}`;
        const payable = (details || []).filter(
          (d: any) => Number(d.net_salary ?? 0) > 0 && !paidEmployees.has(d.employee_id),
        );

        if (payable.length > 0) {
          const rowsToUpsert = payable.map((d: any) => ({
            payroll_run_id: runId,
            employee_id: d.employee_id,
            bank_account_id: bankAccountId || null,
            batch_no: batchNo,
            net_amount: roundMoney2(Number(d.net_salary ?? 0)),
            iban: d.employees?.iban ?? null,
            bank_name: d.employees?.bank_name ?? null,
            status: "pending",
          }));
          const { error: upsertErr } = await (supabase as any)
            .from("payroll_payments")
            .upsert(rowsToUpsert, { onConflict: "payroll_run_id,employee_id" });
          if (upsertErr) throw new Error(upsertErr.message);
        }

        const totalAmount = roundMoney2(
          payable.reduce((sum: number, d: any) => sum + Number(d.net_salary ?? 0), 0),
        );
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.batches() });
        return {
          ok: true,
          batch_id: batchNo,
          batch_number: batchNo,
          total_count: payable.length,
          total_amount: totalAmount,
        };
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.batches() });
      return data;
    },
    [queryClient]
  );

  const confirmDisbursement = useCallback(
    async (runId: string, bankReference: string, bankAccountId?: string) => {
      const { data, error } = await (supabase as any).rpc("confirm_payroll_disbursement_atomic", {
        p_payroll_run_id: runId,
        p_bank_reference: bankReference,
        p_bank_account_id: bankAccountId || null,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const trimmedRef = (bankReference || "").trim();
        if (trimmedRef.length < 3) {
          throw new Error("يرجى إدخال مرجع التحويل البنكي الصحيح للعملية");
        }

        const { data: run, error: runErr } = await (supabase as any)
          .from("payroll_runs")
          .select("id, status, total_net_salary")
          .eq("id", runId)
          .maybeSingle();
        if (runErr) throw new Error(runErr.message);
        if (!run) throw new Error("مسيّر الرواتب غير موجود");

        if (run.status === "paid") {
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
          return { ok: true, payroll_run_id: runId, payment_status: "paid" };
        }

        const { data: payments, error: payErr } = await (supabase as any)
          .from("payroll_payments")
          .select("id, net_amount")
          .eq("payroll_run_id", runId);
        if (payErr) throw new Error(payErr.message);

        const totalAmount =
          (payments || []).length > 0
            ? roundMoney2((payments || []).reduce((sum: number, p: any) => sum + Number(p.net_amount ?? 0), 0))
            : roundMoney2(Number(run.total_net_salary ?? 0));

        if (bankAccountId) {
          const { data: account, error: accErr } = await (supabase as any)
            .from("company_bank_accounts")
            .select("id, current_balance")
            .eq("id", bankAccountId)
            .maybeSingle();
          if (accErr) throw new Error(accErr.message);
          if (!account) throw new Error("الحساب البنكي غير موجود أو غير مصرح به");
          if (Number(account.current_balance ?? 0) < totalAmount) {
            throw new Error("الرصيد الدفتري للحساب البنكي لا يغطي مبلغ التحويل");
          }
          const { error: debitErr } = await (supabase as any)
            .from("company_bank_accounts")
            .update({ current_balance: roundMoney2(Number(account.current_balance) - totalAmount) })
            .eq("id", bankAccountId);
          if (debitErr) throw new Error(debitErr.message);
        }

        const nowIso = new Date().toISOString();
        if ((payments || []).length > 0) {
          const { error: payUpdErr } = await (supabase as any)
            .from("payroll_payments")
            .update({
              status: "paid",
              bank_account_id: bankAccountId || null,
              batch_no: trimmedRef,
              reference: trimmedRef,
              paid_at: nowIso,
              failure_reason: null,
            })
            .eq("payroll_run_id", runId);
          if (payUpdErr) throw new Error(payUpdErr.message);
        }

        const { error: runUpdErr } = await (supabase as any)
          .from("payroll_runs")
          .update({ status: "paid", paid_at: nowIso })
          .eq("id", runId);
        if (runUpdErr) throw new Error(runUpdErr.message);

        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
        await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
        return { ok: true, payroll_run_id: runId, payment_status: "paid" };
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
      await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
      return data;
    },
    [queryClient]
  );

  const validateWpsExport = useCallback(
    async (runId: string) => {
      const { data, error } = await (supabase as any).rpc("validate_payroll_wps_export", {
        p_payroll_run_id: runId,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: run, error: runErr } = await (supabase as any)
          .from("payroll_runs")
          .select("id, company_id, period_year, period_month, status, currency")
          .eq("id", runId)
          .maybeSingle();
        if (runErr) throw new Error(runErr.message);
        if (!run) throw new Error("مسيّر الرواتب غير موجود");
        if (!["approved", "locked", "confirmed_locked", "paid"].includes(run.status)) {
          throw new Error(
            `لا يمكن تصدير ملف حماية الأجور (WPS) إلا بعد اعتماد المسيّر أو قفله رسمياً (الحالة الحالية: ${run.status})`,
          );
        }

        let establishmentId = "";
        if (run.company_id) {
          const { data: comp, error: compErr } = await (supabase as any)
            .from("companies")
            .select("cr_number, unified_number, tax_number, labor_office_number")
            .eq("id", run.company_id)
            .maybeSingle();
          if (compErr) throw new Error(compErr.message);
          establishmentId = String(
            comp?.cr_number || comp?.unified_number || comp?.tax_number || comp?.labor_office_number || "",
          ).trim();
        }
        if (!establishmentId || establishmentId === "1010892341") {
          throw new Error(
            "رقم المنشأة / السجل التجاري غير محدد في إعدادات المنشأة. يرجى ضبط السجل التجاري المعتمد أولاً.",
          );
        }

        const { data: accounts, error: accErr } = await (supabase as any)
          .from("company_bank_accounts")
          .select("*")
          .order("is_primary", { ascending: false })
          .limit(1);
        if (accErr) throw new Error(accErr.message);
        const primaryAccount = (accounts || [])[0];
        if (!primaryAccount) {
          throw new Error(
            "لا يوجد حساب بنكي مسجل للمنشأة. يرجى تهيئة الحساب البنكي الرئيسي قبل تصدير ملف WPS.",
          );
        }

        const ibanClean = String(primaryAccount.iban || "").replace(/\s+/g, "").toUpperCase();
        const bankCode = String(
          primaryAccount.bank_code ||
            primaryAccount.swift_code ||
            (ibanClean.startsWith("SA") && ibanClean.length >= 6 ? ibanClean.slice(4, 6) : ""),
        ).trim();
        if (!bankCode || bankCode === "NCBKSA") {
          throw new Error(
            "رمز البنك للمنشأة غير محدد في الحساب البنكي المعتمد. يرجى تهيئة رمز البنك للحساب البنكي الرئيسي.",
          );
        }

        const { data: details, error: detErr } = await (supabase as any)
          .from("payroll_details")
          .select("net_salary, employees(employee_no, full_name, first_name_ar, last_name_ar, iban)")
          .eq("payroll_run_id", runId);
        if (detErr) throw new Error(detErr.message);

        const payable = (details || []).filter((d: any) => Number(d.net_salary ?? 0) > 0);
        if (!payable.length) {
          throw new Error("لا توجد سجلات رواتب موظفين جاهزة للدفع في هذا المسيّر");
        }

        const invalidEmp = payable.find((d: any) => {
          const empIban = String(d.employees?.iban ?? "").trim();
          return !empIban || empIban.length < 15 || empIban.includes("SA0000000000000000000000");
        });
        if (invalidEmp) {
          const name =
            invalidEmp.employees?.full_name ||
            `${invalidEmp.employees?.first_name_ar ?? ""} ${invalidEmp.employees?.last_name_ar ?? ""}`.trim() ||
            "—";
          const empNo = invalidEmp.employees?.employee_no || "—";
          throw new Error(
            `بيانات الآيبان البنكي غير مكتملة أو غير صالحة للموظف: ${name} (${empNo}). يُمنع تصدير ملف WPS بآيبان وهمي أو مفقود.`,
          );
        }

        const totalNetAmount = roundMoney2(
          payable.reduce((sum: number, d: any) => sum + Number(d.net_salary ?? 0), 0),
        );

        return {
          ok: true,
          can_export: true,
          establishment_id: establishmentId,
          employer_bank_code: bankCode,
          total_employees: payable.length,
          total_net_amount: totalNetAmount,
          currency: run.currency || "SAR",
          payroll_period: `${run.period_year}${String(run.period_month).padStart(2, "0")}`,
        };
      }
      return data as {
        ok: boolean;
        can_export: boolean;
        establishment_id: string;
        employer_bank_code: string;
        total_employees: number;
        total_net_amount: number;
        currency: string;
        payroll_period: string;
      };
    },
    []
  );

  return {
    initConfig,
    setEmployeeCompensation,
    createRun,
    calculateRun,
    approveRun,
    lockRun,
    reopenRun,
    prepareBankBatch,
    confirmDisbursement,
    validateWpsExport,
  };
}
