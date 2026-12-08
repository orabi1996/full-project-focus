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

/**
 * Endpoint for physical fingerprint terminals.
 *
 * The device posts:
 *   { device_id, token, employee_no, punch_type: "in" | "out", punch_time? }
 *
 * The token is verified against the registered device row before anything is
 * written, then the punch is stored and the employee's attendance day for that
 * date is rebuilt so payroll picks the change up immediately.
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

        let punchTime: string;
        if (payload.punch_time !== undefined && payload.punch_time !== null && payload.punch_time !== "") {
          const parsedDate = new Date(String(payload.punch_time));
          if (Number.isNaN(parsedDate.getTime())) {
            return json({ error: "invalid punch_time" }, 400);
          }
          punchTime = parsedDate.toISOString();
        } else {
          punchTime = new Date().toISOString();
        }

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
          .select("device_id, device_token, status, auto_approve, total_punches")
          .eq("device_id", deviceId)
          .maybeSingle();

        if (
          !device ||
          device.status !== "active" ||
          !constantTimeTokenMatch(String(device.device_token ?? ""), token)
        ) {
          return json({ error: "unauthorized device" }, 401);
        }

        const isUuid = UUID_REGEX.test(employeeRef);
        const { data: employee } = await supabaseAdmin
          .from("employees")
          .select("id, full_name, employee_no")
          .eq(isUuid ? "id" : "employee_no", employeeRef)
          .maybeSingle();
        if (!employee) return json({ error: "employee not found" }, 404);

        const { error } = await supabaseAdmin.from("punches").insert({
          employee_id: employee.id,
          punch_time: punchTime,
          punch_type: punchType,
          source: "biometric",
          device_id: deviceId,
          latitude,
          longitude,
          approval_status: device.auto_approve ? "approved" : "pending",
        });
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
            await recomputeDay(supabaseAdmin, employee.id, punchTime.slice(0, 10));
          } catch (recomputeErr) {
            console.error("[biometric/punch] recomputeDay failed after punch insert:", recomputeErr);
          }
        }

        return json({
          ok: true,
          employee: employee.full_name,
          employee_no: employee.employee_no,
          punch_type: punchType,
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
