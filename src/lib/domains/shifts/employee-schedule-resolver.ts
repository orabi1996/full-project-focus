// ============================================================================
// EMPLOYEE WORK SCHEDULE & SHIFT TIMINGS RESOLVER
// Resolves an employee's effective work schedule (assigned shift, roster entry,
// branch default shift, or company standard) into clear Arabic display fields.
// ============================================================================

import type { CompanyProfile, Employee, ShiftDefinition, WorkLocation } from "../../../types";
import type { EmployeeSelfProfile } from "../ess";

export interface ArabicWeekdayInfo {
  day: number; // 0 = Sunday .. 6 = Saturday (JS Date.getDay & Postgres work_days)
  shortAr: string;
  fullAr: string;
}

export const ARABIC_WEEKDAYS: readonly ArabicWeekdayInfo[] = [
  { day: 0, shortAr: "الأحد", fullAr: "الأحد" },
  { day: 1, shortAr: "الاثنين", fullAr: "الاثنين" },
  { day: 2, shortAr: "الثلاثاء", fullAr: "الثلاثاء" },
  { day: 3, shortAr: "الأربعاء", fullAr: "الأربعاء" },
  { day: 4, shortAr: "الخميس", fullAr: "الخميس" },
  { day: 5, shortAr: "الجمعة", fullAr: "الجمعة" },
  { day: 6, shortAr: "السبت", fullAr: "السبت" },
] as const;

export type WorkScheduleSource =
  | "roster"
  | "employee_assigned"
  | "branch_default"
  | "company_default"
  | "contract_fallback";

export interface ResolvedEmployeeWorkSchedule {
  shiftId: string | null;
  shiftCode: string | null;
  shiftNameAr: string;
  shiftNameEn: string;
  color: string;
  shiftType: ShiftDefinition["type"];
  shiftTypeLabelAr: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  startTimeFormatted: string; // e.g. 07:00 ص
  endTimeFormatted: string; // e.g. 02:30 م
  graceMinutesArrival: number;
  graceMinutesDeparture: number;
  breakMinutes: number;
  dailyHours: number;
  workDays: number[];
  restDays: number[];
  workDaysSummaryAr: string;
  restDaysSummaryAr: string;
  isTodayRestDay: boolean;
  locationName: string;
  source: WorkScheduleSource;
  sourceLabelAr: string;
  overtimeEligible: boolean;
  isOvernight: boolean;
}

export function normalizeHHMM(raw?: string | null, fallback = "08:00"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return fallback;
  const h = String(Math.min(23, Math.max(0, Number(match[1])))).padStart(2, "0");
  const m = String(Math.min(59, Math.max(0, Number(match[2])))).padStart(2, "0");
  return `${h}:${m}`;
}

export function formatTimeArabic(raw?: string | null, fallback = "08:00"): string {
  const hhmm = normalizeHHMM(raw, fallback);
  const [hStr, mStr] = hhmm.split(":");
  const h24 = Number(hStr);
  const period = h24 < 12 ? "ص" : "م";
  const h12 = h24 === 0 ? 12 : h24 > 12 ? h24 - 12 : h24;
  return `${String(h12).padStart(2, "0")}:${mStr} ${period}`;
}

export function computeShiftDurationHours(
  startTime?: string | null,
  endTime?: string | null,
  breakMinutes = 0,
  isOvernight = false,
): number {
  const start = normalizeHHMM(startTime, "08:00");
  const end = normalizeHHMM(endTime, "16:00");
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  let diffMins = eh * 60 + em - (sh * 60 + sm);
  if (diffMins <= 0 || isOvernight) {
    diffMins += 24 * 60;
  }
  const netMins = Math.max(60, diffMins - Math.max(0, breakMinutes));
  return Math.round((netMins / 60) * 10) / 10;
}

export function getShiftTypeLabelAr(type?: ShiftDefinition["type"] | string): string {
  switch (type) {
    case "flexible":
      return "دوام مرن";
    case "overnight":
      return "وردية ليلية";
    case "split":
      return "دوام فترتين";
    default:
      return "دوام ثابت";
  }
}

