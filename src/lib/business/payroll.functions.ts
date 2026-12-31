import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  calculateEmployeePayroll,
  evaluateArticle93DeductionCap,
  type Article93DeductionCheckResult,
} from "../utils/payroll-calculator";
import { assertRole, round2 as roundMoney } from "./guards";
import { readPayrollRows, readPayrollEmployeeRows } from "./payroll-data";
import { allocatePayrollLoans } from "./payroll-loans";
import { payrollPeriod, employeePeriodSalary } from "./payroll-period";
import { payrollCountry, isNationalOf, requiresGccRegime, resolveCountryPayrollPolicy, countryPayrollCharges, COUNTRY_PACK_CATALOG } from "./payroll-country";
import {
  getEmployeeExcelAdjustmentsForMonth,
  type HeldPayrollEmployeeSummary,
} from "../domains/payroll/payroll-hold-and-adjustments";
import type { PayrollCalculationBasis } from "../../types";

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

export interface RunPayrollInput {
  companyId?: string;
  replaceAll?: boolean;
  calculationBasis?: PayrollCalculationBasis;
  schemeOverrides?: Record<string, string>;
  registeredWages?: Record<string, number>;
  /** Optional approved unpaid leave days per employee ID for the payroll period. */
  unpaidLeaveByEmployee?: Record<string, number>;
  year: number;
  month: number; // 1-12
  payrollGroupId?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  departmentId?: string | null;
  jobCategory?: string | null;
  periodEndDate?: string | null;
  customDaysCount?: number | null;
  periodCalculationMode?: "full_month" | "custom_end_date" | "custom_days";
  selectedEmployeeIds?: string[] | null;
  runNotes?: string | null;
}

async function readOptionalPayrollRows<T>(buildQuery: () => any): Promise<T[]> {
  try {
    const result: T[] = [];
    const pageSize = 1000;
    for (let start = 0; ; start += pageSize) {
      const res = await buildQuery()
        .order("id", { ascending: true })
        .range(start, start + pageSize - 1);
      if (!res || res.error || !Array.isArray(res.data)) return result;
      result.push(...res.data);
      if (res.data.length < pageSize) return result;
    }
  } catch {
    return [];
  }
}

async function readOptionalPayrollEmployeeRows<T>(
  ids: string[],
  buildQuery: (batch: string[]) => any,
): Promise<T[]> {
  const result: T[] = [];
  for (let start = 0; start < ids.length; start += 100) {
    const batch = ids.slice(start, start + 100);
    result.push(...(await readOptionalPayrollRows<T>(() => buildQuery(batch))));
  }
  return result;
}

function normalizeAdjustmentMonth(value: unknown): string {
  if (typeof value !== "string") return "";
  const match = /^(\d{4})-(\d{1,2})/.exec(value.trim());
  return match ? `${match[1]}-${match[2].padStart(2, "0")}` : value.trim();
}

function parseIsoDayUtc(iso: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.slice(0, 10));
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const utc = Date.UTC(y, m - 1, d);
  const dt = new Date(utc);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return utc;
}

function diffDaysInclusiveIso(startIso: string, endIso: string): number {
  const s = parseIsoDayUtc(startIso);
  const e = parseIsoDayUtc(endIso);
  if (s === null || e === null || e < s) return 0;
  return Math.floor((e - s) / 86_400_000) + 1;
}

/**
 * Saudi Labor Law Article 117 cumulative sick leave unpaid-equivalent days:
 * - First 30 days: 0% deduction (full pay)
 * - Days 31..90 (60 days): 25% deduction (75% pay)
 * - Days 91+: 100% deduction (unpaid)
 */
function article117CumulativeSickDeductionDays(totalSickDays: number): number {
  if (!Number.isFinite(totalSickDays) || totalSickDays <= 30) return 0;
  if (totalSickDays <= 90) return (totalSickDays - 30) * 0.25;
  return 60 * 0.25 + (totalSickDays - 90);
}

/**
 * Computes and persists a full payroll run from live database records.
 * Sensitive: role-checked server-side; the browser never decides eligibility.
 */
export const runPayrollServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: RunPayrollInput) => {
    payrollPeriod(input);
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
    return computePayrollRun(supabase, data);
  });

/**
 * Shared payroll computation, reused by the manual run and by attendance settlement.
 * Re-running a draft period replaces the previous draft instead of duplicating it.
 */
