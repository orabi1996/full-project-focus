import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

type QueryResult = {
  data: any;
  error: { message: string; code?: string; details?: string; hint?: string } | null;
  count?: number | null;
};

const mockState = vi.hoisted(() => {
  const tableResponses = new Map<string, QueryResult[]>();
  const rpcMock = vi.fn<
    (fn: string, params?: Record<string, unknown>) => Promise<QueryResult>
  >(async () => ({ data: null, error: null }));
  const fromCalls: string[] = [];
  const authGetUserMock = vi.fn(async () => ({
    data: { user: { id: "user-1" } },
    error: null,
  }));

  function nextTableResponse(table: string): QueryResult {
    const queue = tableResponses.get(table);
    if (queue && queue.length > 0) {
      return queue.length === 1 ? queue[0] : queue.shift()!;
    }
    return { data: [], error: null, count: 0 };
  }

  function makeChain(table: string) {
    const chain: Record<string, any> = {
      select: () => chain,
      insert: () => chain,
      update: () => chain,
      upsert: () => chain,
      delete: () => chain,
      eq: () => chain,
      neq: () => chain,
      in: () => chain,
      is: () => chain,
      or: () => chain,
      gt: () => chain,
      gte: () => chain,
      lt: () => chain,
      lte: () => chain,
      ilike: () => chain,
      limit: () => chain,
      range: () => chain,
      order: () => chain,
      maybeSingle: () => Promise.resolve(nextTableResponse(table)),
      single: () => Promise.resolve(nextTableResponse(table)),
      then: (
        resolveFn: (v: QueryResult) => unknown,
        rejectFn?: (e: unknown) => unknown,
      ) => Promise.resolve(nextTableResponse(table)).then(resolveFn, rejectFn),
    };
    return chain;
  }

  const fakeClient = {
    rpc: rpcMock,
    auth: {
      getUser: authGetUserMock,
    },
    from(table: string) {
      fromCalls.push(table);
      return makeChain(table);
    },
  };

  return { tableResponses, rpcMock, fromCalls, authGetUserMock, fakeClient };
});

vi.mock("../integrations/supabase/client", () => ({
  supabase: mockState.fakeClient,
}));

import { closeAttendancePeriodRecord } from "../lib/data/attendance-repository";
import { createRosterPeriod } from "../lib/data/shifts-repository";
import { fetchAuthenticatedEmployeeContextServer } from "../lib/data/ess-repository";
import { fetchExecutiveKpisServer } from "../lib/data/reports-repository";
import { AppMutationError } from "../lib/data/reliable-mutation";

const DATA_DIR = resolve(process.cwd(), "src/lib/data");

const WAVE2_REPOSITORIES = [
  "ess-repository.ts",
  "workflow-repository.ts",
  "payroll-repository.ts",
  "attendance-repository.ts",
  "shifts-repository.ts",
  "reports-repository.ts",
  "recruitment-repository.ts",
  "workforce-planning-repository.ts",
  "integrations-repository.ts",
  "loans-repository.ts",
  "expenses-repository.ts",
  "separation-repository.ts",
  "documents-repository.ts",
  "assets-repository.ts",
] as const;

function readRepoSource(filename: string): string {
  return readFileSync(resolve(DATA_DIR, filename), "utf8");
}

function extractFunctionBlock(source: string, fnName: string): string {
  const startMatch = new RegExp(`function\\s+${fnName}\\s*\\(`).exec(source);
  if (!startMatch) return "";
  // Skip past the parameter list (...) before locating the function body '{'
  let parenIdx = source.indexOf("(", startMatch.index);
  if (parenIdx === -1) return "";
  let parenDepth = 0;
  let paramsEnd = -1;
  for (let i = parenIdx; i < source.length; i += 1) {
    if (source[i] === "(") parenDepth += 1;
    else if (source[i] === ")") {
      parenDepth -= 1;
      if (parenDepth === 0) {
        paramsEnd = i;
        break;
      }
    }
  }
  if (paramsEnd === -1) return "";
  const openBrace = source.indexOf("{", paramsEnd);
  if (openBrace === -1) return "";
  let depth = 0;
  for (let i = openBrace; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(startMatch.index, i + 1);
      }
    }
  }
  return "";
}