function summarizeDaysAr(days: number[]): string {
  if (!days || days.length === 0) return "غير محدد";
  const sorted = [...new Set(days)].filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b);
  if (sorted.length === 5 && sorted.join(",") === "0,1,2,3,4") {
    return "الأحد إلى الخميس";
  }
  if (sorted.length === 6 && sorted.join(",") === "0,1,2,3,4,6") {
    return "السبت إلى الخميس";
  }
  return sorted
    .map((d) => ARABIC_WEEKDAYS.find((w) => w.day === d)?.fullAr ?? "")
    .filter(Boolean)
    .join("، ");
}

export interface ResolveEmployeeScheduleParams {
  employee?: Partial<Employee> | null;
  empProfile?: Partial<EmployeeSelfProfile> | null;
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
  todayDate?: Date;
}

export function resolveEmployeeWorkSchedule({
  employee,
  empProfile,
  shifts = [],
  workLocations = [],
  scheduleAssignments = [],
  company,
  todayDate,
}: ResolveEmployeeScheduleParams): ResolvedEmployeeWorkSchedule {
  const safeShifts = (shifts ?? []).filter((s) => s && s.status !== "archived");
  const safeLocations = workLocations ?? [];
  const now = todayDate ?? new Date();
  const todayDow = now.getDay(); // 0=Sun..6=Sat
  const todayIso = now.toISOString().slice(0, 10);

  const empId = employee?.id || empProfile?.id || "";
  const meta = (
    (employee?.customFields && typeof employee.customFields === "object"
      ? employee.customFields
      : null) ||
    (empProfile?.metadata && typeof empProfile.metadata === "object"
      ? empProfile.metadata
      : null) ||
    {}
  ) as Record<string, unknown>;

  const locationId = employee?.workLocationId || empProfile?.work_location_id || "";
  const matchedLocation =
    safeLocations.find((l) => l.id === locationId) ||
    safeLocations.find((l) => l.locationType === "headquarters") ||
    safeLocations[0] ||
    null;

  const locationName =
    matchedLocation?.nameAr ||
    employee?.workLocationName ||
    empProfile?.work_location_name ||
    "المقر الرئيسي";

  // 1. Check today's explicit roster assignment
  const todayAssignment = empId
    ? (scheduleAssignments ?? []).find(
        (a) => a.employeeId === empId && (!a.workDate || a.workDate === todayIso),
      )
    : undefined;

  let resolvedShift: ShiftDefinition | undefined;
  let source: WorkScheduleSource = "contract_fallback";

  if (todayAssignment?.shiftId) {
    resolvedShift = safeShifts.find((s) => s.id === todayAssignment.shiftId);
    if (resolvedShift) source = "roster";
  }

  // 2. Check explicit employee shift assignment (employee.shiftId or metadata.shiftId)
  const explicitShiftId =
    employee?.shiftId ||
    (typeof meta.shiftId === "string" && meta.shiftId.trim() ? meta.shiftId.trim() : undefined);

  if (!resolvedShift && explicitShiftId) {
    resolvedShift = safeShifts.find(
      (s) => s.id === explicitShiftId || s.code === explicitShiftId,
    );
    if (resolvedShift) source = "employee_assigned";
  }

  // 3. Check branch / work location default shift
  if (!resolvedShift && matchedLocation?.defaultShiftId) {
    resolvedShift = safeShifts.find((s) => s.id === matchedLocation.defaultShiftId);
    if (resolvedShift) source = "branch_default";
  }

  // 4. Fallback to company's active shift
  if (!resolvedShift && safeShifts.length > 0) {
    resolvedShift = safeShifts[0];
    source = "company_default";
  }

  const sourceLabels: Record<WorkScheduleSource, string> = {
    roster: "جدول المناوبات اليومي",
    employee_assigned: "وردية مخصصة للموظف",
    branch_default: "جدول الفرع / مقر العمل",
    company_default: "الجدول القياسي للمنشأة",
    contract_fallback: "ساعات العمل التعاقدية",
  };

  if (resolvedShift) {
    const workDays =
      resolvedShift.workDays && resolvedShift.workDays.length > 0
        ? resolvedShift.workDays
        : [0, 1, 2, 3, 4];
    const restDays =
      resolvedShift.restDays && resolvedShift.restDays.length > 0
        ? resolvedShift.restDays
        : [0, 1, 2, 3, 4, 5, 6].filter((d) => !workDays.includes(d));

    const startTime = normalizeHHMM(resolvedShift.startTime, "08:00");
    const endTime = normalizeHHMM(resolvedShift.endTime, "16:00");
    const breakMinutes = Number(resolvedShift.breakMinutes ?? 0);
    const isOvernight = Boolean(resolvedShift.isOvernight || resolvedShift.type === "overnight");
    const dailyHours = resolvedShift.flexibleHours
      ? Number(resolvedShift.flexibleHours)
      : computeShiftDurationHours(startTime, endTime, breakMinutes, isOvernight);

    const isTodayRestDay =
      todayAssignment?.isRestDay === true ||
      (todayAssignment?.isRestDay !== false && restDays.includes(todayDow));

    return {
      shiftId: resolvedShift.id,
      shiftCode: resolvedShift.code,
      shiftNameAr: resolvedShift.nameAr,
      shiftNameEn: resolvedShift.nameEn,
      color: resolvedShift.color || "#0284c7",
      shiftType: resolvedShift.type,
      shiftTypeLabelAr: getShiftTypeLabelAr(resolvedShift.type),
      startTime,
      endTime,
      startTimeFormatted: formatTimeArabic(startTime),
      endTimeFormatted: formatTimeArabic(endTime),
      graceMinutesArrival: Number(resolvedShift.graceMinutesArrival ?? 15),
      graceMinutesDeparture: Number(resolvedShift.graceMinutesDeparture ?? 10),
      breakMinutes,
      dailyHours,
      workDays,
      restDays,
      workDaysSummaryAr: summarizeDaysAr(workDays),
      restDaysSummaryAr: summarizeDaysAr(restDays),
      isTodayRestDay,
      locationName,
      source,
      sourceLabelAr: sourceLabels[source],
      overtimeEligible: Boolean(resolvedShift.overtimeEligible),
      isOvernight,
    };
  }

  // 5. Fallback using contract / company policy defaults
  const workDays =
    company?.workWeekDays && company.workWeekDays.length > 0
      ? company.workWeekDays
      : (employee?.weeklyWorkDays ?? 5) >= 6
        ? [0, 1, 2, 3, 4, 6]
        : [0, 1, 2, 3, 4];
  const restDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !workDays.includes(d));
  const dailyHours = Number(
    employee?.standardWorkHoursCount ?? company?.defaultWorkingHoursPerDay ?? 8,
  );
  const startTime = "08:00";
  const endTime = dailyHours === 7.5 ? "15:30" : "16:00";

  return {
    shiftId: null,
    shiftCode: null,
    shiftNameAr:
      typeof employee?.shiftNameAr === "string" && employee.shiftNameAr.trim()
        ? employee.shiftNameAr
        : "الدوام الرسمي القياسي",
    shiftNameEn: "Standard Official Shift",
    color: "#0284c7",
    shiftType: "fixed",
    shiftTypeLabelAr: "دوام ثابت",
    startTime,
    endTime,
    startTimeFormatted: formatTimeArabic(startTime),
    endTimeFormatted: formatTimeArabic(endTime),
    graceMinutesArrival: 15,
    graceMinutesDeparture: 10,
    breakMinutes: 30,
    dailyHours,
    workDays,
    restDays,
    workDaysSummaryAr: summarizeDaysAr(workDays),
    restDaysSummaryAr: summarizeDaysAr(restDays),
    isTodayRestDay: restDays.includes(todayDow),
    locationName,
    source: "contract_fallback",
    sourceLabelAr: sourceLabels.contract_fallback,
    overtimeEligible: true,
    isOvernight: false,
  };
}