export async function computePayrollRun(supabase: any, data: RunPayrollInput, previewOnly = false) {
  const period = payrollPeriod(data);
  const { year, month } = data;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  for (const id of [data.companyId, data.payrollGroupId, data.branchId, data.departmentId, ...(data.selectedEmployeeIds ?? [])]) {
    if (id && id !== "all" && !uuid.test(id)) throw new Error("معرّف نطاق المسير غير صالح");
  }
  if (data.selectedEmployeeIds && data.selectedEmployeeIds.length === 0) {
    throw new Error("يجب اختيار موظف واحد على الأقل");
  }
  for (const overrides of [data.schemeOverrides, data.registeredWages, data.unpaidLeaveByEmployee]) {
    if (overrides !== undefined && (!overrides || typeof overrides !== "object" || Array.isArray(overrides) || Object.keys(overrides).length > 10000)) {
      throw new Error("اختيارات أنظمة الموظفين غير صالحة");
    }
    for (const id of Object.keys(overrides ?? {})) if (!uuid.test(id)) throw new Error("معرّف الموظف في الاختيارات غير صالح");
  }
  for (const value of Object.values(data.registeredWages ?? {})) if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error("أجر اشتراك غير صالح");
  for (const value of Object.values(data.unpaidLeaveByEmployee ?? {})) if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > period.days) throw new Error("عدد أيام الإجازة بدون أجر غير صالح");
  for (const value of Object.values(data.schemeOverrides ?? {})) if (typeof value !== "string" || value.length > 50) throw new Error("رمز اشتراك غير صالح");
  if (data.replaceAll !== undefined && typeof data.replaceAll !== "boolean") throw new Error("طريقة حفظ المسير غير صالحة");
  const groupId = data.payrollGroupId && data.payrollGroupId !== "all" ? data.payrollGroupId : null;
  let groupCurrency: string | undefined;
  let basis: PayrollCalculationBasis = data.calculationBasis ?? "fixed_30_days";
  if (groupId) {
    const { data: group, error } = await supabase.from("payroll_groups")
      .select("calculation_basis,currency").eq("id", groupId).single();
    if (error || !group) throw new Error(`تعذر قراءة مجموعة الرواتب: ${error?.message ?? "المجموعة غير موجودة"}`);
    if (data.calculationBasis && data.calculationBasis !== group.calculation_basis) throw new Error("أساس الحساب لا يطابق مجموعة الرواتب");
    basis = group.calculation_basis;
    groupCurrency = group.currency;
  }
  if (!["fixed_30_days", "calendar_days"].includes(basis)) {
    throw new Error("احتساب أيام العمل يتطلب جدول دوام معتمد؛ اختر سياسة مدعومة للمجموعة");
  }

  const buildEmployeeQuery = (ids?: string[]) => {
  let query = supabase.from("employees")
    .select("id, employee_no, full_name, company_id, basic_salary, housing_allowance, transport_allowance, other_allowances, nationality, hire_date, exit_date, status, payroll_group_id, metadata")
    .in("status", ["active", "on_leave", "terminated"])
    .lte("hire_date", period.end);
  if (data.companyId) query = query.eq("company_id", data.companyId);
  if (groupId) query = query.eq("payroll_group_id", groupId);
  if (data.branchId && data.branchId !== "all") {
    query = query.or(`work_location_id.eq.${data.branchId},location_id.eq.${data.branchId}`);
  }
  if (data.departmentId && data.departmentId !== "all") query = query.eq("department_id", data.departmentId);
  if (ids) query = query.in("id", ids);
  if (data.jobCategory && data.jobCategory !== "all") query = query.eq("metadata->>jobCategory", data.jobCategory);
  return query;
  };
  if (data.selectedEmployeeIds && new Set(data.selectedEmployeeIds).size !== data.selectedEmployeeIds.length) throw new Error("الموظف مكرر في الاختيارات");
  const rows = data.selectedEmployeeIds
    ? await readPayrollEmployeeRows<any>(data.selectedEmployeeIds, buildEmployeeQuery, "تعذر قراءة الموظفين")
    : await readPayrollRows<any>(() => buildEmployeeQuery(), "تعذر قراءة الموظفين");
  if ((rows ?? []).some((employee: any) => employee.status === "terminated" && !employee.exit_date)) {
    throw new Error("يجب تحديد تاريخ انتهاء الخدمة للموظف المنتهية خدمته قبل الاحتساب");
  }
  const periodEligibleEmployees = (rows ?? []).filter((employee: any) => !employee.exit_date || employee.exit_date >= period.start);
  if (!periodEligibleEmployees.length) throw new Error("لا يوجد موظفون مؤهلون لهذا المسير ضمن الفترة والنطاق المختارين");
  // Legacy Lovable Cloud DBs may lack the payroll_hold column prior to migration 0017,
  // so check the row property and metadata.payrollHold safely without altering the SELECT list.
  const isEmployeeHeld = (employee: any) =>
    Boolean((employee as any).payroll_hold) || Boolean(employee.metadata?.payrollHold);
  const heldEmployees: HeldPayrollEmployeeSummary[] = periodEligibleEmployees
    .filter(isEmployeeHeld)
    .map((employee: any) => {
      const rawReason = employee.payroll_hold_reason ?? employee.metadata?.payrollHoldReason;
      return {
        id: String(employee.id),
        employeeNo: String(employee.employee_no ?? ""),
        name: String(employee.full_name || employee.employee_no || employee.id),
        reason: typeof rawReason === "string" && rawReason.trim().length > 0 ? rawReason.trim() : null,
      };
    });
  const employees = periodEligibleEmployees.filter((employee: any) => !isEmployeeHeld(employee));
  if (!employees.length) throw new Error("جميع الموظفين المختارين موقوفون من مسير الرواتب");
  const companies = new Set(employees.map((employee: any) => employee.company_id));
  if (companies.size !== 1 || !employees[0].company_id) throw new Error("يجب أن يتبع موظفو المسير منشأة واحدة محددة");
  const companyId = employees[0].company_id;
  const { data: company, error: companyError } = await supabase.from("companies")
    .select("country,currency").eq("id", companyId).single();
  if (companyError || !company) throw new Error("تعذر قراءة دولة المنشأة وعملتها");
  const country = payrollCountry(company.country);
  const pack = COUNTRY_PACK_CATALOG[country];
  if (company.currency !== pack.currencyCode) throw new Error("عملة المنشأة لا تطابق عملة حزمة الدولة؛ راجع إعدادات المنشأة");
  if (groupCurrency && groupCurrency !== pack.currencyCode) throw new Error("عملة مجموعة الرواتب لا تطابق دولة المنشأة؛ حدّث المجموعة أولًا");
  const policies = await readPayrollRows<any>(() => supabase.from("payroll_country_policies")
    .select("*").eq("company_id", companyId).eq("country_code", country), "تعذر قراءة سياسة الدولة");
  const policyRecord = resolveCountryPayrollPolicy(policies ?? [], country, period.start, period.end);
  const policy = policyRecord?.policy;
  const round2 = (value: number) => roundMoney(value, pack.decimalPrecision);
  const replaceAll = data.replaceAll ?? (!data.selectedEmployeeIds && (!data.branchId || data.branchId === "all") &&
    (!data.departmentId || data.departmentId === "all") && (!data.jobCategory || data.jobCategory === "all"));
  let existingQuery = supabase.from("payroll_runs")
    .select("id,status,period_end,calculation_basis,currency,country_policy_id")
    .eq("company_id", companyId).eq("period_year", year).eq("period_month", month);
  existingQuery = groupId ? existingQuery.eq("payroll_group_id", groupId) : existingQuery.is("payroll_group_id", null);
  const { data: existing, error: existingError } = await existingQuery.maybeSingle();
  if (existingError) throw new Error(`تعذر التحقق من المسير السابق: ${existingError.message}`);
  if (existing?.id) {
    if (existing.status !== "draft") throw new Error("المسير مقفل أو معتمد؛ لا يمكن إعادة احتسابه");
    if (!replaceAll && (existing.period_end !== period.end || existing.calculation_basis !== basis ||
        (existing.currency && existing.currency !== pack.currencyCode) ||
        (existing.country_policy_id ?? null) !== (policyRecord?.id ?? null))) {
      throw new Error("اختر إعادة بناء مسودة المسير عند تغيير الفترة أو سياسة الحساب");
    }
  }
  const employeeIds = employees.map((employee: any) => employee.id);
  const yearStart = `${year}-01-01`;
  const [salaryRows, attendanceRows, loanRows, dbAdjustmentRows, approvedLeaveRows, leaveTypeRows] = await Promise.all([
    readPayrollEmployeeRows<any>(employeeIds, ids => supabase.from("salary_profiles").select("*").in("employee_id", ids)
      .lte("effective_from", period.end), "تعذر قراءة الرواتب"),
    readPayrollEmployeeRows<any>(employeeIds, ids => supabase.from("attendance_records").select("id,employee_id,work_date,status,late_minutes,overtime_minutes")
      .in("employee_id", ids).gte("work_date", period.start).lte("work_date", period.end), "تعذر قراءة الحضور"),
    readPayrollEmployeeRows<any>(employeeIds, ids => supabase.from("loans").select("id,employee_id,monthly_installment,remaining_balance")
      .in("employee_id", ids).eq("status", "active"), "تعذر قراءة السلف"),
    readOptionalPayrollEmployeeRows<any>(employeeIds, ids => supabase.from("employee_payroll_adjustments")
      .select("id,employee_id,adjustment_type,title_ar,category,amount,recurrence,effective_date,payroll_month,status")
      .in("employee_id", ids).eq("status", "active")),
    readOptionalPayrollEmployeeRows<any>(employeeIds, ids => supabase.from("requests")
      .select("id,employee_id,start_date,end_date,days,payload,status,type")
      .in("employee_id", ids).eq("type", "leave").eq("status", "approved")
      .lte("start_date", period.end).gte("end_date", yearStart)),
    readOptionalPayrollRows<any>(() => supabase.from("leave_types")
      .select("id,code,name_ar,name_en,is_paid")),
  ]);
  const salaryByEmployee = new Map<string, any[]>();
  const attendanceByEmployee = new Map<string, any[]>();
  const dbAdjustmentsByEmployee = new Map<string, any[]>();
  const leaveTypeById = new Map<string, any>();
  const dbUnpaidLeaveByEmployee = new Map<string, number>();
  const dbSickLeavePeriodByEmployee = new Map<string, number>();
  const dbSickLeavePriorYtdByEmployee = new Map<string, number>();
  for (const row of salaryRows) {
    const values = salaryByEmployee.get(row.employee_id) ?? [];
    values.push(row); salaryByEmployee.set(row.employee_id, values);
  }
  for (const row of attendanceRows) {
    const values = attendanceByEmployee.get(row.employee_id) ?? [];
    values.push(row); attendanceByEmployee.set(row.employee_id, values);
  }
  for (const row of dbAdjustmentRows) {
    if (!row?.employee_id) continue;
    const values = dbAdjustmentsByEmployee.get(row.employee_id) ?? [];
    values.push(row); dbAdjustmentsByEmployee.set(row.employee_id, values);
  }
  for (const lt of leaveTypeRows) {
    if (lt?.id) leaveTypeById.set(String(lt.id), lt);
  }
  const periodStartUtc = parseIsoDayUtc(period.start);
  const dayBeforePeriodStartIso =
    periodStartUtc !== null
      ? new Date(periodStartUtc - 86_400_000).toISOString().slice(0, 10)
      : "";
  for (const req of approvedLeaveRows) {
    if (!req?.employee_id) continue;
    if (req.type && req.type !== "leave") continue;
    if (req.status && req.status !== "approved") continue;
    const payload = (req.payload && typeof req.payload === "object" ? req.payload : {}) as Record<string, any>;
    const reqStart = String(req.start_date ?? payload.startDate ?? payload.start_date ?? "").slice(0, 10);
    const reqEnd = String(req.end_date ?? payload.endDate ?? payload.end_date ?? reqStart).slice(0, 10);
    if (!parseIsoDayUtc(reqStart) || !parseIsoDayUtc(reqEnd) || reqEnd < yearStart || reqStart > period.end) {
      continue;
    }
    const ltId = String(payload.leaveTypeId ?? payload.leave_type_id ?? req.leave_type_id ?? "");
    const lt = ltId ? leaveTypeById.get(ltId) : undefined;
    const label = [
      payload.leaveTypeCode,
      payload.leave_type_code,
      payload.leaveTypeName,
      payload.leave_type_name,
      lt?.code,
      lt?.name_ar,
      lt?.name_en,
    ]
      .filter(Boolean)
      .join(" ");
    const isUnpaid =
      payload.isPaid === false ||
      payload.is_paid === false ||
      lt?.is_paid === false ||
      /unpaid|بدون\s*أجر|بدون\s*راتب/i.test(label);
    const isSick = !isUnpaid && /sick|مرضية|مرضي/i.test(label);
    if (!isUnpaid && !isSick) continue;

    const overlapStart = reqStart > period.start ? reqStart : period.start;
    const overlapEnd = reqEnd < period.end ? reqEnd : period.end;
    let periodOverlapDays = 0;
    if (overlapStart <= overlapEnd) {
      const calendarDays = diffDaysInclusiveIso(overlapStart, overlapEnd);
      const declaredDays = Number(req.days ?? payload.chargeableDays ?? payload.days ?? 0);
      periodOverlapDays =
        reqStart >= period.start && reqEnd <= period.end && Number.isFinite(declaredDays) && declaredDays > 0
          ? Math.min(calendarDays, declaredDays)
          : calendarDays;
    }

    if (isUnpaid && periodOverlapDays > 0) {
      dbUnpaidLeaveByEmployee.set(
        req.employee_id,
        (dbUnpaidLeaveByEmployee.get(req.employee_id) ?? 0) + periodOverlapDays,
      );
    } else if (isSick) {
      if (periodOverlapDays > 0) {
        dbSickLeavePeriodByEmployee.set(
          req.employee_id,
          (dbSickLeavePeriodByEmployee.get(req.employee_id) ?? 0) + periodOverlapDays,
        );
      }
      if (dayBeforePeriodStartIso && reqStart < period.start && dayBeforePeriodStartIso >= yearStart) {
        const priorStart = reqStart > yearStart ? reqStart : yearStart;
        const priorEnd = reqEnd < dayBeforePeriodStartIso ? reqEnd : dayBeforePeriodStartIso;
        if (priorStart <= priorEnd) {
          const priorDays = diffDaysInclusiveIso(priorStart, priorEnd);
          dbSickLeavePriorYtdByEmployee.set(
            req.employee_id,
            (dbSickLeavePriorYtdByEmployee.get(req.employee_id) ?? 0) + priorDays,
          );
        }
      }
    }
  }
  const allocations = allocatePayrollLoans(loanRows, pack.decimalPrecision);
  const periodMonthKey = `${year}-${String(month).padStart(2, "0")}`;
  const runId = crypto.randomUUID();
  const details: Record<string, unknown>[] = [];
  const article93Violations: Array<
    Article93DeductionCheckResult & {
      employeeId: string;
      employeeNo: string;
      employeeName: string;
    }
  > = [];
  for (const employee of employees) {
    try {
      const salary = employeePeriodSalary(period, employee,
        (salaryByEmployee.get(employee.id) ?? []), basis, pack.decimalPrecision);
      if (!salary) continue;
      const [basicSalary, housing, transport, other] = salary.nominal;
      const nationality = String(employee.nationality ?? "").trim().toUpperCase();
      if (!nationality) throw new Error("جنسية الموظف مطلوبة لتحديد استقطاع التأمينات");
      const isSaudi = isNationalOf(nationality, "SA");
      if (!policy && requiresGccRegime(nationality, country)) throw new Error("يلزم اعتماد سياسة مد الحماية التأمينية للموظف الخليجي قبل الاحتساب");
      const explicitScheme = data.schemeOverrides?.[employee.id] || employee.metadata?.gosi_scheme;
      const hireDateIso =
        typeof employee.hire_date === "string" ? employee.hire_date.slice(0, 10) : "";
      const inferredScheme =
        country === "SA" && isSaudi && hireDateIso >= "2024-07-03" ? "new_1445" : "legacy";
      const scheme = explicitScheme || inferredScheme;
      if (!policy && !["legacy", "new_1445"].includes(scheme)) throw new Error("نظام التأمينات المسجل للموظف غير صالح");
      const loanInstallment = round2(allocations.filter(item => item.employee_id === employee.id)
        .reduce((sum, item) => sum + item.amount, 0));
      const calculationInput = {
        basicSalary, housingAllowance: housing, transportAllowance: transport, otherAllowances: other,
        calculationBasis: basis, daysInMonth: period.days, isSaudiNational: isSaudi,
        gosiScheme: scheme as "legacy" | "new_1445", payrollDate: period.end,
      };
      const statutory = policy ? null : calculateEmployeePayroll(calculationInput);
      let absenceLate = 0;
      let overtime = 0;
      let overtimeHours = 0;
      let absentDays = 0;
      const seenDays = new Set<string>();
      for (const row of (attendanceByEmployee.get(employee.id) ?? [])) {
        const amounts = salary.daily.get(row.work_date);
        if (!amounts) continue;
        if (seenDays.has(row.work_date)) throw new Error("توجد سجلات حضور مكررة للموظف في نفس اليوم");
        seenDays.add(row.work_date);
        if (policy) {
          const dayWage = amounts.reduce((sum, amount) => sum + amount, 0);
          const hours = Number(row.overtime_minutes ?? 0) / 60;
          const late = Number(row.late_minutes ?? 0);
          if (![hours, late].every(value => Number.isFinite(value) && value >= 0)) throw new Error("قيم حضور غير صالحة");
          absenceLate += round2((row.status === "absent" ? dayWage / (basis === "fixed_30_days" ? 30 : period.days) : 0) +
            dayWage / policy.monthlyHours / 60 * late);
          overtime += round2((dayWage / policy.monthlyHours * policy.overtimeWageMultiplier +
            amounts[0] / policy.monthlyHours * policy.overtimeBasicPremium) * hours);
        } else {
        const dayResult = calculateEmployeePayroll({ ...calculationInput,
          basicSalary: amounts[0], housingAllowance: amounts[1], transportAllowance: amounts[2], otherAllowances: amounts[3],
          absenceDays: row.status === "absent" ? 1 : 0,
          lateMinutes: Number(row.late_minutes ?? 0), overtimeHours: Number(row.overtime_minutes ?? 0) / 60,
        });
          absenceLate += dayResult.absenceDeduction + dayResult.lateDeduction;
          overtime += dayResult.overtimeAmount;
        }
        overtimeHours += Number(row.overtime_minutes ?? 0) / 60;
        if (row.status === "absent") absentDays++;
      }
      const excelAdjustments = getEmployeeExcelAdjustmentsForMonth(employee, periodMonthKey);
      const seenMetadataAdjustmentIds = new Set<string>();
      for (const rawList of [employee.metadata?.earnings, employee.metadata?.deductions]) {
        if (Array.isArray(rawList)) {
          for (const item of rawList) {
            if (item && typeof item === "object" && typeof (item as any).id === "string" && (item as any).id.trim()) {
              seenMetadataAdjustmentIds.add((item as any).id.trim());
            }
          }
        }
      }
      let dbExtraEarnings = 0;
      let dbExtraDeductions = 0;
      let dbAdjustmentItemsCount = 0;
      for (const adj of dbAdjustmentsByEmployee.get(employee.id) ?? []) {
        if (adj.status && adj.status !== "active") continue;
        if (adj.id && seenMetadataAdjustmentIds.has(String(adj.id).trim())) continue;
        const amount = Number(adj.amount ?? 0);
        if (!Number.isFinite(amount) || amount <= 0) continue;
        const recurrence = String(adj.recurrence ?? "one_time").trim().toLowerCase();
        const effectiveDate = adj.effective_date ? String(adj.effective_date).slice(0, 10) : "";
        const adjMonth = normalizeAdjustmentMonth(adj.payroll_month);
        const matchesMonth =
          recurrence === "monthly"
            ? !effectiveDate || effectiveDate <= period.end
            : adjMonth === periodMonthKey || (effectiveDate.length >= 7 && effectiveDate.slice(0, 7) === periodMonthKey);
        if (!matchesMonth) continue;
        if (adj.adjustment_type === "earning") {
          dbExtraEarnings += amount;
          dbAdjustmentItemsCount += 1;
        } else if (adj.adjustment_type === "deduction") {
          dbExtraDeductions += amount;
          dbAdjustmentItemsCount += 1;
        }
      }
      const extraEarnings = round2(excelAdjustments.extraEarnings + dbExtraEarnings);
      const extraDeductions = round2(excelAdjustments.extraDeductions + dbExtraDeductions);
      const mergedAdjustments = {
        extraEarnings,
        extraDeductions,
        itemsCount: excelAdjustments.itemsCount + dbAdjustmentItemsCount,
      };
      const dbUnpaidDays = Math.min(period.days, dbUnpaidLeaveByEmployee.get(employee.id) ?? 0);
      const rawUnpaidLeaveDays =
        data.unpaidLeaveByEmployee?.[employee.id] ??
        (dbUnpaidDays > 0 ? dbUnpaidDays : employee.metadata?.unpaidLeaveDays ?? 0);
      const unpaidLeaveDays = Number(rawUnpaidLeaveDays);
      if (!Number.isFinite(unpaidLeaveDays) || unpaidLeaveDays < 0 || unpaidLeaveDays > period.days) {
        throw new Error("عدد أيام الإجازة بدون أجر غير صالح");
      }
      const monthDivisor = basis === "fixed_30_days" ? 30 : period.days;
      const monthlyNominalWage = salary.nominal.reduce((sum, amount) => sum + amount, 0);
      const dailyNominalWage = round2(monthlyNominalWage / monthDivisor);
      const unpaidLeaveDeduction = unpaidLeaveDays > 0
        ? round2(dailyNominalWage * unpaidLeaveDays)
        : 0;
      const dbSickPeriodDays = dbSickLeavePeriodByEmployee.get(employee.id) ?? 0;
      const sickLeaveDays =
        dbSickPeriodDays > 0
          ? dbSickPeriodDays
          : Number(employee.metadata?.sickLeaveDays ?? 0);
      const priorYtdSickDays =
        dbSickPeriodDays > 0
          ? dbSickLeavePriorYtdByEmployee.get(employee.id) ?? 0
          : Number(employee.metadata?.priorYtdSickLeaveDays ?? 0);
      const sickDeductibleDays =
        Number.isFinite(sickLeaveDays) && sickLeaveDays > 0
          ? Math.max(
              0,
              article117CumulativeSickDeductionDays(Math.max(0, priorYtdSickDays) + sickLeaveDays) -
                article117CumulativeSickDeductionDays(Math.max(0, priorYtdSickDays)),
            )
          : 0;
      const sickLeaveDeduction =
        sickDeductibleDays > 0 ? round2(dailyNominalWage * sickDeductibleDays) : 0;
      const totalLeaveDeduction = round2(unpaidLeaveDeduction + sickLeaveDeduction);
      const gross = round2(salary.earned.reduce((sum, amount) => sum + amount, 0) + overtime + extraEarnings);
      const charges = policy ? countryPayrollCharges(policy, country, {
        nationality, schemeCode: data.schemeOverrides?.[employee.id] || employee.metadata?.payroll_scheme, nominal: salary.nominal,
        registeredWage: data.registeredWages?.[employee.id] ?? (employee.metadata?.registered_insurance_wage == null ? undefined : Number(employee.metadata.registered_insurance_wage)),
        taxableGross: Math.max(0, gross - absenceLate - totalLeaveDeduction),
      }) : { employee: statutory!.gosiEmployee, employer: statutory!.gosiEmployer, tax: 0, scheme, breakdown: [] };
      const deductions = round2(absenceLate + totalLeaveDeduction + charges.employee + charges.tax + loanInstallment + extraDeductions);
      if (!Number.isFinite(gross) || !Number.isFinite(deductions) || deductions > gross) {
        throw new Error("الاستقطاعات تتجاوز المستحقات أو توجد قيم غير صالحة؛ راجع الموظف قبل الاحتساب");
      }
      if (country === "SA") {
        const article93Check = evaluateArticle93DeductionCap(gross, deductions);
        if (article93Check.exceedsStatutoryCap) {
          article93Violations.push({
            ...article93Check,
            employeeId: employee.id,
            employeeNo: String(employee.employee_no || ""),
            employeeName: String(employee.full_name || employee.employee_no || employee.id),
          });
        }
      }
      details.push({
        payroll_run_id: runId, employee_id: employee.id,
        basic_salary: salary.earned[0], housing_allowance: salary.earned[1],
        transport_allowance: salary.earned[2], other_allowances: salary.earned[3],
        overtime_amount: round2(overtime), overtime_hours: round2(overtimeHours), bonus_amount: extraEarnings,
        gosi_employee_deduction: charges.employee, gosi_employer: charges.employer,
        loan_deduction: loanInstallment, absence_late_deduction: round2(absenceLate),
        unpaid_leave_deduction: totalLeaveDeduction, other_deductions: round2(charges.tax + extraDeductions), income_tax: charges.tax, total_deductions: deductions,
        gross_salary: gross, net_salary: round2(gross - deductions),
        working_days: salary.eligibleDays - absentDays, absent_days: absentDays,
        notes: JSON.stringify({ calculationBasis: basis, periodStart: period.start, periodEnd: period.end,
          eligibleDays: salary.eligibleDays, gosiScheme: charges.scheme, country, currency: pack.currencyCode,
          policyId: policyRecord?.id ?? "SA-legacy", policy: policy ?? null, statutoryBreakdown: charges.breakdown,
          salaryVersions: (salaryByEmployee.get(employee.id) ?? []),
          ...(mergedAdjustments.itemsCount > 0 ? { excelAdjustments: mergedAdjustments } : {}),
          ...(unpaidLeaveDays > 0 ? { unpaidLeaveDays } : {}),
          ...(sickLeaveDays > 0 ? { sickLeaveDays, sickLeaveDeduction } : {}) }),
      });
    } catch (cause) {
      throw new Error(`الموظف ${employee.employee_no || employee.id} — ${cause instanceof Error ? cause.message : "تعذر الاحتساب"}`);
    }
  }

  const summary = { excludedEmployees: Math.max(0, (data.selectedEmployeeIds?.length ?? rows.length) - details.length),
    heldEmployeesCount: heldEmployees.length,
    heldEmployees,
    country, currency: pack.currencyCode, policyVersion: policy?.name ?? "السعودية — الإعداد الحالي",
    employees: details.length,
    totalNet: round2(details.reduce((sum, row) => sum + Number(row.net_salary), 0)),
    totalDeductions: round2(details.reduce((sum, row) => sum + Number(row.total_deductions), 0)),
    totalEmployerGosi: round2(details.reduce((sum, row) => sum + Number(row.gosi_employer), 0)),
    totalTax: round2(details.reduce((sum, row) => sum + Number(row.income_tax), 0)),
    complianceChecks: {
      article93Violations,
      hasBlockingComplianceViolations: article93Violations.length > 0,
    } };
  if (previewOnly) return { runId: "", ...summary };
  const { data: saved, error } = await supabase.rpc("save_payroll_run_atomic", {
    p_run: { id: runId, company_id: companyId, payroll_group_id: groupId,
      period_year: year, period_month: month, period_end: period.end, calculation_basis: basis,
      replace_all: replaceAll, country_code: country, currency: pack.currencyCode,
      country_policy_id: policyRecord?.id ?? null, country_policy_snapshot: policy ?? null },
    p_details: details, p_allocations: allocations,
  });
  if (error) throw new Error(`تعذر حفظ المسير بالكامل: ${error.message}`);
  // Read the complete run totals after an atomic scope merge, including retained employees.
  const { data: run, error: readError } = await supabase.from("payroll_runs")
    .select("total_employees,total_net_salary,total_deductions,total_employer_gosi").eq("id", saved).single();
  if (readError) throw new Error(`تم حفظ المسير؛ تعذر قراءة الإجماليات: ${readError.message}`);
  return { ...summary, runId: saved as string, employees: run.total_employees,
    totalNet: Number(run.total_net_salary), totalDeductions: Number(run.total_deductions),
    totalEmployerGosi: Number(run.total_employer_gosi) };
}

