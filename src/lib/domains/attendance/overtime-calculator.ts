// ============================================================================
// AUTOMATIC BIOMETRIC ATTENDANCE CALCULATOR
// Derives Overtime, Late Arrival, Early Departure, and Missing Punch Diagnostics
// strictly from the employee's assigned Shift Schedule + Biometric Attendance
// Reports (`attendance_records` / `punches`) — ZERO manual minutes/hours entry.
// ============================================================================

import { supabase } from "@/integrations/supabase/client";
import type {
  AttendancePolicy,
  CompanyProfile,
  DailyAttendanceRecord,
  Employee,
  ShiftDefinition,
  WorkLocation,
} from "../../../types";
import {
  formatTimeArabic,
  normalizeHHMM,
  resolveEmployeeWorkSchedule,
  type ResolvedEmployeeWorkSchedule,
} from "../shifts/employee-schedule-resolver";

export type DailyOvertimeDetectionStatus =
  | "detected" // Actual check-out exceeded shift end (or worked on rest day) -> overtime > 0
  | "within_shift" // Complete attendance record found, but no overtime hours beyond shift
  | "missing_checkout" // Check-in exists, check-out not recorded yet
  | "no_attendance"; // No attendance/punch recorded for that date yet

export interface EmployeeDailyAttendanceSnapshot {
  workDate: string;
  checkIn: string | null;
  checkOut: string | null;
  scheduledIn: string | null;
  scheduledOut: string | null;
  recordedOvertimeMinutes: number;
  recordedLateMinutes?: number;
  recordedEarlyDepartureMinutes?: number;
  workedMinutes: number;
  status: string | null;
  source: "attendance_records" | "punches" | "local_context" | "none";
}

export interface CalculatedDailyOvertimeResult {
  workDate: string;
  status: DailyOvertimeDetectionStatus;
  schedule: ResolvedEmployeeWorkSchedule;
  isRestDay: boolean;
  shiftStart: string; // HH:mm
  shiftEnd: string; // HH:mm
  shiftStartFormatted: string;
  shiftEndFormatted: string;
  actualIn: string | null; // HH:mm
  actualOut: string | null; // HH:mm
  actualInFormatted: string | null;
  actualOutFormatted: string | null;
  scheduledShiftMinutes: number;
  actualWorkedMinutes: number;
  overtimeMinutes: number;
  overtimeHours: number; // rounded to 2 decimal places
  overtimeFormattedAr: string; // e.g. "ساعتان (120 دقيقة)"
  rateType: "regular_150" | "holiday_200";
  rateMultiplier: number;
  source: EmployeeDailyAttendanceSnapshot["source"];
  summaryMessageAr: string;
}

export type BiometricPermissionSubtype =
  | "استئذان خروج مبكر"
  | "تأخر صباحي بعذر"
  | "طلب عمل عن بُعد"
  | "مهمة خارجية أثناء الدوام";

export type BiometricPermissionStatus =
  | "detected" // Verified late/early minutes from biometric punch (or shift-derived full day for remote/mission)
  | "no_violation" // Biometric punch exists and is on-time -> 0 late/early minutes
  | "missing_punch" // Required check-in or check-out punch is missing from biometric report
  | "no_attendance" // No biometric record exists for this date
  | "rest_day"; // Selected date is a weekly rest day

export interface CalculatedBiometricPermissionResult {
  workDate: string;
  subtype: BiometricPermissionSubtype;
  kind: "late_arrival" | "early_departure" | "remote_work" | "external_mission";
  status: BiometricPermissionStatus;
  canSubmit: boolean;
  schedule: ResolvedEmployeeWorkSchedule;
  isRestDay: boolean;
  shiftStart: string;
  shiftEnd: string;
  shiftStartFormatted: string;
  shiftEndFormatted: string;
  actualIn: string | null;
  actualOut: string | null;
  actualInFormatted: string | null;
  actualOutFormatted: string | null;
  durationMinutes: number;
  durationHours: number;
  durationFormattedAr: string;
  durationLabelAr: string;
  source: EmployeeDailyAttendanceSnapshot["source"];
  summaryMessageAr: string;
}

export type BiometricCorrectionDiagnosisStatus =
  | "missing_both" // Neither check-in nor check-out recorded
  | "missing_checkout" // Check-in recorded, check-out missing
  | "missing_checkin" // Check-out recorded, check-in missing
  | "has_anomaly" // Both punches recorded, but late/early departure detected
  | "complete_ok" // Complete regular punches with zero discrepancy
  | "rest_day"; // Weekly rest day

export interface BiometricCorrectionDiagnosisResult {
  workDate: string;
  status: BiometricCorrectionDiagnosisStatus;
  schedule: ResolvedEmployeeWorkSchedule;
  isRestDay: boolean;
  shiftStart: string;
  shiftEnd: string;
  shiftStartFormatted: string;
  shiftEndFormatted: string;
  actualIn: string | null;
  actualOut: string | null;
  actualInFormatted: string | null;
  actualOutFormatted: string | null;
  lateMinutes: number;
  earlyDepartureMinutes: number;
  discrepancyMinutes: number;
  discrepancyFormattedAr: string;
  diagnosisBadgeAr: string;
  source: EmployeeDailyAttendanceSnapshot["source"];
  summaryMessageAr: string;
}

