import { supabase } from "@/integrations/supabase/client";
const db = supabase as any;
import type {
  AttendancePolicy,
  AttendancePeriod,
  AttendancePayrollSnapshot,
  AttendanceException,
  PunchRecord,
  DailyAttendanceRecord,
  AttendanceSummaryKPIs,
  AttendanceDevice,
  AttendanceDeviceEmployeeMapping,
  AttendanceRecordFilters,
  PaginatedAttendanceRecords,
} from "../../types";
import { AppMutationError } from "./reliable-mutation";

function mapError(error: any, defaultMsg: string): AppMutationError {
  const code = (error as { code?: string })?.code ?? "";
  const msg = error?.message || defaultMsg;
  if (code === "23505" || code === "P0002") {
    return new AppMutationError(msg, "conflict", { details: error });
  }
  if (code === "42501") {
    return new AppMutationError(msg, "authorization", { details: error });
  }
  if (code === "22023") {
    return new AppMutationError(msg, "validation", { details: error });
  }
  return new AppMutationError(msg, "backend", { details: error });
}

const ATTENDANCE_POLICY_SETTINGS_PREFIX = "attendance_policy:";
const ATTENDANCE_PERIODS_MISSING_TABLE_MSG =
  "جدول فترات الحضور غير مفعّل بعد في قاعدة البيانات — يرجى تطبيق الترحيل 0022";
const ATTENDANCE_EXCEPTIONS_MISSING_TABLE_MSG =
  "جدول استثناءات الحضور غير مفعّل بعد في قاعدة البيانات — يرجى تطبيق الترحيل 0022";
const ATTENDANCE_DEVICES_MISSING_TABLE_MSG =
  "جدول أجهزة البصمة غير مفعّل بعد في قاعدة البيانات — يرجى تطبيق الترحيل 0022";
const ATTENDANCE_DEVICE_MAPPINGS_MISSING_TABLE_MSG =
  "جدول ربط موظفي أجهزة البصمة غير مفعّل بعد في قاعدة البيانات — يرجى تطبيق الترحيل 0022";

function isProtectedNonFallbackErrorCode(code: string): boolean {
  return (
    code === "42501" ||
    code === "22023" ||
    code === "23505" ||
    code === "P0002" ||
    code === "P0001"
  );
}

function isMissingRpcOrTableError(error: any): boolean {
  if (!error) return false;
  const code = String((error as { code?: string })?.code ?? "").toUpperCase();
  if (isProtectedNonFallbackErrorCode(code)) {
    return false;
  }
  const msg = String(error?.message ?? "");
  return (
    code === "PGRST202" ||
    code === "42883" ||
    code === "PGRST205" ||
    code === "42P01" ||
    /could not find the (function|table)|schema cache|(function|relation) .* does not exist/i.test(
      msg,
    )
  );
}

function isSchemaMissingColumnError(error: any): boolean {
  const code = String((error as { code?: string })?.code ?? "").toUpperCase();
  if (isProtectedNonFallbackErrorCode(code)) {
    return false;
  }
  const msg = String(error?.message ?? "").toLowerCase();
  return (
    code === "42703" ||
    code === "PGRST204" ||
    /could not find .* column|column .* does not exist/i.test(msg)
  );
}

function extractIsoDateAndTime(rawPunchTime: string): { workDate: string; timeStr: string } | null {
  const trimmed = String(rawPunchTime ?? "").trim();
  if (!trimmed) return null;
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2}(?::\d{2})?)/);
  if (isoMatch) {
    const timePart = isoMatch[2].length === 5 ? `${isoMatch[2]}:00` : isoMatch[2];
    return { workDate: isoMatch[1], timeStr: timePart };
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  const iso = parsed.toISOString();
  return { workDate: iso.slice(0, 10), timeStr: iso.slice(11, 19) };
}

function computeMinutesBetweenTimes(checkIn?: string | null, checkOut?: string | null): number {
  if (!checkIn || !checkOut) return 0;
  const inMatch = String(checkIn).match(/(\d{2}):(\d{2})/);
  const outMatch = String(checkOut).match(/(\d{2}):(\d{2})/);
  if (!inMatch || !outMatch) return 0;
  const inMinutes = Number(inMatch[1]) * 60 + Number(inMatch[2]);
  const outMinutes = Number(outMatch[1]) * 60 + Number(outMatch[2]);
  if (outMinutes >= inMinutes) {
    return outMinutes - inMinutes;
  }
  return 24 * 60 - inMinutes + outMinutes;
}

function summarizeDayAttendanceRows(
  employeeId: string,
  businessDate: string,
  rows: any[],
): Record<string, unknown> {
  let presentCount = 0;
  let lateCount = 0;
  let absentCount = 0;
  let leaveCount = 0;
  let workedHours = 0;
  let lateMinutes = 0;
  let overtimeMinutes = 0;

  for (const row of rows) {
    const status = String(row?.status ?? "");
    const rowLate = Number(row?.late_minutes ?? 0);
    if (status === "present") presentCount += 1;
    if (status === "late" || rowLate > 0) lateCount += 1;
    if (status === "absent") absentCount += 1;
    if (status === "leave" || status === "on_leave") leaveCount += 1;
    workedHours += Number(row?.worked_hours ?? 0);
    lateMinutes += rowLate;
    overtimeMinutes += Number(row?.overtime_minutes ?? 0);
  }

  return {
    ok: true,
    employee_id: employeeId,
    business_date: businessDate,
    status: rows[0]?.status ?? "absent",
    records_count: rows.length,
    present_count: presentCount,
    late_count: lateCount,
    absent_count: absentCount,
    leave_count: leaveCount,
    worked_hours: Number(workedHours.toFixed(2)),
    late_minutes: lateMinutes,
    overtime_minutes: overtimeMinutes,
  };
}

function mapOrgSettingRowToAttendancePolicy(settingRow: any): AttendancePolicy | null {
  const rawValue = settingRow?.value;
  if (!rawValue || typeof rawValue !== "object" || Array.isArray(rawValue)) {
    return null;
  }
  const key = String(settingRow?.key ?? "");
  const suffix = key.startsWith(ATTENDANCE_POLICY_SETTINGS_PREFIX)
    ? key.slice(ATTENDANCE_POLICY_SETTINGS_PREFIX.length)
    : "";
  const val = rawValue as Record<string, unknown>;
  const companyId =
    typeof val.company_id === "string" && val.company_id
      ? val.company_id
      : suffix && suffix !== "default"
        ? suffix
        : "";

  return mapAttendancePolicy({
    ...val,
    id: typeof val.id === "string" && val.id ? val.id : String(settingRow?.id ?? ""),
    company_id: companyId,
    status: (val.status as string) || "active",
    version: val.version ?? 1,
    created_at: (val.created_at as string) || settingRow?.updated_at,
    updated_at: (val.updated_at as string) || settingRow?.updated_at,
  });
}

