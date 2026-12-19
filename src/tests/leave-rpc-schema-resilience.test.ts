import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

type QueryResult = { data: any; error: { message: string; code?: string } | null };

const mockState = vi.hoisted(() => {
  const tableResponses = new Map<string, QueryResult[]>();
  const rpcMock = vi.fn<
    (fn: string, params: Record<string, unknown>) => Promise<QueryResult>
  >(async () => ({ data: null, error: null }));
  const mutations: Array<{ table: string; op: string; payload: unknown }> = [];

  function nextTableResponse(table: string): QueryResult {
    const queue = tableResponses.get(table);
    if (queue && queue.length > 0) {
      return queue.length === 1 ? queue[0] : queue.shift()!;
    }
    return { data: [], error: null };
  }

  function makeChain(table: string, op = "select", payload?: unknown) {
    if (op !== "select") {
      mutations.push({ table, op, payload });
    }
    const chain: Record<string, any> = {
      select: () => chain,
      insert: (p: unknown) => makeChain(table, "insert", p),
      update: (p: unknown) => makeChain(table, "update", p),
      delete: () => makeChain(table, "delete"),
      eq: () => chain,
      neq: () => chain,
      in: () => chain,
      or: () => chain,
      gt: () => chain,
      gte: () => chain,
      lte: () => chain,
      limit: () => chain,
      order: () => chain,
      maybeSingle: () => Promise.resolve(nextTableResponse(table)),
      single: () => Promise.resolve(nextTableResponse(table)),
      then: (resolveFn: (v: QueryResult) => unknown, rejectFn?: (e: unknown) => unknown) =>
        Promise.resolve(nextTableResponse(table)).then(resolveFn, rejectFn),
    };
    return chain;
  }

  const fakeClient = {
    rest: { rpc: rpcMock },
    rpc(fn: string, params: Record<string, unknown>) {
      return this.rest.rpc(fn, params);
    },
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: "user-1" } },
        error: null,
      })),
    },
    from(table: string) {
      return makeChain(table);
    },
  };

  return { tableResponses, rpcMock, mutations, fakeClient };
});

vi.mock("../lib/data/enterprise-client", () => ({
  enterpriseSupabase: mockState.fakeClient,
}));

vi.mock("../integrations/supabase/client", () => ({
  supabase: mockState.fakeClient,
}));

import {
  fetchCompanyLeaveBalancesRecord,
  fetchMyLeaveBalancesRecord,
  fetchTeamLeaveCalendarRecord,
  resubmitLeaveRequestRecord,
  runLeaveAccrualRecord,
  runLeaveCarryoverExpiryRecord,
  runLeaveCarryoverRecord,
} from "../lib/data/operational-repository";

const PGRST202_ERROR = (fn: string) => ({
  data: null,
  error: {
    code: "PGRST202",
    message: `Could not find the function public.${fn} in the schema cache`,
  },
});

