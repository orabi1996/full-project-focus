import { describe, it, expect, vi } from "vitest";

const { mockClient } = vi.hoisted(() => {
  class FakeSupabaseClient {
    rest = {
      rpc: vi.fn(async (fn: string, params: Record<string, unknown>) => ({
        data: { ok: true, fn, params },
        error: null,
      })),
    };

    rpc(fn: string, params: Record<string, unknown>) {
      // Mirrors @supabase/supabase-js SupabaseClient.prototype.rpc which accesses `this.rest`
      return this.rest.rpc(fn, params);
    }

    from() {
      return {
        select: () => Promise.resolve({ data: [], error: null }),
      };
    }
  }

  return { mockClient: new FakeSupabaseClient() };
});

vi.mock("../lib/data/enterprise-client", () => ({
  enterpriseSupabase: mockClient,
}));

vi.mock("../integrations/supabase/client", () => ({
  supabase: mockClient,
}));

import {
  runLeaveAccrualRecord,
  runLeaveCarryoverRecord,
  runLeaveCarryoverExpiryRecord,
} from "../lib/data/operational-repository";

describe("operational-repository callEnterpriseRpc this-binding regression", () => {
  it("preserves `this` binding so SupabaseClient.prototype.rpc can read `this.rest` without crashing", async () => {
    await expect(runLeaveAccrualRecord(2026)).resolves.toMatchObject({
      ok: true,
      fn: "run_leave_accrual",
    });
    await expect(runLeaveCarryoverRecord(2025, 2026)).resolves.toMatchObject({
      ok: true,
      fn: "run_leave_carryover",
    });
    await expect(runLeaveCarryoverExpiryRecord(2026)).resolves.toMatchObject({
      success: true,
    });
    expect(mockClient.rest.rpc).toHaveBeenCalledTimes(3);
  });
});