export function mapAttendancePolicy(row: any): AttendancePolicy {
  return {
    id: row.id,
    companyId: row.company_id,
    nameAr: row.name_ar,
    version: Number(row.version ?? 1),
    effectiveFrom: row.effective_from || "",
    effectiveTo: row.effective_to ?? null,
    status: row.status || "active",
    jurisdiction: row.jurisdiction ?? null,
    maxGpsAccuracyMeters: row.max_gps_accuracy_meters != null ? Number(row.max_gps_accuracy_meters) : null,
    gpsAccuracyAction: (row.gps_accuracy_action as any) ?? null,
    gracePeriodInMinutes: row.grace_period_in_minutes != null ? Number(row.grace_period_in_minutes) : null,
    gracePeriodOutMinutes: row.grace_period_out_minutes != null ? Number(row.grace_period_out_minutes) : null,
    overtimeRegularMultiplier: row.overtime_regular_multiplier != null ? Number(row.overtime_regular_multiplier) : null,
    overtimeHolidayMultiplier: row.overtime_holiday_multiplier != null ? Number(row.overtime_holiday_multiplier) : null,
    defaultWorkHoursPerDay: row.default_work_hours_per_day != null ? Number(row.default_work_hours_per_day) : null,
    ramadanWorkHoursPerDay: row.ramadan_work_hours_per_day != null ? Number(row.ramadan_work_hours_per_day) : null,
    maxWorkHoursPerWeek: row.max_work_hours_per_week != null ? Number(row.max_work_hours_per_week) : null,
    ramadanMaxWorkHoursPerWeek: row.ramadan_max_work_hours_per_week != null ? Number(row.ramadan_max_work_hours_per_week) : null,
    geofenceEnforced: Boolean(row.geofence_enforced),
    geofenceRadiusMeters: row.geofence_radius_meters != null ? Number(row.geofence_radius_meters) : null,
    autoDeductBreaks: Boolean(row.auto_deduct_breaks),
    breakDurationMinutes: row.break_duration_minutes != null ? Number(row.break_duration_minutes) : null,
    maxConsecutiveHoursWithoutBreak: row.max_consecutive_hours_without_break != null ? Number(row.max_consecutive_hours_without_break) : null,
    requireBiometricOrGps: Boolean(row.require_biometric_or_gps),
    allowMobilePunch: Boolean(row.allow_mobile_punch),
    overtimePreApprovalRequired: Boolean(row.overtime_pre_approval_required),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapAttendancePeriod(row: any): AttendancePeriod {
  return {
    id: row.id,
    companyId: row.company_id,
    periodYear: Number(row.period_year),
    periodMonth: Number(row.period_month),
    fromDate: row.from_date,
    toDate: row.to_date,
    status: row.status,
    version: Number(row.version ?? 1),
    closingNotes: row.closing_notes ?? null,
    closedBy: row.closed_by,
    closedAt: row.closed_at,
    reopenedBy: row.reopened_by,
    reopenedAt: row.reopened_at,
    reopenReason: row.reopen_reason,
    createdAt: row.created_at,
  };
}

export function mapAttendanceException(row: any, employeeMap?: Map<string, any>): AttendanceException {
  const emp = employeeMap?.get(row.employee_id) || row.employees;
  return {
    id: row.id,
    companyId: row.company_id,
    employeeId: row.employee_id,
    employeeNo: emp?.employee_no || "",
    employeeName: emp?.full_name || "موظف",
    departmentName: emp?.department_name || "عام",
    workDate: row.work_date,
    exceptionType: row.exception_type,
    severity: row.severity,
    minutes: Number(row.minutes ?? 0),
    description: row.description || "",
    resolved: Boolean(row.resolved),
    resolvedBy: row.resolved_by,
    resolvedAt: row.resolved_at,
    resolutionNote: row.resolution_note,
    createdAt: row.created_at,
  };
}

export function mapAttendancePayrollSnapshot(row: any, employeeMap?: Map<string, any>): AttendancePayrollSnapshot {
  const emp = employeeMap?.get(row.employee_id) || row.employees;
  return {
    id: row.id,
    companyId: row.company_id,
    periodId: row.period_id,
    periodVersion: Number(row.period_version ?? 1),
    snapshotVersion: Number(row.snapshot_version ?? 1),
    employeeId: row.employee_id,
    employeeNo: emp?.employee_no || "",
    employeeName: emp?.full_name || "موظف",
    departmentName: emp?.department_name || "عام",
    totalExpectedDays: Number(row.total_expected_days ?? 0),
    expectedWorkMinutes: Number(row.expected_work_minutes ?? 0),
    totalPresentDays: Number(row.total_present_days ?? 0),
    totalAbsentDays: Number(row.total_absent_days ?? 0),
    totalRestDays: Number(row.total_rest_days ?? 0),
    totalLeaveDays: Number(row.total_leave_days ?? 0),
    totalLateMinutes: Number(row.total_late_minutes ?? 0),
    totalEarlyDepartureMinutes: Number(row.total_early_departure_minutes ?? 0),
    totalWorkedHours: Number(row.total_worked_hours ?? 0),
    regularOvertimeHours: Number(row.regular_overtime_hours ?? 0),
    holidayOvertimeHours: Number(row.holiday_overtime_hours ?? 0),
    approvedOvertimeMinutes: Number(row.approved_overtime_minutes ?? 0),
    requestedOvertimeMinutes: Number(row.requested_overtime_minutes ?? 0),
    actualOvertimeMinutes: Number(row.actual_overtime_minutes ?? 0),
    payableOvertimeMinutes: Number(row.payable_overtime_minutes ?? 0),
    overtimeCategory: row.overtime_category || "standard",
    overtimeCategories: row.overtime_categories || {},
    unexcusedAbsenceDays: Number(row.unexcused_absence_days ?? 0),
    violationsCount: Number(row.violations_count ?? 0),
    snapshotHash: row.snapshot_hash || "",
    createdAt: row.created_at,
  };
}

export function mapPunchRecord(row: any, employeeMap?: Map<string, any>): PunchRecord {
  const emp = employeeMap?.get(row.employee_id) || row.employees;
  return {
    id: row.id,
    companyId: row.company_id,
    clientEventId: row.client_event_id ?? null,
    employeeId: row.employee_id,
    employeeNo: emp?.employee_no || "",
    employeeName: emp?.full_name || "موظف",
    punchTime: row.punch_time,
    punchType: row.punch_type,
    source: row.source,
    latitude: row.latitude,
    longitude: row.longitude,
    accuracyMeters: row.accuracy_meters,
    distanceFromLocationMeters: row.distance_from_location_meters,
    geofenceValid: Boolean(row.geofence_valid),
    deviceId: row.device_id,
    approvalStatus: row.approval_status || "approved",
    batchId: row.batch_id,
    createdAt: row.created_at,
  };
}

export function mapAttendanceDevice(row: any): AttendanceDevice {
  return {
    id: row.id,
    companyId: row.company_id,
    locationId: row.location_id,
    deviceName: row.device_name || "جهاز بصمة",
    vendor: row.vendor || "generic",
    model: row.model,
    serialNumber: row.serial_number,
    deviceCode: row.device_code,
    timezone: row.timezone,
    status: row.status || "active",
    lastSeenAt: row.last_seen_at,
    lastSyncAt: row.last_sync_at,
    healthStatus: row.health_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapDailyAttendanceRecord(row: any, employeeMap?: Map<string, any>): DailyAttendanceRecord {
  const emp = employeeMap?.get(row.employee_id) || row.employees;
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeNo: emp?.employee_no || "",
    employeeName: emp?.full_name || "موظف",
    departmentName: emp?.departments?.name_ar || emp?.departments?.name || "—",
    workDate: row.work_date,
    scheduledShift: row.shifts?.name_ar,
    scheduledIn: row.scheduled_in ? String(row.scheduled_in).slice(0, 5) : undefined,
    scheduledOut: row.scheduled_out ? String(row.scheduled_out).slice(0, 5) : undefined,
    actualIn: row.check_in ? String(row.check_in).slice(0, 5) : undefined,
    actualOut: row.check_out ? String(row.check_out).slice(0, 5) : undefined,
    status: row.status,
    lateMinutes: Number(row.late_minutes ?? 0),
    earlyDepartureMinutes: Number(row.early_departure_minutes ?? 0),
    workedHours: Number(row.worked_hours ?? 0),
    overtimeHours: Number(row.overtime_hours ?? Number(row.overtime_minutes ?? 0) / 60),
    punchSource: row.punch_source ?? (row.is_manual ? "manual" : undefined),
    geofenceValid: row.geofence_valid ?? undefined,
    violationsCount: Number(row.violations_count ?? 0),
    reviewedByPayroll: Boolean(row.reviewed_by_payroll),
  };
}

// ----------------------------------------------------------------------------
// API CALLS
// ----------------------------------------------------------------------------

export async function recordSelfPunchRecord(
  type: "in" | "out",
  coords?: { lat: number; lng: number },
  accuracy?: number,
  clientEventId?: string,
): Promise<{ ok: boolean; punchId: string; geofenceValid: boolean; message: string }> {
  const generatedEventId =
    clientEventId ||
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `punch-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`);

  const { data, error } = await db.rpc("record_self_punch", {
    p_punch_type: type,
    p_latitude: coords?.lat ?? null,
    p_longitude: coords?.lng ?? null,
    p_accuracy: accuracy ?? null,
    p_client_event_id: generatedEventId,
  });

  if (error) {
    throw mapError(error, "تعذر تسجيل البصمة على الخادم");
  }

  const res = data as any;
  return {
    ok: Boolean(res?.ok),
    punchId: res?.punch_id,
    geofenceValid: Boolean(res?.geofence_valid),
    message: res?.geofence_valid
      ? `تم تسجيل ${type === "in" ? "الحضور" : "الانصراف"} بنجاح داخل النطاق المحدد`
      : `تم تسجيل ${type === "in" ? "الحضور" : "الانصراف"} مع تنبيه: خارج النطاق الجغرافي المحدد`,
  };
}

export async function fetchAttendanceRecordsRecord(filters?: {
  fromDate?: string;
  toDate?: string;
  employeeId?: string;
  status?: string;
  searchTerm?: string;
}): Promise<DailyAttendanceRecord[]> {
  let query = supabase
    .from("attendance_records")
    .select(`
      id,
      employee_id,
      work_date,
      check_in,
      check_out,
      status,
      worked_hours,
      overtime_minutes,
      late_minutes,
      is_manual,
      employees!attendance_records_employee_id_fkey(id, employee_no, full_name, department_id, work_location_id, departments!employees_department_id_fkey(name))
    `)
    .order("work_date", { ascending: false });

  if (filters?.fromDate) query = query.gte("work_date", filters.fromDate);
  if (filters?.toDate) query = query.lte("work_date", filters.toDate);
  if (filters?.employeeId) query = query.eq("employee_id", filters.employeeId);
  if (filters?.status && filters.status !== "all") query = query.eq("status", filters.status as any);

  const { data, error } = await query;
  if (error) throw mapError(error, "تعذر قراءة سجلات الحضور والانصراف");

  let records = (data ?? []).map((row) => mapDailyAttendanceRecord(row));
  if (filters?.searchTerm && filters.searchTerm.trim() !== "") {
    const s = filters.searchTerm.trim().toLowerCase();
    records = records.filter(
      (r) =>
        r.employeeName.toLowerCase().includes(s) ||
        r.employeeNo.toLowerCase().includes(s) ||
        r.departmentName.toLowerCase().includes(s),
    );
  }
  return records;
}

export async function fetchPaginatedAttendanceRecordsRecord(
  filters?: AttendanceRecordFilters,
): Promise<PaginatedAttendanceRecords> {
  const page = Math.max(1, filters?.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, filters?.pageSize ?? 20));
  const fromIndex = (page - 1) * pageSize;
  const toIndex = fromIndex + pageSize - 1;

  let query = supabase
    .from("attendance_records")
    .select(`
      id,
      employee_id,
      work_date,
      check_in,
      check_out,
      status,
      worked_hours,
      overtime_minutes,
      late_minutes,
      is_manual,
      employees!attendance_records_employee_id_fkey(id, employee_no, full_name, department_id, work_location_id, departments!employees_department_id_fkey(name))
    `, { count: "exact" })
    .order("work_date", { ascending: false });

  if (filters?.fromDate) query = query.gte("work_date", filters.fromDate);
  if (filters?.toDate) query = query.lte("work_date", filters.toDate);
  if (filters?.employeeId) query = query.eq("employee_id", filters.employeeId);
  if (filters?.shiftId) throw new Error("تصفية سجلات الحضور حسب الوردية غير متاحة في هذه النسخة");
  if (filters?.status && filters.status !== "all") {
    query = query.eq("status", filters.status as any);
  }

  query = query.range(fromIndex, toIndex);

  const { data, error, count } = await query;
  if (error) throw mapError(error, "تعذر قراءة سجلات الحضور المصفاة");

  let records = (data ?? []).map((row) => mapDailyAttendanceRecord(row));
  if (filters?.searchTerm && filters.searchTerm.trim() !== "") {
    const s = filters.searchTerm.trim().toLowerCase();
    records = records.filter(
      (r) =>
        r.employeeName.toLowerCase().includes(s) ||
        r.employeeNo.toLowerCase().includes(s) ||
        r.departmentName.toLowerCase().includes(s),
    );
  }

  const totalCount = count ?? records.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    records,
    totalCount,
    page,
    pageSize,
    totalPages,
  };
}