describe("Wave 2 Static Repository Contracts & Schema-Resilience Guards", () => {
  it("ai-repository.ts calls get_ai_dashboard_kpis_atomic (not orphan get_ai_dashboard_kpis) and has zero fake KPI defaults", () => {
    const aiRepo = readRepoSource("ai-repository.ts");

    expect(aiRepo).toContain("get_ai_dashboard_kpis_atomic");
    expect(aiRepo).not.toMatch(/\bget_ai_dashboard_kpis\b(?!_atomic)/);
    expect(aiRepo).not.toMatch(/\b284\b/);
    expect(aiRepo).not.toMatch(/\b94200\b/);
    expect(aiRepo).not.toMatch(/\b98\.4\b/);
  });

  it("shifts-repository.ts contains zero references to orphan non-existent view vw_effective_published_schedules", () => {
    const shiftsRepo = readRepoSource("shifts-repository.ts");
    expect(shiftsRepo).not.toContain("vw_effective_published_schedules");
  });

  it("integrations-repository.ts contains zero references to hardcoded test_secret_key_madarx", () => {
    const integrationsRepo = readRepoSource("integrations-repository.ts");
    expect(integrationsRepo).not.toContain("test_secret_key_madarx");
  });

  it("all 14 Wave 2 repositories implement a strict PGRST202/PGRST205 guard that explicitly excludes 42501 and 22023", () => {
    for (const repoFile of WAVE2_REPOSITORIES) {
      const src = readRepoSource(repoFile);
      const guardBlock = extractFunctionBlock(src, "isMissingRpcOrTableError");

      expect(
        guardBlock.length,
        `${repoFile} must define isMissingRpcOrTableError()`,
      ).toBeGreaterThan(0);

      expect(guardBlock, `${repoFile} guard must handle PGRST202`).toContain('"PGRST202"');
      expect(guardBlock, `${repoFile} guard must handle PGRST205`).toContain('"PGRST205"');

      // Either directly inside isMissingRpcOrTableError or via isProtectedNonFallbackErrorCode
      const helperBlock = extractFunctionBlock(src, "isProtectedNonFallbackErrorCode");
      const exclusionScope =
        helperBlock && guardBlock.includes("isProtectedNonFallbackErrorCode")
          ? `${guardBlock}\n${helperBlock}`
          : guardBlock;

      expect(
        exclusionScope,
        `${repoFile} guard must explicitly exclude authorization error 42501`,
      ).toContain('"42501"');

      expect(
        exclusionScope,
        `${repoFile} guard must explicitly exclude validation error 22023`,
      ).toContain('"22023"');
    }
  });
});

