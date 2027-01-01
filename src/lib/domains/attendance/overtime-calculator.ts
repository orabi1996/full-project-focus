// ============================================================================
// AUTOMATIC OVERTIME CALCULATOR (Attendance Punches vs. Assigned Work Schedule)
// Computes exact overtime minutes/hours automatically when an employee selects
// a work date in an overtime request — zero manual entry guessing.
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

  // Match ISO timestamp e.g. 2027-01-01T15:00:00Z or 2027-01-01 15:00:00
  const isoMatch = trimmed.match(/^\d{4}-\d{2}-\d{2}[T\s](\d{1,2}):(\d{2})/);
  if (isoMatch) {
    const h = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return h * 60 + m;
  }

  // Match HH:mm or HH:mm:ss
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
 *  - 90  -> "ساعة و 30 دقيقة (90 دقيقة)"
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

/**
 * Pure deterministic calculation of actual daily overtime based on
 * the employee's assigned shift schedule for `workDate` and actual attendance/punches.
 */
export function calculateDailyOvertimeFromAttendance(
  input: CalculateDailyOvertimeInput,
): CalculatedDailyOvertimeResult {
  const {
    workDate,
    employee,
    shifts = [],
    workLocations = [],
    scheduleAssignments = [],
    company,
    attendanceSnapshot,
    attendancePolicy,
  } = input;

  const parsedDate = parseIsoDateMidday(workDate);
  const schedule = resolveEmployeeWorkSchedule({
    employee,
    shifts,
    workLocations,
    scheduleAssignments,
    company,
    todayDate: parsedDate,
  });

  const shiftStart = normalizeHHMM(attendanceSnapshot?.scheduledIn || schedule.startTime, "08:00");
  const shiftEnd = normalizeHHMM(attendanceSnapshot?.scheduledOut || schedule.endTime, "16:00");
  const shiftStartMins = parseTimeToMinutes(shiftStart) ?? 8 * 60;
  let shiftEndMins = parseTimeToMinutes(shiftEnd) ?? 16 * 60;
  if (shiftEndMins <= shiftStartMins || schedule.isOvernight) {
    shiftEndMins += 24 * 60;
  }
  const scheduledShiftMinutes = Math.max(60, shiftEndMins - shiftStartMins);

  const isRestDay = schedule.isTodayRestDay;
  const regularMult = Number(attendancePolicy?.overtimeRegularMultiplier ?? 1.5);
  const holidayMult = Number(attendancePolicy?.overtimeHolidayMultiplier ?? 2.0);
  const rateType: "regular_150" | "holiday_200" = isRestDay ? "holiday_200" : "regular_150";
  const rateMultiplier = isRestDay ? holidayMult : regularMult;

  const actualIn = extractHHMM(attendanceSnapshot?.checkIn);
  const actualOut = extractHHMM(attendanceSnapshot?.checkOut);
  const actualInMins = parseTimeToMinutes(actualIn);
  let actualOutMins = parseTimeToMinutes(actualOut);
  const source = attendanceSnapshot?.source ?? "none";

  // Case 1: Both actual check-in and check-out exist
  if (actualInMins !== null && actualOutMins !== null) {
    if (actualOutMins < actualInMins) {
      actualOutMins += 24 * 60;
    }
    const actualWorkedMinutes = Math.max(0, actualOutMins - actualInMins);

    let overtimeMinutes = 0;
    if (isRestDay) {
      // Worked on a weekly rest day -> entire worked duration is overtime
      overtimeMinutes = actualWorkedMinutes;
    } else {
      const graceIn = Math.max(0, Number(schedule.graceMinutesArrival ?? 0));
      const afterShiftMinutes = Math.max(0, actualOutMins - shiftEndMins);
      const netExcessMinutes = Math.max(0, actualWorkedMinutes - scheduledShiftMinutes);

      if (actualInMins <= shiftStartMins + graceIn) {
        // Arrived on time (within grace): every minute past shift end is overtime
        overtimeMinutes = afterShiftMinutes;
      } else {
        // Arrived after grace period: only net excess beyond full scheduled shift counts
        overtimeMinutes = Math.min(afterShiftMinutes, netExcessMinutes);
      }

      // If attendance engine already persisted a verified positive overtime value and computed matches 0, honor recorded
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
        schedule,
        isRestDay,
        shiftStart,
        shiftEnd,
        shiftStartFormatted: formatTimeArabic(shiftStart),
        shiftEndFormatted: formatTimeArabic(shiftEnd),
        actualIn,
        actualOut,
        actualInFormatted: formatTimeArabic(actualIn),
        actualOutFormatted: formatTimeArabic(actualOut),
        scheduledShiftMinutes,
        actualWorkedMinutes,
        overtimeMinutes,
        overtimeHours,
        overtimeFormattedAr,
        rateType,
        rateMultiplier,
        source,
        summaryMessageAr: isRestDay
          ? `عمل في يوم راحة أسبوعية (${formatTimeArabic(actualIn)} ← ${formatTimeArabic(actualOut)}) بإجمالي إضافي ${overtimeFormattedAr}.`
          : `تجاوزت وقت الانصراف الرسمي (${formatTimeArabic(shiftEnd)}) حتى ${formatTimeArabic(actualOut)} بواقع ${overtimeFormattedAr}.`,
      };
    }

    return {
      workDate,
      status: "within_shift",
      schedule,
      isRestDay,
      shiftStart,
      shiftEnd,
      shiftStartFormatted: formatTimeArabic(shiftStart),
      shiftEndFormatted: formatTimeArabic(shiftEnd),
      actualIn,
      actualOut,
      actualInFormatted: formatTimeArabic(actualIn),
      actualOutFormatted: formatTimeArabic(actualOut),
      scheduledShiftMinutes,
      actualWorkedMinutes,
      overtimeMinutes: 0,
      overtimeHours: 0,
      overtimeFormattedAr: "0 دقيقة",
      rateType,
      rateMultiplier,
      source,
      summaryMessageAr: `تم تسجيل انصرافك الساعة ${formatTimeArabic(actualOut)} ضمن حدود الوردية الرسمية (${formatTimeArabic(shiftStart)} – ${formatTimeArabic(shiftEnd)}) ولا توجد ساعات عمل إضافي مرصودة.`,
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
      schedule,
      isRestDay,
      shiftStart,
      shiftEnd,
      shiftStartFormatted: formatTimeArabic(shiftStart),
      shiftEndFormatted: formatTimeArabic(shiftEnd),
      actualIn,
      actualOut,
      actualInFormatted: actualIn ? formatTimeArabic(actualIn) : null,
      actualOutFormatted: actualOut ? formatTimeArabic(actualOut) : null,
      scheduledShiftMinutes,
      actualWorkedMinutes: Number(attendanceSnapshot?.workedMinutes ?? 0),
      overtimeMinutes,
      overtimeHours,
      overtimeFormattedAr,
      rateType,
      rateMultiplier,
      source,
      summaryMessageAr: `تم رصد عمل إضافي مسجل في هذا اليوم بواقع ${overtimeFormattedAr}.`,
    };
  }

  // Case 3: Check-in recorded, check-out still missing
  if (actualInMins !== null && actualOutMins === null) {
    return {
      workDate,
      status: "missing_checkout",
      schedule,
      isRestDay,
      shiftStart,
      shiftEnd,
      shiftStartFormatted: formatTimeArabic(shiftStart),
      shiftEndFormatted: formatTimeArabic(shiftEnd),
      actualIn,
      actualOut: null,
      actualInFormatted: formatTimeArabic(actualIn),
      actualOutFormatted: null,
      scheduledShiftMinutes,
      actualWorkedMinutes: 0,
      overtimeMinutes: 0,
      overtimeHours: 0,
      overtimeFormattedAr: "0 دقيقة",
      rateType,
      rateMultiplier,
      source,
      summaryMessageAr: `تم تسجيل الدخول الساعة ${formatTimeArabic(actualIn)} ولم يُسجّل الانصراف بعد؛ يُحتسب الإضافي تلقائياً فور تسجيل بصمة الانصراف.`,
    };
  }

  // Case 4: No attendance record or punches found for this date
  return {
    workDate,
    status: "no_attendance",
    schedule,
    isRestDay,
    shiftStart,
    shiftEnd,
    shiftStartFormatted: formatTimeArabic(shiftStart),
    shiftEndFormatted: formatTimeArabic(shiftEnd),
    actualIn: null,
    actualOut: null,
    actualInFormatted: null,
    actualOutFormatted: null,
    scheduledShiftMinutes,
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
 * Fetch an employee's actual daily attendance snapshot for a specific workDate.
 * Checks `attendance_records` first, then falls back to raw `punches` (earliest in + latest out),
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
        "work_date, check_in, check_out, scheduled_in, scheduled_out, overtime_minutes, overtime_hours, worked_minutes, worked_hours, status",
      )
      .eq("employee_id", employeeId)
      .eq("work_date", workDate)
      .maybeSingle();

    if (!attError && attRow) {
      const otMins =
        Number((attRow as any).overtime_minutes ?? 0) ||
        Math.round(Number((attRow as any).overtime_hours ?? 0) * 60);
      const workedMins =
        Number((attRow as any).worked_minutes ?? 0) ||
        Math.round(Number((attRow as any).worked_hours ?? 0) * 60);

      // If check_out is present or overtime is recorded, return immediately
      if ((attRow as any).check_in || (attRow as any).check_out || otMins > 0) {
        return {
          workDate,
          checkIn: (attRow as any).check_in ?? null,
          checkOut: (attRow as any).check_out ?? null,
          scheduledIn: (attRow as any).scheduled_in ?? null,
          scheduledOut: (attRow as any).scheduled_out ?? null,
          recordedOvertimeMinutes: otMins,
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
    workedMinutes: 0,
    status: null,
    source: "none",
  };
}
