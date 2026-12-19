/**
 * Pure payroll eligibility (payrollHold exclusion) & bulk Excel adjustments engine.
 * Reads monthly / period-scoped earnings and deductions written to employee metadata
 * by `/data-update` bulk Excel upload without introducing React or browser dependencies.
 */

export interface ExcelPayrollAdjustmentItem {
  id?: string;
  titleAr: string;
  category?: string;
  amount: number;
  recurrence?: "one_time" | "monthly";
  effectiveDate?: string;
  payrollMonth?: string;
  notes?: string;
}

export interface EmployeePayrollAdjustmentSummary {
  employeeId: string;
  employeeName: string;
  employeeNo: string;
  totalEarnings: number;
  totalDeductions: number;
  netDelta: number;
  earningsCount: number;
  deductionsCount: number;
  items: Array<ExcelPayrollAdjustmentItem & { kind: "earning" | "deduction" }>;
}

export interface HeldPayrollEmployeeSummary {
  id: string;
  employeeNo: string;
  name: string;
  reason: string | null;
}

export interface PayrollHoldEmployeeLike {
  id: string;
  employeeNo?: string;
  firstNameAr?: string;
  lastNameAr?: string;
  payrollHold?: boolean;
  payrollHoldReason?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface PayrollRunEligibilityReport<T = PayrollHoldEmployeeLike> {
  eligibleEmployees: T[];
  heldEmployees: Array<{
    id: string;
    employeeNo: string;
    name: string;
    reason: string | null;
  }>;
  adjustmentSummaries: EmployeePayrollAdjustmentSummary[];
  totalExcelEarnings: number;
  totalExcelDeductions: number;
}

export interface EmployeeExcelAdjustmentsForMonthResult {
  extraEarnings: number;
  extraDeductions: number;
  itemsCount: number;
}

function roundCurrency2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const scaled = Math.abs(value) * 100;
  const rounded =
    (Math.floor(scaled + 0.5 + Number.EPSILON * 8 * Math.max(1, scaled)) / 100) * sign;
  return rounded === 0 ? 0 : rounded;
}

function normalizePeriodMonth(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  const match = /^(\d{4})-(\d{1,2})/.exec(trimmed);
  if (match) {
    return `${match[1]}-${match[2].padStart(2, "0")}`;
  }
  return trimmed;
}

function readOptionalString(record: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const raw = record[key];
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (trimmed.length > 0) return trimmed;
    }
  }
  return undefined;
}

function normalizeRecurrence(raw: unknown): "one_time" | "monthly" | undefined {
  if (typeof raw !== "string") return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "monthly" || normalized === "شهري" || normalized === "recurring") {
    return "monthly";
  }
  if (normalized === "one_time" || normalized === "once" || normalized === "مرة واحدة") {
    return "one_time";
  }
  return undefined;
}

function parseAdjustmentItem(
  raw: unknown,
  fallbackTitleAr: string,
): ExcelPayrollAdjustmentItem | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;

  const rawAmount = typeof rec.amount === "number" ? rec.amount : Number(rec.amount);
  if (!Number.isFinite(rawAmount) || rawAmount <= 0) return null;

  const id = readOptionalString(rec, ["id"]);
  const titleAr = readOptionalString(rec, ["titleAr", "title_ar", "title", "name"]) ?? fallbackTitleAr;
  const category = readOptionalString(rec, ["category"]);
  const recurrence = normalizeRecurrence(rec.recurrence);
  const effectiveDate = readOptionalString(rec, ["effectiveDate", "effective_date"]);
  const payrollMonth = readOptionalString(rec, ["payrollMonth", "payroll_month"]);
  const notes = readOptionalString(rec, ["notes"]);

  const item: ExcelPayrollAdjustmentItem = {
    titleAr,
    amount: roundCurrency2(rawAmount),
  };
  if (id !== undefined) item.id = id;
  if (category !== undefined) item.category = category;
  if (recurrence !== undefined) item.recurrence = recurrence;
  if (effectiveDate !== undefined) item.effectiveDate = effectiveDate;
  if (payrollMonth !== undefined) item.payrollMonth = payrollMonth;
  if (notes !== undefined) item.notes = notes;

  return item;
}

function matchesPeriodMonth(item: ExcelPayrollAdjustmentItem, rawPeriodMonth: string): boolean {
  if (item.recurrence === "monthly") return true;

  const trimmedRaw = rawPeriodMonth.trim();
  const normalizedTarget = normalizePeriodMonth(trimmedRaw);
  if (!normalizedTarget && !trimmedRaw) return false;

  if (item.payrollMonth) {
    if (trimmedRaw && item.payrollMonth.trim() === trimmedRaw) return true;
    if (normalizedTarget && normalizePeriodMonth(item.payrollMonth) === normalizedTarget) {
      return true;
    }
  }

  if (item.effectiveDate) {
    const trimmedDate = item.effectiveDate.trim();
    if (trimmedRaw && trimmedDate.startsWith(trimmedRaw)) return true;
    if (normalizedTarget && trimmedDate.startsWith(normalizedTarget)) return true;
    if (normalizedTarget && normalizePeriodMonth(trimmedDate) === normalizedTarget) return true;
  }

  return false;
}

function extractRawMetadataArray(
  employee: { metadata?: Record<string, unknown> | null } | null | undefined,
  key: "earnings" | "deductions",
): unknown[] {
  if (!employee || typeof employee !== "object") return [];

  const meta = employee.metadata;
  if (meta && typeof meta === "object" && !Array.isArray(meta) && Array.isArray(meta[key])) {
    return meta[key] as unknown[];
  }

  // Fallback for hydrated Employee domain objects where DB metadata is spread into customFields
  const customFields = (employee as { customFields?: Record<string, unknown> | null }).customFields;
  if (
    customFields &&
    typeof customFields === "object" &&
    !Array.isArray(customFields) &&
    Array.isArray(customFields[key])
  ) {
    return customFields[key] as unknown[];
  }

  return [];
}

