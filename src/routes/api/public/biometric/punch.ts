import { createFileRoute } from "@tanstack/react-router";
import { recomputeDay } from "@/lib/business/attendance.functions";

interface BiometricPunchPayload {
  device_id?: unknown;
  token?: unknown;
  employee_no?: unknown;
  employee_id?: unknown;
  punch_type?: unknown;
  punch_time?: unknown;
  latitude?: unknown;
  longitude?: unknown;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_TIMEZONE = "Asia/Riyadh";
const DUPLICATE_DEBOUNCE_WINDOW_MS = 60 * 1000;

function constantTimeTokenMatch(expected: string, provided: string): boolean {
  if (!expected || !provided) return false;
  const encoder = new TextEncoder();
  const a = encoder.encode(expected);
  const b = encoder.encode(provided);
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

function parseCoordinate(value: unknown, min: number, max: number): number | null | "invalid" {
  if (value === undefined || value === null || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return "invalid";
  return num;
}

function formatWorkDateInTimeZone(isoTimestamp: string, timeZone = DEFAULT_TIMEZONE): string {
  const date = new Date(isoTimestamp);
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: DEFAULT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  }
}

/**
 * Endpoint for physical fingerprint terminals.
 *
 * The device posts:
 *   { device_id, token, employee_no, punch_type: "in" | "out", punch_time? }
 *
 * Security & correctness invariants:
 * - Constant-time device token verification.
 * - Strict tenant isolation: employees are resolved strictly within the
 *   authenticated device's company_id (resolved from the device or its bound
 *   work location).
 * - Idempotency/debounce protection against duplicate terminal retries within
 *   a 60-second window.
 * - Timezone-aware work_date calculation using the company timezone
 *   (defaulting to Asia/Riyadh) instead of raw UTC slicing.
 */
export const Route = createFileRoute("/api/public/biometric/punch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let rawPayload: unknown;
        try {
          rawPayload = await request.json();
        } catch {
          return json({ error: "invalid json" }, 400);
        }

        if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
          return json({ error: "payload must be a JSON object" }, 400);
        }
        const payload = rawPayload as BiometricPunchPayload;

        const deviceId = String(payload.device_id ?? "").trim();
        const token = String(payload.token ?? request.headers.get("x-device-token") ?? "").trim();
        const employeeRef = String(payload.employee_no ?? payload.employee_id ?? "").trim();

        const rawPunchType = payload.punch_type;
        if (
          rawPunchType !== undefined &&
          rawPunchType !== null &&
          rawPunchType !== "in" &&
          rawPunchType !== "out"
        ) {
          return json({ error: 'punch_type must be "in" or "out"' }, 400);
        }
        const punchType: "in" | "out" = rawPunchType === "out" ? "out" : "in";

        let punchDateObj: Date;
        if (payload.punch_time !== undefined && payload.punch_time !== null && payload.punch_time !== "") {
          const parsedDate = new Date(String(payload.punch_time));
          if (Number.isNaN(parsedDate.getTime())) {
            return json({ error: "invalid punch_time" }, 400);
          }
          punchDateObj = parsedDate;
        } else {
          punchDateObj = new Date();
        }
        const punchTime = punchDateObj.toISOString();

        const latitude = parseCoordinate(payload.latitude, -90, 90);
        const longitude = parseCoordinate(payload.longitude, -180, 180);
        if (latitude === "invalid" || longitude === "invalid") {
          return json({ error: "invalid geographic coordinates" }, 400);
        }

        if (!deviceId || !token || !employeeRef) {
          return json({ error: "device_id, token and employee_no are required" }, 400);
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const { data: device } = await supabaseAdmin
          .from("biometric_devices")
          .select("device_id, device_token, status, auto_approve, total_punches, work_location_id")
          .eq("device_id", deviceId)
          .maybeSingle();

        if (
          !device ||
          device.status !== "active" ||
          !constantTimeTokenMatch(String(device.device_token ?? ""), token)
        ) {
          return json({ error: "unauthorized device" }, 401);
        }

        // Resolve authoritative company_id from device or its bound work_location (fail-closed)
        let deviceCompanyId: string | null =
          (device as { company_id?: string | null }).company_id ?? null;

        if (!deviceCompanyId && device.work_location_id) {
          const { data: workLocation } = await supabaseAdmin
            .from("work_locations")
            .select("company_id")
            .eq("id", device.work_location_id)
            .maybeSingle();
          deviceCompanyId = workLocation?.company_id ?? null;
        }

        if (!deviceCompanyId) {
          return json({ error: "device is not bound to a company tenant" }, 403);
        }

        // Strictly scope employee lookup to the authenticated device's company_id
        const isUuid = UUID_REGEX.test(employeeRef);
        const { data: employee } = await supabaseAdmin
          .from("employees")
          .select("id, full_name, employee_no, company_id")
          .eq("company_id", deviceCompanyId)
          .eq(isUuid ? "id" : "employee_no", employeeRef)
          .maybeSingle();
        if (!employee) return json({ error: "employee not found" }, 404);

        // Resolve company timezone (defaulting to Asia/Riyadh) for truthful work_date calculation
        const { data: companyRow } = await supabaseAdmin
          .from("companies")
          .select("timezone")
          .eq("id", deviceCompanyId)
          .maybeSingle();
        const companyTimeZone = companyRow?.timezone || DEFAULT_TIMEZONE;
        const workDate = formatWorkDateInTimeZone(punchTime, companyTimeZone);

        // Idempotency / debounce check: detect duplicate punches within ±60s window
        const windowStart = new Date(punchDateObj.getTime() - DUPLICATE_DEBOUNCE_WINDOW_MS).toISOString();
        const windowEnd = new Date(punchDateObj.getTime() + DUPLICATE_DEBOUNCE_WINDOW_MS).toISOString();
        const { data: existingPunch } = await supabaseAdmin
          .from("punches")
          .select("id, approval_status, punch_time")
          .eq("employee_id", employee.id)
          .eq("device_id", deviceId)
          .eq("punch_type", punchType)
          .gte("punch_time", windowStart)
          .lte("punch_time", windowEnd)
          .limit(1)
          .maybeSingle();

        if (existingPunch) {
          return json({
            ok: true,
            deduplicated: true,
            punch_id: existingPunch.id,
            employee: employee.full_name,
            employee_no: employee.employee_no,
            punch_type: punchType,
            work_date: workDate,
            status: existingPunch.approval_status,
          });
        }

        const { data: insertedPunch, error } = await supabaseAdmin
          .from("punches")
          .insert({
            employee_id: employee.id,
            punch_time: punchTime,
            punch_type: punchType,
            source: "biometric",
            device_id: deviceId,
            work_location_id: device.work_location_id ?? null,
            latitude,
            longitude,
            approval_status: device.auto_approve ? "approved" : "pending",
          })
          .select("id")
          .maybeSingle();
        if (error) {
          console.error("[biometric/punch] failed to insert punch:", error.message);
          return json({ error: "failed to record punch" }, 500);
        }

        await supabaseAdmin
          .from("biometric_devices")
          .update({
            last_seen_at: new Date().toISOString(),
            total_punches: Number(device.total_punches ?? 0) + 1,
          })
          .eq("device_id", deviceId);

        if (device.auto_approve) {
          try {
            await recomputeDay(supabaseAdmin, employee.id, workDate);
          } catch (recomputeErr) {
            console.error("[biometric/punch] recomputeDay failed after punch insert:", recomputeErr);
          }
        }

        return json({
          ok: true,
          deduplicated: false,
          punch_id: insertedPunch?.id ?? null,
          employee: employee.full_name,
          employee_no: employee.employee_no,
          punch_type: punchType,
          work_date: workDate,
          status: device.auto_approve ? "approved" : "pending",
        });
      },
    },
  },
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
