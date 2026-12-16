// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SPRINT 5 — TRACK 3 VERIFICATION SUITE:
// MOBILE PWA, HAVERSINE GPS GEOFENCE, BIOMETRIC SHA-256 & RATE LIMIT,
// /api/health & CONSOLIDATED DRIZZLE SECURITY MIGRATION
// src/tests/sprint5-track3-pwa-security-infra.test.ts
// ============================================================================

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

import {
  GPS_LOW_ACCURACY_WARNING_METERS,
  computeHaversineMeters,
} from "../components/ess/EssMobileView";
import {
  MAX_PUNCHES_PER_MINUTE,
  RATE_LIMIT_WINDOW_MS,
  Route as BiometricPunchRoute,
  checkBiometricRateLimit,
  sha256Hex,
  verifyDeviceToken,
} from "../routes/api/public/biometric/punch";
import serverEntry from "../server";

function readWorkspaceFile(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const manifestRaw = readWorkspaceFile("public/manifest.webmanifest");
const swSource = readWorkspaceFile("public/sw.js");
const rootRouteSource = readWorkspaceFile("src/routes/__root.tsx");
const essMobileViewSource = readWorkspaceFile("src/components/ess/EssMobileView.tsx");
const biometricPunchSource = readWorkspaceFile("src/routes/api/public/biometric/punch.ts");
const serverSource = readWorkspaceFile("src/server.ts");
const dockerfileSource = readWorkspaceFile("Dockerfile");
const consolidatedMigrationSql = readWorkspaceFile(
  "supabase/migrations/20261216000000_consolidate_drizzle_security_deltas.sql",
);

/**
 * Evaluates `public/sw.js` in an isolated VM context so we can exercise its
 * actual `fetch` event interception & bypass rules behaviorally.
 */
function loadServiceWorkerHarness(origin = "https://madarx.example") {
  const listeners = new Map<string, Array<(event: any) => void>>();

  const mockSelf = {
    location: new URL(`${origin}/sw.js`),
    addEventListener(type: string, handler: (event: any) => void) {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
    skipWaiting: () => Promise.resolve(),
    clients: {
      claim: () => Promise.resolve(),
    },
  };

  const mockCaches = {
    open: async () => ({
      addAll: async () => undefined,
      put: async () => undefined,
    }),
    keys: async () => [],
    delete: async () => true,
    match: async () => undefined,
  };

  const context = vm.createContext({
    self: mockSelf,
    caches: mockCaches,
    URL,
    Headers,
    Request,
    Response,
    fetch: async () => new Response("ok", { status: 200 }),
  });

  vm.runInContext(swSource, context, { filename: "public/sw.js" });

  function dispatchFetch(requestLike: {
    url: string;
    method?: string;
    mode?: string;
    cache?: string;
    headers?: Record<string, string>;
  }): { intercepted: boolean; responsePromise: Promise<Response> | null } {
    const headers = new Headers(requestLike.headers ?? {});
    const req = {
      url: requestLike.url,
      method: requestLike.method ?? "GET",
      mode: requestLike.mode ?? "same-origin",
      cache: requestLike.cache ?? "default",
      headers,
    };

    let intercepted = false;
    let responsePromise: Promise<Response> | null = null;
    const event = {
      request: req,
      respondWith(promise: Promise<Response>) {
        intercepted = true;
        responsePromise = promise;
      },
    };

    for (const handler of listeners.get("fetch") ?? []) {
      handler(event);
    }
    return { intercepted, responsePromise };
  }

  return { dispatchFetch, listeners, context };
}

// ============================================================================
// 1. MOBILE PWA: MANIFEST, SERVICE WORKER BYPASS RULES & ROOT REGISTRATION
// ============================================================================

describe("Sprint 5 Track 3 — Mobile PWA Manifest, Service Worker & Root Wiring", () => {
  it("public/manifest.webmanifest parses as valid JSON with RTL Arabic standalone ESS config and existing icons", () => {
    const manifest = JSON.parse(manifestRaw) as {
      name: string;
      short_name: string;
      start_url: string;
      scope: string;
      display: string;
      dir: string;
      lang: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
      shortcuts?: Array<{ name: string; url: string }>;
    };

    expect(manifest.dir).toBe("rtl");
    expect(manifest.lang).toBe("ar");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/ess");
    expect(manifest.scope).toBe("/");
    expect(manifest.short_name).toBe("Focus HRMS");
    expect(manifest.name).toContain("Focus HRMS");
    expect(manifest.name).toContain("مدار إكس ERP");
    expect(manifest.theme_color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(manifest.background_color).toMatch(/^#[0-9a-fA-F]{6}$/);

    // Icons array must be non-empty, well-formed, include maskable 512x512, and exist under public/
    expect(Array.isArray(manifest.icons)).toBe(true);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    for (const icon of manifest.icons) {
      expect(icon.src.startsWith("/")).toBe(true);
      expect(icon.sizes).toMatch(/^\d+x\d+$/);
      expect(icon.type).toBe("image/png");
      const diskPath = resolve(process.cwd(), "public", icon.src.replace(/^\//, ""));
      expect(existsSync(diskPath), `Manifest icon missing on disk: ${icon.src}`).toBe(true);
    }

    const maskableIcon = manifest.icons.find((icon) => icon.purpose?.includes("maskable"));
    expect(maskableIcon).toBeDefined();
    expect(maskableIcon?.sizes).toBe("512x512");

    // Shortcuts include ESS
    expect(manifest.shortcuts?.some((s) => s.url === "/ess")).toBe(true);
  });

  it("public/sw.js strictly skips /api/, /auth/, /rest/v1/, Supabase, auth-header, and non-GET requests", () => {
    const { dispatchFetch } = loadServiceWorkerHarness("https://madarx.example");

    // 1. Sensitive path prefixes must never be intercepted
    const bypassedPaths = [
      "https://madarx.example/api/health",
      "https://madarx.example/api/public/biometric/punch",
      "https://madarx.example/api/cron/run",
      "https://madarx.example/auth/v1/token",
      "https://madarx.example/auth/callback",
      "https://madarx.example/rest/v1/employees",
      "https://madarx.example/rpc/get_employee",
      "https://madarx.example/storage/v1/object/employee-documents/a.pdf",
      "https://madarx.example/realtime/v1/websocket",
      "https://madarx.example/functions/v1/ai-proxy",
    ];
    for (const url of bypassedPaths) {
      expect(dispatchFetch({ url, method: "GET" }).intercepted, `SW must skip ${url}`).toBe(false);
    }

    // 2. Non-GET mutation methods must never be intercepted even on static/navigation paths
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]) {
      expect(
        dispatchFetch({ url: "https://madarx.example/ess", method, mode: "navigate" }).intercepted,
        `SW must skip ${method} requests`,
      ).toBe(false);
      expect(
        dispatchFetch({ url: "https://madarx.example/manifest.webmanifest", method }).intercepted,
        `SW must skip ${method} on static asset`,
      ).toBe(false);
    }

    // 3. Authenticated, no-store, cross-origin, and Supabase traffic must be skipped
    expect(
      dispatchFetch({
        url: "https://madarx.example/manifest.webmanifest",
        method: "GET",
        headers: { authorization: "Bearer secret-jwt" },
      }).intercepted,
    ).toBe(false);

    expect(
      dispatchFetch({
        url: "https://madarx.example/manifest.webmanifest",
        method: "GET",
        cache: "no-store",
      }).intercepted,
    ).toBe(false);

    expect(
      dispatchFetch({
        url: "https://xyzcompany.supabase.co/rest/v1/employees",
        method: "GET",
      }).intercepted,
    ).toBe(false);

    expect(
      dispatchFetch({
        url: "https://cdn.other-domain.com/app.js",
        method: "GET",
      }).intercepted,
    ).toBe(false);

    // 4. Same-origin GET static shell assets and navigation requests ARE handled
    expect(
      dispatchFetch({
        url: "https://madarx.example/manifest.webmanifest",
        method: "GET",
      }).intercepted,
    ).toBe(true);

    expect(
      dispatchFetch({
        url: "https://madarx.example/favicon.png",
        method: "GET",
      }).intercepted,
    ).toBe(true);

    expect(
      dispatchFetch({
        url: "https://madarx.example/ess",
        method: "GET",
        mode: "navigate",
      }).intercepted,
    ).toBe(true);

    // Verify source declares canonical bypass prefixes and RTL Arabic offline fallback
    expect(swSource).toContain('"/api/"');
    expect(swSource).toContain('"/auth/"');
    expect(swSource).toContain('"/rest/v1/"');
    expect(swSource).toContain('if (request.method !== "GET")');
    expect(swSource).toContain('<html lang="ar" dir="rtl">');
    expect(swSource).toContain('"Cache-Control": "no-store"');
  });

  it("src/routes/__root.tsx links /manifest.webmanifest and registers /sw.js safely in PROD only", () => {
    // Manifest link and matching theme-color meta in root head
    expect(rootRouteSource).toContain('{ rel: "manifest", href: "/manifest.webmanifest" }');
    expect(rootRouteSource).toContain('{ name: "theme-color", content: "#0f172a" }');
    expect(rootRouteSource).toContain('<html lang="ar" dir="rtl">');

    // PROD-gated, guarded, non-fatal SW registration with cleanup
    expect(rootRouteSource).toContain("if (!import.meta.env.PROD) return;");
    expect(rootRouteSource).toContain(
      'if (typeof window === "undefined" || typeof navigator === "undefined") return;',
    );
    expect(rootRouteSource).toContain('if (!("serviceWorker" in navigator)) return;');
    expect(rootRouteSource).toContain('navigator.serviceWorker.register("/sw.js", { scope: "/" })');
    expect(rootRouteSource).toContain('window.addEventListener("load", registerServiceWorker, { once: true })');
    expect(rootRouteSource).toContain('window.removeEventListener("load", registerServiceWorker)');
  });
});

// ============================================================================
// 2. HAVERSINE GPS DISTANCE & TRUTHFUL GEOFENCE UI IN EssMobileView.tsx
// ============================================================================

describe("Sprint 5 Track 3 — Haversine GPS Math & Truthful Geofence Display", () => {
  it("computeHaversineMeters returns 0m for identical points", () => {
    expect(computeHaversineMeters(24.7136, 46.6753, 24.7136, 46.6753)).toBe(0);
    expect(computeHaversineMeters(0, 0, 0, 0)).toBe(0);
    expect(computeHaversineMeters(-33.8688, 151.2093, -33.8688, 151.2093)).toBe(0);
  });

  it("computeHaversineMeters computes accurate known geodesic distances (0.001° lat ≈ 111m, 1° equator ≈ 111.2km, Riyadh–Jeddah)", () => {
    // 0.001° latitude delta anywhere on Earth is ~111.195m -> rounds to 111m
    const smallLatStep = computeHaversineMeters(24.7136, 46.6753, 24.7146, 46.6753);
    expect(smallLatStep).toBe(111);

    // 1° along the equator = 6,371,000 * (pi / 180) ≈ 111,195m
    const oneDegreeEquator = computeHaversineMeters(0, 0, 0, 1);
    expect(oneDegreeEquator).toBeGreaterThanOrEqual(111_190);
    expect(oneDegreeEquator).toBeLessThanOrEqual(111_200);

    // Riyadh (24.7136, 46.6753) to Jeddah (21.4858, 39.1925) is ~845–850 km
    const riyadhToJeddah = computeHaversineMeters(24.7136, 46.6753, 21.4858, 39.1925);
    expect(riyadhToJeddah).toBeGreaterThan(840_000);
    expect(riyadhToJeddah).toBeLessThan(855_000);
  });

  it("computeHaversineMeters is symmetric and returns NaN for non-finite inputs", () => {
    const pairs: Array<[number, number, number, number]> = [
      [24.7136, 46.6753, 24.7155, 46.6789],
      [21.4858, 39.1925, 26.4207, 50.0888],
      [-23.5505, -46.6333, 51.5074, -0.1278],
    ];

    for (const [lat1, lon1, lat2, lon2] of pairs) {
      expect(computeHaversineMeters(lat1, lon1, lat2, lon2)).toBe(
        computeHaversineMeters(lat2, lon2, lat1, lon1),
      );
    }

    expect(Number.isNaN(computeHaversineMeters(Number.NaN, 46.6753, 24.7136, 46.6753))).toBe(true);
    expect(Number.isNaN(computeHaversineMeters(24.7136, Number.POSITIVE_INFINITY, 24.7136, 46.6753))).toBe(true);
    expect(Number.isNaN(computeHaversineMeters(24.7136, 46.6753, Number.NEGATIVE_INFINITY, 46.6753))).toBe(true);
  });

  it("EssMobileView.tsx exports GPS_LOW_ACCURACY_WARNING_METERS = 150, reads real pos.coords.accuracy, and displays truthful geofence statuses", () => {
    expect(GPS_LOW_ACCURACY_WARNING_METERS).toBe(150);

    // Real browser Geolocation accuracy & distance calculation
    expect(essMobileViewSource).toContain("Math.round(pos.coords.accuracy)");
    expect(essMobileViewSource).toContain("computeHaversineMeters(");
    expect(essMobileViewSource).toContain("distanceMeters <= allowedRadiusMeters");
    expect(essMobileViewSource).toContain("gpsReading.accuracyMeters > GPS_LOW_ACCURACY_WARNING_METERS");

    // Low-accuracy warning banner & live accuracy readout
    expect(essMobileViewSource).toContain('data-testid="ess-gps-accuracy-badge"');
    expect(essMobileViewSource).toContain("دقة الإشارة: ±{gpsReading.accuracyMeters} متر");
    expect(essMobileViewSource).toContain('data-testid="ess-gps-low-accuracy-warning"');
    expect(essMobileViewSource).toContain("GPS_LOW_ACCURACY_WARNING_METERS");

    // Truthful geofence status badges (inside / outside / unconfigured / error) & distance readout
    expect(essMobileViewSource).toContain('data-testid="ess-geofence-status-badge"');
    expect(essMobileViewSource).toContain("داخل السياج الجغرافي");
    expect(essMobileViewSource).toContain("خارج السياج الجغرافي");
    expect(essMobileViewSource).toContain('data-testid="ess-gps-distance-readout"');
    expect(essMobileViewSource).toContain("{gpsReading.distanceMeters} متر من المقر المعتمد");
  });
});

// ============================================================================
// 3. BIOMETRIC PUNCH: SHA-256 DIGEST, TOKEN VERIFICATION & RATE LIMITER
// ============================================================================

describe("Sprint 5 Track 3 — Biometric Terminal SHA-256 Verification & Sliding-Window Rate Limit", () => {
  it("sha256Hex returns exact lowercase 64-char SHA-256 hex digests matching FIPS-180-4 & Node crypto", async () => {
    const emptyDigest = await sha256Hex("");
    expect(emptyDigest).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(emptyDigest).toMatch(/^[0-9a-f]{64}$/);

    const abcDigest = await sha256Hex("abc");
    expect(abcDigest).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

    const sampleToken = "madarx-zkteco-terminal-secret-2026!@#";
    const expectedNodeDigest = createHash("sha256").update(sampleToken, "utf8").digest("hex");
    const actualDigest = await sha256Hex(sampleToken);
    expect(actualDigest).toBe(expectedNodeDigest);
    expect(actualDigest).toHaveLength(64);
  });

  it("verifyDeviceToken validates against device_token_hash with constant-time legacy fallback", async () => {
    const secret = "terminal-secret-token-998877";
    const secretHash = await sha256Hex(secret);

    // 1. Preferred SHA-256 hash verification (including case/whitespace normalization on stored hash)
    expect(
      await verifyDeviceToken({ device_token_hash: secretHash, device_token: null }, secret),
    ).toBe(true);
    expect(
      await verifyDeviceToken(
        { device_token_hash: `  ${secretHash.toUpperCase()}  `, device_token: null },
        secret,
      ),
    ).toBe(true);
    expect(
      await verifyDeviceToken({ device_token_hash: secretHash, device_token: null }, "wrong-token"),
    ).toBe(false);
    expect(
      await verifyDeviceToken({ device_token_hash: secretHash, device_token: null }, ""),
    ).toBe(false);

    // 2. When device_token_hash is populated, legacy plaintext device_token must NOT bypass hash check
    expect(
      await verifyDeviceToken(
        { device_token_hash: secretHash, device_token: "old-plaintext-token" },
        "old-plaintext-token",
      ),
    ).toBe(false);

    // 3. Legacy fallback only when device_token_hash is absent/empty
    expect(
      await verifyDeviceToken(
        { device_token_hash: null, device_token: "legacy-token-abc" },
        "legacy-token-abc",
      ),
    ).toBe(true);
    expect(
      await verifyDeviceToken(
        { device_token_hash: "   ", device_token: "legacy-token-abc" },
        "legacy-token-xyz",
      ),
    ).toBe(false);
    expect(
      await verifyDeviceToken({ device_token_hash: null, device_token: null }, "any-token"),
    ).toBe(false);

    // Verify constant-time comparison helper is used in punch.ts
    expect(biometricPunchSource).toContain("function constantTimeTokenMatch(");
    expect(biometricPunchSource).toContain("constantTimeTokenMatch(storedHash, providedHash)");
    expect(biometricPunchSource).toContain("constantTimeTokenMatch(legacyToken, providedToken)");
  });

  it("checkBiometricRateLimit allows 60 punches/min, blocks the 61st with Retry-After, and resets after 60s", () => {
    expect(MAX_PUNCHES_PER_MINUTE).toBe(60);
    expect(RATE_LIMIT_WINDOW_MS).toBe(60_000);

    const store = new Map<string, number[]>();
    const t0 = 1_700_000_000_000;

    // Requests 1..60 within the 60-second window are all allowed
    for (let i = 1; i <= 60; i += 1) {
      const res = checkBiometricRateLimit("device:term-01", { now: t0 + i * 100, store });
      expect(res.allowed, `Request #${i} should be allowed`).toBe(true);
      expect(res.limit).toBe(60);
      expect(res.remaining).toBe(60 - i);
      expect(res.retryAfterSeconds).toBe(0);
    }

    // 61st request within the same window is blocked with positive retryAfterSeconds
    const blocked = checkBiometricRateLimit("device:term-01", { now: t0 + 10_000, store });
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.limit).toBe(60);
    // Oldest punch was at t0 + 100; window expires at t0 + 60_100 -> 50.1s -> ceil = 51s
    expect(blocked.retryAfterSeconds).toBe(51);

    // Different device key is completely isolated and still allowed
    const otherDevice = checkBiometricRateLimit("device:term-02", { now: t0 + 10_000, store });
    expect(otherDevice.allowed).toBe(true);
    expect(otherDevice.remaining).toBe(59);

    // Once the oldest punch ages past 60,000ms, a new punch is allowed again
    const afterExpiry = checkBiometricRateLimit("device:term-01", {
      now: t0 + 60_101,
      store,
    });
    expect(afterExpiry.allowed).toBe(true);
    expect(afterExpiry.retryAfterSeconds).toBe(0);
  });

  it("biometric POST handler returns HTTP 429 with Retry-After and rate-limit headers on the 61st request", async () => {
    const handlers = (
      BiometricPunchRoute as unknown as {
        options?: { server?: { handlers?: { POST?: (ctx: { request: Request }) => Promise<Response> } } };
      }
    ).options?.server?.handlers;

    expect(handlers?.POST).toBeTypeOf("function");

    const uniqueDeviceId = `qa-track3-ratelimit-${Date.now()}`;
    const makeRequest = () =>
      new Request("https://madarx.example/api/public/biometric/punch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // Missing token/employee_no returns 400 after rate-limit check without touching Supabase
        body: JSON.stringify({ device_id: uniqueDeviceId }),
      });

    for (let i = 1; i <= 60; i += 1) {
      const res = await handlers!.POST!({ request: makeRequest() });
      expect(res.status, `Request #${i} should pass rate limiter`).toBe(400);
    }

    const throttled = await handlers!.POST!({ request: makeRequest() });
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get("cache-control")).toBe("no-store");
    expect(throttled.headers.get("x-content-type-options")).toBe("nosniff");
    expect(throttled.headers.get("x-ratelimit-limit")).toBe("60");
    expect(throttled.headers.get("x-ratelimit-remaining")).toBe("0");

    const retryAfterHeader = Number(throttled.headers.get("retry-after"));
    expect(Number.isFinite(retryAfterHeader)).toBe(true);
    expect(retryAfterHeader).toBeGreaterThanOrEqual(1);
    expect(retryAfterHeader).toBeLessThanOrEqual(60);

    const payload = (await throttled.json()) as {
      error: string;
      retry_after_seconds: number;
    };
    expect(payload.error).toBe("rate limit exceeded");
    expect(payload.retry_after_seconds).toBe(retryAfterHeader);
  });
});

// ============================================================================
// 4. /api/health ENDPOINT, DOCKERFILE HEALTHCHECK & CONSOLIDATED MIGRATION
// ============================================================================

describe("Sprint 5 Track 3 — /api/health, Dockerfile & Consolidated Security Migration", () => {
  it("src/server.ts serves GET and HEAD /api/health with { ok: true, service: 'madarx-hrms' } and cache-control: no-store", async () => {
    const getResponse = await serverEntry.fetch(
      new Request("http://localhost:3000/api/health", { method: "GET" }),
      {},
      {},
    );

    expect(getResponse.status).toBe(200);
    expect(getResponse.headers.get("cache-control")).toBe("no-store");
    expect(getResponse.headers.get("content-type")).toContain("application/json");
    expect(getResponse.headers.get("x-content-type-options")).toBe("nosniff");

    const body = (await getResponse.json()) as {
      ok: boolean;
      service: string;
      timestamp: string;
    };
    expect(body.ok).toBe(true);
    expect(body.service).toBe("madarx-hrms");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);

    // HEAD probe also returns 200 with no-store and empty body
    const headResponse = await serverEntry.fetch(
      new Request("http://localhost:3000/api/health", { method: "HEAD" }),
      {},
      {},
    );
    expect(headResponse.status).toBe(200);
    expect(headResponse.headers.get("cache-control")).toBe("no-store");
    expect(await headResponse.text()).toBe("");

    expect(serverSource).toContain('url.pathname === "/api/health"');
    expect(serverSource).toContain('"cache-control": "no-store"');
  });

  it("Dockerfile configures Node standalone Nitro preset, non-root runner, and /api/health HEALTHCHECK", () => {
    expect(dockerfileSource).toContain("ARG NITRO_PRESET=node-server");
    expect(dockerfileSource).toContain("USER madarx");
    expect(dockerfileSource).toContain("EXPOSE 3000");
    expect(dockerfileSource).toMatch(
      /HEALTHCHECK[^\n]*\n\s*CMD\s+curl\s+-fsS\s+http:\/\/localhost:3000\/api\/health\s+\|\|\s+exit\s+1/,
    );
    expect(dockerfileSource).toContain('CMD ["node", ".output/server/index.mjs"]');
  });

  it("20261216000000_consolidate_drizzle_security_deltas.sql adds device_token_hash idempotently and enforces security invariants", () => {
    // Transaction wrapper
    expect(consolidatedMigrationSql).toMatch(/^\s*BEGIN;/m);
    expect(consolidatedMigrationSql).toMatch(/^\s*COMMIT;/m);

    // 1. Idempotent biometric device_token_hash column & partial lookup index
    expect(consolidatedMigrationSql).toContain("to_regclass('public.biometric_devices') IS NOT NULL");
    expect(consolidatedMigrationSql).toContain("ADD COLUMN IF NOT EXISTS device_token_hash text;");
    expect(consolidatedMigrationSql).toContain(
      "CREATE INDEX IF NOT EXISTS idx_biometric_devices_token_hash",
    );
    expect(consolidatedMigrationSql).toContain("WHERE device_token_hash IS NOT NULL;");

    // 2. private_sec.current_user_is_org_member() requires non-null company_id (signup row != org member)
    expect(consolidatedMigrationSql).toContain("CREATE SCHEMA IF NOT EXISTS private_sec;");
    expect(consolidatedMigrationSql).toContain("CREATE OR REPLACE FUNCTION private_sec.current_user_is_org_member()");
    expect(consolidatedMigrationSql).toContain("SECURITY DEFINER");
    expect(consolidatedMigrationSql).toContain("SET search_path = public, pg_temp");
    expect(consolidatedMigrationSql).toContain("WHERE e.user_id = auth.uid()");
    expect(consolidatedMigrationSql).toContain("AND e.company_id IS NOT NULL");
    expect(consolidatedMigrationSql).toContain(
      "REVOKE ALL ON FUNCTION private_sec.current_user_is_org_member() FROM PUBLIC, anon;",
    );

    // 3. Block direct client file_access_audit inserts in public.audit_events
    expect(consolidatedMigrationSql).toContain("DROP POLICY IF EXISTS audit_events_insert ON public.audit_events;");
    expect(consolidatedMigrationSql).toContain("CREATE POLICY audit_events_insert ON public.audit_events");
    expect(consolidatedMigrationSql).toContain(
      "COALESCE(entity_type, '') NOT IN ('file_object', 'file_objects', 'file')",
    );
    expect(consolidatedMigrationSql).toContain("COALESCE(action, '') NOT LIKE 'file\\_%'");

    // 4. Hardened log_file_download_access & finalize_file_replacement RPCs
    expect(consolidatedMigrationSql).toContain("CREATE OR REPLACE FUNCTION public.log_file_download_access(");
    expect(consolidatedMigrationSql).toContain("IF v_type NOT IN ('view', 'download', 'preview', 'print') THEN");
    expect(consolidatedMigrationSql).toContain(
      "REVOKE ALL ON FUNCTION public.log_file_download_access(uuid, text) FROM PUBLIC, anon;",
    );
    expect(consolidatedMigrationSql).toContain("CREATE OR REPLACE FUNCTION public.finalize_file_replacement(");
    expect(consolidatedMigrationSql).toContain("USING ERRCODE = '42501'");
    expect(consolidatedMigrationSql).toContain(
      "REVOKE ALL ON FUNCTION public.finalize_file_replacement(uuid, uuid) FROM PUBLIC, anon;",
    );

    // 5. Restrictive reference-data read guards (sign-in alone never grants read access)
    for (const tableName of [
      "public.reference_lists",
      "public.expense_categories",
      "public.approval_chains",
      "public.org_settings",
      "public.job_openings",
    ]) {
      expect(consolidatedMigrationSql).toContain(`to_regclass('${tableName}') IS NOT NULL`);
      expect(consolidatedMigrationSql).toContain(`ON ${tableName}`);
    }
    expect(consolidatedMigrationSql).toContain("AS RESTRICTIVE FOR SELECT TO authenticated");

    // 6. Storage bucket ownership binding for app buckets
    expect(consolidatedMigrationSql).toContain("DROP POLICY IF EXISTS \"app_buckets_read\" ON storage.objects;");
    expect(consolidatedMigrationSql).toContain("DROP POLICY IF EXISTS \"app_buckets_insert\" ON storage.objects;");
    expect(consolidatedMigrationSql).toContain(
      "AND (private_sec.current_user_is_hr() OR owner_id = (SELECT auth.uid())::text)",
    );
    expect(consolidatedMigrationSql).toContain(
      "OR (bucket_id <> 'company-documents' AND owner_id = (SELECT auth.uid())::text)",
    );
  });
});