export async function fetchAttendancePoliciesRecord(): Promise<AttendancePolicy | null> {
  const { data, error } = await db
    .from("attendance_policies")
    .select("*")
    .eq("status", "active")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!error) {
    return data ? mapAttendancePolicy(data) : null;
  }

  if (!isMissingRpcOrTableError(error)) {
    throw mapError(error, "تعذر قراءة سياسات الحضور");
  }

  const { data: settingRows, error: settingsError } = await db
    .from("org_settings")
    .select("id, key, value, updated_at")
    .like("key", `${ATTENDANCE_POLICY_SETTINGS_PREFIX}%`)
    .order("updated_at", { ascending: false });

  if (settingsError) {
    if (isMissingRpcOrTableError(settingsError)) {
      return null;
    }
    throw mapError(settingsError, "تعذر قراءة سياسات الحضور");
  }

  for (const row of (settingRows ?? []) as any[]) {
    const mapped = mapOrgSettingRowToAttendancePolicy(row);
    if (mapped) return mapped;
  }
  return null;
}

export async function fetchAttendancePolicyVersionsRecord(): Promise<AttendancePolicy[]> {
  const { data, error } = await db
    .from("attendance_policies")
    .select("*")
    .order("version", { ascending: false });

  if (!error) {
    return (data ?? []).map(mapAttendancePolicy);
  }

  if (!isMissingRpcOrTableError(error)) {
    throw mapError(error, "تعذر قراءة سجل نسخ سياسات الحضور");
  }

  const { data: settingRows, error: settingsError } = await db
    .from("org_settings")
    .select("id, key, value, updated_at")
    .like("key", `${ATTENDANCE_POLICY_SETTINGS_PREFIX}%`)
    .order("updated_at", { ascending: false });

  if (settingsError) {
    if (isMissingRpcOrTableError(settingsError)) {
      return [];
    }
    throw mapError(settingsError, "تعذر قراءة سجل نسخ سياسات الحضور");
  }

  return ((settingRows ?? []) as any[])
    .map(mapOrgSettingRowToAttendancePolicy)
    .filter((policy): policy is AttendancePolicy => policy !== null)
    .sort((a, b) => b.version - a.version);
}