export const previewPayrollServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: RunPayrollInput) => { payrollPeriod(input); return input; })
  .handler(async ({ data, context }) => {
    await assertRole(context.supabase as any, context.userId, ["super_admin", "org_admin", "hr_manager", "payroll_officer", "finance_officer"]);
    return computePayrollRun(context.supabase as any, data, true);
  });

/**
 * Locks a payroll run. Payment requires a separate external-transfer confirmation.
 */
export const updatePayrollRunStatusServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      runId: string;
      status: "draft" | "locked" | "paid" | "approved";
      note?: string;
      reason?: string;
    }) => {
      if (!input.runId) throw new Error("معرّف المسيّر مطلوب");
      if (!["draft", "locked", "paid", "approved"].includes(input.status)) {
        throw new Error("حالة غير صالحة");
      }
      return input;
    },
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const userId = context.userId;
    await assertRole(supabase, userId, [
      "super_admin",
      "org_admin",
      "hr_manager",
      "payroll_officer",
      "finance_officer",
    ]);

    if (data.status === "paid") {
      throw new Error("سجّل تأكيد التحويل ومرجع البنك من شاشة دفعات الرواتب");
    }

    if (data.status === "approved" || data.status === "locked") {
      const { data: runMeta } = await supabase
        .from("payroll_runs")
        .select("country_code")
        .eq("id", data.runId)
        .maybeSingle();
      const isSaudiRun = !runMeta?.country_code || String(runMeta.country_code).toUpperCase() === "SA";
      if (isSaudiRun) {
        // Query payroll_details first (written by save_payroll_run_atomic);
        // fall back to legacy payroll_run_employees only when payroll_details has 0 rows.
        const { data: detailRows, error: detailError } = await supabase
          .from("payroll_details")
          .select("employee_id, gross_salary, total_deductions")
          .eq("payroll_run_id", data.runId);
        let runRows: any[] = !detailError && Array.isArray(detailRows) ? detailRows : [];
        if (runRows.length === 0) {
          const { data: legacyRows, error: legacyError } = await supabase
            .from("payroll_run_employees")
            .select("employee_id, employee_no, employee_name_ar, gross_salary, total_deductions")
            .eq("payroll_run_id", data.runId);
          if (legacyError && !isMissingRpcOrTableError(legacyError)) {
            throw new Error(`تعذر التحقق من تفاصيل المسيّر: ${legacyError.message}`);
          }
          runRows = Array.isArray(legacyRows) ? legacyRows : [];
        }
        const blockingViolations = runRows
          .map((row: any) => ({
            row,
            check: evaluateArticle93DeductionCap(
              Number(row.gross_salary ?? 0),
              Number(row.total_deductions ?? 0),
            ),
          }))
          .filter((item: any) => item.check.exceedsStatutoryCap);
        if (blockingViolations.length > 0) {
          const first = blockingViolations[0];
          let empLabel = first.row.employee_name_ar || first.row.employee_no || "";
          if (!empLabel && first.row.employee_id) {
            const { data: empRow } = await supabase
              .from("employees")
              .select("employee_no, full_name")
              .eq("id", first.row.employee_id)
              .maybeSingle();
            empLabel = empRow?.full_name || empRow?.employee_no || first.row.employee_id;
          }
          const actionLabel = data.status === "locked" ? "إقفال" : "اعتماد";
          throw new Error(
            `تعذر ${actionLabel} المسير لوجود ${blockingViolations.length} مخالفة للمادة 93 من نظام العمل السعودي — ${empLabel}: ${first.check.messageAr}`,
          );
        }
      }
    }

    const rpcName = data.status === "draft"
      ? "reopen_payroll_run_atomic"
      : data.status === "approved"
        ? "approve_payroll_run_atomic"
        : "lock_payroll_run_atomic";
    const rpcArgs = data.status === "draft"
      ? { p_payroll_run_id: data.runId, p_reason: data.reason?.trim() || "إعادة فتح مسير الرواتب للمراجعة" }
      : data.status === "approved"
        ? { p_payroll_run_id: data.runId, p_note: data.note?.trim() || "اعتماد مسير الرواتب" }
        : { p_payroll_run_id: data.runId };
    const { error } = await supabase.rpc(rpcName, rpcArgs);
    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر تحديث حالة المسيّر: ${error.message}`);
      }

      // Guarded fallback 1: baseline set_payroll_run_status_atomic (supports draft / locked)
      if (data.status === "draft" || data.status === "locked") {
        const { error: fallbackRpcError } = await supabase.rpc("set_payroll_run_status_atomic", {
          p_run_id: data.runId,
          p_status: data.status,
        });
        if (!fallbackRpcError) {
          return { ok: true };
        }
        if (!isMissingRpcOrTableError(fallbackRpcError)) {
          throw new Error(`تعذر تحديث حالة المسيّر: ${fallbackRpcError.message}`);
        }
      }

      // Guarded fallback 2: direct scoped update on payroll_runs preserving role & status-transition guards
      const { data: currentRun, error: runReadError } = await supabase
        .from("payroll_runs")
        .select("id, status, locked_at")
        .eq("id", data.runId)
        .maybeSingle();
      if (runReadError) throw new Error(`تعذر قراءة المسيّر: ${runReadError.message}`);
      if (!currentRun) throw new Error("المسيّر غير موجود");
      if (currentRun.status === "paid") {
        throw new Error("لا يمكن تعديل مسيّر تم صرفه بنكياً وتسويته بالكامل");
      }

      if (data.status === "draft") {
        await assertRole(supabase, userId, ["super_admin", "org_admin", "hr_manager"]);
        const reopenReason = data.reason?.trim() || "إعادة فتح مسير الرواتب للمراجعة";
        if (reopenReason.length < 10) {
          throw new Error("يرجى تقديم سبب توضيحي واضح لإعادة فتح المسيّر المقفل (10 أحرف على الأقل)");
        }
        const { error: reopenErr } = await supabase
          .from("payroll_runs")
          .update({ status: "draft", locked_at: null })
          .eq("id", data.runId);
        if (reopenErr) throw new Error(`تعذر تحديث حالة المسيّر: ${reopenErr.message}`);
        return { ok: true };
      }

      const { count: detailsCount, error: detailsCountErr } = await supabase
        .from("payroll_details")
        .select("id", { count: "exact", head: true })
        .eq("payroll_run_id", data.runId);
      if (detailsCountErr) throw new Error(`تعذر التحقق من تفاصيل المسيّر: ${detailsCountErr.message}`);
      if (!detailsCount) throw new Error("المسيّر لا يحتوي تفاصيل");

      if (data.status === "approved") {
        await assertRole(supabase, userId, ["super_admin", "org_admin", "hr_manager", "finance_officer"]);
        if (!["draft", "calculated", "under_review", "ready_for_review"].includes(currentRun.status)) {
          throw new Error(`لا يمكن اعتماد مسيّر في الحالة الحالية (${currentRun.status})`);
        }
        const { error: approveErr } = await supabase
          .from("payroll_runs")
          .update({ status: "approved" })
          .eq("id", data.runId);
        if (approveErr) throw new Error(`تعذر تحديث حالة المسيّر: ${approveErr.message}`);
        return { ok: true };
      }

      // data.status === "locked"
      await assertRole(supabase, userId, [
        "super_admin",
        "org_admin",
        "hr_manager",
        "payroll_officer",
        "finance_officer",
      ]);
      if (
        !["draft", "calculated", "under_review", "ready_for_review", "approved", "locked", "confirmed_locked"].includes(
          currentRun.status,
        )
      ) {
        throw new Error(`لا يمكن قفل مسيّر في الحالة الحالية (${currentRun.status})`);
      }
      const { error: lockErr } = await supabase
        .from("payroll_runs")
        .update({
          status: "locked",
          locked_at: currentRun.locked_at ?? new Date().toISOString(),
        })
        .eq("id", data.runId);
      if (lockErr) throw new Error(`تعذر تحديث حالة المسيّر: ${lockErr.message}`);
    }
    return { ok: true };
  });
