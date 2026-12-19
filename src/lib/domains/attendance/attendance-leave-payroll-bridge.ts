/**
 * Pure Attendance → Leaves & Payroll Bridge engine.
 * Evaluates monthly attendance records alongside approved leave requests and employee
 * salary baselines to surface payroll-blocking anomalies, leave day splits, and
 * estimated unpaid-leave / absence-late deductions with zero React or DOM dependencies.
 */

export interface BridgeAttendanceRecord {
  id?: string;
  employeeId: string;
  workDate: string;
  status?: string;
  checkIn?: string | null;
  checkOut?: string | null;
  lateMinutes?: number;
  overtimeMinutes?: number;
  overtimeApproved?: boolean;
}

export interface BridgeLeaveRequest {
  id?: string;
  employeeId: string;
  startDate: string;
  endDate: string;
  status?: string;
  isPaid?: boolean;
  chargeableDays?: number;
  leaveTypeName?: string;
}

export interface BridgeEmployee {
  id: string;
  employeeNo?: string;
  firstNameAr?: string;
  lastNameAr?: string;
  basicSalary?: number;
  totalSalary?: number;
  payrollHold?: boolean;
}

export type AttendancePayrollSyncAnomalyType =
  | "duplicate_punch"
  | "missing_checkout"
  | "leave_attendance_overlap"
  | "unapproved_overtime";

export interface AttendancePayrollSyncAnomaly {
  employeeId: string;
  employeeNo: string;
  employeeName: string;
  workDate: string;
  type: AttendancePayrollSyncAnomalyType;
  messageAr: string;
}

export interface EmployeeAttendanceLeaveSyncSummary {
  employeeId: string;
  employeeNo: string;
  employeeName: string;
  absentDays: number;
  lateMinutes: number;
  approvedOvertimeHours: number;
  unapprovedOvertimeHours: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  estimatedUnpaidLeaveDeduction: number;
  estimatedAbsenceLateDeduction: number;
  isPayrollHold: boolean;
}

export interface AttendanceLeavePayrollSyncReport {
  periodMonth: string;
  totalRecords: number;
  totalAbsentDays: number;
  totalLateMinutes: number;
  totalApprovedOvertimeHours: number;
  totalUnapprovedOvertimeHours: number;
  totalPaidLeaveDays: number;
  totalUnpaidLeaveDays: number;
  totalEstimatedUnpaidLeaveDeduction: number;
  duplicatePunchCount: number;
  missingCheckoutCount: number;
  leaveOverlapCount: number;
  anomalies: AttendancePayrollSyncAnomaly[];
  employeeSummaries: EmployeeAttendanceLeaveSyncSummary[];
  isReadyForPayroll: boolean;
}

export interface EvaluateAttendanceLeavePayrollSyncParams {
  periodMonth: string;
  employees: BridgeEmployee[];
  attendanceRecords: BridgeAttendanceRecord[];
  leaveRequests: BridgeLeaveRequest[];
  daysBasis?: 30 | number;
}

const MS_PER_DAY = 86_400_000;
const STANDARD_HOURS_PER_DAY = 8;

interface MonthBounds {
  periodMonth: string;
  startMs: number;
  endMs: number;
}

interface EmployeeAccumulator {
  employeeId: string;
  employeeNo: string;
  employeeName: string;
  basicSalary: number;
  isPayrollHold: boolean;
  absentDays: number;
  lateMinutes: number;
  approvedOvertimeMinutes: number;
  unapprovedOvertimeMinutes: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
}

interface ApprovedLeaveInterval {
  startMs: number;
  endMs: number;
  isPaid: boolean;
  leaveTypeName?: string;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const scaled = Math.abs(value) * 100;
  const rounded =
    (Math.floor(scaled + 0.5 + Number.EPSILON * 8 * Math.max(1, scaled)) / 100) * sign;
  return rounded === 0 ? 0 : rounded;
}

function normalizePeriodMonth(raw: string): string {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed) return "";
  const match = /^(\d{4})-(\d{1,2})/.exec(trimmed);
  if (!match) return trimmed;
  return `${match[1]}-${match[2].padStart(2, "0")}`;
}

function getMonthBounds(periodMonth: string): MonthBounds | null {
  const match = /^(\d{4})-(\d{2})$/.exec(periodMonth);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }
  const startMs = Date.UTC(year, month - 1, 1);
  const endMs = Date.UTC(year, month, 0);
  return { periodMonth, startMs, endMs };
}

function normalizeWorkDate(raw: string): string {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : trimmed;
}

function parseStrictUtcDayMs(raw?: string | null): number | null {
  if (typeof raw !== "string") return null;
  const normalized = normalizeWorkDate(raw);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utcMs;
}