describe("Wave 2 Runtime Behavioral Resilience: 42501 & 22023 Are NEVER Swallowed by PGRST202 Fallbacks", () => {
  beforeEach(() => {
    mockState.tableResponses.clear();
    mockState.fromCalls.length = 0;
    mockState.rpcMock.mockReset();
    mockState.authGetUserMock.mockClear();
  });

  it("attendance-repository: closeAttendancePeriodRecord NEVER swallows 42501/22023 and falls back only on PGRST202", async () => {
    // 1. 42501 authorization error must throw immediately with zero table fallback
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "غير مصرح بإغلاق فترة الحضور" },
    });

    await expect(closeAttendancePeriodRecord("period-1")).rejects.toMatchObject({
      name: "AppMutationError",
      kind: "authorization",
      message: "غير مصرح بإغلاق فترة الحضور",
    });
    expect(mockState.fromCalls).toHaveLength(0);

    // 2. 22023 validation error must throw immediately with zero table fallback
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "22023", message: "الفترة مغلقة مسبقاً" },
    });

    await expect(closeAttendancePeriodRecord("period-1")).rejects.toBeInstanceOf(AppMutationError);
    expect(mockState.fromCalls).toHaveLength(0);

    // 3. PGRST202 missing RPC falls back cleanly to attendance_periods table update
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "PGRST202",
        message: "Could not find the function public.close_attendance_period in the schema cache",
      },
    });
    mockState.tableResponses.set("attendance_periods", [{ data: { id: "period-1" }, error: null }]);

    const res = await closeAttendancePeriodRecord("period-1");
    expect(res).toEqual({ ok: true, snapshotsCount: 0 });
    expect(mockState.fromCalls).toEqual(["attendance_periods"]);
  });

  it("shifts-repository: createRosterPeriod NEVER swallows 42501/22023 and falls back only on PGRST202", async () => {
    const payload = {
      companyId: "comp-1",
      name: "جدول ديسمبر 2026",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      timezone: "Asia/Riyadh",
    };

    // 1. 42501 authorization error must throw immediately without touching roster_periods
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "غير مصرح بإنشاء فترة جدولة" },
    });

    await expect(createRosterPeriod(payload)).rejects.toMatchObject({
      name: "AppMutationError",
      kind: "authorization",
      message: "غير مصرح بإنشاء فترة جدولة",
    });
    expect(mockState.fromCalls).toHaveLength(0);

    // 2. 22023 validation error must throw immediately without touching roster_periods
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "22023", message: "تداخل في تواريخ فترة الجدولة" },
    });

    await expect(createRosterPeriod(payload)).rejects.toMatchObject({
      name: "AppMutationError",
      kind: "validation",
    });
    expect(mockState.fromCalls).toHaveLength(0);

    // 3. PGRST202 falls back cleanly to roster_periods insert
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "PGRST202",
        message: "Could not find the function public.create_roster_period in the schema cache",
      },
    });
    mockState.tableResponses.set("roster_periods", [
      {
        data: {
          id: "rp-1",
          company_id: "comp-1",
          name: "جدول ديسمبر 2026",
          period_start: "2026-12-01",
          period_end: "2026-12-31",
          timezone: "Asia/Riyadh",
          status: "draft",
          version: 1,
        },
        error: null,
      },
    ]);

    const created = await createRosterPeriod(payload);
    expect(created.id).toBe("rp-1");
    expect(created.name).toBe("جدول ديسمبر 2026");
    expect(mockState.fromCalls).toEqual(["roster_periods"]);
  });

  it("ess-repository: fetchAuthenticatedEmployeeContextServer NEVER swallows 42501/22023 and falls back only on PGRST202", async () => {
    // 1. 42501 authorization error must reject without invoking fallback auth/employees queries
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "unauthorized ess context" },
    });

    await expect(fetchAuthenticatedEmployeeContextServer("comp-1")).rejects.toThrow(
      "unauthorized ess context",
    );
    expect(mockState.fromCalls).toHaveLength(0);
    expect(mockState.authGetUserMock).not.toHaveBeenCalled();

    // 2. 22023 validation error must reject without invoking fallback queries
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "22023", message: "invalid company_id" },
    });

    await expect(fetchAuthenticatedEmployeeContextServer("comp-1")).rejects.toThrow(
      "invalid company_id",
    );
    expect(mockState.fromCalls).toHaveLength(0);

    // 3. PGRST202 falls back cleanly to auth.getUser() + employees table
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "PGRST202",
        message: "Could not find the function public.get_authenticated_employee_context in the schema cache",
      },
    });
    mockState.tableResponses.set("employees", [
      {
        data: {
          id: "emp-1",
          company_id: "comp-1",
          employee_no: "EMP-101",
          full_name: "فيصل الحارثي",
          email: "faisal@example.com",
          status: "active",
          department_id: null,
          manager_id: null,
        },
        error: null,
      },
      { data: [], error: null, count: 0 },
    ]);

    const ctx = await fetchAuthenticatedEmployeeContextServer("comp-1");
    expect(ctx.found).toBe(true);
    expect(ctx.employee?.id).toBe("emp-1");
    expect(mockState.authGetUserMock).toHaveBeenCalledTimes(1);
    expect(mockState.fromCalls).toContain("employees");
  });

  it("reports-repository: fetchExecutiveKpisServer NEVER swallows 42501/22023 and falls back only on PGRST202", async () => {
    // 1. 42501 authorization error must reject without reading fallback baseline tables
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "permission denied for executive KPIs" },
    });

    await expect(
      fetchExecutiveKpisServer("comp-1", "2026-12-01", "2026-12-31"),
    ).rejects.toMatchObject({
      code: "42501",
      message: "permission denied for executive KPIs",
    });
    expect(mockState.fromCalls).toHaveLength(0);

    // 2. 22023 validation error must reject without reading fallback baseline tables
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "22023", message: "invalid report date range" },
    });

    await expect(
      fetchExecutiveKpisServer("comp-1", "2026-12-31", "2026-12-01"),
    ).rejects.toMatchObject({
      code: "22023",
      message: "invalid report date range",
    });
    expect(mockState.fromCalls).toHaveLength(0);

    // 3. PGRST202 falls back cleanly to live baseline table aggregates
    mockState.rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "PGRST202",
        message: "Could not find the function public.get_executive_kpis in the schema cache",
      },
    });
    mockState.tableResponses.set("employees", [
      {
        data: [
          {
            id: "emp-1",
            status: "active",
            nationality: "سعودي",
            hire_date: "2026-12-05",
            exit_date: null,
          },
        ],
        error: null,
      },
    ]);

    const kpis = await fetchExecutiveKpisServer("comp-1", "2026-12-01", "2026-12-31");
    expect(kpis.companyId).toBe("comp-1");
    expect(kpis.totalHeadcount).toBe(1);
    expect(kpis.saudiCount).toBe(1);
    expect(mockState.fromCalls).toContain("employees");
  });

  it("42501 code takes absolute precedence even when error message contains deceptive 'schema cache' text", async () => {
    const deceptive42501 = {
      data: null,
      error: {
        code: "42501",
        message: "Could not find the function in the schema cache — access denied",
      },
    };

    mockState.rpcMock.mockResolvedValueOnce(deceptive42501);
    await expect(closeAttendancePeriodRecord("period-9")).rejects.toMatchObject({
      kind: "authorization",
    });

    mockState.rpcMock.mockResolvedValueOnce(deceptive42501);
    await expect(
      createRosterPeriod({
        companyId: "comp-1",
        name: "Test",
        startDate: "2026-12-01",
        endDate: "2026-12-10",
      }),
    ).rejects.toMatchObject({
      kind: "authorization",
    });

    mockState.rpcMock.mockResolvedValueOnce(deceptive42501);
    await expect(fetchAuthenticatedEmployeeContextServer("comp-1")).rejects.toThrow(
      "access denied",
    );

    mockState.rpcMock.mockResolvedValueOnce(deceptive42501);
    await expect(
      fetchExecutiveKpisServer("comp-1", "2026-12-01", "2026-12-31"),
    ).rejects.toMatchObject({
      code: "42501",
    });

    expect(mockState.fromCalls).toHaveLength(0);
  });
});
