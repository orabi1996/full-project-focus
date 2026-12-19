import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ARTICLE_80_LEGAL_CITATION_AR,
  calculateEOSB,
  type SeparationReason,
  type SeparationType,
  type TerminationType,
} from "../utils/eosb-calculator";
import { assertRole, round2 } from "./guards";

export type { SeparationType, SeparationReason, TerminationType };

export interface SettlementInput {
  employeeId: string;
  terminationDate: string;
  separationType: SeparationType;
  unpaidLeaveDays?: number;
  pendingSalaryAmount?: number;
  notes?: string;
  noticePeriodServed?: boolean;
  assetClearanceComplete?: boolean;
}

export interface SettlementCalculationPreview {
  ok: boolean;
  employeeId: string;
  employeeNo: string;
  employeeName: string;
  hireDate: string;
  terminationDate: string;
  separationType: SeparationType;
  serviceYears: number;
  serviceMonths: number;
  serviceDays: number;
  totalServiceYearsDecimal: number;
  totalMonthlyWage: number;
  dailyRate: number;
  calculationBasis: string;
  grossEosb: number;
  resignationMultiplier: number;
  eosbAmount: number;
  leaveBalancePayoutDays: number;
  leavePayoutAmount: number;
  pendingSalaryAmount: number;
  loanDeductionAmount: number;
  netSettlementAmount: number;
  legalCitationAr?: string;
  calculationSnapshot: Record<string, string | number | boolean | null>;
}

