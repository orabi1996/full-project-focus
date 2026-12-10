import { createFileRoute } from "@tanstack/react-router";
import { recomputeDay } from "@/lib/business/attendance.functions";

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
        let payload: any;
        try {
          payload = await request.json();
        } catch {
          return json({ error: "invalid json" }, 400);
        }

        const deviceId = String(payload?.device_id ?? "").trim();
        const token = String(payload?.token ?? request.headers.get("x-device-token") ?? "").trim();
        const employeeRef = String(payload?.employee_no ?? payload?.employee_id ?? "").trim();
        const punchType = payload?.punch_type === "out" ? "out" : "in";
        const punchTime = payload?.punch_time
          ? new Date(payload.punch_time).toISOString()
          : new Date().toISOString();

        if (!deviceId || !token || !employeeRef) {
          return json({ error: "device_id, token and employee_no are required" }, 400);
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const { data: device } = await supabaseAdmin
          .from("biometric_devices")
          .select("device_id, device_token, status, auto_approve, total_punches")
          .eq("device_id", deviceId)
          .maybeSingle();

        if (!device || device.device_token !== token || device.status !== "active") {
          return json({ error: "unauthorized device" }, 401);
        }

        const isUuid = /^[0-9a-f-]{36}$/i.test(employeeRef);
        const { data: employee } = await supabaseAdmin
          .from("employees")
          .select("id, full_name, employee_no, user_id")
          .eq(isUuid ? "id" : "employee_no", employeeRef)
          .maybeSingle();
        if (!employee) return json({ error: "employee not found" }, 404);

        // Device auto-approval is set by HR; never let it approve punches of
        // privileged staff, who must be approved independently.
        let autoApprove = Boolean(device.auto_approve);
        if (autoApprove && (employee as any).user_id) {
          const { data: privileged } = await supabaseAdmin
            .from("user_roles")
            .select("role")
            .eq("user_id", (employee as any).user_id)
            .in("role", ["super_admin", "org_admin", "hr_manager", "attendance_officer"])
            .limit(1);
          if (!privileged || privileged.length > 0) autoApprove = false;
        }

        const { error } = await supabaseAdmin.from("punches").insert({
          employee_id: employee.id,
          punch_time: punchTime,
          punch_type: punchType,
          source: "biometric",
          device_id: deviceId,
          latitude: payload?.latitude ?? null,
          longitude: payload?.longitude ?? null,
          approval_status: autoApprove ? "approved" : "pending",
        });
        if (error) return json({ error: error.message }, 500);

        await supabaseAdmin
          .from("biometric_devices")
          .update({
            last_seen_at: new Date().toISOString(),
            total_punches: Number(device.total_punches ?? 0) + 1,
          })
          .eq("device_id", deviceId);

        if (autoApprove) {
          await recomputeDay(supabaseAdmin as any, employee.id, punchTime.slice(0, 10));
        }

        return json({
          ok: true,
          employee: employee.full_name,
          employee_no: employee.employee_no,
          punch_type: punchType,
          status: autoApprove ? "approved" : "pending",
        });
      },
    },
  },
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
