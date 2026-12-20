import { supabase } from "@/integrations/supabase/client";
const db = supabase as any;

import type {
  ShiftDefinition,
  ShiftSegment,
  RosterPeriod,
  ScheduleAssignment,
  RosterTemplate,
  RotationPattern,
  RosterCoverageRequirement,
  RosterException,
  ShiftSwapRequest,
  WorkweekConfig,
  EffectivePublishedSchedule,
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
  if (code === "22023" || code === "P0001") {
    return new AppMutationError(msg, "validation", { details: error });
  }
  return new AppMutationError(msg, "backend", { details: error });
}

const ROSTER_PERIODS_MISSING_TABLE_MSG =
  "جدول فترات الجدولة غير مفعّل بعد في قاعدة البيانات — يرجى تطبيق ترحيل الورديات والجداول";
const ROSTER_TEMPLATES_MISSING_TABLE_MSG =
  "جدول قوالب الجداول غير مفعّل بعد في قاعدة البيانات — يرجى تطبيق ترحيل الورديات والجداول";
const ROTATION_PATTERNS_MISSING_TABLE_MSG =
  "جدول نماذج التدوير غير مفعّل بعد في قاعدة البيانات — يرجى تطبيق ترحيل الورديات والجداول";
const SHIFT_SWAPS_MISSING_TABLE_MSG =
  "جدول طلبات تبديل الورديات غير مفعّل بعد في قاعدة البيانات — يرجى تطبيق ترحيل الورديات والجداول";
const ROSTER_EXCEPTIONS_MISSING_TABLE_MSG =
  "جدول استثناءات وتعارضات الجدولة غير مفعّل بعد في قاعدة البيانات — يرجى تطبيق ترحيل الورديات والجداول";
const ROSTER_COVERAGE_MISSING_TABLE_MSG =
  "جدول معايير تغطية الجدولة غير مفعّل بعد في قاعدة البيانات — يرجى تطبيق ترحيل الورديات والجداول";
const SCHEDULE_ASSIGNMENTS_MISSING_TABLE_MSG =
  "جدول إسنادات الورديات غير مفعّل بعد في قاعدة البيانات — يرجى تطبيق ترحيل الورديات والجداول";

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

function isMissingColumnOrRelationError(error: any): boolean {
  if (!error) return false;
  const code = String((error as { code?: string })?.code ?? "").toUpperCase();
  if (isProtectedNonFallbackErrorCode(code)) {
    return false;
  }
  const msg = String(error?.message ?? "");
  return (
    code === "PGRST200" ||
    code === "PGRST204" ||
    code === "42703" ||
    code === "42P01" ||
    /could not find.*column|could not find a relationship|column .* does not exist/i.test(msg)
  );
}

function shiftIsoDateByDays(dateStr: string, deltaDays: number): string {
  const base = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return dateStr;
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base.toISOString().slice(0, 10);
}