function parseIsoDateParts(value?: string | null): { year: number; month: number; day: number } | null {
  if (!value || typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim().slice(0, 10));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Computes prorated pending salary for worked days in the exit month up to exitDate
 * using the Saudi 30-day statutory basis: `(totalSalary / 30) * workedDaysInExitMonth`.
 * Respects explicit `overridePendingSalaryAmount` when provided.
 */
export function calculatePendingExitMonthSalary(
  totalSalary: number,
  exitDate: string,
  hireDate?: string | null,
  overridePendingSalaryAmount?: number,
): { workedDaysInExitMonth: number; pendingSalaryAmount: number } {
  if (
    overridePendingSalaryAmount !== undefined &&
    Number.isFinite(overridePendingSalaryAmount) &&
    overridePendingSalaryAmount >= 0
  ) {
    return {
      workedDaysInExitMonth: 0,
      pendingSalaryAmount: round2(overridePendingSalaryAmount),
    };
  }
  if (!Number.isFinite(totalSalary) || totalSalary <= 0) {
    return { workedDaysInExitMonth: 0, pendingSalaryAmount: 0 };
  }
  const exitParts = parseIsoDateParts(exitDate);
  if (!exitParts) {
    return { workedDaysInExitMonth: 0, pendingSalaryAmount: 0 };
  }

  let startDay = 1;
  const hireParts = parseIsoDateParts(hireDate);
  if (hireParts) {
    const hireIso = `${String(hireParts.year).padStart(4, "0")}-${String(hireParts.month).padStart(2, "0")}-${String(hireParts.day).padStart(2, "0")}`;
    const exitIso = `${String(exitParts.year).padStart(4, "0")}-${String(exitParts.month).padStart(2, "0")}-${String(exitParts.day).padStart(2, "0")}`;
    if (hireIso > exitIso) {
      return { workedDaysInExitMonth: 0, pendingSalaryAmount: 0 };
    }
    if (hireParts.year === exitParts.year && hireParts.month === exitParts.month) {
      startDay = hireParts.day;
    }
  }

  const rawWorkedDays = exitParts.day - startDay + 1;
  const workedDaysInExitMonth = Math.min(30, Math.max(0, rawWorkedDays));
  const pendingSalaryAmount = round2((totalSalary / 30) * workedDaysInExitMonth);
  return { workedDaysInExitMonth, pendingSalaryAmount };
}

/**
 * Authoritative Server-Side Settlement Preview Calculation.
 * The browser never calculates money amounts; this server function provides the explainable preview.
 */
export const calculateSettlementServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: SettlementInput) => {
    if (!input.employeeId) throw new Error("الموظف مطلوب");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.terminationDate)) throw new Error("تاريخ غير صالح");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [
      "super_admin",
      "org_admin",
      "hr_manager",
      "payroll_officer",
      "finance_officer",
    ]);

    // Try authoritative RPC first
    const rpcRes = await supabase.rpc("calculate_final_settlement_atomic", {
      p_employee_id: data.employeeId,
      p_termination_date: data.terminationDate,
      p_separation_type: data.separationType,
      p_unpaid_leave_days: data.unpaidLeaveDays ?? 0,
    });

    if (!rpcRes.error && rpcRes.data?.ok) {
      const res = rpcRes.data;
      const isWithCause = data.separationType === "termination_with_cause";
      const totalMonthlyWage = Number(res.total_monthly_wage);
      const rpcPendingSalary = Number(res.pending_salary_amount || 0);
      const pendingCalc =
        data.pendingSalaryAmount !== undefined
          ? calculatePendingExitMonthSalary(
              totalMonthlyWage,
              String(res.termination_date || data.terminationDate),
              res.hire_date ? String(res.hire_date) : null,
              data.pendingSalaryAmount,
            )
          : rpcPendingSalary > 0
            ? { workedDaysInExitMonth: 0, pendingSalaryAmount: round2(rpcPendingSalary) }
            : calculatePendingExitMonthSalary(
                totalMonthlyWage,
                String(res.termination_date || data.terminationDate),
                res.hire_date ? String(res.hire_date) : null,
              );
      const eosbAmount = isWithCause ? 0 : Number(res.eosb_amount);
      const resignationMultiplier = isWithCause ? 0 : Number(res.resignation_multiplier);
      const leavePayoutAmount = Number(res.leave_payout_amount);
      const loanDeductionAmount = Number(res.loan_deduction_amount);
      const netSettlementAmount = round2(
        Math.max(
          0,
          eosbAmount + leavePayoutAmount + pendingCalc.pendingSalaryAmount - loanDeductionAmount,
        ),
      );
      const legalCitationAr = isWithCause
        ? ARTICLE_80_LEGAL_CITATION_AR
        : data.separationType === "resignation"
          ? "المادة 85 من نظام العمل السعودي — استحقاق مكافأة نهاية الخدمة المتدرج عند الاستقالة"
          : "المادة 84 من نظام العمل السعودي — استحقاق مكافأة نهاية الخدمة كاملة";

      return {
        ok: true,
        employeeId: res.employee_id,
        employeeNo: res.employee_no,
        employeeName: res.employee_name,
        hireDate: res.hire_date,
        terminationDate: res.termination_date,
        separationType: (res.separation_type || data.separationType) as SeparationType,
        serviceYears: res.service_years,
        serviceMonths: res.service_months,
        serviceDays: res.service_days,
        totalServiceYearsDecimal: Number(res.total_service_years_decimal),
        totalMonthlyWage,
        dailyRate: Number(res.daily_rate),
        calculationBasis: res.calculation_basis,
        grossEosb: Number(res.gross_eosb),
        resignationMultiplier,
        eosbAmount,
        leaveBalancePayoutDays: Number(res.leave_balance_payout_days),
        leavePayoutAmount,
        pendingSalaryAmount: pendingCalc.pendingSalaryAmount,
        loanDeductionAmount,
        netSettlementAmount,
        legalCitationAr,
        calculationSnapshot: {
          ...(res.calculation_snapshot || {}),
          pending_salary_amount: pendingCalc.pendingSalaryAmount,
          worked_days_in_exit_month: pendingCalc.workedDaysInExitMonth,
          eosb_amount: eosbAmount,
          resignation_multiplier: resignationMultiplier,
          net_settlement_amount: netSettlementAmount,
          legal_citation_ar: legalCitationAr,
        },
      };
    }

    // Fallback: Authoritative Server Computation with Database Date & Policy Semantics
    const { data: employee, error: empErr } = await supabase
      .from("employees")
      .select("id, company_id, employee_no, first_name_ar, last_name_ar, full_name, hire_date, basic_salary, housing_allowance, transport_allowance, total_salary")
      .eq("id", data.employeeId)
      .maybeSingle();
    if (empErr || !employee) throw new Error("تعذر قراءة بيانات الموظف المعتمدة من النظام");

    // Fetch effective compensation version
    const { data: compVersion } = await supabase
      .from("employee_compensation_versions")
      .select("*")
      .eq("employee_id", data.employeeId)
      .eq("status", "approved")
      .lte("effective_from", data.terminationDate)
      .order("effective_from", { ascending: false })
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();

    const basic = compVersion ? Number(compVersion.basic_salary) : Number(employee.basic_salary || 0);
    const housing = compVersion ? Number(compVersion.housing_allowance) : Number(employee.housing_allowance || 0);
    const transport = compVersion ? Number(compVersion.transport_allowance) : Number(employee.transport_allowance || 0);
    const totalWage = basic + housing + transport || Number(employee.total_salary || 0);

    if (totalWage <= 0) {
      throw new Error("تعذر احتساب مكافأة نهاية الخدمة: لا توجد حزمة راتب معتمدة للموظف");
    }

    // Read company payroll config for calculation basis
    const { data: config } = await supabase
      .from("company_payroll_configs")
      .select("calculation_basis, currency")
      .eq("company_id", employee.company_id)
      .maybeSingle();

    const calcBasis = config?.calculation_basis || "fixed_30_days";
    let dailyRate = totalWage / 30.0;
    if (calcBasis === "actual_days") {
      const parts = data.terminationDate.split("-");
      const daysInMonth = new Date(Number(parts[0]), Number(parts[1]), 0).getDate();
      dailyRate = totalWage / daysInMonth;
    } else if (calcBasis === "working_days_22") {
      dailyRate = totalWage / 22.0;
    }

    // Leave balance (Blocking exception if missing)
    const { data: balances, error: balErr } = await supabase
      .from("leave_balances")
      .select("accrued_days, used_days, reserved_days, carried_over_days")
      .eq("employee_id", data.employeeId);

    if (balErr || !balances || balances.length === 0) {
      throw new Error("تعذر احتساب مخالصة نهاية الخدمة: سجل رصيد الإجازات غير متوفر في النظام للموظف (Blocking Exception)");
    }

    const unusedDays = (balances ?? []).reduce(
      (sum: number, b: any) =>
        sum +
        Math.max(
          0,
          Number(b.accrued_days ?? 0) +
            Number(b.carried_over_days ?? 0) -
            Number(b.used_days ?? 0) -
            Number(b.reserved_days ?? 0),
        ),
      0,
    );
    const leavePayout = round2(unusedDays * dailyRate);

    // Active loans
    const { data: openLoans } = await supabase
      .from("loans")
      .select("outstanding_amount, remaining_balance")
      .eq("employee_id", data.employeeId)
      .eq("status", "active");

    const loanBalance = (openLoans ?? []).reduce(
      (sum: number, l: any) => sum + Number(l.remaining_balance ?? l.outstanding_amount ?? 0),
      0,
    );

    const eosb = calculateEOSB({
      totalMonthlyWage: totalWage,
      startDate: String(employee.hire_date).slice(0, 10),
      endDate: data.terminationDate,
      separationType: data.separationType,
      unpaidLeaveDays: data.unpaidLeaveDays ?? 0,
    });

    const { workedDaysInExitMonth, pendingSalaryAmount } = calculatePendingExitMonthSalary(
      totalWage,
      data.terminationDate,
      employee.hire_date ? String(employee.hire_date).slice(0, 10) : null,
      data.pendingSalaryAmount,
    );

    const net = round2(
      Math.max(0, eosb.finalEOSBAmount + leavePayout + pendingSalaryAmount - loanBalance),
    );

    const snapshot = {
      employee_id: employee.id,
      employee_no: employee.employee_no,
      hire_date: employee.hire_date,
      termination_date: data.terminationDate,
      separation_type: data.separationType,
      service_years: eosb.serviceYears,
      service_months: eosb.serviceMonths,
      service_days: eosb.serviceDays,
      total_service_years_decimal: eosb.totalServiceYearsDecimal,
      total_monthly_wage: totalWage,
      daily_rate: round2(dailyRate),
      calculation_basis: calcBasis,
      gross_eosb: eosb.baseEOSB,
      resignation_multiplier: eosb.resignationMultiplier,
      eosb_amount: eosb.finalEOSBAmount,
      unused_leave_days: unusedDays,
      leave_payout_amount: leavePayout,
      worked_days_in_exit_month: workedDaysInExitMonth,
      pending_salary_amount: pendingSalaryAmount,
      loan_deduction_amount: round2(loanBalance),
      net_settlement_amount: net,
      legal_citation_ar: eosb.legalCitationAr,
      policy_version:
        data.separationType === "termination_with_cause"
          ? "SA_LABOR_LAW_ARTICLE_80"
          : "SA_LABOR_LAW_ARTICLES_84_85",
      calculated_at: new Date().toISOString(),
      calculated_by: context.userId,
    };

    return {
      ok: true,
      employeeId: employee.id,
      employeeNo: employee.employee_no || "",
      employeeName: `${employee.first_name_ar || ''} ${employee.last_name_ar || ''}`.trim() || employee.full_name,
      hireDate: employee.hire_date,
      terminationDate: data.terminationDate,
      separationType: data.separationType,
      serviceYears: eosb.serviceYears,
      serviceMonths: eosb.serviceMonths,
      serviceDays: eosb.serviceDays,
      totalServiceYearsDecimal: eosb.totalServiceYearsDecimal,
      totalMonthlyWage: totalWage,
      dailyRate: round2(dailyRate),
      calculationBasis: calcBasis,
      grossEosb: eosb.baseEOSB,
      resignationMultiplier: eosb.resignationMultiplier,
      eosbAmount: eosb.finalEOSBAmount,
      leaveBalancePayoutDays: unusedDays,
      leavePayoutAmount: leavePayout,
      pendingSalaryAmount,
      loanDeductionAmount: round2(loanBalance),
      netSettlementAmount: net,
      legalCitationAr: eosb.legalCitationAr,
      calculationSnapshot: snapshot,
    };
  });

