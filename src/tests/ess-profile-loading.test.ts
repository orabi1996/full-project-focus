import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/lib/auth/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/lib/domains/bootstrap/use-bootstrap", () => ({ useBootstrapData: vi.fn() }));

import { fetchAuthenticatedEmployeeContextServer } from "@/lib/data/ess-repository";

describe("live employee profile loading", () => {
  beforeEach(() => rpc.mockReset());

  it("surfaces a failed lookup without returning a demo identity", async () => {
    const error = new Error("Backend unavailable");
    rpc.mockResolvedValueOnce({ data: null, error });

    await expect(fetchAuthenticatedEmployeeContextServer("company-a")).rejects.toBe(error);
    expect(rpc).toHaveBeenCalledWith("get_authenticated_employee_context", {
      p_company_id: "company-a",
    });
  });

  it("returns no employee when the signed-in account is unlinked", async () => {
    rpc.mockResolvedValueOnce({ data: { found: false }, error: null });

    await expect(fetchAuthenticatedEmployeeContextServer()).resolves.toEqual({
      found: false,
      employee: null,
      is_manager: false,
      direct_reports_count: 0,
    });
  });

  it("returns the linked profile on a successful lookup", async () => {
    const employee = { id: "employee-a" };
    rpc.mockResolvedValueOnce({
      data: { found: true, employee, is_manager: true, direct_reports_count: 2 },
      error: null,
    });

    await expect(fetchAuthenticatedEmployeeContextServer()).resolves.toEqual({
      found: true,
      employee,
      is_manager: true,
      direct_reports_count: 2,
    });
  });
});