describe("Leave RPC PGRST202 schema resilience & security contracts", () => {
  beforeEach(() => {
    mockState.tableResponses.clear();
    mockState.mutations.length = 0;
    mockState.rpcMock.mockReset();
  });

  it("runLeaveAccrualRecord falls back cleanly with truthful message when 0 leave types exist", async () => {
    mockState.rpcMock.mockResolvedValueOnce(PGRST202_ERROR("run_leave_accrual"));
    mockState.tableResponses.set("leave_types", [{ data: [], error: null }]);

    const res = (await runLeaveAccrualRecord(2026, undefined, undefined, "comp-1")) as {
      ok: boolean;
      total_processed: number;
      message: string;
    };
    expect(res.ok).toBe(true);
    expect(res.total_processed).toBe(0);
    expect(res.message).toContain("لا توجد أنواع إجازات");
  });

  it("runLeaveCarryoverRecord falls back cleanly on PGRST202 and respects carryover_limit_days", async () => {
    mockState.rpcMock.mockResolvedValueOnce(PGRST202_ERROR("run_leave_carryover"));
    mockState.tableResponses.set("leave_types", [
      {
        data: [{ id: "lt-annual", max_days_per_year: 21, max_days: 21, carryover_limit_days: 5 }],
        error: null,
      },
    ]);
    mockState.tableResponses.set("leave_balances", [
      {
        data: [
          {
            id: "bal-2025",
            employee_id: "emp-1",
            leave_type_id: "lt-annual",
            annual_entitlement: 21,
            accrued_days: 21,
            used_days: 12,
            reserved_days: 0,
            carried_over_days: 0,
            carried_over_used_days: 0,
            balance: 9,
          },
        ],
        error: null,
      },
      { data: [], error: null }, // target year existing rows
      { data: null, error: null }, // source update
      { data: null, error: null }, // target insert
    ]);

    const res = (await runLeaveCarryoverRecord(2025, 2026, undefined, "comp-1")) as {
      ok: boolean;
      employees_processed: number;
      total_carried: number;
      total_expired: number;
    };
    expect(res.ok).toBe(true);
    expect(res.employees_processed).toBe(1);
    expect(res.total_carried).toBe(5);
    expect(res.total_expired).toBe(4);
    expect(mockState.mutations.some((m) => m.table === "leave_balances" && m.op === "insert")).toBe(
      true,
    );
  });

  it("runLeaveCarryoverRecord handles missing carryover_limit_days column gracefully without crashing", async () => {
    mockState.rpcMock.mockResolvedValueOnce(PGRST202_ERROR("run_leave_carryover"));
    mockState.tableResponses.set("leave_types", [
      {
        data: null,
        error: { code: "PGRST204", message: "Could not find the 'carryover_limit_days' column" },
      },
      { data: [], error: null },
    ]);

    const res = (await runLeaveCarryoverRecord(2025, 2026, undefined, "comp-1")) as {
      ok: boolean;
      employees_processed: number;
    };
    expect(res.ok).toBe(true);
    expect(res.employees_processed).toBe(0);
  });

  it("runLeaveCarryoverExpiryRecord falls back cleanly on PGRST202 when column or balances are absent", async () => {
    mockState.rpcMock.mockResolvedValueOnce(PGRST202_ERROR("run_leave_carryover_expiry"));
    mockState.tableResponses.set("leave_types", [
      {
        data: null,
        error: { code: "PGRST204", message: "Could not find the 'carryover_expiry_months' column" },
      },
    ]);

    const res = await runLeaveCarryoverExpiryRecord(2026, "2026-12-19", "comp-1");
    expect(res.success).toBe(true);
    expect(res.processedCount).toBe(0);
    expect(res.expiredDaysTotal).toBe(0);
  });

  it("fetchMyLeaveBalancesRecord, fetchCompanyLeaveBalancesRecord, fetchTeamLeaveCalendarRecord, and resubmitLeaveRequestRecord fall back on PGRST202", async () => {
    // 1. My balances
    mockState.rpcMock.mockResolvedValueOnce(PGRST202_ERROR("get_my_leave_balances"));
    mockState.tableResponses.set("employees", [{ data: { id: "emp-1", company_id: "comp-1" }, error: null }]);
    mockState.tableResponses.set("leave_types", [{ data: [], error: null }]);
    expect(await fetchMyLeaveBalancesRecord(2026)).toEqual([]);

    // 2. Company balances with departmentId filter (takes RPC branch first)
    mockState.rpcMock.mockResolvedValueOnce(PGRST202_ERROR("get_company_leave_balances"));
    mockState.tableResponses.set("leave_balances", [{ data: [], error: null }]);
    expect(await fetchCompanyLeaveBalancesRecord(2026, "dept-1", "comp-1")).toEqual([]);

    // 3. Team calendar
    mockState.rpcMock.mockResolvedValueOnce(PGRST202_ERROR("get_team_leave_calendar"));
    mockState.tableResponses.set("requests", [{ data: [], error: null }]);
    expect(await fetchTeamLeaveCalendarRecord("2026-12-01", "2026-12-31")).toEqual([]);

    // 4. Resubmit leave request
    mockState.rpcMock.mockResolvedValueOnce(PGRST202_ERROR("resubmit_leave_request"));
    mockState.tableResponses.set("requests", [
      { data: { id: "req-1", reference: "LV-100", days: 3 }, error: null },
    ]);
    const resub = await resubmitLeaveRequestRecord({
      requestId: "req-1",
      startDate: "2026-12-20",
      endDate: "2026-12-22",
      reason: "تم التعديل",
    });
    expect(resub.success).toBe(true);
    expect(resub.reference).toBe("LV-100");
  });

  it("NEVER swallows 42501 authorization or 22023 validation errors", async () => {
    for (const [fnName, invoke] of [
      ["run_leave_accrual", () => runLeaveAccrualRecord(2026, undefined, undefined, "comp-1")],
      ["run_leave_carryover", () => runLeaveCarryoverRecord(2025, 2026, undefined, "comp-1")],
      ["run_leave_carryover_expiry", () => runLeaveCarryoverExpiryRecord(2026, undefined, "comp-1")],
      ["get_my_leave_balances", () => fetchMyLeaveBalancesRecord(2026)],
      ["get_company_leave_balances", () => fetchCompanyLeaveBalancesRecord(2026, "dept-1", "comp-1")],
      ["get_team_leave_calendar", () => fetchTeamLeaveCalendarRecord("2026-12-01", "2026-12-31")],
      [
        "resubmit_leave_request",
        () =>
          resubmitLeaveRequestRecord({
            requestId: "req-1",
            startDate: "2026-12-20",
            endDate: "2026-12-22",
            reason: "سبب",
          }),
      ],
    ] as const) {
      mockState.rpcMock.mockResolvedValueOnce({
        data: null,
        error: { code: "42501", message: `unauthorized ${fnName}` },
      });
      await expect(invoke()).rejects.toThrow(`unauthorized ${fnName}`);

      mockState.rpcMock.mockResolvedValueOnce({
        data: null,
        error: { code: "22023", message: `invalid ${fnName}` },
      });
      await expect(invoke()).rejects.toThrow(`invalid ${fnName}`);
    }
  });

  it("Drizzle migration 0020 defines all 8 hardened leave RPCs, strict RLS, and is registered in journal", () => {
    const sqlPath = resolve(
      process.cwd(),
      "drizzle/migrations/0020_restore_leave_accrual_carryover_rpcs.sql",
    );
    const sql = readFileSync(sqlPath, "utf8");

    for (const fn of [
      "run_leave_accrual",
      "run_leave_carryover",
      "run_leave_carryover_expiry",
      "get_my_leave_balances",
      "get_company_leave_balances",
      "get_team_leave_calendar",
      "resubmit_leave_request",
      "stage_leave_attachment",
    ]) {
      expect(sql).toContain(`CREATE OR REPLACE FUNCTION public.${fn}(`);
      expect(sql).toContain(`REVOKE ALL ON FUNCTION public.${fn}(`);
      expect(sql).toContain(`GRANT EXECUTE ON FUNCTION public.${fn}(`);
    }

    const sqlNoComments = sql
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
    expect(sql).toContain("SET search_path = public, pg_temp");
    expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
    expect(sqlNoComments).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(sqlNoComments).not.toMatch(/WITH CHECK\s*\(\s*true\s*\)/i);

    const journal = JSON.parse(
      readFileSync(resolve(process.cwd(), "drizzle/migrations/meta/_journal.json"), "utf8"),
    ) as { entries: Array<{ idx: number; tag: string }> };
    expect(
      journal.entries.some(
        (e) => e.idx === 20 && e.tag === "0020_restore_leave_accrual_carryover_rpcs",
      ),
    ).toBe(true);
  });
});