/**
 * Computes end-of-service benefit plus unused-leave payout from live records
 * and persists the settlement. Role-checked server-side.
 * The client cannot submit arbitrary monetary amounts.
 */
export const createSettlementServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: SettlementInput) => {
    if (!input.employeeId) throw new Error("الموظف مطلوب");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.terminationDate)) throw new Error("تاريخ غير صالح");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [
      "super_admin",
      "org_admin",
      "hr_manager",
      "payroll_officer",
      "finance_officer",
    ]);

    // Try authoritative RPC first
    const rpcRes = await supabase.rpc("create_final_settlement_atomic", {
      p_params: {
        employee_id: data.employeeId,
        termination_date: data.terminationDate,
        separation_type: data.separationType,
        notes: data.notes || null,
        notice_period_served: data.noticePeriodServed ?? true,
        asset_clearance_complete: data.assetClearanceComplete ?? false,
      },
    });

    if (!rpcRes.error && rpcRes.data?.ok) {
      return {
        settlementId: rpcRes.data.settlement_id,
        netSettlement: Number(rpcRes.data.net_settlement_amount),
        status: rpcRes.data.status,
      };
    }

    // Fallback: Perform server calculation and insert
    const calc = await (calculateSettlementServer as any)({ data, context });

    const { data: inserted, error: insertError } = await supabase
      .from("settlements")
      .insert({
        employee_id: data.employeeId,
        termination_date: data.terminationDate,
        separation_type: data.separationType,
        service_years: calc.serviceYears,
        service_months: calc.serviceMonths,
        eosb_amount: calc.eosbAmount,
        leave_balance_payout_days: calc.leaveBalancePayoutDays,
        leave_payout_amount: calc.leavePayoutAmount,
        loan_deduction_amount: calc.loanDeductionAmount,
        net_settlement_amount: calc.netSettlementAmount,
        notice_period_served: data.noticePeriodServed ?? true,
        asset_clearance_complete: data.assetClearanceComplete ?? false,
        calculation_snapshot: calc.calculationSnapshot,
        notes: data.notes || null,
        status: "draft",
      })
      .select("id")
      .single();

    if (insertError) throw new Error(`تعذر حفظ التسوية: ${insertError.message}`);

    return {
      settlementId: inserted.id,
      eosbAmount: calc.eosbAmount,
      leavePayout: calc.leavePayoutAmount,
      loanBalance: calc.loanDeductionAmount,
      netSettlement: calc.netSettlementAmount,
      serviceYears: calc.serviceYears,
      serviceMonths: calc.serviceMonths,
    };
  });