function collectMatchedEmployeeAdjustments(
  employee: { metadata?: Record<string, unknown> | null } | null | undefined,
  periodMonth: string,
): {
  totalEarnings: number;
  totalDeductions: number;
  earningsCount: number;
  deductionsCount: number;
  items: Array<ExcelPayrollAdjustmentItem & { kind: "earning" | "deduction" }>;
} {
  const rawEarnings = extractRawMetadataArray(employee, "earnings");
  const rawDeductions = extractRawMetadataArray(employee, "deductions");

  let totalEarnings = 0;
  let totalDeductions = 0;
  let earningsCount = 0;
  let deductionsCount = 0;
  const items: Array<ExcelPayrollAdjustmentItem & { kind: "earning" | "deduction" }> = [];

  for (const raw of rawEarnings) {
    const parsed = parseAdjustmentItem(raw, "استحقاق إضافي");
    if (!parsed) continue;
    if (!matchesPeriodMonth(parsed, periodMonth)) continue;
    totalEarnings = roundCurrency2(totalEarnings + parsed.amount);
    earningsCount += 1;
    items.push({ ...parsed, kind: "earning" });
  }

  for (const raw of rawDeductions) {
    const parsed = parseAdjustmentItem(raw, "استقطاع إضافي");
    if (!parsed) continue;
    if (!matchesPeriodMonth(parsed, periodMonth)) continue;
    totalDeductions = roundCurrency2(totalDeductions + parsed.amount);
    deductionsCount += 1;
    items.push({ ...parsed, kind: "deduction" });
  }

  return {
    totalEarnings,
    totalDeductions,
    earningsCount,
    deductionsCount,
    items,
  };
}

function resolveEmployeeDisplayName(employee: PayrollHoldEmployeeLike): string {
  const first = typeof employee.firstNameAr === "string" ? employee.firstNameAr.trim() : "";
  const last = typeof employee.lastNameAr === "string" ? employee.lastNameAr.trim() : "";
  const combined = `${first} ${last}`.trim();
  if (combined) return combined;

  const empNo = typeof employee.employeeNo === "string" ? employee.employeeNo.trim() : "";
  if (empNo) return empNo;

  return employee.id;
}

/**
 * Evaluates payroll eligibility (excluding employees with `payrollHold`)
 * and aggregates Excel-uploaded earnings/deductions applicable to `periodMonth` (YYYY-MM).
 */
export function evaluatePayrollRunEligibilityAndAdjustments<
  T extends {
    id: string;
    employeeNo?: string;
    firstNameAr?: string;
    lastNameAr?: string;
    payrollHold?: boolean;
    payrollHoldReason?: string | null;
    metadata?: Record<string, unknown> | null;
  },
>(employees: T[], periodMonth: string): PayrollRunEligibilityReport<T> {
  const eligibleEmployees: T[] = [];
  const heldEmployees: Array<{
    id: string;
    employeeNo: string;
    name: string;
    reason: string | null;
  }> = [];
  const adjustmentSummaries: EmployeePayrollAdjustmentSummary[] = [];

  let totalExcelEarnings = 0;
  let totalExcelDeductions = 0;

  for (const emp of employees) {
    const employeeNo = typeof emp.employeeNo === "string" ? emp.employeeNo.trim() : "";
    const employeeName = resolveEmployeeDisplayName(emp);

    if (emp.payrollHold) {
      const reason =
        typeof emp.payrollHoldReason === "string" && emp.payrollHoldReason.trim().length > 0
          ? emp.payrollHoldReason.trim()
          : null;
      heldEmployees.push({
        id: emp.id,
        employeeNo,
        name: employeeName,
        reason,
      });
      continue;
    }

    eligibleEmployees.push(emp);

    const matched = collectMatchedEmployeeAdjustments(emp, periodMonth);
    if (matched.items.length > 0) {
      totalExcelEarnings = roundCurrency2(totalExcelEarnings + matched.totalEarnings);
      totalExcelDeductions = roundCurrency2(totalExcelDeductions + matched.totalDeductions);

      adjustmentSummaries.push({
        employeeId: emp.id,
        employeeName,
        employeeNo,
        totalEarnings: matched.totalEarnings,
        totalDeductions: matched.totalDeductions,
        netDelta: roundCurrency2(matched.totalEarnings - matched.totalDeductions),
        earningsCount: matched.earningsCount,
        deductionsCount: matched.deductionsCount,
        items: matched.items,
      });
    }
  }

  return {
    eligibleEmployees,
    heldEmployees,
    adjustmentSummaries,
    totalExcelEarnings,
    totalExcelDeductions,
  };
}

/**
 * Computes an individual employee's Excel-uploaded monthly/period adjustments for `periodMonth` (YYYY-MM).
 */
export function getEmployeeExcelAdjustmentsForMonth(
  employee:
    | {
        metadata?: Record<string, unknown> | null;
      }
    | null
    | undefined,
  periodMonth: string,
): EmployeeExcelAdjustmentsForMonthResult {
  const matched = collectMatchedEmployeeAdjustments(employee, periodMonth);
  return {
    extraEarnings: matched.totalEarnings,
    extraDeductions: matched.totalDeductions,
    itemsCount: matched.items.length,
  };
}
