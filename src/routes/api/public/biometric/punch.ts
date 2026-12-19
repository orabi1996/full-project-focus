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

interface BiometricDeviceRecord {
  device_id: string;
  device_token: string | null;
  device_token_hash?: string | null;
  company_id?: string | null;
  status: string;
  auto_approve: boolean;
  total_punches: number | null;
  work_location_id: string | null;
}

export interface BiometricRateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  retryAfterSeconds: number;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_TIMEZONE = "Asia/Riyadh";
const DUPLICATE_DEBOUNCE_WINDOW_MS = 60 * 1000;

export const MAX_PUNCHES_PER_MINUTE = 60;
export const RATE_LIMIT_WINDOW_MS = 60 * 1000;

const MAX_TRACKED_RATE_LIMIT_KEYS = 5_000;
const defaultRateLimitStore = new Map<string, number[]>();

/**
 * Computes lowercase SHA-256 hex digest using the Web Crypto API.
 * Compatible with both Node.js (v20+) and Cloudflare Workers runtimes.
 */
export async function sha256Hex(token: string): Promise<string> {
  const bytes = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const view = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < view.length; i += 1) {
    hex += view[i].toString(16).padStart(2, "0");
  }
  return hex;
}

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

/**
 * Verifies a biometric terminal token against `device.device_token_hash` (SHA-256 hex)
 * using constant-time comparison, with a safe constant-time fallback to legacy
 * `device.device_token` only when `device_token_hash` has not yet been populated.
 */
export async function verifyDeviceToken(
  device: Pick<BiometricDeviceRecord, "device_token_hash" | "device_token">,
  providedToken: string,
): Promise<boolean> {
  if (!providedToken) return false;

  const storedHash = String(device.device_token_hash ?? "")
    .trim()
    .toLowerCase();
  if (storedHash) {
    const providedHash = await sha256Hex(providedToken);
    return constantTimeTokenMatch(storedHash, providedHash);
  }

  const legacyToken = String(device.device_token ?? "").trim();
  if (!legacyToken) return false;
  return constantTimeTokenMatch(legacyToken, providedToken);
}

/**
 * Lightweight sliding-window rate limiter keyed by device ID or client IP.
 * Defaults to MAX_PUNCHES_PER_MINUTE (60) requests per 60-second window.
 */
export function checkBiometricRateLimit(
  key: string,
  options?: {
    now?: number;
    limit?: number;
    windowMs?: number;
    store?: Map<string, number[]>;
  },
): BiometricRateLimitResult {
  const now = options?.now ?? Date.now();
  const limit = options?.limit ?? MAX_PUNCHES_PER_MINUTE;
  const windowMs = options?.windowMs ?? RATE_LIMIT_WINDOW_MS;
  const store = options?.store ?? defaultRateLimitStore;
  const normalizedKey = key.trim() || "anonymous";
  const windowStart = now - windowMs;

  const existing = store.get(normalizedKey) ?? [];
  const recent = existing.filter((ts) => ts > windowStart);

  if (recent.length >= limit) {
    store.set(normalizedKey, recent);
    const oldestInWindow = recent[0] ?? now;
    const retryAfterMs = Math.max(1_000, oldestInWindow + windowMs - now);
    return {
      allowed: false,
      remaining: 0,
      limit,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
    };
  }

  if (!store.has(normalizedKey) && store.size >= MAX_TRACKED_RATE_LIMIT_KEYS) {
    for (const [trackedKey, timestamps] of store.entries()) {
      const active = timestamps.filter((ts) => ts > windowStart);
      if (active.length === 0) {
        store.delete(trackedKey);
      } else {
        store.set(trackedKey, active);
      }
    }
    if (store.size >= MAX_TRACKED_RATE_LIMIT_KEYS) {
      const oldestKey = store.keys().next().value;
      if (oldestKey !== undefined) {
        store.delete(oldestKey);
      }
    }
  }

  recent.push(now);
  store.set(normalizedKey, recent);

  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    limit,
    retryAfterSeconds: 0,
  };
}

function extractClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const forwardedFor = request.headers.get("x-forwarded-for")?.trim();
  if (forwardedFor) {
    const firstHop = forwardedFor.split(",")[0]?.trim();
    if (firstHop) return firstHop;
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  return "unknown";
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
 * - Per-device / per-IP sliding-window rate limiting (MAX_PUNCHES_PER_MINUTE = 60).
 * - Constant-time SHA-256 device token verification against `device_token_hash`
 *   (with safe constant-time fallback to legacy `device_token` during migration).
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
        const clientIp = extractClientIp(request);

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

        // Always enforce per-IP rate limit first so varying device_id can never bypass IP throttling
        const ipRateLimit = checkBiometricRateLimit(`ip:${clientIp}`);
        if (!ipRateLimit.allowed) {
          return json(
            {
              error: "rate limit exceeded",
              retry_after_seconds: ipRateLimit.retryAfterSeconds,
            },
            429,
            {
              "retry-after": String(ipRateLimit.retryAfterSeconds),
              "x-ratelimit-limit": String(ipRateLimit.limit),
              "x-ratelimit-remaining": "0",
            },
          );
        }

        // Also enforce per-device rate limit when device_id is provided
        if (deviceId) {
          const deviceRateLimit = checkBiometricRateLimit(`device:${deviceId}`);
          if (!deviceRateLimit.allowed) {
            return json(
              {
                error: "rate limit exceeded",
                retry_after_seconds: deviceRateLimit.retryAfterSeconds,
              },
              429,
              {
                "retry-after": String(deviceRateLimit.retryAfterSeconds),
                "x-ratelimit-limit": String(deviceRateLimit.limit),
                "x-ratelimit-remaining": "0",
              },
            );
          }
        }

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

        const { data: rawDevice } = await supabaseAdmin
          .from("biometric_devices")
          .select("*")
          .eq("device_id", deviceId)
          .maybeSingle();
        const device = rawDevice as BiometricDeviceRecord | null;

        if (!device || device.status !== "active" || !(await verifyDeviceToken(device, token))) {
          return json({ error: "unauthorized device" }, 401);
        }

        // Resolve authoritative company_id from device or its bound work_location (fail-closed)
        let deviceCompanyId: string | null = device.company_id ?? null;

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
          .select("id, full_name, employee_no, company_id, user_id")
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

        // Device auto-approval is set by HR; never let it approve punches of
        // privileged staff, who must be approved independently.
        let autoApprove = Boolean(device.auto_approve);
        const employeeUserId = (employee as { user_id?: string | null }).user_id;
        if (autoApprove && employeeUserId) {
          const { data: privileged } = await supabaseAdmin
            .from("user_roles")
            .select("role")
            .eq("user_id", employeeUserId)
            .in("role", ["super_admin", "org_admin", "hr_manager", "attendance_officer"])
            .limit(1);
          if (!privileged || privileged.length > 0) autoApprove = false;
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
            approval_status: autoApprove ? "approved" : "pending",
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

        if (autoApprove) {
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
          status: autoApprove ? "approved" : "pending",
        });
      },
    },
  },
});

function json(body: unknown, status = 200, extraHeaders?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
  });
}