/**
 * Parse an ISO date string (YYYY-MM-DD) safely into a local Date at midday
 * so getDay() never drifts across timezones.
 */
export function parseIsoDateMidday(workDate: string): Date {
  const m = String(workDate || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
}

/**
 * Parse HH:mm or HH:mm:ss or ISO timestamp into minutes from midnight [0..1439].
 */
export function parseTimeToMinutes(raw?: string | null): number | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isoMatch = trimmed.match(/^\d{4}-\d{2}-\d{2}[T\s](\d{1,2}):(\d{2})/);
  if (isoMatch) {
    const h = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return h * 60 + m;
  }

  const hmMatch = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (hmMatch) {
    const h = Number(hmMatch[1]);
    const m = Number(hmMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return h * 60 + m;
  }

  return null;
}

/**
 * Extract normalized HH:mm from a time or ISO datetime string.
 */
export function extractHHMM(raw?: string | null): string | null {
  const mins = parseTimeToMinutes(raw);
  if (mins === null) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Format duration in minutes into crisp Arabic prose + exact minutes.
 * Examples:
 *  - 120 -> "ساعتان (120 دقيقة)"
 *  - 90  -> "ساعة واحدة و 30 دقيقة (90 دقيقة)"
 *  - 45  -> "45 دقيقة"
 *  - 180 -> "3 ساعات (180 دقيقة)"
 *  - 0   -> "0 دقيقة"
 */
export function formatOvertimeDurationAr(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins === 0) return "0 دقيقة";

  const hours = Math.floor(mins / 60);
  const rem = mins % 60;

  if (hours === 0) {
    return `${rem} دقيقة`;
  }

  const hourLabel =
    hours === 1
      ? "ساعة واحدة"
      : hours === 2
        ? "ساعتان"
        : hours <= 10
          ? `${hours} ساعات`
          : `${hours} ساعة`;

  if (rem === 0) {
    return `${hourLabel} (${mins} دقيقة)`;
  }

  return `${hourLabel} و ${rem} دقيقة (${mins} دقيقة)`;
}

export interface CalculateDailyOvertimeInput {
  workDate: string;
  employee?: Partial<Employee> | null;
  shifts?: ShiftDefinition[] | null;
  workLocations?: WorkLocation[] | null;
  scheduleAssignments?: Array<{
    employeeId: string;
    shiftId?: string | null;
    workDate?: string;
    isRestDay?: boolean;
    shiftNameAr?: string | null;
  }> | null;
  company?:
    | (Partial<CompanyProfile> & {
        workWeekDays?: number[];
        defaultWorkingHoursPerDay?: number;
      })
    | null;
  attendanceSnapshot?: EmployeeDailyAttendanceSnapshot | null;
  attendancePolicy?: AttendancePolicy | null;
}

function resolveShiftBounds(input: CalculateDailyOvertimeInput) {
  const parsedDate = parseIsoDateMidday(input.workDate);
  const schedule = resolveEmployeeWorkSchedule({
    employee: input.employee,
    shifts: input.shifts ?? [],
    workLocations: input.workLocations ?? [],
    scheduleAssignments: input.scheduleAssignments ?? [],
    company: input.company,
    todayDate: parsedDate,
  });

  const shiftStart = normalizeHHMM(input.attendanceSnapshot?.scheduledIn || schedule.startTime, "08:00");
  const shiftEnd = normalizeHHMM(input.attendanceSnapshot?.scheduledOut || schedule.endTime, "16:00");
  const shiftStartMins = parseTimeToMinutes(shiftStart) ?? 8 * 60;
  let shiftEndMins = parseTimeToMinutes(shiftEnd) ?? 16 * 60;
  if (shiftEndMins <= shiftStartMins || schedule.isOvernight) {
    shiftEndMins += 24 * 60;
  }
  const scheduledShiftMinutes = Math.max(60, shiftEndMins - shiftStartMins);
  const actualIn = extractHHMM(input.attendanceSnapshot?.checkIn);
  const actualOut = extractHHMM(input.attendanceSnapshot?.checkOut);
  const actualInMins = parseTimeToMinutes(actualIn);
  let actualOutMins = parseTimeToMinutes(actualOut);
  if (actualInMins !== null && actualOutMins !== null && actualOutMins < actualInMins) {
    actualOutMins += 24 * 60;
  }

  return {
    schedule,
    isRestDay: schedule.isTodayRestDay,
    shiftStart,
    shiftEnd,
    shiftStartFormatted: formatTimeArabic(shiftStart),
    shiftEndFormatted: formatTimeArabic(shiftEnd),
    shiftStartMins,
    shiftEndMins,
    scheduledShiftMinutes,
    actualIn,
    actualOut,
    actualInFormatted: actualIn ? formatTimeArabic(actualIn) : null,
    actualOutFormatted: actualOut ? formatTimeArabic(actualOut) : null,
    actualInMins,
    actualOutMins,
    graceIn: Math.max(
      0,
      Number(
        input.attendancePolicy?.gracePeriodInMinutes ?? schedule.graceMinutesArrival ?? 0,
      ),
    ),
    graceOut: Math.max(
      0,
      Number(
        input.attendancePolicy?.gracePeriodOutMinutes ?? schedule.graceMinutesDeparture ?? 0,
      ),
    ),
    source: input.attendanceSnapshot?.source ?? ("none" as const),
  };
}

/**
 * Pure deterministic calculation of actual daily overtime based on
 * the employee's assigned shift schedule for `workDate` and actual attendance/punches.
 */
export function calculateDailyOvertimeFromAttendance(
  input: CalculateDailyOvertimeInput,
): CalculatedDailyOvertimeResult {
  const { workDate, attendanceSnapshot, attendancePolicy } = input;
  const ctx = resolveShiftBounds(input);

  const regularMult = Number(attendancePolicy?.overtimeRegularMultiplier ?? 1.5);
  const holidayMult = Number(attendancePolicy?.overtimeHolidayMultiplier ?? 2.0);
  const rateType: "regular_150" | "holiday_200" = ctx.isRestDay ? "holiday_200" : "regular_150";
  const rateMultiplier = ctx.isRestDay ? holidayMult : regularMult;

  // Case 1: Both actual check-in and check-out exist
  if (ctx.actualInMins !== null && ctx.actualOutMins !== null) {
    const actualWorkedMinutes = Math.max(0, ctx.actualOutMins - ctx.actualInMins);

    let overtimeMinutes = 0;
    if (ctx.isRestDay) {
      overtimeMinutes = actualWorkedMinutes;
    } else {
      const graceIn = Math.max(0, Number(ctx.schedule.graceMinutesArrival ?? 0));
      const afterShiftMinutes = Math.max(0, ctx.actualOutMins - ctx.shiftEndMins);
      const netExcessMinutes = Math.max(0, actualWorkedMinutes - ctx.scheduledShiftMinutes);

      if (ctx.actualInMins <= ctx.shiftStartMins + graceIn) {
        overtimeMinutes = afterShiftMinutes;
      } else {
        overtimeMinutes = Math.min(afterShiftMinutes, netExcessMinutes);
      }

      if (overtimeMinutes === 0 && Number(attendanceSnapshot?.recordedOvertimeMinutes ?? 0) > 0) {
        overtimeMinutes = Math.round(Number(attendanceSnapshot?.recordedOvertimeMinutes ?? 0));
      }
    }

    const overtimeHours = Math.round((overtimeMinutes / 60) * 100) / 100;
    const overtimeFormattedAr = formatOvertimeDurationAr(overtimeMinutes);

    if (overtimeMinutes > 0) {
      return {
        workDate,
        status: "detected",
        schedule: ctx.schedule,
        isRestDay: ctx.isRestDay,
        shiftStart: ctx.shiftStart,
        shiftEnd: ctx.shiftEnd,
        shiftStartFormatted: ctx.shiftStartFormatted,
        shiftEndFormatted: ctx.shiftEndFormatted,
        actualIn: ctx.actualIn,
        actualOut: ctx.actualOut,
        actualInFormatted: ctx.actualInFormatted,
        actualOutFormatted: ctx.actualOutFormatted,
        scheduledShiftMinutes: ctx.scheduledShiftMinutes,
        actualWorkedMinutes,
        overtimeMinutes,
        overtimeHours,
        overtimeFormattedAr,
        rateType,
        rateMultiplier,
        source: ctx.source,
        summaryMessageAr: ctx.isRestDay
          ? `عمل في يوم راحة أسبوعية (${ctx.actualInFormatted} ← ${ctx.actualOutFormatted}) بإجمالي إضافي ${overtimeFormattedAr}.`
          : `تجاوزت وقت الانصراف الرسمي (${ctx.shiftEndFormatted}) حتى ${ctx.actualOutFormatted} بواقع ${overtimeFormattedAr}.`,
      };
    }

    return {
      workDate,
      status: "within_shift",
      schedule: ctx.schedule,
      isRestDay: ctx.isRestDay,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: ctx.actualIn,
      actualOut: ctx.actualOut,
      actualInFormatted: ctx.actualInFormatted,
      actualOutFormatted: ctx.actualOutFormatted,
      scheduledShiftMinutes: ctx.scheduledShiftMinutes,
      actualWorkedMinutes,
      overtimeMinutes: 0,
      overtimeHours: 0,
      overtimeFormattedAr: "0 دقيقة",
      rateType,
      rateMultiplier,
      source: ctx.source,
      summaryMessageAr: `تم تسجيل انصرافك الساعة ${ctx.actualOutFormatted} ضمن حدود الوردية الرسمية (${ctx.shiftStartFormatted} – ${ctx.shiftEndFormatted}) ولا توجد ساعات عمل إضافي مرصودة.`,
    };
  }

  // Case 2: Recorded overtime minutes exist on attendance record even without explicit check-out string
  if (Number(attendanceSnapshot?.recordedOvertimeMinutes ?? 0) > 0) {
    const overtimeMinutes = Math.round(Number(attendanceSnapshot?.recordedOvertimeMinutes ?? 0));
    const overtimeHours = Math.round((overtimeMinutes / 60) * 100) / 100;
    const overtimeFormattedAr = formatOvertimeDurationAr(overtimeMinutes);
    return {
      workDate,
      status: "detected",
      schedule: ctx.schedule,
      isRestDay: ctx.isRestDay,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: ctx.actualIn,
      actualOut: ctx.actualOut,
      actualInFormatted: ctx.actualInFormatted,
      actualOutFormatted: ctx.actualOutFormatted,
      scheduledShiftMinutes: ctx.scheduledShiftMinutes,
      actualWorkedMinutes: Number(attendanceSnapshot?.workedMinutes ?? 0),
      overtimeMinutes,
      overtimeHours,
      overtimeFormattedAr,
      rateType,
      rateMultiplier,
      source: ctx.source,
      summaryMessageAr: `تم رصد عمل إضافي مسجل في هذا اليوم بواقع ${overtimeFormattedAr}.`,
    };
  }

  // Case 3: Check-in recorded, check-out still missing
  if (ctx.actualInMins !== null && ctx.actualOutMins === null) {
    return {
      workDate,
      status: "missing_checkout",
      schedule: ctx.schedule,
      isRestDay: ctx.isRestDay,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: ctx.actualIn,
      actualOut: null,
      actualInFormatted: ctx.actualInFormatted,
      actualOutFormatted: null,
      scheduledShiftMinutes: ctx.scheduledShiftMinutes,
      actualWorkedMinutes: 0,
      overtimeMinutes: 0,
      overtimeHours: 0,
      overtimeFormattedAr: "0 دقيقة",
      rateType,
      rateMultiplier,
      source: ctx.source,
      summaryMessageAr: `تم تسجيل الدخول الساعة ${ctx.actualInFormatted} ولم يُسجّل الانصراف بعد؛ يُحتسب الإضافي تلقائياً فور تسجيل بصمة الانصراف.`,
    };
  }

  // Case 4: No attendance record or punches found for this date
  return {
    workDate,
    status: "no_attendance",
    schedule: ctx.schedule,
    isRestDay: ctx.isRestDay,
    shiftStart: ctx.shiftStart,
    shiftEnd: ctx.shiftEnd,
    shiftStartFormatted: ctx.shiftStartFormatted,
    shiftEndFormatted: ctx.shiftEndFormatted,
    actualIn: null,
    actualOut: null,
    actualInFormatted: null,
    actualOutFormatted: null,
    scheduledShiftMinutes: ctx.scheduledShiftMinutes,
    actualWorkedMinutes: 0,
    overtimeMinutes: 0,
    overtimeHours: 0,
    overtimeFormattedAr: "0 دقيقة",
    rateType,
    rateMultiplier,
    source: "none",
    summaryMessageAr: `لا يوجد سجل حضور وانصراف مسجّل بتاريخ ${workDate}؛ يُحتسب العمل الإضافي تلقائياً بعد تسجيل بصمة الحضور والانصراف أو اعتماد تصحيح البصمة.`,
  };
}

/**
 * Compute biometric-verified Late Arrival, Early Departure, or Shift-derived Remote/Mission
 * permission duration strictly from attendance reports & shift schedule — ZERO manual input.
 */
export function calculateBiometricPermissionFromAttendance(
  input: CalculateDailyOvertimeInput & {
    subtype?: string;
  },
): CalculatedBiometricPermissionResult {
  const { workDate, attendanceSnapshot } = input;
  const ctx = resolveShiftBounds(input);

  const normalizedSubtype: BiometricPermissionSubtype =
    input.subtype === "تأخر صباحي بعذر"
      ? "تأخر صباحي بعذر"
      : input.subtype === "طلب عمل عن بُعد"
        ? "طلب عمل عن بُعد"
        : input.subtype === "مهمة خارجية أثناء الدوام"
          ? "مهمة خارجية أثناء الدوام"
          : "استئذان خروج مبكر";

  const kind: CalculatedBiometricPermissionResult["kind"] =
    normalizedSubtype === "تأخر صباحي بعذر"
      ? "late_arrival"
      : normalizedSubtype === "طلب عمل عن بُعد"
        ? "remote_work"
        : normalizedSubtype === "مهمة خارجية أثناء الدوام"
          ? "external_mission"
          : "early_departure";

  const durationLabelAr =
    kind === "late_arrival"
      ? "دقائق التأخير المرصودة تلقائياً من البصمة"
      : kind === "early_departure"
        ? "دقائق الانصراف المبكر المرصودة تلقائياً من البصمة"
        : "مدة الدوام المحتسبة تلقائياً من الوردية";

  // 1) Rest Day Guard
  if (ctx.isRestDay) {
    return {
      workDate,
      subtype: normalizedSubtype,
      kind,
      status: "rest_day",
      canSubmit: false,
      schedule: ctx.schedule,
      isRestDay: true,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: ctx.actualIn,
      actualOut: ctx.actualOut,
      actualInFormatted: ctx.actualInFormatted,
      actualOutFormatted: ctx.actualOutFormatted,
      durationMinutes: 0,
      durationHours: 0,
      durationFormattedAr: "0 دقيقة",
      durationLabelAr,
      source: ctx.source,
      summaryMessageAr: `تاريخ ${workDate} يُعد يوم راحة أسبوعية وفق جدول دوامك المعتمد، ولا يلزم تقديم إذن حضور أو انصراف فيه.`,
    };
  }

  // 2) Remote Work / External Mission -> auto-derived from assigned shift schedule
  if (kind === "remote_work" || kind === "external_mission") {
    const netMinutes = Math.max(
      60,
      ctx.scheduledShiftMinutes - Math.max(0, Number(ctx.schedule.breakMinutes ?? 0)),
    );
    const hours = Math.round((netMinutes / 60) * 100) / 100;
    const formatted = formatOvertimeDurationAr(netMinutes);
    return {
      workDate,
      subtype: normalizedSubtype,
      kind,
      status: "detected",
      canSubmit: true,
      schedule: ctx.schedule,
      isRestDay: false,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: ctx.actualIn,
      actualOut: ctx.actualOut,
      actualInFormatted: ctx.actualInFormatted,
      actualOutFormatted: ctx.actualOutFormatted,
      durationMinutes: netMinutes,
      durationHours: hours,
      durationFormattedAr: formatted,
      durationLabelAr,
      source: ctx.source,
      summaryMessageAr: `تغطي المهمة/العمل عن بُعد كامل ساعات ورديتك المعتمدة (${ctx.shiftStartFormatted} – ${ctx.shiftEndFormatted}) بواقع ${formatted} تلقائياً.`,
    };
  }

  // 3) Late Arrival Excuse (تأخر صباحي بعذر) — strictly from biometric check-in vs shift start
  if (kind === "late_arrival") {
    const recordedLate = Math.max(0, Math.round(Number(attendanceSnapshot?.recordedLateMinutes ?? 0)));

    if (ctx.actualInMins === null && recordedLate === 0) {
      return {
        workDate,
        subtype: normalizedSubtype,
        kind,
        status: ctx.actualOutMins !== null ? "missing_punch" : "no_attendance",
        canSubmit: false,
        schedule: ctx.schedule,
        isRestDay: false,
        shiftStart: ctx.shiftStart,
        shiftEnd: ctx.shiftEnd,
        shiftStartFormatted: ctx.shiftStartFormatted,
        shiftEndFormatted: ctx.shiftEndFormatted,
        actualIn: null,
        actualOut: ctx.actualOut,
        actualInFormatted: null,
        actualOutFormatted: ctx.actualOutFormatted,
        durationMinutes: 0,
        durationHours: 0,
        durationFormattedAr: "0 دقيقة",
        durationLabelAr,
        source: ctx.source,
        summaryMessageAr: `لا توجد بصمة حضور مسجلة بتاريخ ${workDate} في تقارير البصمة؛ لا يمكن احتساب دقائق التأخير يدوياً.`,
      };
    }

    const rawLate =
      ctx.actualInMins !== null ? Math.max(0, ctx.actualInMins - ctx.shiftStartMins) : 0;
    const computedLate =
      recordedLate > 0 ? recordedLate : rawLate > ctx.graceIn ? rawLate : 0;

    if (computedLate > 0) {
      const hours = Math.round((computedLate / 60) * 100) / 100;
      const formatted = formatOvertimeDurationAr(computedLate);
      return {
        workDate,
        subtype: normalizedSubtype,
        kind,
        status: "detected",
        canSubmit: true,
        schedule: ctx.schedule,
        isRestDay: false,
        shiftStart: ctx.shiftStart,
        shiftEnd: ctx.shiftEnd,
        shiftStartFormatted: ctx.shiftStartFormatted,
        shiftEndFormatted: ctx.shiftEndFormatted,
        actualIn: ctx.actualIn,
        actualOut: ctx.actualOut,
        actualInFormatted: ctx.actualInFormatted,
        actualOutFormatted: ctx.actualOutFormatted,
        durationMinutes: computedLate,
        durationHours: hours,
        durationFormattedAr: formatted,
        durationLabelAr,
        source: ctx.source,
        summaryMessageAr: `رصد تقرير البصمة دخولك الساعة ${ctx.actualInFormatted || "—"} بعد بداية الوردية (${ctx.shiftStartFormatted}) بتأخير قدره ${formatted}.`,
      };
    }

    return {
      workDate,
      subtype: normalizedSubtype,
      kind,
      status: "no_violation",
      canSubmit: false,
      schedule: ctx.schedule,
      isRestDay: false,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: ctx.actualIn,
      actualOut: ctx.actualOut,
      actualInFormatted: ctx.actualInFormatted,
      actualOutFormatted: ctx.actualOutFormatted,
      durationMinutes: 0,
      durationHours: 0,
      durationFormattedAr: "0 دقيقة",
      durationLabelAr,
      source: ctx.source,
      summaryMessageAr: `سجل البصمة يُظهر حضورك الساعة ${ctx.actualInFormatted} ضمن الموعد وفترة السماح (${ctx.graceIn} د)؛ لا توجد دقائق تأخير مرصودة في هذا اليوم.`,
    };
  }

  // 4) Early Departure Excuse (استئذان خروج مبكر) — strictly from biometric check-out vs shift end
  const recordedEarly = Math.max(
    0,
    Math.round(Number(attendanceSnapshot?.recordedEarlyDepartureMinutes ?? 0)),
  );

  if (ctx.actualOutMins === null && recordedEarly === 0) {
    return {
      workDate,
      subtype: normalizedSubtype,
      kind,
      status: ctx.actualInMins !== null ? "missing_punch" : "no_attendance",
      canSubmit: false,
      schedule: ctx.schedule,
      isRestDay: false,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: ctx.actualIn,
      actualOut: null,
      actualInFormatted: ctx.actualInFormatted,
      actualOutFormatted: null,
      durationMinutes: 0,
      durationHours: 0,
      durationFormattedAr: "0 دقيقة",
      durationLabelAr,
      source: ctx.source,
      summaryMessageAr:
        ctx.actualInMins !== null
          ? `تم تسجيل دخولك الساعة ${ctx.actualInFormatted} ولم تُسجّل بصمة الانصراف بعد؛ يُحتسب الانصراف المبكر تلقائياً من تقرير البصمة فور تسجيل الخروج.`
          : `لا توجد بصمة انصراف مسجلة بتاريخ ${workDate} في تقارير البصمة؛ لا يمكن إدخال دقائق الانصراف المبكر يدوياً.`,
    };
  }

  const rawEarly =
    ctx.actualOutMins !== null ? Math.max(0, ctx.shiftEndMins - ctx.actualOutMins) : 0;
  const computedEarly =
    recordedEarly > 0 ? recordedEarly : rawEarly > ctx.graceOut ? rawEarly : 0;

  if (computedEarly > 0) {
    const hours = Math.round((computedEarly / 60) * 100) / 100;
    const formatted = formatOvertimeDurationAr(computedEarly);
    return {
      workDate,
      subtype: normalizedSubtype,
      kind,
      status: "detected",
      canSubmit: true,
      schedule: ctx.schedule,
      isRestDay: false,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: ctx.actualIn,
      actualOut: ctx.actualOut,
      actualInFormatted: ctx.actualInFormatted,
      actualOutFormatted: ctx.actualOutFormatted,
      durationMinutes: computedEarly,
      durationHours: hours,
      durationFormattedAr: formatted,
      durationLabelAr,
      source: ctx.source,
      summaryMessageAr: `رصد تقرير البصمة انصرافك الساعة ${ctx.actualOutFormatted || "—"} قبل نهاية الوردية (${ctx.shiftEndFormatted}) بانصراف مبكر قدره ${formatted}.`,
    };
  }

  return {
    workDate,
    subtype: normalizedSubtype,
    kind,
    status: "no_violation",
    canSubmit: false,
    schedule: ctx.schedule,
    isRestDay: false,
    shiftStart: ctx.shiftStart,
    shiftEnd: ctx.shiftEnd,
    shiftStartFormatted: ctx.shiftStartFormatted,
    shiftEndFormatted: ctx.shiftEndFormatted,
    actualIn: ctx.actualIn,
    actualOut: ctx.actualOut,
    actualInFormatted: ctx.actualInFormatted,
    actualOutFormatted: ctx.actualOutFormatted,
    durationMinutes: 0,
    durationHours: 0,
    durationFormattedAr: "0 دقيقة",
    durationLabelAr,
    source: ctx.source,
    summaryMessageAr: `سجل البصمة يُظهر انصرافك الساعة ${ctx.actualOutFormatted} ضمن نهاية الوردية (${ctx.shiftEndFormatted}) ولا يوجد انصراف مبكر مرصود.`,
  };
}

/**
 * Inspect a workDate's biometric attendance record for an Attendance Correction request.
 * Automatically surfaces missing check-in, missing check-out, or recorded late/early discrepancies
 * without allowing arbitrary manual duration typing.
 */
export function inspectBiometricDayForCorrection(
  input: CalculateDailyOvertimeInput,
): BiometricCorrectionDiagnosisResult {
  const { workDate, attendanceSnapshot } = input;
  const ctx = resolveShiftBounds(input);

  const rawLate =
    ctx.actualInMins !== null ? Math.max(0, ctx.actualInMins - ctx.shiftStartMins) : 0;
  const lateMinutes =
    Math.max(0, Math.round(Number(attendanceSnapshot?.recordedLateMinutes ?? 0))) ||
    (rawLate > ctx.graceIn ? rawLate : 0);

  const rawEarly =
    ctx.actualOutMins !== null ? Math.max(0, ctx.shiftEndMins - ctx.actualOutMins) : 0;
  const earlyDepartureMinutes =
    Math.max(0, Math.round(Number(attendanceSnapshot?.recordedEarlyDepartureMinutes ?? 0))) ||
    (rawEarly > ctx.graceOut ? rawEarly : 0);

  if (ctx.isRestDay && !ctx.actualIn && !ctx.actualOut) {
    return {
      workDate,
      status: "rest_day",
      schedule: ctx.schedule,
      isRestDay: true,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: null,
      actualOut: null,
      actualInFormatted: null,
      actualOutFormatted: null,
      lateMinutes: 0,
      earlyDepartureMinutes: 0,
      discrepancyMinutes: 0,
      discrepancyFormattedAr: "يوم راحة أسبوعية",
      diagnosisBadgeAr: "يوم راحة أسبوعية",
      source: ctx.source,
      summaryMessageAr: `تاريخ ${workDate} يوم راحة أسبوعية وفق ورديتك المعتمدة.`,
    };
  }

  if (!ctx.actualIn && !ctx.actualOut) {
    return {
      workDate,
      status: "missing_both",
      schedule: ctx.schedule,
      isRestDay: ctx.isRestDay,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: null,
      actualOut: null,
      actualInFormatted: null,
      actualOutFormatted: null,
      lateMinutes: 0,
      earlyDepartureMinutes: 0,
      discrepancyMinutes: ctx.scheduledShiftMinutes,
      discrepancyFormattedAr: `بصمتان مفقودتان (${formatOvertimeDurationAr(ctx.scheduledShiftMinutes)})`,
      diagnosisBadgeAr: "بصمة الدخول والخروج مفقودتان",
      source: ctx.source,
      summaryMessageAr: `لا توجد بصمة دخول أو خروج في تقرير البصمة ليوم ${workDate}؛ سيتم ربط التصحيح بورديتك المعتمدة (${ctx.shiftStartFormatted} – ${ctx.shiftEndFormatted}).`,
    };
  }

  if (ctx.actualIn && !ctx.actualOut) {
    return {
      workDate,
      status: "missing_checkout",
      schedule: ctx.schedule,
      isRestDay: ctx.isRestDay,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: ctx.actualIn,
      actualOut: null,
      actualInFormatted: ctx.actualInFormatted,
      actualOutFormatted: null,
      lateMinutes,
      earlyDepartureMinutes: 0,
      discrepancyMinutes: lateMinutes,
      discrepancyFormattedAr: "بصمة الانصراف مفقودة",
      diagnosisBadgeAr: "بصمة الانصراف مفقودة",
      source: ctx.source,
      summaryMessageAr: `تقرير البصمة يوثّق دخولك الساعة ${ctx.actualInFormatted} بينما بصمة الانصراف غير مسجلة؛ سيتم طلب استكمال بصمة الانصراف فقط.`,
    };
  }

  if (!ctx.actualIn && ctx.actualOut) {
    return {
      workDate,
      status: "missing_checkin",
      schedule: ctx.schedule,
      isRestDay: ctx.isRestDay,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: null,
      actualOut: ctx.actualOut,
      actualInFormatted: null,
      actualOutFormatted: ctx.actualOutFormatted,
      lateMinutes: 0,
      earlyDepartureMinutes,
      discrepancyMinutes: earlyDepartureMinutes,
      discrepancyFormattedAr: "بصمة الدخول مفقودة",
      diagnosisBadgeAr: "بصمة الدخول مفقودة",
      source: ctx.source,
      summaryMessageAr: `تقرير البصمة يوثّق انصرافك الساعة ${ctx.actualOutFormatted} بينما بصمة الدخول غير مسجلة؛ سيتم طلب استكمال بصمة الدخول فقط.`,
    };
  }

  const totalDiscrepancy = lateMinutes + earlyDepartureMinutes;
  if (totalDiscrepancy > 0) {
    const parts: string[] = [];
    if (lateMinutes > 0) parts.push(`تأخير ${formatOvertimeDurationAr(lateMinutes)}`);
    if (earlyDepartureMinutes > 0)
      parts.push(`انصراف مبكر ${formatOvertimeDurationAr(earlyDepartureMinutes)}`);
    return {
      workDate,
      status: "has_anomaly",
      schedule: ctx.schedule,
      isRestDay: ctx.isRestDay,
      shiftStart: ctx.shiftStart,
      shiftEnd: ctx.shiftEnd,
      shiftStartFormatted: ctx.shiftStartFormatted,
      shiftEndFormatted: ctx.shiftEndFormatted,
      actualIn: ctx.actualIn,
      actualOut: ctx.actualOut,
      actualInFormatted: ctx.actualInFormatted,
      actualOutFormatted: ctx.actualOutFormatted,
      lateMinutes,
      earlyDepartureMinutes,
      discrepancyMinutes: totalDiscrepancy,
      discrepancyFormattedAr: parts.join(" • "),
      diagnosisBadgeAr: parts.join(" • "),
      source: ctx.source,
      summaryMessageAr: `رصد تقرير البصمة: ${parts.join(" و")} (دخول ${ctx.actualInFormatted} — انصراف ${ctx.actualOutFormatted}).`,
    };
  }

  return {
    workDate,
    status: "complete_ok",
    schedule: ctx.schedule,
    isRestDay: ctx.isRestDay,
    shiftStart: ctx.shiftStart,
    shiftEnd: ctx.shiftEnd,
    shiftStartFormatted: ctx.shiftStartFormatted,
    shiftEndFormatted: ctx.shiftEndFormatted,
    actualIn: ctx.actualIn,
    actualOut: ctx.actualOut,
    actualInFormatted: ctx.actualInFormatted,
    actualOutFormatted: ctx.actualOutFormatted,
    lateMinutes: 0,
    earlyDepartureMinutes: 0,
    discrepancyMinutes: 0,
    discrepancyFormattedAr: "البصمة مكتملة ومنتظمة",
    diagnosisBadgeAr: "البصمة مكتملة ومنتظمة",
    source: ctx.source,
    summaryMessageAr: `سجل البصمة ليوم ${workDate} مكتمل ومنتظم (دخول ${ctx.actualInFormatted} — انصراف ${ctx.actualOutFormatted}) بدون تأخير أو انصراف مبكر.`,
  };
}

/**
 * Fetch an employee's actual daily attendance snapshot for a specific workDate.
 * Checks `attendance_records` first (including late_minutes, early_departure_minutes, overtime_minutes),
 * then falls back to raw `punches` (earliest in + latest out),
 * and also merges local context records if running in demo/offline mode.
 */
export async function fetchEmployeeDailyAttendanceForOvertime(
  employeeId: string,
  workDate: string,
  localAttendanceRecords?: DailyAttendanceRecord[],
): Promise<EmployeeDailyAttendanceSnapshot> {
  if (!employeeId || !workDate) {
    return {
      workDate,
      checkIn: null,
      checkOut: null,
      scheduledIn: null,
      scheduledOut: null,
      recordedOvertimeMinutes: 0,
      recordedLateMinutes: 0,
      recordedEarlyDepartureMinutes: 0,
      workedMinutes: 0,
      status: null,
      source: "none",
    };
  }

  // 1. Query authoritative attendance_records row for (employee_id, work_date)
  try {
    const { data: attRow, error: attError } = await supabase
      .from("attendance_records")
      .select(
        "work_date, check_in, check_out, scheduled_in, scheduled_out, overtime_minutes, overtime_hours, late_minutes, early_departure_minutes, worked_minutes, worked_hours, status",
      )
      .eq("employee_id", employeeId)
      .eq("work_date", workDate)
      .maybeSingle();

    if (!attError && attRow) {
      const otMins =
        Number((attRow as any).overtime_minutes ?? 0) ||
        Math.round(Number((attRow as any).overtime_hours ?? 0) * 60);
      const lateMins = Number((attRow as any).late_minutes ?? 0);
      const earlyMins = Number((attRow as any).early_departure_minutes ?? 0);
      const workedMins =
        Number((attRow as any).worked_minutes ?? 0) ||
        Math.round(Number((attRow as any).worked_hours ?? 0) * 60);

      if (
        (attRow as any).check_in ||
        (attRow as any).check_out ||
        otMins > 0 ||
        lateMins > 0 ||
        earlyMins > 0
      ) {
        return {
          workDate,
          checkIn: (attRow as any).check_in ?? null,
          checkOut: (attRow as any).check_out ?? null,
          scheduledIn: (attRow as any).scheduled_in ?? null,
          scheduledOut: (attRow as any).scheduled_out ?? null,
          recordedOvertimeMinutes: otMins,
          recordedLateMinutes: lateMins,
          recordedEarlyDepartureMinutes: earlyMins,
          workedMinutes: workedMins,
          status: (attRow as any).status ?? null,
          source: "attendance_records",
        };
      }
    }
  } catch {
    // Fall through to punches/local context
  }

  // 2. Fallback: Query raw punches table for that employee on workDate (live punches before batch processing)
  try {
    const { data: punchRows, error: punchError } = await (supabase as any)
      .from("punches")
      .select("punch_type, punch_time")
      .eq("employee_id", employeeId)
      .gte("punch_time", `${workDate}T00:00:00`)
      .lte("punch_time", `${workDate}T23:59:59`)
      .order("punch_time", { ascending: true });

    if (!punchError && Array.isArray(punchRows) && punchRows.length > 0) {
      const inPunch = punchRows.find((p: any) => String(p.punch_type).toLowerCase() === "in");
      const outPunches = punchRows.filter((p: any) => String(p.punch_type).toLowerCase() === "out");
      const latestOut = outPunches[outPunches.length - 1];

      const checkIn = inPunch?.punch_time ? extractHHMM(String(inPunch.punch_time)) : null;
      const checkOut = latestOut?.punch_time ? extractHHMM(String(latestOut.punch_time)) : null;

      if (checkIn || checkOut) {
        return {
          workDate,
          checkIn,
          checkOut,
          scheduledIn: null,
          scheduledOut: null,
          recordedOvertimeMinutes: 0,
          recordedLateMinutes: 0,
          recordedEarlyDepartureMinutes: 0,
          workedMinutes: 0,
          status: checkIn && checkOut ? "present" : "incomplete",
          source: "punches",
        };
      }
    }
  } catch {
    // Fall through to local context
  }

  // 3. Fallback: Local context attendance records (demo mode or already-cached daily records)
  const localMatch = (localAttendanceRecords || []).find(
    (r) => r.employeeId === employeeId && r.workDate === workDate,
  );
  if (localMatch) {
    return {
      workDate,
      checkIn: localMatch.actualIn || null,
      checkOut: localMatch.actualOut || null,
      scheduledIn: null,
      scheduledOut: null,
      recordedOvertimeMinutes: Math.round(Number(localMatch.overtimeHours ?? 0) * 60),
      recordedLateMinutes: Number(localMatch.lateMinutes ?? 0),
      recordedEarlyDepartureMinutes: Number((localMatch as any).earlyDepartureMinutes ?? 0),
      workedMinutes: Math.round(Number(localMatch.workedHours ?? 0) * 60),
      status: localMatch.status || null,
      source: "local_context",
    };
  }

  return {
    workDate,
    checkIn: null,
    checkOut: null,
    scheduledIn: null,
    scheduledOut: null,
    recordedOvertimeMinutes: 0,
    recordedLateMinutes: 0,
    recordedEarlyDepartureMinutes: 0,
    workedMinutes: 0,
    status: null,
    source: "none",
  };
}