function normalizeStatus(raw?: string): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

function isApprovedLeaveStatus(raw?: string): boolean {
  const status = normalizeStatus(raw);
  return status === "approved" || status === "معتمد";
}

function isAbsentStatus(status: string): boolean {
  return status === "absent" || status === "غائب";
}

function isLeaveStatus(status: string): boolean {
  return status === "leave" || status === "on_leave" || status === "إجازة";
}

function isPresentOrLateStatus(status: string): boolean {
  return status === "present" || status === "late" || status === "حاضر" || status === "متأخر";
}

function hasNonEmptyValue(value?: string | null): boolean {
  if (typeof value !== "string") return false;
  return value.trim().length > 0;
}

function resolveEmployeeDisplayName(employee: BridgeEmployee | undefined, fallbackId: string): string {
  if (!employee) return fallbackId || "موظف غير مسجل";
  const fullName = [employee.firstNameAr, employee.lastNameAr]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .map((part) => part.trim())
    .join(" ");
  if (fullName) return fullName;
  if (employee.employeeNo && employee.employeeNo.trim().length > 0) return employee.employeeNo.trim();
  return employee.id;
}

function getOrCreateAccumulator(
  map: Map<string, EmployeeAccumulator>,
  employeeById: Map<string, BridgeEmployee>,
  employeeId: string,
): EmployeeAccumulator {
  const existing = map.get(employeeId);
  if (existing) return existing;

  const employee = employeeById.get(employeeId);
  const acc: EmployeeAccumulator = {
    employeeId,
    employeeNo: employee?.employeeNo?.trim() ?? "",
    employeeName: resolveEmployeeDisplayName(employee, employeeId),
    basicSalary: Math.max(0, Number(employee?.basicSalary) || 0),
    isPayrollHold: Boolean(employee?.payrollHold),
    absentDays: 0,
    lateMinutes: 0,
    approvedOvertimeMinutes: 0,
    unapprovedOvertimeMinutes: 0,
    paidLeaveDays: 0,
    unpaidLeaveDays: 0,
  };
  map.set(employeeId, acc);
  return acc;
}

function resolveAttendanceStatusAr(status: string): string {
  if (status === "late" || status === "متأخر") return "متأخر";
  return "حاضر";
}