function enumerateIsoDateRange(startDate: string, endDate: string): string[] {
  const start = new Date(`${startDate.slice(0, 10)}T00:00:00Z`);
  const end = new Date(`${endDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [];
  }
  const dates: string[] = [];
  const cursor = new Date(start.getTime());
  let guard = 0;
  while (cursor <= end && guard < 366) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }
  return dates;
}

// ----------------------------------------------------------------------------
// Entity Mappers
// ----------------------------------------------------------------------------

export function mapShiftSegment(row: any): ShiftSegment {
  return {
    id: row.id,
    shiftId: row.shift_id,
    segmentOrder: Number(row.segment_order ?? 1),
    startTime: (row.start_time || "").substring(0, 5),
    endTime: (row.end_time || "").substring(0, 5),
    segmentType: row.segment_type || "work",
    isOvernight: Boolean(row.is_overnight),
    paid: Boolean(row.paid),
  };
}

export function mapShiftDefinition(row: any, segments: ShiftSegment[] = []): ShiftDefinition {
  return {
    id: row.id,
    companyId: row.company_id ?? undefined,
    code: row.code,
    nameAr: row.name_ar,
    nameEn: row.name_en || row.name_ar,
    color: row.color || "#0284c7",
    type: row.type,
    startTime: (row.start_time || "").substring(0, 5),
    endTime: (row.end_time || "").substring(0, 5),
    flexibleHours: row.flexible_hours != null ? Number(row.flexible_hours) : undefined,
    splitSecondStartTime: row.split_second_start_time ? row.split_second_start_time.substring(0, 5) : undefined,
    splitSecondEndTime: row.split_second_end_time ? row.split_second_end_time.substring(0, 5) : undefined,
    graceMinutesArrival: row.grace_minutes_arrival != null ? Number(row.grace_minutes_arrival) : 0,
    graceMinutesDeparture: row.grace_minutes_departure != null ? Number(row.grace_minutes_departure) : 0,
    allowSinglePunch: Boolean(row.allow_single_punch),
    overtimeEligible: Boolean(row.overtime_eligible),
    version: Number(row.version ?? 1),
    status: row.status || "active",
    effectiveFrom: row.effective_from || undefined,
    effectiveTo: row.effective_to || undefined,
    breakType: row.break_type || "unpaid",
    autoDeductBreaks: Boolean(row.auto_deduct_breaks),
    minRestHoursAfter: row.min_rest_hours_after != null ? Number(row.min_rest_hours_after) : undefined,
    createdBy: row.created_by || undefined,
    segments: segments.length > 0 ? segments : undefined,
  };
}

export function mapRosterPeriod(row: any): RosterPeriod {
  return {
    id: row.id,
    companyId: row.company_id,
    name: row.name,
    startDate: row.period_start || row.start_date || "",
    endDate: row.period_end || row.end_date || "",
    timezone: row.timezone || "",
    status: row.status || "draft",
    version: Number(row.version ?? 1),
    publishedAt: row.published_at || null,
    publishedBy: row.published_by || null,
    lockedAt: row.locked_at || null,
    createdBy: row.created_by || null,
    notes: row.notes || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapScheduleAssignment(row: any): ScheduleAssignment {
  return {
    id: row.id,
    companyId: row.company_id ?? undefined,
    employeeId: row.employee_id,
    rosterPeriodId: row.roster_period_id ?? undefined,
    rosterVersion: row.roster_version != null ? Number(row.roster_version) : undefined,
    date: row.work_date || row.date || "",
    shiftId: row.shift_id,
    shiftVersion: row.shift_version != null ? Number(row.shift_version) : undefined,
    shiftNameAr: row.shift_name_ar || "",
    shiftColor: row.shift_color || "#0284c7",
    workLocationId: row.work_location_id ?? null,
    isRestDay: Boolean(row.is_rest_day),
    status: row.status || "draft",
    source: row.source || "direct",
    createdBy: row.created_by || undefined,
    publishedAt: row.published_at || undefined,
    notes: row.notes || undefined,
  };
}

export function mapRosterException(row: any): RosterException {
  return {
    id: row.id,
    companyId: row.company_id,
    rosterPeriodId: row.roster_period_id,
    assignmentId: row.assignment_id ?? null,
    employeeId: row.employee_id ?? null,
    exceptionType: row.exception_type,
    severity: row.severity,
    message: row.message,
    conflictDetails: row.conflict_details || {},
    resolved: Boolean(row.resolved),
    resolvedBy: row.resolved_by ?? null,
    resolvedAt: row.resolved_at ?? null,
    createdAt: row.created_at,
  };
}

export function mapShiftSwapRequest(row: any): ShiftSwapRequest {
  const reqId = row.requester_employee_id || row.requester_id || "";
  const revBy = row.reviewed_by || row.approved_by || null;
  const revNotes = row.review_notes || row.approval_notes || null;
  return {
    id: row.id,
    companyId: row.company_id,
    requesterId: reqId,
    requesterEmployeeId: reqId,
    requesterAssignmentId: row.requester_assignment_id,
    targetEmployeeId: row.target_employee_id,
    targetAssignmentId: row.target_assignment_id,
    reason: row.reason || null,
    status: row.status,
    reviewedBy: revBy,
    approvedBy: revBy,
    reviewNotes: revNotes,
    approvalNotes: revNotes,
    reviewedAt: row.reviewed_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    requesterName: row.requester
      ? `${row.requester.first_name_ar || ""} ${row.requester.last_name_ar || ""}`.trim()
      : undefined,
    targetEmployeeName: row.target
      ? `${row.target.first_name_ar || ""} ${row.target.last_name_ar || ""}`.trim()
      : undefined,
    requesterDate: row.requester_assignment?.work_date || row.requester_assignment?.date,
    targetDate: row.target_assignment?.work_date || row.target_assignment?.date,
    requesterShiftName: row.requester_assignment?.shift_name_ar,
    targetShiftName: row.target_assignment?.shift_name_ar,
  };
}

export function mapRosterTemplate(row: any): RosterTemplate {
  const tType = row.template_type || row.pattern_type || "weekly";
  const pat = row.pattern || row.template_data || {};
  return {
    id: row.id,
    companyId: row.company_id,
    name: row.name,
    description: row.description || undefined,
    templateType: tType,
    patternType: tType,
    cycleDays: Number(row.cycle_days ?? 7),
    pattern: pat,
    templateData: pat,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapRotationPattern(row: any): RotationPattern {
  const pat = row.pattern || row.pattern_sequence || [];
  return {
    id: row.id,
    companyId: row.company_id,
    name: row.name,
    description: row.description || undefined,
    cycleDays: Number(row.cycle_days ?? 7),
    pattern: pat,
    patternSequence: pat,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapRosterCoverageRequirement(row: any): RosterCoverageRequirement {
  const minCount = Number(row.min_headcount ?? row.min_staff ?? 1);
  return {
    id: row.id,
    companyId: row.company_id,
    rosterPeriodId: row.roster_period_id ?? undefined,
    name: row.name || "معيار التغطية",
    workLocationId: row.work_location_id ?? null,
    departmentId: row.department_id ?? null,
    jobPositionId: row.job_position_id ?? null,
    shiftId: row.shift_id ?? null,
    dayOfWeek: row.day_of_week != null ? Number(row.day_of_week) : null,
    minHeadcount: minCount,
    minStaff: minCount,
    maxStaff: row.max_staff != null ? Number(row.max_staff) : null,
    isMandatory: Boolean(row.is_mandatory),
    createdAt: row.created_at,
  };
}

// ----------------------------------------------------------------------------
// Shift Master Repository Functions
// ----------------------------------------------------------------------------

export async function fetchShiftDefinitions(companyId?: string): Promise<ShiftDefinition[]> {
  let query = db
    .from("shifts")
    .select(`
      *,
      shift_segments (*)
    `)
    .order("code", { ascending: true });

  if (companyId) {
    query = query.eq("company_id", companyId);
  }

  const { data, error } = await query;
  if (error) {
    if (!isMissingColumnOrRelationError(error)) {
      throw mapError(error, "تعذر تحميل تعريفات الورديات");
    }
    const fallbackRes = await db.from("shifts").select("*").order("code", { ascending: true });
    if (fallbackRes.error) {
      throw mapError(fallbackRes.error, "تعذر تحميل تعريفات الورديات");
    }
    const rows = ((fallbackRes.data as any[]) || []).filter(
      (row) => !companyId || !row.company_id || row.company_id === companyId,
    );
    return rows.map((row) => mapShiftDefinition(row, []));
  }

  return ((data as any[]) || []).map((row) => {
    const rawSegments = row.shift_segments || [];
    const segments = rawSegments.map(mapShiftSegment);
    return mapShiftDefinition(row, segments);
  });
}

export async function fetchShiftDefinitionById(id: string): Promise<ShiftDefinition> {
  const { data, error } = await db
    .from("shifts")
    .select(`
      *,
      shift_segments (*)
    `)
    .eq("id", id)
    .single();

  if (error) {
    if (!isMissingColumnOrRelationError(error)) {
      throw mapError(error, "تعذر تحميل بيانات الوردية المطلوبة");
    }
    const fallbackRes = await db.from("shifts").select("*").eq("id", id).single();
    if (fallbackRes.error) {
      throw mapError(fallbackRes.error, "تعذر تحميل بيانات الوردية المطلوبة");
    }
    return mapShiftDefinition(fallbackRes.data, []);
  }
  const rawSegments = data.shift_segments || [];
  const segments = rawSegments.map(mapShiftSegment);
  return mapShiftDefinition(data, segments);
}

export async function generateShiftCode(companyId?: string): Promise<string> {
  const { data, error } = await db.rpc("generate_shift_code", {
    p_company_id: companyId || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر توليد كود الوردية الجديد");
    }
    const { data: rows, error: listError } = await db.from("shifts").select("code");
    if (listError) {
      throw mapError(listError, "تعذر توليد كود الوردية الجديد");
    }
    const maxNum = ((rows as Array<{ code?: string }>) || []).reduce((max, row) => {
      const match = String(row.code ?? "").match(/^SH-(\d+)$/i);
      const parsed = match ? Number.parseInt(match[1], 10) : 0;
      return parsed > max ? parsed : max;
    }, 0);
    return `SH-${String(maxNum + 1).padStart(3, "0")}`;
  }
  return data as string;
}

function buildLegacyShiftInsertPayload(
  payload: Partial<ShiftDefinition>,
  code: string,
): Record<string, any> {
  const nameAr = String(payload.nameAr ?? "").trim();
  const type = String(payload.type ?? "").trim().toLowerCase();
  if (!nameAr) {
    throw new AppMutationError("اسم الوردية باللغة العربية إلزامي", "validation");
  }
  if (!["fixed", "overnight", "flexible", "split"].includes(type)) {
    throw new AppMutationError(
      "نوع الوردية إلزامي ويجب أن يكون أحد الخيارات: fixed, overnight, flexible, split",
      "validation",
    );
  }
  const startTime = payload.startTime || (type === "flexible" ? "09:00" : "");
  const endTime = payload.endTime || (type === "flexible" ? "17:00" : "");
  if ((type === "fixed" || type === "overnight") && (!startTime || !endTime)) {
    throw new AppMutationError("وقت البدء ووقت الانتهاء إلزاميان للوردية الثابتة أو الليلية", "validation");
  }
  if (type === "flexible" && (!payload.flexibleHours || Number(payload.flexibleHours) <= 0)) {
    throw new AppMutationError("عدد الساعات المرنة المطلوبة إلزامي للوردية المرنة", "validation");
  }
  if (
    type === "split" &&
    (!startTime || !endTime || !payload.splitSecondStartTime || !payload.splitSecondEndTime)
  ) {
    throw new AppMutationError("مواعيد الفترتين الأولى والثانية إلزامية لوردية الدوام المجزأ", "validation");
  }

  return {
    code,
    name_ar: nameAr,
    name_en: String(payload.nameEn ?? "").trim() || nameAr,
    color: payload.color || "#0284c7",
    type,
    start_time: startTime,
    end_time: endTime,
    flexible_hours: payload.flexibleHours ?? null,
    split_second_start_time: payload.splitSecondStartTime ?? null,
    split_second_end_time: payload.splitSecondEndTime ?? null,
    grace_minutes_arrival: payload.graceMinutesArrival ?? 0,
    grace_minutes_departure: payload.graceMinutesDeparture ?? 0,
    allow_single_punch: Boolean(payload.allowSinglePunch),
    overtime_eligible: Boolean(payload.overtimeEligible),
  };
}

export async function createShiftDefinition(
  payload: Partial<ShiftDefinition>,
): Promise<ShiftDefinition> {
  const rpcPayload: Record<string, any> = {
    company_id: payload.companyId || null,
    code: payload.code || null,
    name_ar: payload.nameAr,
    name_en: payload.nameEn || payload.nameAr,
    color: payload.color || "#0284c7",
    type: payload.type,
    start_time: payload.startTime,
    end_time: payload.endTime,
    flexible_hours: payload.flexibleHours ?? null,
    split_second_start_time: payload.splitSecondStartTime ?? null,
    split_second_end_time: payload.splitSecondEndTime ?? null,
    grace_minutes_arrival: payload.graceMinutesArrival ?? 0,
    grace_minutes_departure: payload.graceMinutesDeparture ?? 0,
    allow_single_punch: Boolean(payload.allowSinglePunch),
    overtime_eligible: Boolean(payload.overtimeEligible),
    effective_from: payload.effectiveFrom || null,
    effective_to: payload.effectiveTo || null,
    break_type: payload.breakType || null,
    auto_deduct_breaks: payload.autoDeductBreaks != null ? Boolean(payload.autoDeductBreaks) : null,
    min_rest_hours_after: payload.minRestHoursAfter ?? null,
    segments: (payload.segments || []).map((seg, idx) => ({
      segment_order: seg.segmentOrder ?? idx + 1,
      start_time: seg.startTime,
      end_time: seg.endTime,
      segment_type: seg.segmentType || "work",
      is_overnight: Boolean(seg.isOvernight),
      paid: Boolean(seg.paid),
    })),
  };

  const { data, error } = await db.rpc("create_shift_definition", {
    p_payload: rpcPayload,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر إنشاء تعريف الوردية");
    }

    const resolvedCode =
      String(payload.code ?? "").trim() || (await generateShiftCode(payload.companyId));
    const legacyRow = buildLegacyShiftInsertPayload(payload, resolvedCode);
    const extendedRow: Record<string, any> = {
      ...legacyRow,
      company_id: payload.companyId || null,
      is_overnight:
        legacyRow.type === "overnight" ||
        (Boolean(legacyRow.start_time) &&
          Boolean(legacyRow.end_time) &&
          legacyRow.end_time <= legacyRow.start_time),
      break_type: payload.breakType || "none",
      auto_deduct_breaks: Boolean(payload.autoDeductBreaks),
      min_rest_hours_after: payload.minRestHoursAfter ?? null,
      effective_from: payload.effectiveFrom || new Date().toISOString().slice(0, 10),
      effective_to: payload.effectiveTo || null,
      version: 1,
      status: "active",
    };

    let insertRes = await db.from("shifts").insert(extendedRow).select("*").single();
    if (insertRes.error && isMissingColumnOrRelationError(insertRes.error)) {
      insertRes = await db.from("shifts").insert(legacyRow).select("*").single();
    }
    if (insertRes.error) {
      throw mapError(insertRes.error, "تعذر إنشاء تعريف الوردية");
    }
    return mapShiftDefinition(insertRes.data, []);
  }
  const shiftId = typeof data === "object" && data !== null ? data.id : String(data);
  return fetchShiftDefinitionById(shiftId);
}

export async function updateShiftDefinition(
  shiftId: string,
  payload: Partial<ShiftDefinition>,
): Promise<ShiftDefinition> {
  const rpcPayload: Record<string, any> = {
    name_ar: payload.nameAr,
    name_en: payload.nameEn,
    color: payload.color,
    type: payload.type,
    start_time: payload.startTime,
    end_time: payload.endTime,
    flexible_hours: payload.flexibleHours ?? null,
    split_second_start_time: payload.splitSecondStartTime ?? null,
    split_second_end_time: payload.splitSecondEndTime ?? null,
    grace_minutes_arrival: payload.graceMinutesArrival,
    grace_minutes_departure: payload.graceMinutesDeparture,
    allow_single_punch: payload.allowSinglePunch,
    overtime_eligible: payload.overtimeEligible,
    effective_from: payload.effectiveFrom ?? null,
    effective_to: payload.effectiveTo ?? null,
    break_type: payload.breakType,
    auto_deduct_breaks: payload.autoDeductBreaks,
    min_rest_hours_after: payload.minRestHoursAfter,
    segments: payload.segments
      ? payload.segments.map((seg, idx) => ({
          segment_order: seg.segmentOrder ?? idx + 1,
          start_time: seg.startTime,
          end_time: seg.endTime,
          segment_type: seg.segmentType || "work",
          is_overnight: Boolean(seg.isOvernight),
          paid: Boolean(seg.paid),
        }))
      : undefined,
  };

  const { data, error } = await db.rpc("update_shift_definition", {
    p_shift_id: shiftId,
    p_payload: rpcPayload,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر تحديث تعريف الوردية");
    }
    const legacyPatch: Record<string, any> = {};
    if (payload.nameAr !== undefined) legacyPatch.name_ar = payload.nameAr;
    if (payload.nameEn !== undefined) legacyPatch.name_en = payload.nameEn;
    if (payload.color !== undefined) legacyPatch.color = payload.color;
    if (payload.type !== undefined) legacyPatch.type = payload.type;
    if (payload.startTime !== undefined) legacyPatch.start_time = payload.startTime;
    if (payload.endTime !== undefined) legacyPatch.end_time = payload.endTime;
    if (payload.flexibleHours !== undefined) legacyPatch.flexible_hours = payload.flexibleHours ?? null;
    if (payload.splitSecondStartTime !== undefined) {
      legacyPatch.split_second_start_time = payload.splitSecondStartTime ?? null;
    }
    if (payload.splitSecondEndTime !== undefined) {
      legacyPatch.split_second_end_time = payload.splitSecondEndTime ?? null;
    }
    if (payload.graceMinutesArrival !== undefined) {
      legacyPatch.grace_minutes_arrival = payload.graceMinutesArrival;
    }
    if (payload.graceMinutesDeparture !== undefined) {
      legacyPatch.grace_minutes_departure = payload.graceMinutesDeparture;
    }
    if (payload.allowSinglePunch !== undefined) {
      legacyPatch.allow_single_punch = payload.allowSinglePunch;
    }
    if (payload.overtimeEligible !== undefined) {
      legacyPatch.overtime_eligible = payload.overtimeEligible;
    }

    const extendedPatch: Record<string, any> = { ...legacyPatch };
    if (payload.effectiveFrom !== undefined) extendedPatch.effective_from = payload.effectiveFrom ?? null;
    if (payload.effectiveTo !== undefined) extendedPatch.effective_to = payload.effectiveTo ?? null;
    if (payload.breakType !== undefined) extendedPatch.break_type = payload.breakType;
    if (payload.autoDeductBreaks !== undefined) {
      extendedPatch.auto_deduct_breaks = payload.autoDeductBreaks;
    }
    if (payload.minRestHoursAfter !== undefined) {
      extendedPatch.min_rest_hours_after = payload.minRestHoursAfter;
    }

    let updateRes = await db.from("shifts").update(extendedPatch).eq("id", shiftId).select("*").single();
    if (updateRes.error && isMissingColumnOrRelationError(updateRes.error)) {
      updateRes = await db.from("shifts").update(legacyPatch).eq("id", shiftId).select("*").single();
    }
    if (updateRes.error) {
      throw mapError(updateRes.error, "تعذر تحديث تعريف الوردية");
    }
    return mapShiftDefinition(updateRes.data, []);
  }
  const updatedId = typeof data === "object" && data !== null ? data.id : String(data);
  return fetchShiftDefinitionById(updatedId);
}

export async function archiveShiftDefinition(shiftId: string): Promise<boolean> {
  const { data, error } = await db.rpc("archive_shift_definition", {
    p_shift_id: shiftId,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر أرشفة تعريف الوردية");
    }
    const today = new Date().toISOString().slice(0, 10);
    const archiveRes = await db
      .from("shifts")
      .update({ status: "archived", effective_to: today })
      .eq("id", shiftId);
    if (archiveRes.error) {
      if (!isMissingColumnOrRelationError(archiveRes.error)) {
        throw mapError(archiveRes.error, "تعذر أرشفة تعريف الوردية");
      }
      const deleteRes = await db.from("shifts").delete().eq("id", shiftId);
      if (deleteRes.error) {
        throw mapError(deleteRes.error, "تعذر أرشفة تعريف الوردية");
      }
    }
    return true;
  }
  const res = data as any;
  return Boolean(res?.ok && res?.status === "archived");
}

// ----------------------------------------------------------------------------
// Roster Periods Repository Functions
// ----------------------------------------------------------------------------

export async function fetchRosterPeriods(
  companyId?: string,
  status?: string,
): Promise<RosterPeriod[]> {
  let query = db
    .from("roster_periods")
    .select("*")
    .order("period_start", { ascending: false });

  if (companyId) {
    query = query.eq("company_id", companyId);
  }
  if (status) {
    query = query.eq("status", status);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر تحميل فترات الجدولة");
  }
  return ((data as any[]) || []).map(mapRosterPeriod);
}

export async function fetchRosterPeriodById(id: string): Promise<RosterPeriod> {
  const { data, error } = await db
    .from("roster_periods")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    if (isMissingRpcOrTableError(error)) {
      throw new AppMutationError(ROSTER_PERIODS_MISSING_TABLE_MSG, "backend", {
        details: error,
      });
    }
    throw mapError(error, "تعذر تحميل بيانات فترة الجدولة");
  }
  return mapRosterPeriod(data);
}

export async function createRosterPeriod(
  period: Partial<RosterPeriod>,
): Promise<RosterPeriod> {
  const payload = {
    company_id: period.companyId,
    name: period.name,
    startDate: period.startDate,
    endDate: period.endDate,
    timezone: period.timezone,
    notes: period.notes || null,
  };

  const { data, error } = await db.rpc("create_roster_period", {
    p_payload: payload,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر إنشاء فترة جدولة جديدة");
    }

    const name = String(period.name ?? "").trim();
    const startDate = String(period.startDate ?? "").trim();
    const endDate = String(period.endDate ?? "").trim();
    if (!name || !startDate || !endDate || startDate > endDate) {
      throw new AppMutationError("بيانات فترة الجدولة غير مكتملة أو نطاق التواريخ غير صالح.", "validation");
    }

    const insertRes = await db
      .from("roster_periods")
      .insert({
        company_id: period.companyId || null,
        name,
        period_start: startDate,
        period_end: endDate,
        timezone: period.timezone || null,
        notes: period.notes || null,
        status: "draft",
        version: 1,
      })
      .select("*")
      .single();

    if (insertRes.error) {
      if (isMissingRpcOrTableError(insertRes.error)) {
        throw new AppMutationError(ROSTER_PERIODS_MISSING_TABLE_MSG, "backend", {
          details: insertRes.error,
        });
      }
      throw mapError(insertRes.error, "تعذر إنشاء فترة جدولة جديدة");
    }
    return mapRosterPeriod(insertRes.data);
  }
  const createdId = typeof data === "object" && data !== null ? data.id : String(data);
  return fetchRosterPeriodById(createdId);
}

export async function updateRosterPeriod(
  id: string,
  updates: Partial<RosterPeriod>,
): Promise<RosterPeriod> {
  const { error } = await db.rpc("update_roster_period", {
    p_roster_id: id,
    p_payload: updates,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر تحديث فترة الجدولة");
    }
    if (!id || !id.trim()) {
      throw new AppMutationError("معرّف فترة الجدولة مطلوب للتحديث.", "validation");
    }

    const patch: Record<string, any> = {};
    if (updates.name !== undefined) patch.name = updates.name;
    if (updates.startDate !== undefined) patch.period_start = updates.startDate;
    if (updates.endDate !== undefined) patch.period_end = updates.endDate;
    if (updates.timezone !== undefined) patch.timezone = updates.timezone;
    if (updates.notes !== undefined) patch.notes = updates.notes;
    if (updates.status !== undefined) patch.status = updates.status;

    const updateRes = await db
      .from("roster_periods")
      .update(patch)
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (updateRes.error) {
      if (isMissingRpcOrTableError(updateRes.error)) {
        throw new AppMutationError(ROSTER_PERIODS_MISSING_TABLE_MSG, "backend", {
          details: updateRes.error,
        });
      }
      throw mapError(updateRes.error, "تعذر تحديث فترة الجدولة");
    }
    if (!updateRes.data) {
      throw new AppMutationError(
        "تعذر تحديث فترة الجدولة: الفترة غير موجودة أو غير مصرح لك بتعديلها",
        "authorization",
      );
    }
    return mapRosterPeriod(updateRes.data);
  }
  return fetchRosterPeriodById(id);
}

// ----------------------------------------------------------------------------
// Schedule Assignments Repository Functions
// ----------------------------------------------------------------------------

export async function fetchScheduleAssignments(
  rosterPeriodId?: string,
  filters?: {
    employeeId?: string;
    startDate?: string;
    endDate?: string;
    companyId?: string;
    status?: "draft" | "published";
  },
): Promise<ScheduleAssignment[]> {
  let query = db.from("schedule_assignments").select("*");

  if (rosterPeriodId) {
    query = query.eq("roster_period_id", rosterPeriodId);
  }
  if (filters?.companyId) {
    query = query.eq("company_id", filters.companyId);
  }
  if (filters?.employeeId) {
    query = query.eq("employee_id", filters.employeeId);
  }
  if (filters?.startDate) {
    query = query.gte("work_date", filters.startDate);
  }
  if (filters?.endDate) {
    query = query.lte("work_date", filters.endDate);
  }
  if (filters?.status) {
    query = query.eq("status", filters.status);
  }

  query = query.order("work_date", { ascending: true });

  const { data, error } = await query;
  if (error) {
    if (isMissingColumnOrRelationError(error)) {
      let legacyQuery = db.from("schedule_assignments").select("*");
      if (filters?.employeeId) {
        legacyQuery = legacyQuery.eq("employee_id", filters.employeeId);
      }
      if (filters?.startDate) {
        legacyQuery = legacyQuery.gte("work_date", filters.startDate);
      }
      if (filters?.endDate) {
        legacyQuery = legacyQuery.lte("work_date", filters.endDate);
      }
      if (filters?.status) {
        legacyQuery = legacyQuery.eq("status", filters.status);
      }
      legacyQuery = legacyQuery.order("work_date", { ascending: true });
      const legacyRes = await legacyQuery;
      if (legacyRes.error) {
        if (isMissingRpcOrTableError(legacyRes.error)) {
          return [];
        }
        throw mapError(legacyRes.error, "تعذر تحميل إسنادات الورديات");
      }
      return ((legacyRes.data as any[]) || []).map(mapScheduleAssignment);
    }
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر تحميل إسنادات الورديات");
  }
  return ((data as any[]) || []).map(mapScheduleAssignment);
}

export async function upsertScheduleAssignment(
  assignment: Partial<ScheduleAssignment>,
): Promise<ScheduleAssignment> {
  const payload = {
    company_id: assignment.companyId,
    roster_period_id: assignment.rosterPeriodId,
    employee_id: assignment.employeeId,
    work_date: assignment.date,
    shift_id: assignment.shiftId,
    is_rest_day: Boolean(assignment.isRestDay),
    work_location_id: assignment.workLocationId ?? null,
    source: assignment.source || "manual",
    notes: assignment.notes ?? null,
  };

  const { data, error } = await db.rpc("set_roster_assignment", {
    p_payload: payload,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر حفظ إسناد الوردية");
    }
    if (!assignment.employeeId || !assignment.date) {
      throw new AppMutationError("معرّف الموظف وتاريخ العمل مطلوبان لحفظ إسناد الوردية.", "validation");
    }

    const legacyRow: Record<string, any> = {
      employee_id: assignment.employeeId,
      work_date: assignment.date,
      shift_id: assignment.isRestDay ? null : assignment.shiftId || null,
      is_rest_day: Boolean(assignment.isRestDay),
      status: assignment.status || "draft",
    };
    const extendedRow: Record<string, any> = {
      ...legacyRow,
      company_id: assignment.companyId || null,
      roster_period_id: assignment.rosterPeriodId || null,
      work_location_id: assignment.workLocationId ?? null,
      source: assignment.source || "direct",
      notes: assignment.notes ?? null,
      ...(assignment.shiftNameAr ? { shift_name_ar: assignment.shiftNameAr } : {}),
      ...(assignment.shiftColor ? { shift_color: assignment.shiftColor } : {}),
    };

    let existingQuery = db
      .from("schedule_assignments")
      .select("id")
      .eq("employee_id", assignment.employeeId)
      .eq("work_date", assignment.date);
    if (assignment.rosterPeriodId) {
      existingQuery = existingQuery.eq("roster_period_id", assignment.rosterPeriodId);
    }
    let existingRes = await existingQuery.maybeSingle();
    if (existingRes.error && isMissingColumnOrRelationError(existingRes.error)) {
      existingRes = await db
        .from("schedule_assignments")
        .select("id")
        .eq("employee_id", assignment.employeeId)
        .eq("work_date", assignment.date)
        .maybeSingle();
    }
    if (existingRes.error) {
      if (isMissingRpcOrTableError(existingRes.error)) {
        throw new AppMutationError(SCHEDULE_ASSIGNMENTS_MISSING_TABLE_MSG, "backend", {
          details: existingRes.error,
        });
      }
      throw mapError(existingRes.error, "تعذر حفظ إسناد الوردية");
    }

    let writeRes = existingRes.data?.id
      ? await db
          .from("schedule_assignments")
          .update(extendedRow)
          .eq("id", existingRes.data.id)
          .select("*")
          .single()
      : await db.from("schedule_assignments").insert(extendedRow).select("*").single();

    if (writeRes.error && isMissingColumnOrRelationError(writeRes.error)) {
      writeRes = existingRes.data?.id
        ? await db
            .from("schedule_assignments")
            .update(legacyRow)
            .eq("id", existingRes.data.id)
            .select("*")
            .single()
        : await db.from("schedule_assignments").insert(legacyRow).select("*").single();
    }

    if (writeRes.error) {
      if (isMissingRpcOrTableError(writeRes.error)) {
        throw new AppMutationError(SCHEDULE_ASSIGNMENTS_MISSING_TABLE_MSG, "backend", {
          details: writeRes.error,
        });
      }
      throw mapError(writeRes.error, "تعذر حفظ إسناد الوردية");
    }
    return mapScheduleAssignment(writeRes.data);
  }
  const asgId = typeof data === "object" && data !== null ? data.id : String(data);
  const { data: asgRow, error: fetchErr } = await db
    .from("schedule_assignments")
    .select("*")
    .eq("id", asgId)
    .single();
  if (fetchErr || !asgRow) {
    return mapScheduleAssignment({ ...payload, id: asgId, status: "draft" });
  }
  return mapScheduleAssignment(asgRow);
}

export async function batchUpsertScheduleAssignments(
  assignments: Partial<ScheduleAssignment>[],
): Promise<void> {
  for (const a of assignments) {
    await upsertScheduleAssignment(a);
  }
}

export async function deleteScheduleAssignment(id: string): Promise<void> {
  const { error } = await db.rpc("delete_roster_assignment", {
    p_assignment_id: id,
  });
  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر حذف إسناد الوردية");
    }
    if (!id || !id.trim()) {
      throw new AppMutationError("معرّف إسناد الوردية مطلوب للحذف.", "validation");
    }
    const { error: delErr } = await db.from("schedule_assignments").delete().eq("id", id);
    if (delErr) {
      if (isMissingRpcOrTableError(delErr)) {
        throw new AppMutationError(SCHEDULE_ASSIGNMENTS_MISSING_TABLE_MSG, "backend", {
          details: delErr,
        });
      }
      throw mapError(delErr, "تعذر حذف إسناد الوردية");
    }
  }
}

export async function createRosterAmendment(
  rosterPeriodId: string,
  reason?: string,
): Promise<{ ok: boolean; newRosterPeriodId: string; newVersion: number; message: string }> {
  const { data, error } = await db.rpc("create_roster_amendment", {
    p_roster_period_id: rosterPeriodId,
    p_reason: reason || "ملحق تعديل رسمي لجدول العمل",
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر إنشاء ملحق تعديل لجدول العمل");
    }
    if (!rosterPeriodId || !rosterPeriodId.trim()) {
      throw new AppMutationError("معرّف فترة الجدولة مطلوب لإنشاء ملحق تعديل.", "validation");
    }

    const { data: srcPeriod, error: srcErr } = await db
      .from("roster_periods")
      .select("*")
      .eq("id", rosterPeriodId)
      .maybeSingle();

    if (srcErr) {
      if (isMissingRpcOrTableError(srcErr)) {
        throw new AppMutationError(ROSTER_PERIODS_MISSING_TABLE_MSG, "backend", {
          details: srcErr,
        });
      }
      throw mapError(srcErr, "تعذر إنشاء ملحق تعديل لجدول العمل");
    }
    if (!srcPeriod) {
      throw new AppMutationError(
        "فترة الجدولة المطلوبة غير موجودة أو غير مصرح بالوصول إليها",
        "authorization",
      );
    }

    const nextVersion = Number(srcPeriod.version ?? 1) + 1;
    const { data: newPeriod, error: insErr } = await db
      .from("roster_periods")
      .insert({
        company_id: srcPeriod.company_id,
        name: `${srcPeriod.name || "جدول العمل"} (ملحق v${nextVersion})`,
        period_start: srcPeriod.period_start,
        period_end: srcPeriod.period_end,
        timezone: srcPeriod.timezone || null,
        notes: reason || "ملحق تعديل رسمي لجدول العمل",
        status: "draft",
        version: nextVersion,
      })
      .select("id, version")
      .single();

    if (insErr) {
      if (isMissingRpcOrTableError(insErr)) {
        throw new AppMutationError(ROSTER_PERIODS_MISSING_TABLE_MSG, "backend", {
          details: insErr,
        });
      }
      throw mapError(insErr, "تعذر إنشاء ملحق تعديل لجدول العمل");
    }

    const { data: srcAssignments, error: asgErr } = await db
      .from("schedule_assignments")
      .select("*")
      .eq("roster_period_id", rosterPeriodId);

    if (asgErr && !isMissingRpcOrTableError(asgErr) && !isMissingColumnOrRelationError(asgErr)) {
      throw mapError(asgErr, "تعذر نسخ إسنادات ملحق التعديل");
    }

    const rowsToCopy = ((srcAssignments as any[]) || []).map((row) => ({
      company_id: row.company_id ?? srcPeriod.company_id,
      roster_period_id: newPeriod.id,
      roster_version: nextVersion,
      employee_id: row.employee_id,
      work_date: row.work_date,
      shift_id: row.shift_id ?? null,
      shift_name_ar: row.shift_name_ar ?? null,
      shift_color: row.shift_color ?? "#0284c7",
      work_location_id: row.work_location_id ?? null,
      is_rest_day: Boolean(row.is_rest_day),
      status: "draft",
      source: "copy",
      notes: row.notes ?? null,
    }));

    if (rowsToCopy.length > 0) {
      const copyRes = await db.from("schedule_assignments").insert(rowsToCopy);
      if (copyRes.error && !isMissingColumnOrRelationError(copyRes.error)) {
        throw mapError(copyRes.error, "تعذر نسخ إسنادات ملحق التعديل");
      }
    }

    return {
      ok: true,
      newRosterPeriodId: String(newPeriod.id),
      newVersion: Number(newPeriod.version ?? nextVersion),
      message: "تم إنشاء مسودة ملحق التعديل بنجاح",
    };
  }
  const res = data as any;
  return {
    ok: Boolean(res?.ok),
    newRosterPeriodId: String(res?.new_roster_period_id || ""),
    newVersion: Number(res?.new_version),
    message: String(res?.message || "تم إنشاء مسودة ملحق التعديل بنجاح"),
  };
}

// ----------------------------------------------------------------------------
// Conflict Detection & Atomic Publishing
// ----------------------------------------------------------------------------

export interface ConflictDetectionResult {
  ok: boolean;
  conflictCount: number;
  errorsCount: number;
  warningsCount: number;
  exceptions: RosterException[];
}

export async function detectRosterConflicts(
  rosterPeriodId: string,
): Promise<ConflictDetectionResult> {
  const { data, error } = await db.rpc("detect_roster_conflicts", {
    p_roster_id: rosterPeriodId,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر فحص تعارضات الجدول");
    }
    if (!rosterPeriodId || !rosterPeriodId.trim()) {
      throw new AppMutationError("معرّف فترة الجدولة مطلوب لفحص التعارضات.", "validation");
    }

    const { data: excRows, error: excErr } = await db
      .from("roster_exceptions")
      .select("*")
      .eq("roster_period_id", rosterPeriodId)
      .eq("resolved", false)
      .order("created_at", { ascending: false });

    if (excErr) {
      if (isMissingRpcOrTableError(excErr)) {
        return {
          ok: true,
          conflictCount: 0,
          errorsCount: 0,
          warningsCount: 0,
          exceptions: [],
        };
      }
      throw mapError(excErr, "تعذر فحص تعارضات الجدول");
    }

    const mapped = ((excRows as any[]) || []).map(mapRosterException);
    const errorsCount = mapped.filter((e) => e.severity === "error" || e.severity === "fatal").length;
    const warningsCount = mapped.length - errorsCount;
    return {
      ok: true,
      conflictCount: mapped.length,
      errorsCount,
      warningsCount,
      exceptions: mapped,
    };
  }
  const res = data as any;
  const rawExceptions = res?.exceptions || [];
  return {
    ok: Boolean(res?.ok),
    conflictCount: Number(res?.conflict_count ?? 0),
    errorsCount: Number(res?.errors_count ?? 0),
    warningsCount: Number(res?.warnings_count ?? 0),
    exceptions: rawExceptions.map(mapRosterException),
  };
}

export interface PublishRosterResult {
  ok: boolean;
  publishedAssignments: number;
  rosterVersion: number;
  message: string;
}

export async function publishRosterPeriod(
  rosterPeriodId: string,
): Promise<PublishRosterResult> {
  const { data, error } = await db.rpc("publish_roster", {
    p_roster_id: rosterPeriodId,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر نشر جدول الورديات");
    }
    if (!rosterPeriodId || !rosterPeriodId.trim()) {
      throw new AppMutationError("معرّف فترة الجدولة مطلوب لنشر الجدول.", "validation");
    }

    const now = new Date().toISOString();
    let periodRes = await db
      .from("roster_periods")
      .update({ status: "published", published_at: now })
      .eq("id", rosterPeriodId)
      .select("id, version")
      .maybeSingle();

    if (periodRes.error && isMissingColumnOrRelationError(periodRes.error)) {
      periodRes = await db
        .from("roster_periods")
        .update({ status: "published" })
        .eq("id", rosterPeriodId)
        .select("id, version")
        .maybeSingle();
    }

    if (periodRes.error) {
      if (isMissingRpcOrTableError(periodRes.error)) {
        throw new AppMutationError(ROSTER_PERIODS_MISSING_TABLE_MSG, "backend", {
          details: periodRes.error,
        });
      }
      throw mapError(periodRes.error, "تعذر نشر جدول الورديات");
    }
    if (!periodRes.data) {
      throw new AppMutationError(
        "تعذر نشر جدول الورديات: الفترة غير موجودة أو غير مصرح لك بنشرها",
        "authorization",
      );
    }

    let publishedAssignments = 0;
    let asgRes = await db
      .from("schedule_assignments")
      .update({ status: "published", published_at: now })
      .eq("roster_period_id", rosterPeriodId)
      .select("id");

    if (asgRes.error && isMissingColumnOrRelationError(asgRes.error)) {
      asgRes = await db
        .from("schedule_assignments")
        .update({ status: "published" })
        .eq("roster_period_id", rosterPeriodId)
        .select("id");
    }

    if (asgRes.error) {
      if (!isMissingRpcOrTableError(asgRes.error) && !isMissingColumnOrRelationError(asgRes.error)) {
        throw mapError(asgRes.error, "تعذر نشر إسنادات جدول الورديات");
      }
    } else {
      publishedAssignments = ((asgRes.data as any[]) || []).length;
    }

    return {
      ok: true,
      publishedAssignments,
      rosterVersion: Number(periodRes.data.version ?? 1),
      message: "تم نشر جدول الورديات بنجاح",
    };
  }
  const res = data as any;
  return {
    ok: Boolean(res?.ok),
    publishedAssignments: Number(res?.published_assignments ?? 0),
    rosterVersion: Number(res?.roster_version),
    message: String(res?.message || ""),
  };
}

export async function copyRosterPeriod(
  sourcePeriodId: string,
  newStartDate: string,
  newEndDate: string,
  newName?: string,
): Promise<{ ok: boolean; newRosterPeriodId: string; copiedAssignmentsCount: number }> {
  const { data, error } = await db.rpc("copy_roster_period", {
    p_source_period_id: sourcePeriodId,
    p_target_start: newStartDate,
    p_target_end: newEndDate,
    p_name: newName || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر نسخ فترة الجدولة");
    }
    if (!sourcePeriodId || !newStartDate || !newEndDate || newStartDate > newEndDate) {
      throw new AppMutationError("بيانات نسخ فترة الجدولة أو نطاق التواريخ غير صالحة.", "validation");
    }

    const { data: srcPeriod, error: srcErr } = await db
      .from("roster_periods")
      .select("*")
      .eq("id", sourcePeriodId)
      .maybeSingle();

    if (srcErr) {
      if (isMissingRpcOrTableError(srcErr)) {
        throw new AppMutationError(ROSTER_PERIODS_MISSING_TABLE_MSG, "backend", {
          details: srcErr,
        });
      }
      throw mapError(srcErr, "تعذر نسخ فترة الجدولة");
    }
    if (!srcPeriod) {
      throw new AppMutationError(
        "فترة الجدولة المصدر غير موجودة أو غير مصرح بالوصول إليها",
        "authorization",
      );
    }

    const { data: newPeriod, error: insErr } = await db
      .from("roster_periods")
      .insert({
        company_id: srcPeriod.company_id,
        name: newName || `${srcPeriod.name || "جدول العمل"} (نسخة)`,
        period_start: newStartDate,
        period_end: newEndDate,
        timezone: srcPeriod.timezone || null,
        notes: srcPeriod.notes || null,
        status: "draft",
        version: 1,
      })
      .select("id")
      .single();

    if (insErr) {
      if (isMissingRpcOrTableError(insErr)) {
        throw new AppMutationError(ROSTER_PERIODS_MISSING_TABLE_MSG, "backend", {
          details: insErr,
        });
      }
      throw mapError(insErr, "تعذر نسخ فترة الجدولة");
    }

    const { data: srcAssignments, error: asgErr } = await db
      .from("schedule_assignments")
      .select("*")
      .eq("roster_period_id", sourcePeriodId);

    if (asgErr && !isMissingRpcOrTableError(asgErr) && !isMissingColumnOrRelationError(asgErr)) {
      throw mapError(asgErr, "تعذر قراءة إسنادات الفترة المصدر للنسخ");
    }

    const srcStartMs = Date.parse(`${String(srcPeriod.period_start || newStartDate).slice(0, 10)}T00:00:00Z`);
    const targetStartMs = Date.parse(`${newStartDate.slice(0, 10)}T00:00:00Z`);
    const deltaDays =
      !Number.isNaN(srcStartMs) && !Number.isNaN(targetStartMs)
        ? Math.round((targetStartMs - srcStartMs) / 86400000)
        : 0;

    const copiedRows = ((srcAssignments as any[]) || [])
      .map((row) => {
        const shiftedDate = shiftIsoDateByDays(String(row.work_date || ""), deltaDays);
        if (!shiftedDate || shiftedDate < newStartDate || shiftedDate > newEndDate) {
          return null;
        }
        return {
          company_id: row.company_id ?? srcPeriod.company_id,
          roster_period_id: newPeriod.id,
          roster_version: 1,
          employee_id: row.employee_id,
          work_date: shiftedDate,
          shift_id: row.shift_id ?? null,
          shift_name_ar: row.shift_name_ar ?? null,
          shift_color: row.shift_color ?? "#0284c7",
          work_location_id: row.work_location_id ?? null,
          is_rest_day: Boolean(row.is_rest_day),
          status: "draft",
          source: "copy",
          notes: row.notes ?? null,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    let copiedAssignmentsCount = 0;
    if (copiedRows.length > 0) {
      const insertAsgRes = await db.from("schedule_assignments").insert(copiedRows);
      if (insertAsgRes.error) {
        if (!isMissingColumnOrRelationError(insertAsgRes.error)) {
          throw mapError(insertAsgRes.error, "تعذر نسخ إسنادات فترة الجدولة");
        }
      } else {
        copiedAssignmentsCount = copiedRows.length;
      }
    }

    return {
      ok: true,
      newRosterPeriodId: String(newPeriod.id),
      copiedAssignmentsCount,
    };
  }
  const res = data as any;
  return {
    ok: Boolean(res?.ok),
    newRosterPeriodId: res?.new_roster_period_id,
    copiedAssignmentsCount: Number(res?.copied_assignments_count ?? 0),
  };
}

// ----------------------------------------------------------------------------
// Roster Exceptions
// ----------------------------------------------------------------------------

export async function fetchRosterExceptions(
  rosterPeriodId?: string,
  unresolvedOnly: boolean = false,
): Promise<RosterException[]> {
  let query = db.from("roster_exceptions").select("*");

  if (rosterPeriodId) {
    query = query.eq("roster_period_id", rosterPeriodId);
  }
  if (unresolvedOnly) {
    query = query.eq("resolved", false);
  }

  query = query.order("created_at", { ascending: false });

  const { data, error } = await query;
  if (error) {
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر تحميل تعارضات الجدول");
  }
  return ((data as any[]) || []).map(mapRosterException);
}

export async function resolveRosterException(
  exceptionId: string,
  resolutionNote?: string,
): Promise<void> {
  const { error } = await db.rpc("resolve_roster_exception", {
    p_exception_id: exceptionId,
    p_resolution_note: resolutionNote || "تمت معالجة التعارض واعتماده",
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر تحديث حالة التعارض");
    }
    if (!exceptionId || !exceptionId.trim()) {
      throw new AppMutationError("معرّف تعارض الجدول مطلوب لمعالجته.", "validation");
    }

    const now = new Date().toISOString();
    let updateRes = await db
      .from("roster_exceptions")
      .update({ resolved: true, resolved_at: now })
      .eq("id", exceptionId)
      .select("id")
      .maybeSingle();

    if (updateRes.error && isMissingColumnOrRelationError(updateRes.error)) {
      updateRes = await db
        .from("roster_exceptions")
        .update({ resolved: true })
        .eq("id", exceptionId)
        .select("id")
        .maybeSingle();
    }

    if (updateRes.error) {
      if (isMissingRpcOrTableError(updateRes.error)) {
        throw new AppMutationError(ROSTER_EXCEPTIONS_MISSING_TABLE_MSG, "backend", {
          details: updateRes.error,
        });
      }
      throw mapError(updateRes.error, "تعذر تحديث حالة التعارض");
    }
    if (!updateRes.data) {
      throw new AppMutationError(
        "تعذر تحديث حالة التعارض: السجل غير موجود أو غير مصرح لك بتعديله",
        "authorization",
      );
    }
  }
}

// ----------------------------------------------------------------------------
// Shift Swap Requests
// ----------------------------------------------------------------------------

export async function fetchShiftSwapRequests(
  companyId?: string,
  filters?: { status?: string; employeeId?: string },
): Promise<ShiftSwapRequest[]> {
  let query = db.from("shift_swap_requests").select(`
    *,
    requester:requester_employee_id (first_name_ar, last_name_ar),
    target:target_employee_id (first_name_ar, last_name_ar),
    requester_assignment:requester_assignment_id (work_date, shift_name_ar),
    target_assignment:target_assignment_id (work_date, shift_name_ar)
  `);

  if (companyId) {
    query = query.eq("company_id", companyId);
  }
  if (filters?.status) {
    query = query.eq("status", filters.status);
  }
  if (filters?.employeeId) {
    query = query.or(`requester_employee_id.eq.${filters.employeeId},target_employee_id.eq.${filters.employeeId}`);
  }

  query = query.order("created_at", { ascending: false });

  const { data, error } = await query;
  if (error) {
    if (isMissingColumnOrRelationError(error)) {
      let plainQuery = db.from("shift_swap_requests").select("*");
      if (companyId) {
        plainQuery = plainQuery.eq("company_id", companyId);
      }
      if (filters?.status) {
        plainQuery = plainQuery.eq("status", filters.status);
      }
      if (filters?.employeeId) {
        plainQuery = plainQuery.or(
          `requester_employee_id.eq.${filters.employeeId},target_employee_id.eq.${filters.employeeId}`,
        );
      }
      plainQuery = plainQuery.order("created_at", { ascending: false });
      const plainRes = await plainQuery;
      if (plainRes.error) {
        if (isMissingRpcOrTableError(plainRes.error)) {
          return [];
        }
        throw mapError(plainRes.error, "تعذر تحميل طلبات تبديل الورديات");
      }
      return ((plainRes.data as any[]) || []).map(mapShiftSwapRequest);
    }
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر تحميل طلبات تبديل الورديات");
  }
  return ((data as any[]) || []).map(mapShiftSwapRequest);
}

export async function createShiftSwapRequest(
  payload: Partial<ShiftSwapRequest>,
): Promise<ShiftSwapRequest> {
  const reqEmpId = payload.requesterEmployeeId || payload.requesterId;
  const { data, error } = await db.rpc("create_shift_swap_request", {
    p_requester_assignment_id: payload.requesterAssignmentId,
    p_target_employee_id: payload.targetEmployeeId,
    p_target_assignment_id: payload.targetAssignmentId,
    p_reason: payload.reason || "طلب تبديل وردية",
    p_requester_employee_id: reqEmpId || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر إنشاء طلب تبديل الوردية");
    }

    const insertRes = await db
      .from("shift_swap_requests")
      .insert({
        company_id: payload.companyId,
        requester_employee_id: reqEmpId,
        requester_assignment_id: payload.requesterAssignmentId,
        target_employee_id: payload.targetEmployeeId,
        target_assignment_id: payload.targetAssignmentId,
        reason: payload.reason || "طلب تبديل وردية",
        status: "pending_approval",
      })
      .select()
      .single();

    if (insertRes.error) {
      if (isMissingRpcOrTableError(insertRes.error)) {
        throw new AppMutationError(SHIFT_SWAPS_MISSING_TABLE_MSG, "backend", {
          details: insertRes.error,
        });
      }
      throw mapError(insertRes.error, "تعذر إنشاء طلب تبديل الوردية");
    }
    return mapShiftSwapRequest(insertRes.data);
  }

  const res = data as any;
  const swapId = res?.swap_request_id;
  if (swapId) {
    const { data: row } = await db
      .from("shift_swap_requests")
      .select("*")
      .eq("id", swapId)
      .single();
    if (row) return mapShiftSwapRequest(row);
  }

  return {
    id: swapId || `swap-${Date.now()}`,
    companyId: payload.companyId || "",
    requesterId: reqEmpId || "",
    requesterEmployeeId: reqEmpId,
    requesterAssignmentId: payload.requesterAssignmentId || "",
    targetEmployeeId: payload.targetEmployeeId || "",
    targetAssignmentId: payload.targetAssignmentId || "",
    status: "pending_approval",
    reason: payload.reason,
  } as ShiftSwapRequest;
}

export async function approveShiftSwap(
  swapRequestId: string,
  _notes?: string,
): Promise<{ ok: boolean; message: string }> {
  const { data, error } = await db.rpc("approve_shift_swap", {
    p_swap_request_id: swapRequestId,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر اعتماد طلب تبديل الوردية");
    }
    if (!swapRequestId || !swapRequestId.trim()) {
      throw new AppMutationError("معرّف طلب تبديل الوردية مطلوب للاعتماد.", "validation");
    }

    const now = new Date().toISOString();
    let updateRes = await db
      .from("shift_swap_requests")
      .update({
        status: "approved",
        reviewed_at: now,
        review_notes: _notes || null,
      })
      .eq("id", swapRequestId)
      .select("id")
      .maybeSingle();

    if (updateRes.error && isMissingColumnOrRelationError(updateRes.error)) {
      updateRes = await db
        .from("shift_swap_requests")
        .update({ status: "approved" })
        .eq("id", swapRequestId)
        .select("id")
        .maybeSingle();
    }

    if (updateRes.error) {
      if (isMissingRpcOrTableError(updateRes.error)) {
        throw new AppMutationError(SHIFT_SWAPS_MISSING_TABLE_MSG, "backend", {
          details: updateRes.error,
        });
      }
      throw mapError(updateRes.error, "تعذر اعتماد طلب تبديل الوردية");
    }
    if (!updateRes.data) {
      throw new AppMutationError(
        "تعذر اعتماد طلب تبديل الوردية: الطلب غير موجود أو غير مصرح لك بتعديله",
        "authorization",
      );
    }
    return {
      ok: true,
      message: "تم اعتماد طلب تبديل الوردية بنجاح",
    };
  }
  const res = data as any;
  return {
    ok: Boolean(res?.ok),
    message: String(res?.message || ""),
  };
}

export async function rejectShiftSwap(
  swapRequestId: string,
  notes?: string,
): Promise<void> {
  const { error } = await db.rpc("reject_shift_swap", {
    p_swap_request_id: swapRequestId,
    p_rejection_reason: notes || "تم رفض طلب التبادل",
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر رفض طلب تبديل الوردية");
    }
    if (!swapRequestId || !swapRequestId.trim()) {
      throw new AppMutationError("معرّف طلب تبديل الوردية مطلوب للرفض.", "validation");
    }

    const now = new Date().toISOString();
    let updateRes = await db
      .from("shift_swap_requests")
      .update({
        status: "rejected",
        reviewed_at: now,
        review_notes: notes || "تم رفض طلب التبادل",
      })
      .eq("id", swapRequestId)
      .select("id")
      .maybeSingle();

    if (updateRes.error && isMissingColumnOrRelationError(updateRes.error)) {
      updateRes = await db
        .from("shift_swap_requests")
        .update({ status: "rejected" })
        .eq("id", swapRequestId)
        .select("id")
        .maybeSingle();
    }

    if (updateRes.error) {
      if (isMissingRpcOrTableError(updateRes.error)) {
        throw new AppMutationError(SHIFT_SWAPS_MISSING_TABLE_MSG, "backend", {
          details: updateRes.error,
        });
      }
      throw mapError(updateRes.error, "تعذر رفض طلب تبديل الوردية");
    }
    if (!updateRes.data) {
      throw new AppMutationError(
        "تعذر رفض طلب تبديل الوردية: الطلب غير موجود أو غير مصرح لك بتعديله",
        "authorization",
      );
    }
  }
}

// ----------------------------------------------------------------------------
// Workweek Configuration (companies.workweek_config)
// ----------------------------------------------------------------------------

export async function fetchCompanyWorkweek(companyId?: string): Promise<WorkweekConfig | null> {
  if (!companyId) return null;

  const { data, error } = await db
    .from("companies")
    .select("workweek_config")
    .eq("id", companyId)
    .single();

  if (
    error &&
    error.code !== "PGRST116" &&
    !isMissingColumnOrRelationError(error) &&
    !isMissingRpcOrTableError(error)
  ) {
    throw mapError(error, "تعذر تحميل إعدادات أسبوع العمل");
  }

  let cfg = !error && data?.workweek_config ? (data.workweek_config as any) : null;
  if (!cfg) {
    const settingRes = await db
      .from("org_settings")
      .select("value")
      .eq("key", `workweek_config:${companyId}`)
      .maybeSingle();
    if (settingRes.error && !isMissingRpcOrTableError(settingRes.error)) {
      throw mapError(settingRes.error, "تعذر تحميل إعدادات أسبوع العمل");
    }
    if (!settingRes.error && settingRes.data?.value) {
      cfg = settingRes.data.value as any;
    }
  }

  if (!cfg) {
    return null;
  }

  const rawWeekends = Array.isArray(cfg.weekendDays)
    ? cfg.weekendDays
    : Array.isArray(cfg.weekend_days)
    ? cfg.weekend_days
    : Array.isArray(cfg.rest_days)
    ? cfg.rest_days
    : [];

  return {
    weekendDays: rawWeekends,
    maxConsecutiveWorkDays: Number(cfg.maxConsecutiveWorkDays ?? cfg.max_consecutive_work_days ?? 0),
    minWeeklyRestHours: Number(cfg.minWeeklyRestHours ?? cfg.min_weekly_rest_hours ?? 0),
    defaultDailyHours: Number(cfg.defaultDailyHours ?? cfg.default_daily_hours ?? 0),
  };
}

export async function updateCompanyWorkweek(
  companyId: string,
  config: WorkweekConfig,
): Promise<void> {
  const { error } = await db.rpc("save_workweek_config", {
    p_company_id: companyId,
    p_config: config,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر تحديث إعدادات أسبوع العمل");
    }
    const updateRes = await db
      .from("companies")
      .update({ workweek_config: config })
      .eq("id", companyId);
    if (!updateRes.error) return;
    if (!isMissingColumnOrRelationError(updateRes.error)) {
      throw mapError(updateRes.error, "تعذر تحديث إعدادات أسبوع العمل");
    }
    const settingsKey = `workweek_config:${companyId}`;
    const existingRes = await db
      .from("org_settings")
      .select("id")
      .eq("key", settingsKey)
      .maybeSingle();
    const persistRes = existingRes.data?.id
      ? await db
          .from("org_settings")
          .update({ value: config, updated_at: new Date().toISOString() })
          .eq("id", existingRes.data.id)
      : await db
          .from("org_settings")
          .insert({ key: settingsKey, value: config, updated_at: new Date().toISOString() });
    if (persistRes.error) {
      throw mapError(persistRes.error, "تعذر تحديث إعدادات أسبوع العمل");
    }
  }
}

// ----------------------------------------------------------------------------
// Templates & Rotation Patterns
// ----------------------------------------------------------------------------

export async function fetchRosterTemplates(companyId?: string): Promise<RosterTemplate[]> {
  let query = db.from("roster_templates").select("*").order("name");
  if (companyId) {
    query = query.eq("company_id", companyId);
  }
  const { data, error } = await query;
  if (error) {
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر استرجاع قوالب الجداول");
  }
  return ((data as any[]) || []).map(mapRosterTemplate);
}

export async function saveRosterTemplate(
  template: Partial<RosterTemplate>,
): Promise<RosterTemplate> {
  const payload: Record<string, any> = {
    company_id: template.companyId,
    name: template.name,
    description: template.description ?? null,
    cycle_days: template.cycleDays ?? 7,
    pattern: template.pattern || template.templateData || {},
  };

  let res;
  if (template.id) {
    res = await db.from("roster_templates").update(payload).eq("id", template.id).select().single();
  } else {
    res = await db.from("roster_templates").insert(payload).select().single();
  }

  if (res.error) {
    if (isMissingRpcOrTableError(res.error)) {
      throw new AppMutationError(ROSTER_TEMPLATES_MISSING_TABLE_MSG, "backend", {
        details: res.error,
      });
    }
    throw mapError(res.error, "تعذر حفظ قالب الجدول");
  }
  return mapRosterTemplate(res.data);
}

export async function deleteRosterTemplate(id: string): Promise<void> {
  const { error: rpcError } = await db.rpc("archive_roster_template", {
    p_template_id: id,
  });
  if (rpcError) {
    if (!isMissingRpcOrTableError(rpcError)) {
      throw mapError(rpcError, "تعذر أرشفة أو حذف قالب الجدول");
    }
    const { error: updError } = await db.from("roster_templates").update({ is_active: false }).eq("id", id);
    if (updError) {
      if (isMissingRpcOrTableError(updError)) {
        throw new AppMutationError(ROSTER_TEMPLATES_MISSING_TABLE_MSG, "backend", {
          details: updError,
        });
      }
      if (!isMissingColumnOrRelationError(updError)) {
        throw mapError(updError, "تعذر أرشفة أو حذف قالب الجدول");
      }
      const { error: delError } = await db.from("roster_templates").delete().eq("id", id);
      if (delError) {
        if (isMissingRpcOrTableError(delError)) {
          throw new AppMutationError(ROSTER_TEMPLATES_MISSING_TABLE_MSG, "backend", {
            details: delError,
          });
        }
        throw mapError(delError, "تعذر أرشفة أو حذف قالب الجدول");
      }
    }
  }
}

export async function fetchRotationPatterns(companyId?: string): Promise<RotationPattern[]> {
  let query = db.from("rotation_patterns").select("*").order("name");
  if (companyId) {
    query = query.eq("company_id", companyId);
  }
  const { data, error } = await query;
  if (error) {
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر استرجاع نماذج الدوران");
  }
  return ((data as any[]) || []).map(mapRotationPattern);
}

export async function saveRotationPattern(
  pattern: Partial<RotationPattern>,
): Promise<RotationPattern> {
  const payload: Record<string, any> = {
    company_id: pattern.companyId,
    name: pattern.name,
    description: pattern.description ?? null,
    cycle_days: pattern.cycleDays ?? 7,
    pattern: pattern.pattern || pattern.patternSequence || [],
  };

  let res;
  if (pattern.id) {
    res = await db.from("rotation_patterns").update(payload).eq("id", pattern.id).select().single();
  } else {
    res = await db.from("rotation_patterns").insert(payload).select().single();
  }

  if (res.error) {
    if (isMissingRpcOrTableError(res.error)) {
      throw new AppMutationError(ROTATION_PATTERNS_MISSING_TABLE_MSG, "backend", {
        details: res.error,
      });
    }
    throw mapError(res.error, "تعذر حفظ نموذج الدوران");
  }
  return mapRotationPattern(res.data);
}

export async function deleteRotationPattern(id: string): Promise<void> {
  const { error: rpcError } = await db.rpc("archive_rotation_pattern", {
    p_rotation_id: id,
  });
  if (rpcError) {
    if (!isMissingRpcOrTableError(rpcError)) {
      throw mapError(rpcError, "تعذر أرشفة أو حذف نمط التدوير");
    }
    const { error: updError } = await db.from("rotation_patterns").update({ is_active: false }).eq("id", id);
    if (updError) {
      if (isMissingRpcOrTableError(updError)) {
        throw new AppMutationError(ROTATION_PATTERNS_MISSING_TABLE_MSG, "backend", {
          details: updError,
        });
      }
      if (!isMissingColumnOrRelationError(updError)) {
        throw mapError(updError, "تعذر أرشفة أو حذف نمط التدوير");
      }
      const { error: delError } = await db.from("rotation_patterns").delete().eq("id", id);
      if (delError) {
        if (isMissingRpcOrTableError(delError)) {
          throw new AppMutationError(ROTATION_PATTERNS_MISSING_TABLE_MSG, "backend", {
            details: delError,
          });
        }
        throw mapError(delError, "تعذر أرشفة أو حذف نمط التدوير");
      }
    }
  }
}

export async function generateRosterFromTemplate(
  rosterPeriodId: string,
  templateId: string,
  employeeIds: string[],
): Promise<{ ok: boolean; createdCount: number; skippedCount: number; message: string }> {
  const { data, error } = await db.rpc("generate_roster_from_template", {
    p_roster_period_id: rosterPeriodId,
    p_template_id: templateId,
    p_employee_ids: employeeIds,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw mapError(error, "تعذر تطبيق قالب الجدول");
    }
    if (!rosterPeriodId || !templateId || !Array.isArray(employeeIds) || employeeIds.length === 0) {
      throw new AppMutationError("يرجى تحديد فترة الجدولة والقالب وقائمة الموظفين.", "validation");
    }

    const [periodRes, tplRes] = await Promise.all([
      db.from("roster_periods").select("*").eq("id", rosterPeriodId).maybeSingle(),
      db.from("roster_templates").select("*").eq("id", templateId).maybeSingle(),
    ]);

    if (periodRes.error) {
      if (isMissingRpcOrTableError(periodRes.error)) {
        throw new AppMutationError(ROSTER_PERIODS_MISSING_TABLE_MSG, "backend", {
          details: periodRes.error,
        });
      }
      throw mapError(periodRes.error, "تعذر تطبيق قالب الجدول");
    }
    if (tplRes.error) {
      if (isMissingRpcOrTableError(tplRes.error)) {
        throw new AppMutationError(ROSTER_TEMPLATES_MISSING_TABLE_MSG, "backend", {
          details: tplRes.error,
        });
      }
      throw mapError(tplRes.error, "تعذر تطبيق قالب الجدول");
    }
    if (!periodRes.data) {
      throw new AppMutationError("فترة الجدولة غير موجودة أو غير مصرح بالوصول إليها.", "authorization");
    }
    if (!tplRes.data || tplRes.data.is_active === false) {
      throw new AppMutationError("قالب الجدول غير موجود أو محذوف أو غير نشط.", "validation");
    }

    const period = periodRes.data as any;
    const tpl = tplRes.data as any;
    const dates = enumerateIsoDateRange(
      String(period.period_start || ""),
      String(period.period_end || ""),
    );
    const patternObj = (tpl.pattern || tpl.template_data || {}) as Record<string, any>;
    const cycleDays = Math.max(1, Number(tpl.cycle_days ?? 7));

    const { data: existingRows, error: existingErr } = await db
      .from("schedule_assignments")
      .select("employee_id, work_date")
      .eq("roster_period_id", rosterPeriodId)
      .in("employee_id", employeeIds);

    if (existingErr && !isMissingRpcOrTableError(existingErr) && !isMissingColumnOrRelationError(existingErr)) {
      throw mapError(existingErr, "تعذر فحص الإسنادات الحالية قبل تطبيق القالب");
    }

    const existingKeys = new Set<string>(
      ((existingRows as any[]) || []).map((r) => `${r.employee_id}|${String(r.work_date || "").slice(0, 10)}`),
    );

    const rowsToInsert: Record<string, any>[] = [];
    let skippedCount = 0;

    for (const empId of employeeIds) {
      for (let idx = 0; idx < dates.length; idx += 1) {
        const workDate = dates[idx];
        const key = `${empId}|${workDate}`;
        if (existingKeys.has(key)) {
          skippedCount += 1;
          continue;
        }
        const dow = new Date(`${workDate}T00:00:00Z`).getUTCDay();
        const cycleIdx = idx % cycleDays;
        const entry =
          patternObj[String(dow)] ??
          patternObj[String(cycleIdx)] ??
          patternObj[`day_${cycleIdx + 1}`] ??
          null;
        if (!entry) {
          skippedCount += 1;
          continue;
        }
        const isRest =
          entry === "rest" ||
          entry === "off" ||
          Boolean(typeof entry === "object" && (entry.is_rest_day || entry.isRestDay));
        const shiftId =
          typeof entry === "string" && !isRest
            ? entry
            : typeof entry === "object" && !isRest
              ? entry.shift_id || entry.shiftId || null
              : null;

        rowsToInsert.push({
          company_id: period.company_id,
          roster_period_id: rosterPeriodId,
          roster_version: Number(period.version ?? 1),
          employee_id: empId,
          work_date: workDate,
          shift_id: shiftId,
          is_rest_day: isRest,
          status: "draft",
          source: "template",
        });
      }
    }

    if (rowsToInsert.length > 0) {
      const insRes = await db.from("schedule_assignments").insert(rowsToInsert);
      if (insRes.error) {
        if (isMissingRpcOrTableError(insRes.error)) {
          throw new AppMutationError(SCHEDULE_ASSIGNMENTS_MISSING_TABLE_MSG, "backend", {
            details: insRes.error,
          });
        }
        throw mapError(insRes.error, "تعذر تطبيق قالب الجدول");
      }
    }

    return {
      ok: true,
      createdCount: rowsToInsert.length,
      skippedCount,
      message: "تم تطبيق قالب الجدول بنجاح",
    };
  }
  const res = data as any;
  return {
    ok: Boolean(res?.ok),
    createdCount: Number(res?.created_count ?? 0),
    skippedCount: Number(res?.skipped_count ?? 0),
    message: String(res?.message || ""),
  };
}

// ----------------------------------------------------------------------------
// Roster Coverage Requirements
// ----------------------------------------------------------------------------

export async function fetchRosterCoverageRequirements(
  companyId?: string,
  rosterPeriodId?: string,
): Promise<RosterCoverageRequirement[]> {
  let query = db.from("roster_coverage_requirements").select("*").order("day_of_week");
  if (companyId) {
    query = query.eq("company_id", companyId);
  }
  if (rosterPeriodId) {
    query = query.eq("roster_period_id", rosterPeriodId);
  }
  const { data, error } = await query;
  if (error) {
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw mapError(error, "تعذر استرجاع معايير تغطية الجدول");
  }
  return ((data as any[]) || []).map(mapRosterCoverageRequirement);
}

export async function saveRosterCoverageRequirement(
  req: Partial<RosterCoverageRequirement>,
): Promise<RosterCoverageRequirement> {
  const payload: Record<string, any> = {
    company_id: req.companyId,
    name: req.name || "معيار تغطية وردية",
    work_location_id: req.workLocationId ?? null,
    department_id: req.departmentId ?? null,
    job_position_id: req.jobPositionId ?? null,
    shift_id: req.shiftId ?? null,
    day_of_week: req.dayOfWeek ?? null,
    min_headcount: req.minHeadcount ?? req.minStaff ?? 1,
    is_mandatory: Boolean(req.isMandatory),
  };

  let res;
  if (req.id) {
    res = await db.from("roster_coverage_requirements").update(payload).eq("id", req.id).select().single();
  } else {
    res = await db.from("roster_coverage_requirements").insert(payload).select().single();
  }

  if (res.error) {
    if (isMissingRpcOrTableError(res.error)) {
      throw new AppMutationError(ROSTER_COVERAGE_MISSING_TABLE_MSG, "backend", {
        details: res.error,
      });
    }
    throw mapError(res.error, "تعذر حفظ معيار التغطية");
  }
  return mapRosterCoverageRequirement(res.data);
}

export async function deleteRosterCoverageRequirement(id: string): Promise<void> {
  const { error } = await db.from("roster_coverage_requirements").delete().eq("id", id);
  if (error) {
    if (isMissingRpcOrTableError(error)) {
      throw new AppMutationError(ROSTER_COVERAGE_MISSING_TABLE_MSG, "backend", {
        details: error,
      });
    }
    throw mapError(error, "تعذر حذف معيار التغطية");
  }
}

export async function fetchEffectivePublishedSchedule(
  employeeId: string,
  workDate: string,
): Promise<EffectivePublishedSchedule | null> {
  const { data, error } = await db.rpc("get_effective_published_schedule", {
    p_employee_id: employeeId,
    p_work_date: workDate,
  });

  if (error) {
    if (
      !isMissingRpcOrTableError(error) ||
      error.message?.includes("غير مصرح") ||
      error.message?.includes("authoritative_schedule_integrity_error")
    ) {
      throw mapError(error, "تعذر استرجاع جدول العمل المعتمد");
    }
  }

  if (!error && data) {
    const d = data as any;
    return {
      assignmentId: d.assignment_id,
      companyId: d.company_id,
      rosterPeriodId: d.roster_period_id,
      rosterVersion: d.roster_version,
      employeeId: d.employee_id,
      workDate: d.work_date,
      shiftId: d.shift_id,
      shiftVersion: d.shift_version,
      isRestDay: d.is_rest_day,
      workLocationId: d.work_location_id,
      shiftCode: d.shift_code,
      shiftNameAr: d.shift_name_ar,
      shiftNameEn: d.shift_name_en,
      startTime: d.start_time,
      endTime: d.end_time,
      graceMinutesArrival: d.grace_minutes_arrival,
      graceMinutesDeparture: d.grace_minutes_departure,
      overtimeEligible: d.overtime_eligible,
      breakType: d.break_type,
      breakMinutes: d.break_minutes,
      isOvernight: d.is_overnight,
      shiftType: d.shift_type,
      flexibleHours: d.flexible_hours,
    };
  }

  if (!error && data === null) {
    return null;
  }

  // Guarded fallback when get_effective_published_schedule RPC is absent:
  // resolve directly via employees + schedule_assignments + shifts (avoiding orphan view)
  let empRes = await db
    .from("employees")
    .select("id, company_id, work_location_id, location_id")
    .eq("id", employeeId)
    .maybeSingle();

  if (empRes.error && isMissingColumnOrRelationError(empRes.error)) {
    empRes = await db
      .from("employees")
      .select("id, company_id")
      .eq("id", employeeId)
      .maybeSingle();
  }

  if (empRes.error) {
    if (isMissingRpcOrTableError(empRes.error)) {
      return null;
    }
    throw mapError(empRes.error, "تعذر استرجاع بيانات الموظف لجدول العمل");
  }

  const emp = empRes.data as any;
  if (!emp?.id) {
    return null;
  }

  const workLocationId: string | null = emp.work_location_id ?? emp.location_id ?? null;

  const { data: asgRows, error: asgError } = await db
    .from("schedule_assignments")
    .select("*")
    .eq("employee_id", employeeId)
    .eq("work_date", workDate)
    .eq("status", "published");

  if (asgError && !isMissingRpcOrTableError(asgError)) {
    throw mapError(asgError, "تعذر استرجاع جدول العمل المعتمد");
  }

  const publishedRows = (asgRows as any[]) || [];
  if (publishedRows.length > 1) {
    throw new Error(
      "authoritative_schedule_integrity_error: تعارض حرج: يوجد أكثر من جدول معتمد ومنشور لنفس الموظف في هذا التاريخ",
    );
  }

  if (publishedRows.length === 1) {
    const asg = publishedRows[0];
    const isRestDay = Boolean(asg.is_rest_day);
    let shift: any = null;
    if (!isRestDay && asg.shift_id) {
      const { data: shiftRow, error: shiftErr } = await db
        .from("shifts")
        .select("*")
        .eq("id", asg.shift_id)
        .maybeSingle();
      if (shiftErr && !isMissingRpcOrTableError(shiftErr)) {
        throw mapError(shiftErr, "تعذر استرجاع بيانات الوردية المعتمدة");
      }
      shift = shiftRow;
    }

    return {
      assignmentId: String(asg.id),
      companyId: String(asg.company_id || emp.company_id || ""),
      rosterPeriodId: String(asg.roster_period_id || ""),
      rosterVersion: Number(asg.roster_version ?? 1),
      employeeId: String(asg.employee_id || employeeId),
      workDate: String(asg.work_date || workDate),
      shiftId: isRestDay ? null : (asg.shift_id ?? shift?.id ?? null),
      shiftVersion: Number(asg.shift_version ?? shift?.version ?? 1),
      isRestDay,
      workLocationId: asg.work_location_id ?? workLocationId,
      shiftCode: shift?.code ?? null,
      shiftNameAr: shift?.name_ar ?? asg.shift_name_ar ?? null,
      shiftNameEn: shift?.name_en ?? null,
      startTime: shift?.start_time ?? null,
      endTime: shift?.end_time ?? null,
      graceMinutesArrival: shift?.grace_minutes_arrival != null ? Number(shift.grace_minutes_arrival) : undefined,
      graceMinutesDeparture: shift?.grace_minutes_departure != null ? Number(shift.grace_minutes_departure) : undefined,
      overtimeEligible: shift?.overtime_eligible != null ? Boolean(shift.overtime_eligible) : undefined,
      breakType: shift?.break_type ?? undefined,
      breakMinutes: shift?.break_minutes != null ? Number(shift.break_minutes) : undefined,
      isOvernight: shift?.is_overnight != null ? Boolean(shift.is_overnight) : undefined,
      shiftType: shift?.type ?? undefined,
      flexibleHours: shift?.flexible_hours != null ? Number(shift.flexible_hours) : null,
    };
  }

  // Fallback to work location default shift if configured on work_locations + shifts
  if (workLocationId) {
    const locRes = await db
      .from("work_locations")
      .select("id, default_shift_id")
      .eq("id", workLocationId)
      .maybeSingle();

    if (locRes.error && !isMissingRpcOrTableError(locRes.error) && !isMissingColumnOrRelationError(locRes.error)) {
      throw mapError(locRes.error, "تعذر استرجاع موقع العمل لجدول الدوام");
    }

    const defaultShiftId = locRes.data?.default_shift_id;
    if (defaultShiftId) {
      const { data: shift, error: shiftErr } = await db
        .from("shifts")
        .select("*")
        .eq("id", defaultShiftId)
        .maybeSingle();

      if (shiftErr && !isMissingRpcOrTableError(shiftErr)) {
        throw mapError(shiftErr, "تعذر استرجاع بيانات الوردية الافتراضية");
      }

      if (shift?.id) {
        return {
          assignmentId: "",
          companyId: String(emp.company_id || shift.company_id || ""),
          rosterPeriodId: "",
          rosterVersion: 1,
          employeeId: String(emp.id),
          workDate,
          shiftId: String(shift.id),
          shiftVersion: Number(shift.version ?? 1),
          isRestDay: false,
          workLocationId,
          shiftCode: shift.code ?? null,
          shiftNameAr: shift.name_ar ?? null,
          shiftNameEn: shift.name_en ?? null,
          startTime: shift.start_time ?? null,
          endTime: shift.end_time ?? null,
          graceMinutesArrival: shift.grace_minutes_arrival != null ? Number(shift.grace_minutes_arrival) : undefined,
          graceMinutesDeparture: shift.grace_minutes_departure != null ? Number(shift.grace_minutes_departure) : undefined,
          overtimeEligible: shift.overtime_eligible != null ? Boolean(shift.overtime_eligible) : undefined,
          breakType: shift.break_type ?? undefined,
          breakMinutes: shift.break_minutes != null ? Number(shift.break_minutes) : undefined,
          isOvernight: shift.is_overnight != null ? Boolean(shift.is_overnight) : undefined,
          shiftType: shift.type ?? undefined,
          flexibleHours: shift.flexible_hours != null ? Number(shift.flexible_hours) : null,
        };
      }
    }
  }

  return null;
}