export async function updateAttendancePolicyRecord(
  policy: Partial<AttendancePolicy>,
): Promise<AttendancePolicy> {
  const payload: Record<string, unknown> = {};

  if (policy.companyId) payload.company_id = policy.companyId;
  if (policy.nameAr !== undefined) payload.name_ar = policy.nameAr;
  if (policy.jurisdiction !== undefined) payload.jurisdiction = policy.jurisdiction;
  if (policy.effectiveFrom !== undefined) payload.effective_from = policy.effectiveFrom;
  if (policy.gracePeriodInMinutes !== undefined) payload.grace_period_in_minutes = policy.gracePeriodInMinutes;
  if (policy.gracePeriodOutMinutes !== undefined) payload.grace_period_out_minutes = policy.gracePeriodOutMinutes;
  if (policy.overtimeRegularMultiplier !== undefined) payload.overtime_regular_multiplier = policy.overtimeRegularMultiplier;
  if (policy.overtimeHolidayMultiplier !== undefined) payload.overtime_holiday_multiplier = policy.overtimeHolidayMultiplier;
  if (policy.defaultWorkHoursPerDay !== undefined) payload.default_work_hours_per_day = policy.defaultWorkHoursPerDay;
  if (policy.ramadanWorkHoursPerDay !== undefined) payload.ramadan_work_hours_per_day = policy.ramadanWorkHoursPerDay;
  if (policy.maxWorkHoursPerWeek !== undefined) payload.max_work_hours_per_week = policy.maxWorkHoursPerWeek;
  if (policy.ramadanMaxWorkHoursPerWeek !== undefined) payload.ramadan_max_work_hours_per_week = policy.ramadanMaxWorkHoursPerWeek;
  if (policy.geofenceEnforced !== undefined) payload.geofence_enforced = policy.geofenceEnforced;
  if (policy.geofenceRadiusMeters !== undefined) payload.geofence_radius_meters = policy.geofenceRadiusMeters;
  if (policy.maxGpsAccuracyMeters !== undefined) payload.max_gps_accuracy_meters = policy.maxGpsAccuracyMeters;
  if (policy.gpsAccuracyAction !== undefined) payload.gps_accuracy_action = policy.gpsAccuracyAction;
  if (policy.autoDeductBreaks !== undefined) payload.auto_deduct_breaks = policy.autoDeductBreaks;
  if (policy.breakDurationMinutes !== undefined) payload.break_duration_minutes = policy.breakDurationMinutes;
  if (policy.maxConsecutiveHoursWithoutBreak !== undefined) payload.max_consecutive_hours_without_break = policy.maxConsecutiveHoursWithoutBreak;
  if (policy.requireBiometricOrGps !== undefined) payload.require_biometric_or_gps = policy.requireBiometricOrGps;
  if (policy.allowMobilePunch !== undefined) payload.allow_mobile_punch = policy.allowMobilePunch;
  if (policy.overtimePreApprovalRequired !== undefined) payload.overtime_pre_approval_required = policy.overtimePreApprovalRequired;

  const { data, error } = await db.rpc("save_attendance_policy", {
    p_policy: payload,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر حفظ سياسة الدوام");
    }

    const trimmedNameAr = typeof policy.nameAr === "string" ? policy.nameAr.trim() : "";
    const trimmedEffectiveFrom = typeof policy.effectiveFrom === "string" ? policy.effectiveFrom.trim() : "";
    if (!trimmedNameAr) {
      throw new AppMutationError("يرجى إدخال اسم سياسة الحضور بالعربية.", "validation");
    }
    if (!trimmedEffectiveFrom) {
      throw new AppMutationError("يرجى تحديد تاريخ سريان سياسة الحضور.", "validation");
    }

    const settingsKey = `${ATTENDANCE_POLICY_SETTINGS_PREFIX}${String(payload.company_id || "default")}`;
    const existingRes = await db
      .from("org_settings")
      .select("id, value")
      .eq("key", settingsKey)
      .maybeSingle();

    if (existingRes.error) {
      throw mapError(existingRes.error, "تعذر حفظ سياسة الدوام");
    }

    const existingValue =
      existingRes.data?.value && typeof existingRes.data.value === "object" && !Array.isArray(existingRes.data.value)
        ? (existingRes.data.value as Record<string, unknown>)
        : null;
    const existingId = typeof existingValue?.id === "string" && existingValue.id ? existingValue.id : undefined;
    const existingVersion = Number(existingValue?.version ?? 0);
    const now = new Date().toISOString();
    const policyId =
      existingId ||
      (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `policy-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);

    const storedValue: Record<string, unknown> = {
      ...(existingValue ?? {}),
      ...payload,
      id: policyId,
      company_id: String(payload.company_id || existingValue?.company_id || ""),
      name_ar: trimmedNameAr,
      effective_from: trimmedEffectiveFrom,
      status: "active",
      version: existingVersion > 0 ? existingVersion + 1 : 1,
      created_at: typeof existingValue?.created_at === "string" ? existingValue.created_at : now,
      updated_at: now,
    };

    const persistRes = existingRes.data?.id
      ? await db
          .from("org_settings")
          .update({ value: storedValue, updated_at: now })
          .eq("id", existingRes.data.id)
      : await db
          .from("org_settings")
          .insert({ key: settingsKey, value: storedValue, updated_at: now });

    if (persistRes.error) {
      throw mapError(persistRes.error, "تعذر حفظ سياسة الدوام");
    }

    return mapAttendancePolicy(storedValue);
  }

  void data;
  const saved = await fetchAttendancePoliciesRecord();
  if (!saved) {
    throw new AppMutationError("تعذر قراءة سياسة الحضور بعد الحفظ", "backend");
  }
  return saved;
}

export const saveAttendancePolicyRecord = updateAttendancePolicyRecord;

export async function fetchAttendancePeriodsRecord(): Promise<AttendancePeriod[]> {
  const { data, error } = await db
    .from("attendance_periods")
    .select("*")
    .order("period_year", { ascending: false })
    .order("period_month", { ascending: false });

  if (error) {
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر قراءة فترات الحضور");
  }
  return (data ?? []).map(mapAttendancePeriod);
}

export async function createAttendancePeriodRecord(
  year: number,
  month: number,
  fromDate: string,
  toDate: string,
): Promise<AttendancePeriod> {
  const { data, error } = await db
    .from("attendance_periods")
    .insert({
      period_year: year,
      period_month: month,
      from_date: fromDate,
      to_date: toDate,
      status: "open",
    })
    .select()
    .single();

  if (error) {
    if (isMissingRpcOrTableError(error)) {
      throw new AppMutationError(ATTENDANCE_PERIODS_MISSING_TABLE_MSG, "backend", {
        details: error,
      });
    }
    throw mapError(error, "تعذر إنشاء فترة الحضور الشهرية");
  }
  return mapAttendancePeriod(data);
}

export async function closeAttendancePeriodRecord(periodId: string): Promise<{ ok: boolean; snapshotsCount: number }> {
  const { data, error } = await db.rpc("close_attendance_period", {
    p_period_id: periodId,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر إغلاق فترة الحضور واعتماد اللقطة");
    }
    if (!periodId || !periodId.trim()) {
      throw new AppMutationError("معرّف فترة الحضور مطلوب لإغلاق الفترة.", "validation");
    }

    const now = new Date().toISOString();
    let updateRes = await db
      .from("attendance_periods")
      .update({ status: "closed", closed_at: now })
      .eq("id", periodId)
      .select("id")
      .maybeSingle();

    if (updateRes.error && isSchemaMissingColumnError(updateRes.error)) {
      updateRes = await db
        .from("attendance_periods")
        .update({ status: "closed" })
        .eq("id", periodId)
        .select("id")
        .maybeSingle();
    }

    if (updateRes.error) {
      if (isMissingRpcOrTableError(updateRes.error)) {
        throw new AppMutationError(ATTENDANCE_PERIODS_MISSING_TABLE_MSG, "backend", {
          details: updateRes.error,
        });
      }
      throw mapError(updateRes.error, "تعذر إغلاق فترة الحضور واعتماد اللقطة");
    }
    if (!updateRes.data) {
      throw new AppMutationError("تعذر إغلاق فترة الحضور: الفترة غير موجودة أو غير مصرح لك بتعديلها", "authorization");
    }
    return { ok: true, snapshotsCount: 0 };
  }

  const res = data as any;
  return { ok: Boolean(res?.ok), snapshotsCount: Number(res?.snapshots_count ?? 0) };
}

export async function reopenAttendancePeriodRecord(periodId: string, reason: string): Promise<boolean> {
  const { data, error } = await db.rpc("reopen_attendance_period", {
    p_period_id: periodId,
    p_reason: reason,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر إعادة فتح فترة الحضور");
    }
    if (!periodId || !periodId.trim()) {
      throw new AppMutationError("معرّف فترة الحضور مطلوب لإعادة فتح الفترة.", "validation");
    }

    const now = new Date().toISOString();
    let updateRes = await db
      .from("attendance_periods")
      .update({ status: "open", reopened_at: now, reopen_reason: reason || null })
      .eq("id", periodId)
      .select("id")
      .maybeSingle();

    if (updateRes.error && isSchemaMissingColumnError(updateRes.error)) {
      updateRes = await db
        .from("attendance_periods")
        .update({ status: "open" })
        .eq("id", periodId)
        .select("id")
        .maybeSingle();
    }

    if (updateRes.error) {
      if (isMissingRpcOrTableError(updateRes.error)) {
        throw new AppMutationError(ATTENDANCE_PERIODS_MISSING_TABLE_MSG, "backend", {
          details: updateRes.error,
        });
      }
      throw mapError(updateRes.error, "تعذر إعادة فتح فترة الحضور");
    }
    if (!updateRes.data) {
      throw new AppMutationError("تعذر إعادة فتح فترة الحضور: الفترة غير موجودة أو غير مصرح لك بتعديلها", "authorization");
    }
    return true;
  }

  return Boolean((data as any)?.ok);
}

export async function fetchAttendancePayrollSnapshotsRecord(periodId: string): Promise<AttendancePayrollSnapshot[]> {
  const { data, error } = await db
    .from("attendance_payroll_snapshots")
    .select(`
      *,
      employees(id, employee_no, full_name, departments(name_ar))
    `)
    .eq("period_id", periodId);

  if (error) {
    if (isSchemaMissingColumnError(error)) {
      const retryRes = await db
        .from("attendance_payroll_snapshots")
        .select("*")
        .eq("period_id", periodId);
      if (retryRes.error) {
        if (isMissingRpcOrTableError(retryRes.error)) {
          return [];
        }
        throw mapError(retryRes.error, "تعذر قراءة لقطات مسير الرواتب للحضور");
      }
      return (retryRes.data ?? []).map((row: any) => mapAttendancePayrollSnapshot(row));
    }
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر قراءة لقطات مسير الرواتب للحضور");
  }
  return (data ?? []).map((row: any) => mapAttendancePayrollSnapshot(row));
}

export async function fetchAttendanceExceptionsRecord(filters?: {
  employeeId?: string;
  resolved?: boolean;
  workDate?: string;
}): Promise<AttendanceException[]> {
  let query = db
    .from("attendance_exceptions")
    .select(`
      *,
      employees(id, employee_no, full_name, departments(name_ar))
    `)
    .order("work_date", { ascending: false });

  if (filters?.employeeId) query = query.eq("employee_id", filters.employeeId);
  if (typeof filters?.resolved === "boolean") query = query.eq("resolved", filters.resolved);
  if (filters?.workDate) query = query.eq("work_date", filters.workDate);

  const { data, error } = await query;
  if (error) {
    if (isSchemaMissingColumnError(error)) {
      let retryQuery = db
        .from("attendance_exceptions")
        .select("*")
        .order("work_date", { ascending: false });
      if (filters?.employeeId) retryQuery = retryQuery.eq("employee_id", filters.employeeId);
      if (typeof filters?.resolved === "boolean") retryQuery = retryQuery.eq("resolved", filters.resolved);
      if (filters?.workDate) retryQuery = retryQuery.eq("work_date", filters.workDate);

      const retryRes = await retryQuery;
      if (retryRes.error) {
        if (isMissingRpcOrTableError(retryRes.error)) {
          return [];
        }
        throw mapError(retryRes.error, "تعذر قراءة استثناءات ومخالفات الدوام");
      }
      return (retryRes.data ?? []).map((row: any) => mapAttendanceException(row));
    }
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر قراءة استثناءات ومخالفات الدوام");
  }
  return (data ?? []).map((row: any) => mapAttendanceException(row));
}

export async function resolveAttendanceExceptionRecord(
  exceptionId: string,
  note: string,
): Promise<boolean> {
  const { data, error } = await db.rpc("resolve_attendance_exception", {
    p_exception_id: exceptionId,
    p_resolution_note: note,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر معالجة استثناء الدوام");
    }
    if (!exceptionId || !exceptionId.trim()) {
      throw new AppMutationError("معرّف استثناء الدوام مطلوب لمعالجته.", "validation");
    }

    const now = new Date().toISOString();
    let updateRes = await db
      .from("attendance_exceptions")
      .update({
        resolved: true,
        resolution_note: note || null,
        resolved_at: now,
      })
      .eq("id", exceptionId)
      .select("id")
      .maybeSingle();

    if (updateRes.error && isSchemaMissingColumnError(updateRes.error)) {
      updateRes = await db
        .from("attendance_exceptions")
        .update({ resolved: true })
        .eq("id", exceptionId)
        .select("id")
        .maybeSingle();
    }

    if (updateRes.error) {
      if (isMissingRpcOrTableError(updateRes.error)) {
        throw new AppMutationError(ATTENDANCE_EXCEPTIONS_MISSING_TABLE_MSG, "backend", {
          details: updateRes.error,
        });
      }
      throw mapError(updateRes.error, "تعذر معالجة استثناء الدوام");
    }
    if (!updateRes.data) {
      throw new AppMutationError(
        "تعذر معالجة استثناء الدوام: السجل غير موجود أو غير مصرح لك بتعديله",
        "authorization",
      );
    }
    return true;
  }
  return Boolean((data as any)?.ok);
}

export async function fetchPunchesRecord(filters?: {
  date?: string;
  employeeId?: string;
  status?: string;
}): Promise<PunchRecord[]> {
  let query = db
    .from("punches")
    .select(`
      *,
      employees(id, employee_no, full_name)
    `)
    .order("punch_time", { ascending: false })
    .limit(100);

  if (filters?.date) {
    query = query
      .gte("punch_time", `${filters.date}T00:00:00Z`)
      .lte("punch_time", `${filters.date}T23:59:59Z`);
  }
  if (filters?.employeeId) query = query.eq("employee_id", filters.employeeId);
  if (filters?.status && filters.status !== "all") query = query.eq("approval_status", filters.status);

  const { data, error } = await query;
  if (error) {
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر قراءة البصمات الخام");
  }
  return (data ?? []).map((row: any) => mapPunchRecord(row));
}

export async function importBiometricPunchesRecord(
  deviceId: string,
  punches: Array<{ employee_no: string; punch_time: string; punch_type: "in" | "out" }>,
): Promise<{ ok: boolean; total: number; successful: number; duplicates: number; failed: number }> {
  const { data, error } = await db.rpc("import_biometric_punches", {
    p_device_id: deviceId,
    p_punches: punches,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر استيراد بصمات الجهاز");
    }

    const total = Array.isArray(punches) ? punches.length : 0;
    if (total === 0) {
      return { ok: true, total: 0, successful: 0, duplicates: 0, failed: 0 };
    }

    // Resolve company scope from device (if table exists) or authenticated caller's employee profile
    let scopedCompanyId: string | null = null;
    if (deviceId && deviceId.trim()) {
      const deviceRes = await db
        .from("attendance_devices")
        .select("id, company_id")
        .eq("id", deviceId)
        .maybeSingle();
      if (deviceRes.error) {
        if (!isMissingRpcOrTableError(deviceRes.error) && !isSchemaMissingColumnError(deviceRes.error)) {
          throw mapError(deviceRes.error, "تعذر التحقق من جهاز البصمة قبل الاستيراد");
        }
      } else if (deviceRes.data?.company_id) {
        scopedCompanyId = String(deviceRes.data.company_id);
      }
    }

    if (!scopedCompanyId && typeof (supabase as any)?.auth?.getUser === "function") {
      const userRes = await (supabase as any).auth.getUser();
      const userId = userRes?.data?.user?.id;
      if (userId) {
        const callerEmpRes = await db
          .from("employees")
          .select("company_id")
          .eq("user_id", userId)
          .maybeSingle();
        if (callerEmpRes.error) {
          if (!isMissingRpcOrTableError(callerEmpRes.error)) {
            throw mapError(callerEmpRes.error, "تعذر تحديد نطاق المنشأة لاستيراد البصمات");
          }
        } else if (callerEmpRes.data?.company_id) {
          scopedCompanyId = String(callerEmpRes.data.company_id);
        }
      }
    }

    const uniqueEmployeeNos = Array.from(
      new Set(
        punches
          .map((p) => String(p?.employee_no ?? "").trim())
          .filter((no) => no.length > 0),
      ),
    );

    const empByNo = new Map<string, string>();
    if (uniqueEmployeeNos.length > 0) {
      let empQuery = db
        .from("employees")
        .select("id, employee_no, company_id")
        .in("employee_no", uniqueEmployeeNos);
      if (scopedCompanyId) {
        empQuery = empQuery.eq("company_id", scopedCompanyId);
      }
      const { data: empRows, error: empErr } = await empQuery;
      if (empErr) {
        throw mapError(empErr, "تعذر مطابقة أرقام الموظفين أثناء استيراد البصمات");
      }
      for (const emp of (empRows ?? []) as any[]) {
        if (emp?.employee_no && emp?.id) {
          empByNo.set(String(emp.employee_no).trim(), String(emp.id));
        }
      }
    }

    let successful = 0;
    let duplicates = 0;
    let failed = 0;

    const seenBatchKeys = new Set<string>();
    const groupedByEmpDate = new Map<
      string,
      { employeeId: string; workDate: string; ins: string[]; outs: string[]; count: number }
    >();

    for (const punch of punches) {
      const empNo = String(punch?.employee_no ?? "").trim();
      const punchType = punch?.punch_type;
      const parsed = extractIsoDateAndTime(punch?.punch_time);
      const employeeId = empByNo.get(empNo);

      if (!employeeId || !parsed || (punchType !== "in" && punchType !== "out")) {
        failed += 1;
        continue;
      }

      const batchKey = `${employeeId}|${parsed.workDate}|${parsed.timeStr}|${punchType}`;
      if (seenBatchKeys.has(batchKey)) {
        duplicates += 1;
        continue;
      }
      seenBatchKeys.add(batchKey);

      const groupKey = `${employeeId}|${parsed.workDate}`;
      let group = groupedByEmpDate.get(groupKey);
      if (!group) {
        group = { employeeId, workDate: parsed.workDate, ins: [], outs: [], count: 0 };
        groupedByEmpDate.set(groupKey, group);
      }
      if (punchType === "in") {
        group.ins.push(parsed.timeStr);
      } else {
        group.outs.push(parsed.timeStr);
      }
      group.count += 1;
    }

    for (const group of groupedByEmpDate.values()) {
      const existingRes = await db
        .from("attendance_records")
        .select("id, check_in, check_out, status")
        .eq("employee_id", group.employeeId)
        .eq("work_date", group.workDate)
        .maybeSingle();

      if (existingRes.error) {
        throw mapError(existingRes.error, "تعذر قراءة سجلات الحضور أثناء استيراد البصمات");
      }

      const existing = existingRes.data as any;
      const sortedIns = [...group.ins].sort();
      const sortedOuts = [...group.outs].sort();
      const importedIn = sortedIns[0] ?? null;
      const importedOut = sortedOuts[sortedOuts.length - 1] ?? null;

      const existingIn = existing?.check_in ? String(existing.check_in).slice(0, 8) : null;
      const existingOut = existing?.check_out ? String(existing.check_out).slice(0, 8) : null;

      const nextCheckIn =
        importedIn && existingIn
          ? importedIn < existingIn
            ? importedIn
            : existingIn
          : importedIn ?? existingIn;
      const nextCheckOut =
        importedOut && existingOut
          ? importedOut > existingOut
            ? importedOut
            : existingOut
          : importedOut ?? existingOut;

      if (existing?.id && nextCheckIn === existingIn && nextCheckOut === existingOut) {
        duplicates += group.count;
        continue;
      }

      const workedMinutes = computeMinutesBetweenTimes(nextCheckIn, nextCheckOut);
      const workedHours = Number((workedMinutes / 60).toFixed(2));
      const note = deviceId ? `استيراد بصمة (${deviceId})` : "استيراد بصمة";

      const writeRes = existing?.id
        ? await db
            .from("attendance_records")
            .update({
              check_in: nextCheckIn,
              check_out: nextCheckOut,
              worked_minutes: workedMinutes,
              worked_hours: workedHours,
              status: existing.status || "present",
            })
            .eq("id", existing.id)
        : await db.from("attendance_records").insert({
            employee_id: group.employeeId,
            work_date: group.workDate,
            check_in: nextCheckIn,
            check_out: nextCheckOut,
            status: "present",
            worked_minutes: workedMinutes,
            worked_hours: workedHours,
            is_manual: false,
            note,
          });

      if (writeRes.error) {
        const code = String((writeRes.error as { code?: string })?.code ?? "").toUpperCase();
        if (isProtectedNonFallbackErrorCode(code)) {
          throw mapError(writeRes.error, "تعذر حفظ البصمات المستوردة في سجلات الحضور");
        }
        failed += group.count;
      } else {
        successful += group.count;
      }
    }

    return { ok: true, total, successful, duplicates, failed };
  }
  const res = data as any;
  return {
    ok: Boolean(res?.ok),
    total: Number(res?.total ?? 0),
    successful: Number(res?.successful ?? 0),
    duplicates: Number(res?.duplicates ?? 0),
    failed: Number(res?.failed ?? 0),
  };
}

export async function fetchAttendanceSummaryKPIsRecord(dateStr?: string): Promise<AttendanceSummaryKPIs> {
  const targetDate = dateStr || new Date().toISOString().slice(0, 10);

  const { data, error } = await db.rpc("get_attendance_summary_kpis", {
    p_target_date: targetDate,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر استرجاع مؤشرات الحضور من الخادم");
    }

    const [recordsRes, employeesRes, overtimeRes, exceptionsRes, activePolicy] = await Promise.all([
      supabase
        .from("attendance_records")
        .select("employee_id, status, late_minutes, worked_hours, overtime_minutes")
        .eq("work_date", targetDate),
      db
        .from("employees")
        .select("id, status, hire_date"),
      db
        .from("overtime_records")
        .select("hours")
        .eq("work_date", targetDate)
        .eq("status", "approved"),
      db
        .from("attendance_exceptions")
        .select("id", { count: "exact", head: true })
        .eq("work_date", targetDate)
        .eq("resolved", false),
      fetchAttendancePoliciesRecord(),
    ]);

    if (recordsRes.error) {
      throw mapError(recordsRes.error, "تعذر استرجاع مؤشرات الحضور من الخادم");
    }

    let employeesRows: any[] = [];
    if (employeesRes.error) {
      if (isSchemaMissingColumnError(employeesRes.error)) {
        const retryEmp = await db.from("employees").select("id, status");
        if (retryEmp.error && !isMissingRpcOrTableError(retryEmp.error)) {
          throw mapError(retryEmp.error, "تعذر استرجاع مؤشرات الحضور من الخادم");
        }
        employeesRows = retryEmp.data ?? [];
      } else if (!isMissingRpcOrTableError(employeesRes.error)) {
        throw mapError(employeesRes.error, "تعذر استرجاع مؤشرات الحضور من الخادم");
      }
    } else {
      employeesRows = employeesRes.data ?? [];
    }

    const activeStatuses = new Set(["active", "probation", "on_leave"]);
    const activeEmployeesCount = employeesRows.filter(
      (emp) =>
        activeStatuses.has(String(emp?.status ?? "")) &&
        (!emp?.hire_date || String(emp.hire_date).slice(0, 10) <= targetDate),
    ).length;

    const rows = (recordsRes.data ?? []) as any[];
    let presentCount = 0;
    let lateCount = 0;
    let absentCount = 0;
    let leaveCount = 0;
    let attendanceOvertimeMinutes = 0;
    const distinctRecordEmployees = new Set<string>();
    const attendedEmployees = new Set<string>();

    for (const row of rows) {
      if (row.employee_id) distinctRecordEmployees.add(String(row.employee_id));
      const status = String(row.status ?? "");
      const lateMins = Number(row.late_minutes ?? 0);
      if (status === "present") presentCount += 1;
      if (status === "late" || lateMins > 0) lateCount += 1;
      if (status === "absent") absentCount += 1;
      if (status === "leave" || status === "on_leave") leaveCount += 1;
      if ((status === "present" || status === "late" || lateMins > 0) && row.employee_id) {
        attendedEmployees.add(String(row.employee_id));
      }
      attendanceOvertimeMinutes += Number(row.overtime_minutes ?? 0);
    }

    const totalEmployees = activeEmployeesCount > 0 ? activeEmployeesCount : distinctRecordEmployees.size;

    let totalOvertimeHours = 0;
    if (!overtimeRes.error) {
      totalOvertimeHours = ((overtimeRes.data ?? []) as any[]).reduce(
        (sum, row) => sum + Number(row?.hours ?? 0),
        0,
      );
      if (totalOvertimeHours === 0 && attendanceOvertimeMinutes > 0) {
        totalOvertimeHours = Number((attendanceOvertimeMinutes / 60).toFixed(2));
      }
    } else if (isMissingRpcOrTableError(overtimeRes.error) || isSchemaMissingColumnError(overtimeRes.error)) {
      totalOvertimeHours = Number((attendanceOvertimeMinutes / 60).toFixed(2));
    } else {
      throw mapError(overtimeRes.error, "تعذر استرجاع مؤشرات الحضور من الخادم");
    }

    let openExceptionsCount = 0;
    if (!exceptionsRes.error) {
      openExceptionsCount = Number(exceptionsRes.count ?? 0);
    } else if (!isMissingRpcOrTableError(exceptionsRes.error)) {
      throw mapError(exceptionsRes.error, "تعذر استرجاع مؤشرات الحضور من الخادم");
    }

    const attendedCount = attendedEmployees.size > 0 ? attendedEmployees.size : presentCount + lateCount;
    const attendanceRate =
      totalEmployees > 0 ? Math.min(100, Math.round((attendedCount / totalEmployees) * 100)) : 0;

    return {
      totalEmployees,
      presentCount,
      lateCount,
      absentCount,
      leaveCount,
      attendanceRate,
      totalOvertimeHours,
      openExceptionsCount,
      isPolicyConfigured: Boolean(activePolicy),
    };
  }

  const res = data as any;
  return {
    totalEmployees: Number(res?.total_employees ?? 0),
    presentCount: Number(res?.present_count ?? 0),
    lateCount: Number(res?.late_count ?? 0),
    absentCount: Number(res?.absent_count ?? 0),
    leaveCount: Number(res?.leave_count ?? 0),
    attendanceRate: Number(res?.attendance_rate ?? 0),
    totalOvertimeHours: Number(res?.total_overtime_hours ?? 0),
    openExceptionsCount: Number(res?.open_exceptions_count ?? 0),
    isPolicyConfigured: Boolean(res?.is_policy_configured),
  };
}

export const fetchAttendanceSummaryKpisRecord = fetchAttendanceSummaryKPIsRecord;

export async function fetchAttendanceDevicesRecord(): Promise<AttendanceDevice[]> {
  const { data, error } = await db
    .from("attendance_devices")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر قراءة أجهزة البصمة");
  }
  return (data ?? []).map(mapAttendanceDevice);
}

export async function createAttendanceDeviceRecord(device: Partial<AttendanceDevice>): Promise<AttendanceDevice> {
  const { data, error } = await db
    .from("attendance_devices")
    .insert({
      device_name: device.deviceName,
      vendor: device.vendor || "generic",
      model: device.model,
      serial_number: device.serialNumber,
      device_code: device.deviceCode,
      location_id: device.locationId,
      timezone: device.timezone,
      status: device.status || "active",
    })
    .select()
    .single();

  if (error) {
    if (isMissingRpcOrTableError(error)) {
      throw new AppMutationError(ATTENDANCE_DEVICES_MISSING_TABLE_MSG, "backend", {
        details: error,
      });
    }
    throw mapError(error, "تعذر إضافة جهاز البصمة");
  }
  return mapAttendanceDevice(data);
}

export async function fetchAttendanceDeviceEmployeeMappingsRecord(deviceId?: string): Promise<AttendanceDeviceEmployeeMapping[]> {
  let query = db.from("attendance_device_employee_mappings").select("*");
  if (deviceId) query = query.eq("device_id", deviceId);

  const { data, error } = await query;
  if (error) {
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر قراءة ربط موظفي أجهزة البصمة");
  }
  return (data ?? []).map((row: any) => ({
    id: row.id,
    companyId: row.company_id,
    deviceId: row.device_id,
    externalUserId: row.external_user_id,
    employeeId: row.employee_id,
    createdAt: row.created_at,
  }));
}

export async function createAttendanceDeviceEmployeeMappingRecord(
  deviceId: string,
  externalUserId: string,
  employeeId: string,
): Promise<AttendanceDeviceEmployeeMapping> {
  const { data, error } = await db
    .from("attendance_device_employee_mappings")
    .insert({
      device_id: deviceId,
      external_user_id: externalUserId,
      employee_id: employeeId,
    })
    .select()
    .single();

  if (error) {
    if (isMissingRpcOrTableError(error)) {
      throw new AppMutationError(ATTENDANCE_DEVICE_MAPPINGS_MISSING_TABLE_MSG, "backend", {
        details: error,
      });
    }
    throw mapError(error, "تعذر ربط الموظف بجهاز البصمة");
  }
  return {
    id: data.id,
    companyId: data.company_id,
    deviceId: data.device_id,
    externalUserId: data.external_user_id,
    employeeId: data.employee_id,
    createdAt: data.created_at,
  };
}

export async function processAttendanceDayRecord(employeeId: string, businessDate: string): Promise<any> {
  const { data, error } = await db.rpc("process_attendance_day", {
    p_employee_id: employeeId,
    p_business_date: businessDate,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر معالجة حضور اليوم للموظف");
    }
    if (!employeeId || !employeeId.trim() || !businessDate || !businessDate.trim()) {
      throw new AppMutationError("معرّف الموظف وتاريخ العمل مطلوبان لمعالجة الحضور.", "validation");
    }

    const { data: rows, error: recError } = await db
      .from("attendance_records")
      .select("id, employee_id, work_date, check_in, check_out, status, worked_hours, late_minutes, overtime_minutes")
      .eq("employee_id", employeeId)
      .eq("work_date", businessDate);

    if (recError) {
      throw mapError(recError, "تعذر معالجة حضور اليوم للموظف");
    }
    return summarizeDayAttendanceRows(employeeId, businessDate, (rows ?? []) as any[]);
  }
  return data;
}

export async function processMyAttendanceDayRecord(businessDate?: string): Promise<any> {
  const { data, error } = await db.rpc("process_my_attendance_day", {
    p_business_date: businessDate || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر معالجة حضور اليوم الذاتي");
    }

    const userRes =
      typeof (supabase as any)?.auth?.getUser === "function"
        ? await (supabase as any).auth.getUser()
        : { data: { user: null }, error: null };
    const userId = userRes?.data?.user?.id;
    if (!userId) {
      throw new AppMutationError("غير مصرح: يرجى تسجيل الدخول لمعالجة الحضور الذاتي.", "authorization");
    }

    const { data: empRow, error: empErr } = await db
      .from("employees")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();

    if (empErr) {
      throw mapError(empErr, "تعذر تحديد ملف الموظف الحالي");
    }
    if (!empRow?.id) {
      throw new AppMutationError("لا يوجد ملف موظف مرتبط بحسابك الحالي.", "conflict");
    }

    const targetDate = businessDate || new Date().toISOString().slice(0, 10);
    const { data: rows, error: recError } = await db
      .from("attendance_records")
      .select("id, employee_id, work_date, check_in, check_out, status, worked_hours, late_minutes, overtime_minutes")
      .eq("employee_id", empRow.id)
      .eq("work_date", targetDate);

    if (recError) {
      throw mapError(recError, "تعذر معالجة حضور اليوم الذاتي");
    }
    return summarizeDayAttendanceRows(String(empRow.id), targetDate, (rows ?? []) as any[]);
  }
  return data;
}

export async function processAttendanceRangeRecord(
  fromDate: string,
  toDate: string,
  companyId?: string,
): Promise<{ ok: boolean; processedDays: number }> {
  const { data, error } = await db.rpc("process_company_attendance_range", {
    p_from_date: fromDate,
    p_to_date: toDate,
    p_company_id: companyId || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر معالجة سجلات الحضور للفترة");
    }
    if (!fromDate || !toDate || fromDate > toDate) {
      throw new AppMutationError("نطاق التواريخ غير صالح لمعالجة الحضور.", "validation");
    }

    let empIds: string[] | null = null;
    if (companyId) {
      const { data: compEmps, error: empErr } = await db
        .from("employees")
        .select("id")
        .eq("company_id", companyId);
      if (empErr) {
        throw mapError(empErr, "تعذر معالجة سجلات الحضور للفترة");
      }
      empIds = ((compEmps ?? []) as any[])
        .map((e) => String(e?.id ?? ""))
        .filter((id) => id.length > 0);
      if (empIds.length === 0) {
        return { ok: true, processedDays: 0 };
      }
    }

    let recQuery = db
      .from("attendance_records")
      .select("id, employee_id, work_date, status, worked_hours, late_minutes, overtime_minutes")
      .gte("work_date", fromDate)
      .lte("work_date", toDate);

    if (empIds) {
      recQuery = recQuery.in("employee_id", empIds);
    }

    const { data: rows, error: recError } = await recQuery;
    if (recError) {
      throw mapError(recError, "تعذر معالجة سجلات الحضور للفترة");
    }

    return { ok: true, processedDays: ((rows ?? []) as any[]).length };
  }
  const res = data as any;
  return { ok: Boolean(res?.ok), processedDays: Number(res?.processed_days ?? 0) };
}

export async function fetchEffectiveCompanyTimezoneRecord(companyId?: string): Promise<string> {
  if (!companyId) {
    throw new Error("لم يتم تحديد معرّف المنشأة لاسترجاع المنطقة الزمنية.");
  }
  const { data, error } = await db.rpc("get_effective_company_timezone", {
    p_company_id: companyId,
  });

  if (error) {
    if (isMissingRpcOrTableError(error)) {
      const { data: compData, error: compError } = await db
        .from("companies")
        .select("timezone")
        .eq("id", companyId)
        .maybeSingle();

      if (compError) {
        throw mapError(
          compError,
          "لم يتم ضبط المنطقة الزمنية للمنشأة. يرجى إعداد المنطقة الزمنية في ملف المنشأة أولاً.",
        );
      }

      const tz = typeof compData?.timezone === "string" ? compData.timezone.trim() : "";
      if (!tz) {
        throw new Error(
          "لم يتم ضبط المنطقة الزمنية للمنشأة. يرجى إعداد المنطقة الزمنية في ملف المنشأة أولاً.",
        );
      }
      return tz;
    }
    throw mapError(
      error,
      "لم يتم ضبط المنطقة الزمنية للمنشأة. يرجى إعداد المنطقة الزمنية في ملف المنشأة أولاً.",
    );
  }
  if (!data || typeof data !== "string") {
    throw new Error("لم يتم ضبط المنطقة الزمنية للمنشأة. يرجى إعداد المنطقة الزمنية في ملف المنشأة أولاً.");
  }
  return data;
}