export function evaluateAttendanceLeavePayrollSync(
  params: EvaluateAttendanceLeavePayrollSyncParams,
): AttendanceLeavePayrollSyncReport {
  const normalizedPeriod = normalizePeriodMonth(params.periodMonth);
  const monthBounds = getMonthBounds(normalizedPeriod);
  const daysBasis =
    typeof params.daysBasis === "number" && Number.isFinite(params.daysBasis) && params.daysBasis > 0
      ? params.daysBasis
      : 30;

  const employeeById = new Map<string, BridgeEmployee>();
  const accumulators = new Map<string, EmployeeAccumulator>();

  for (const employee of params.employees) {
    if (!employee?.id) continue;
    employeeById.set(employee.id, employee);
    getOrCreateAccumulator(accumulators, employeeById, employee.id);
  }

  // 1. Index approved leaves overlapping the target period month (accurate UTC day overlap)
  const approvedLeavesByEmployee = new Map<string, ApprovedLeaveInterval[]>();

  if (monthBounds) {
    for (const leave of params.leaveRequests) {
      if (!leave?.employeeId || !isApprovedLeaveStatus(leave.status)) continue;

      const leaveStartMs = parseStrictUtcDayMs(leave.startDate);
      const leaveEndMs = parseStrictUtcDayMs(leave.endDate);
      if (leaveStartMs === null || leaveEndMs === null || leaveEndMs < leaveStartMs) continue;

      const overlapStartMs = Math.max(leaveStartMs, monthBounds.startMs);
      const overlapEndMs = Math.min(leaveEndMs, monthBounds.endMs);
      if (overlapStartMs > overlapEndMs) continue;

      const calendarOverlapDays = Math.floor((overlapEndMs - overlapStartMs) / MS_PER_DAY) + 1;
      const totalLeaveCalendarDays = Math.floor((leaveEndMs - leaveStartMs) / MS_PER_DAY) + 1;

      const hasChargeableDays =
        typeof leave.chargeableDays === "number" &&
        Number.isFinite(leave.chargeableDays) &&
        leave.chargeableDays >= 0;

      const overlapDays = hasChargeableDays
        ? leaveStartMs >= monthBounds.startMs && leaveEndMs <= monthBounds.endMs
          ? round2(leave.chargeableDays!)
          : round2((leave.chargeableDays! * calendarOverlapDays) / totalLeaveCalendarDays)
        : calendarOverlapDays;

      const isPaid = leave.isPaid !== false;
      const acc = getOrCreateAccumulator(accumulators, employeeById, leave.employeeId);
      if (isPaid) {
        acc.paidLeaveDays = round2(acc.paidLeaveDays + overlapDays);
      } else {
        acc.unpaidLeaveDays = round2(acc.unpaidLeaveDays + overlapDays);
      }

      const intervals = approvedLeavesByEmployee.get(leave.employeeId) ?? [];
      intervals.push({
        startMs: overlapStartMs,
        endMs: overlapEndMs,
        isPaid,
        leaveTypeName: leave.leaveTypeName?.trim() || undefined,
      });
      approvedLeavesByEmployee.set(leave.employeeId, intervals);
    }
  }

  // 2. Filter attendance records for the requested period month
  const periodRecords = normalizedPeriod
    ? params.attendanceRecords.filter((rec) => {
        if (!rec?.employeeId) return false;
        const workDate = normalizeWorkDate(rec.workDate);
        return workDate.startsWith(normalizedPeriod);
      })
    : [];

  const anomalies: AttendancePayrollSyncAnomaly[] = [];
  const recordsByEmployeeDate = new Map<string, BridgeAttendanceRecord[]>();
  const leaveOverlapSeen = new Set<string>();

  let duplicatePunchCount = 0;
  let missingCheckoutCount = 0;
  let leaveOverlapCount = 0;

  for (const record of periodRecords) {
    const workDate = normalizeWorkDate(record.workDate);
    const status = normalizeStatus(record.status);
    const acc = getOrCreateAccumulator(accumulators, employeeById, record.employeeId);
    const dateKey = `${record.employeeId}::${workDate}`;

    // Track duplicate punch groups
    const existingGroup = recordsByEmployeeDate.get(dateKey);
    if (existingGroup) {
      existingGroup.push(record);
    } else {
      recordsByEmployeeDate.set(dateKey, [record]);
    }

    // Absence & late accumulation
    if (isAbsentStatus(status)) {
      acc.absentDays += 1;
    }

    const lateMinutes = Math.max(0, Number(record.lateMinutes) || 0);
    if (lateMinutes > 0) {
      acc.lateMinutes += lateMinutes;
    }

    // Overtime tracking & unapproved overtime warning
    const overtimeMinutes = Math.max(0, Number(record.overtimeMinutes) || 0);
    if (overtimeMinutes > 0) {
      if (record.overtimeApproved === true) {
        acc.approvedOvertimeMinutes += overtimeMinutes;
      } else {
        acc.unapprovedOvertimeMinutes += overtimeMinutes;
        if (record.overtimeApproved === false) {
          anomalies.push({
            employeeId: acc.employeeId,
            employeeNo: acc.employeeNo,
            employeeName: acc.employeeName,
            workDate,
            type: "unapproved_overtime",
            messageAr: `ساعات عمل إضافي غير معتمدة (${round2(overtimeMinutes / 60)} ساعة) تتطلب المراجعة قبل الترحيل للرواتب`,
          });
        }
      }
    }

    // Missing checkout detection on non-leave / non-absent records
    const hasCheckIn = hasNonEmptyValue(record.checkIn);
    const hasCheckOut = hasNonEmptyValue(record.checkOut);
    if (!isLeaveStatus(status) && !isAbsentStatus(status) && hasCheckIn && !hasCheckOut) {
      missingCheckoutCount += 1;
      anomalies.push({
        employeeId: acc.employeeId,
        employeeNo: acc.employeeNo,
        employeeName: acc.employeeName,
        workDate,
        type: "missing_checkout",
        messageAr: `بصمة دخول مسجلة (${record.checkIn!.trim()}) بدون بصمة انصراف لهذا اليوم`,
      });
    }

    // Approved leave overlapping a present / late attendance punch
    if (isPresentOrLateStatus(status) && !leaveOverlapSeen.has(dateKey)) {
      const workDateMs = parseStrictUtcDayMs(workDate);
      const intervals = approvedLeavesByEmployee.get(record.employeeId);
      if (workDateMs !== null && intervals && intervals.length > 0) {
        const overlappingLeave = intervals.find(
          (interval) => workDateMs >= interval.startMs && workDateMs <= interval.endMs,
        );
        if (overlappingLeave) {
          leaveOverlapSeen.add(dateKey);
          leaveOverlapCount += 1;
          const leaveSuffix = overlappingLeave.leaveTypeName
            ? ` (${overlappingLeave.leaveTypeName})`
            : "";
          anomalies.push({
            employeeId: acc.employeeId,
            employeeNo: acc.employeeNo,
            employeeName: acc.employeeName,
            workDate,
            type: "leave_attendance_overlap",
            messageAr: `تعارض تسجيل ${resolveAttendanceStatusAr(status)} مع إجازة معتمدة${leaveSuffix} في نفس التاريخ`,
          });
        }
      }
    }
  }

  // Emit duplicate punch anomalies (one entry per duplicated employeeId + workDate)
  for (const [dateKey, records] of recordsByEmployeeDate.entries()) {
    if (records.length <= 1) continue;
    const separatorIdx = dateKey.indexOf("::");
    const employeeId = dateKey.slice(0, separatorIdx);
    const workDate = dateKey.slice(separatorIdx + 2);
    const acc = getOrCreateAccumulator(accumulators, employeeById, employeeId);
    duplicatePunchCount += 1;
    anomalies.push({
      employeeId: acc.employeeId,
      employeeNo: acc.employeeNo,
      employeeName: acc.employeeName,
      workDate,
      type: "duplicate_punch",
      messageAr: `بصمة مكررة لنفس الموظف في نفس اليوم (${records.length} سجلات حضور)`,
    });
  }

  anomalies.sort((a, b) => {
    const dateCompare = a.workDate.localeCompare(b.workDate);
    if (dateCompare !== 0) return dateCompare;
    const empCompare = (a.employeeNo || a.employeeName).localeCompare(
      b.employeeNo || b.employeeName,
      "ar",
    );
    if (empCompare !== 0) return empCompare;
    return a.type.localeCompare(b.type);
  });

  // 3. Build per-employee summaries and reconcile totals
  let totalAbsentDays = 0;
  let totalLateMinutes = 0;
  let totalApprovedOvertimeHours = 0;
  let totalUnapprovedOvertimeHours = 0;
  let totalPaidLeaveDays = 0;
  let totalUnpaidLeaveDays = 0;
  let totalEstimatedUnpaidLeaveDeduction = 0;

  const employeeSummaries: EmployeeAttendanceLeaveSyncSummary[] = [];

  for (const acc of accumulators.values()) {
    const dailyWage = acc.basicSalary / daysBasis;
    const hourlyWage = dailyWage / STANDARD_HOURS_PER_DAY;
    const approvedOvertimeHours = round2(acc.approvedOvertimeMinutes / 60);
    const unapprovedOvertimeHours = round2(acc.unapprovedOvertimeMinutes / 60);
    const estimatedUnpaidLeaveDeduction = round2(dailyWage * acc.unpaidLeaveDays);
    const estimatedAbsenceLateDeduction = round2(
      dailyWage * acc.absentDays + hourlyWage * (acc.lateMinutes / 60),
    );

    totalAbsentDays += acc.absentDays;
    totalLateMinutes += acc.lateMinutes;
    totalApprovedOvertimeHours = round2(totalApprovedOvertimeHours + approvedOvertimeHours);
    totalUnapprovedOvertimeHours = round2(totalUnapprovedOvertimeHours + unapprovedOvertimeHours);
    totalPaidLeaveDays = round2(totalPaidLeaveDays + acc.paidLeaveDays);
    totalUnpaidLeaveDays = round2(totalUnpaidLeaveDays + acc.unpaidLeaveDays);
    totalEstimatedUnpaidLeaveDeduction = round2(
      totalEstimatedUnpaidLeaveDeduction + estimatedUnpaidLeaveDeduction,
    );

    employeeSummaries.push({
      employeeId: acc.employeeId,
      employeeNo: acc.employeeNo,
      employeeName: acc.employeeName,
      absentDays: acc.absentDays,
      lateMinutes: acc.lateMinutes,
      approvedOvertimeHours,
      unapprovedOvertimeHours,
      paidLeaveDays: acc.paidLeaveDays,
      unpaidLeaveDays: acc.unpaidLeaveDays,
      estimatedUnpaidLeaveDeduction,
      estimatedAbsenceLateDeduction,
      isPayrollHold: acc.isPayrollHold,
    });
  }

  return {
    periodMonth: normalizedPeriod,
    totalRecords: periodRecords.length,
    totalAbsentDays,
    totalLateMinutes: round2(totalLateMinutes),
    totalApprovedOvertimeHours,
    totalUnapprovedOvertimeHours,
    totalPaidLeaveDays,
    totalUnpaidLeaveDays,
    totalEstimatedUnpaidLeaveDeduction,
    duplicatePunchCount,
    missingCheckoutCount,
    leaveOverlapCount,
    anomalies,
    employeeSummaries,
    isReadyForPayroll:
      duplicatePunchCount === 0 && missingCheckoutCount === 0 && leaveOverlapCount === 0,
  };
}
