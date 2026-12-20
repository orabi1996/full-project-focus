import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppMutationError } from "../lib/data/reliable-mutation";

type QueryResult = { data: any; error: { message: string; code?: string } | null };

const mockState = vi.hoisted(() => {
  const tableResponses = new Map<string, QueryResult[]>();
  const rpcMock = vi.fn<
    (fn: string, params: Record<string, unknown>) => Promise<QueryResult>
  >(async () => ({ data: null, error: null }));
  const mutations: Array<{
    table: string;
    op: string;
    payload: unknown;
    filters: Array<{ col: string; val: unknown }>;
  }> = [];

  function nextTableResponse(table: string): QueryResult {
    const queue = tableResponses.get(table);
    if (queue && queue.length > 0) {
      return queue.length === 1 ? queue[0] : queue.shift()!;
    }
    return { data: [], error: null };
  }

  function makeChain(
    table: string,
    op = "select",
    payload?: unknown,
    filters: Array<{ col: string; val: unknown }> = [],
  ) {
    let record: {
      table: string;
      op: string;
      payload: unknown;
      filters: Array<{ col: string; val: unknown }>;
    } | null = null;
    if (op !== "select") {
      record = { table, op, payload, filters: [...filters] };
      mutations.push(record);
    }
    const chain: Record<string, any> = {
      select: () => chain,
      insert: (p: unknown) => makeChain(table, "insert", p),
      update: (p: unknown) => makeChain(table, "update", p),
      delete: () => makeChain(table, "delete"),
      eq: (col: string, val: unknown) => {
        if (record) {
          record.filters.push({ col, val });
        }
        return chain;
      },
      neq: () => chain,
      in: () => chain,
      or: () => chain,
      order: () => chain,
      limit: () => chain,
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
  archiveLeaveTypeRecord,
  createLeaveTypeRecord,
  deduplicateLeaveTypesRecord,
  normalizeLeaveTypeName,
  updateLeaveTypeRecord,
  type CreateLeaveTypeInput,
  type UpdateLeaveTypeInput,
} from "../lib/data/operational-repository";

const PGRST202_ERROR = (fn: string): QueryResult => ({
  data: null,
  error: {
    code: "PGRST202",
    message: `Could not find the function public.${fn} in the schema cache`,
  },
});

const SAMPLE_CREATE_INPUT: CreateLeaveTypeInput = {
  nameAr: "إجازة سنوية قياسية",
  nameEn: "Standard Annual Leave",
  color: "#059669",
  maxDaysPerYear: 21,
  isPaid: true,
  deductFromWorkingDaysOnly: true,
  allowHalfDay: true,
  allowNegativeBalance: false,
  requiresAttachment: false,
  accrualMethod: "yearly_frontloaded",
  carryoverLimitDays: 10,
  carryoverExpiryMonths: 6,
  companyId: "comp-1",
  jurisdiction: "SA",
};

const SAMPLE_UPDATE_INPUT: UpdateLeaveTypeInput = {
  nameAr: "إجازة سنوية معدّلة",
  nameEn: "Updated Annual Leave",
  color: "#004BCE",
  maxDaysPerYear: 30,
  isPaid: true,
  deductFromWorkingDaysOnly: true,
  allowHalfDay: true,
  allowNegativeBalance: false,
  requiresAttachment: false,
  accrualMethod: "monthly_accrual",
  carryoverLimitDays: 15,
  carryoverExpiryMonths: 6,
  companyId: "comp-1",
};

function stripSqlComments(sql: string): string {
  const withoutBlock = sql.replace(/\/\*[\s\S]*?\*\//g, "");
  return withoutBlock
    .split(/\r?\n/)
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");
}

describe("Leave Type CRUD, Arabic Deduplication & Click-Lock Regression Suite", () => {
  beforeEach(() => {
    mockState.tableResponses.clear();
    mockState.mutations.length = 0;
    mockState.rpcMock.mockReset();
  });

  describe("1. normalizeLeaveTypeName (Arabic + whitespace normalization)", () => {
    it("trims and collapses whitespace, normalizes أ/إ/آ -> ا, ة -> ه, ى -> ي, and lowercases Latin", () => {
      expect(normalizeLeaveTypeName("  إجازة   سنوية   قياسية  ")).toBe("اجازه سنويه قياسيه");
      expect(normalizeLeaveTypeName("أجازة أمومة وآخرون")).toBe("اجازه امومه واخرون");
      expect(normalizeLeaveTypeName("إجازة مرضى")).toBe("اجازه مرضي");
      expect(normalizeLeaveTypeName("إجازة مرضي")).toBe("اجازه مرضي");
      expect(normalizeLeaveTypeName("  Annual   LEAVE  ")).toBe("annual leave");

      // Arabic spelling variants collapse to the exact same normalized key
      expect(normalizeLeaveTypeName("إجازة سنوية قياسية")).toBe(
        normalizeLeaveTypeName("  اجازه   سنويه  قياسيه "),
      );
      expect(normalizeLeaveTypeName("إجازة أمومة/وضع")).toBe(
        normalizeLeaveTypeName("اجازه امومه/وضع"),
      );
    });
  });

  describe("2. createLeaveTypeRecord duplicate-name guard (23505)", () => {
    it("rejects duplicate active leave type name with conflict (23505) BEFORE calling RPC or inserting", async () => {
      mockState.tableResponses.set("leave_types", [
        {
          data: [
            {
              id: "lt-existing-1",
              name_ar: "  اجازه   سنويه قياسيه ",
              status: "active",
              is_active: true,
              company_id: "comp-1",
            },
          ],
          error: null,
        },
      ]);

      let caught: unknown;
      try {
        await createLeaveTypeRecord(SAMPLE_CREATE_INPUT);
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppMutationError);
      expect((caught as AppMutationError).kind).toBe("conflict");
      expect((caught as AppMutationError).code).toBe("23505");
      expect(mockState.rpcMock).not.toHaveBeenCalled();
      expect(mockState.mutations.filter((m) => m.op === "insert")).toHaveLength(0);
    });

    it("allows creation when matching rows are archived/inactive", async () => {
      mockState.tableResponses.set("leave_types", [
        {
          data: [
            {
              id: "lt-archived-1",
              name_ar: "إجازة سنوية قياسية",
              status: "inactive",
              is_active: false,
              company_id: "comp-1",
            },
          ],
          error: null,
        },
      ]);
      mockState.rpcMock.mockResolvedValueOnce({
        data: { ok: true, id: "lt-new-1", code: "LT-0002" },
        error: null,
      });

      const res = await createLeaveTypeRecord(SAMPLE_CREATE_INPUT);
      expect(res).toEqual({ ok: true, id: "lt-new-1", code: "LT-0002" });
      expect(mockState.rpcMock).toHaveBeenCalledWith(
        "create_leave_type",
        expect.objectContaining({ p_name_ar: "إجازة سنوية قياسية" }),
      );
    });
  });

  describe("3. updateLeaveTypeRecord PGRST202 fallback & strict error propagation", () => {
    it("falls back to direct table update on PGRST202 and persists updated fields", async () => {
      mockState.rpcMock.mockResolvedValueOnce(PGRST202_ERROR("update_leave_type"));
      mockState.tableResponses.set("leave_types", [
        // 1st query: hasDuplicateActiveLeaveType
        {
          data: [
            {
              id: "lt-1",
              name_ar: "إجازة سنوية قياسية",
              status: "active",
              is_active: true,
              company_id: "comp-1",
            },
          ],
          error: null,
        },
        // 2nd query: .update(...).eq("id", "lt-1")
        { data: null, error: null },
      ]);

      const res = await updateLeaveTypeRecord("lt-1", SAMPLE_UPDATE_INPUT);
      expect(res).toMatchObject({ ok: true, id: "lt-1" });

      const updates = mockState.mutations.filter(
        (m) => m.table === "leave_types" && m.op === "update",
      );
      expect(updates).toHaveLength(1);
      expect(updates[0].payload).toMatchObject({
        name_ar: "إجازة سنوية معدّلة",
        max_days_per_year: 30,
        accrual_method: "monthly_accrual",
        carryover_limit_days: 15,
      });
      expect(updates[0].filters).toContainEqual({ col: "id", val: "lt-1" });
    });

    it("rejects 42501 authorization error without falling back or swallowing", async () => {
      mockState.rpcMock.mockResolvedValueOnce({
        data: null,
        error: {
          code: "42501",
          message: "غير مصرح لك بتعديل نوع الإجازة لهذه المنشأة.",
        },
      });

      await expect(updateLeaveTypeRecord("lt-1", SAMPLE_UPDATE_INPUT)).rejects.toThrow(
        "غير مصرح لك بتعديل نوع الإجازة لهذه المنشأة.",
      );
      expect(mockState.mutations.filter((m) => m.op === "update")).toHaveLength(0);
    });

    it("rejects 22023 validation error without falling back or swallowing", async () => {
      mockState.rpcMock.mockResolvedValueOnce({
        data: null,
        error: {
          code: "22023",
          message: "اسم نوع الإجازة بالعربية مطلوب.",
        },
      });

      await expect(updateLeaveTypeRecord("lt-1", SAMPLE_UPDATE_INPUT)).rejects.toThrow(
        "اسم نوع الإجازة بالعربية مطلوب.",
      );
      expect(mockState.mutations.filter((m) => m.op === "update")).toHaveLength(0);
    });
  });

  describe("4. archiveLeaveTypeRecord PGRST202 fallback & strict error propagation", () => {
    it("falls back on PGRST202 to set status: 'inactive' and is_active: false", async () => {
      mockState.rpcMock.mockResolvedValueOnce(PGRST202_ERROR("archive_leave_type"));
      mockState.tableResponses.set("leave_types", [{ data: null, error: null }]);

      const res = await archiveLeaveTypeRecord("lt-dup-2");
      expect(res).toMatchObject({ ok: true, id: "lt-dup-2" });

      const updates = mockState.mutations.filter(
        (m) => m.table === "leave_types" && m.op === "update",
      );
      expect(updates).toHaveLength(1);
      expect(updates[0].payload).toEqual({ status: "inactive", is_active: false });
      expect(updates[0].filters).toContainEqual({ col: "id", val: "lt-dup-2" });
    });

    it("rejects 42501 authorization error without falling back or swallowing", async () => {
      mockState.rpcMock.mockResolvedValueOnce({
        data: null,
        error: {
          code: "42501",
          message: "غير مصرح لك بأرشفة نوع الإجازة لهذه المنشأة.",
        },
      });

      await expect(archiveLeaveTypeRecord("lt-dup-2")).rejects.toThrow(
        "غير مصرح لك بأرشفة نوع الإجازة لهذه المنشأة.",
      );
      expect(mockState.mutations.filter((m) => m.op === "update")).toHaveLength(0);
    });
  });

  describe("5. deduplicateLeaveTypesRecord keeps oldest per normalized name and archives extras", () => {
    it("retains the oldest active row per normalized Arabic name and archives every duplicate", async () => {
      mockState.tableResponses.set("leave_types", [
        {
          data: [
            {
              id: "lt-annual-oldest",
              name_ar: "إجازة سنوية قياسية",
              status: "active",
              is_active: true,
              company_id: "comp-1",
              created_at: "2026-01-01T08:00:00Z",
            },
            {
              id: "lt-annual-dup-1",
              name_ar: "  اجازه   سنويه قياسيه ",
              status: "active",
              is_active: true,
              company_id: "comp-1",
              created_at: "2026-01-02T08:00:00Z",
            },
            {
              id: "lt-annual-dup-2",
              name_ar: "أجازة سنوية قياسية",
              status: "active",
              is_active: true,
              company_id: "comp-1",
              created_at: "2026-01-03T08:00:00Z",
            },
            {
              id: "lt-sick-oldest",
              name_ar: "إجازة مرضية",
              status: "active",
              is_active: true,
              company_id: "comp-1",
              created_at: "2026-01-01T09:00:00Z",
            },
            {
              id: "lt-sick-archived",
              name_ar: "إجازة مرضية",
              status: "inactive",
              is_active: false,
              company_id: "comp-1",
              created_at: "2026-01-04T09:00:00Z",
            },
            {
              id: "lt-other-company",
              name_ar: "إجازة مرضية",
              status: "active",
              is_active: true,
              company_id: "comp-2",
              created_at: "2026-01-05T09:00:00Z",
            },
          ],
          error: null,
        },
      ]);

      mockState.rpcMock.mockResolvedValue({ data: { ok: true }, error: null });

      const summary = await deduplicateLeaveTypesRecord("comp-1");
      expect(summary).toEqual({ removedCount: 2, keptCount: 2 });

      const archivedIds = mockState.rpcMock.mock.calls
        .filter(([fn]) => fn === "archive_leave_type")
        .map(([, params]) => params.p_id);

      expect(archivedIds).toEqual(["lt-annual-dup-1", "lt-annual-dup-2"]);
      expect(archivedIds).not.toContain("lt-annual-oldest");
      expect(archivedIds).not.toContain("lt-sick-oldest");
      expect(archivedIds).not.toContain("lt-sick-archived");
      expect(archivedIds).not.toContain("lt-other-company");
    });
  });

  describe("6. Static Contracts: Domain Invalidation, UI Controls & Migration 0023 Hardening", () => {
    const ROOT = process.cwd();
    const leavesDomainSource = readFileSync(
      resolve(ROOT, "src/lib/domains/leaves/index.ts"),
      "utf8",
    );
    const setupPanelSource = readFileSync(
      resolve(ROOT, "src/components/setup/LeavePoliciesSetupPanel.tsx"),
      "utf8",
    );
    const leavesViewSource = readFileSync(
      resolve(ROOT, "src/components/leaves/LeavesView.tsx"),
      "utf8",
    );
    const wizardSource = readFileSync(
      resolve(ROOT, "src/components/setup/GuidedSystemSetupWizard.tsx"),
      "utf8",
    );
    const migration0023Sql = readFileSync(
      resolve(ROOT, "drizzle/migrations/0023_leave_type_crud_and_dedup_guard.sql"),
      "utf8",
    );

    it("verifies src/lib/domains/leaves/index.ts invalidates queryKeys.bootstrap.all and exports CRUD + dedup mutations", () => {
      expect(leavesDomainSource).toContain("queryKeys.bootstrap.all");
      expect(leavesDomainSource).toContain("updateLeaveType");
      expect(leavesDomainSource).toContain("archiveLeaveType");
      expect(leavesDomainSource).toContain("deduplicateLeaveTypes");
    });

    it("verifies LeavePoliciesSetupPanel.tsx exposes edit, archive, deduplicate controls and synchronous click lock", () => {
      expect(setupPanelSource).toContain('data-testid="leave-types-duplicate-banner"');
      expect(setupPanelSource).toContain('data-testid="deduplicate-leave-types-btn"');
      expect(setupPanelSource).toContain('data-testid="edit-leave-type-btn"');
      expect(setupPanelSource).toContain('data-testid="archive-leave-type-btn"');
      expect(setupPanelSource).toContain("actionLockRef");
      expect(setupPanelSource).toContain("locallyActivatedNames");
      expect(setupPanelSource).toContain("normalizeLeaveTypeName");
      expect(setupPanelSource).toContain("updateLeaveType");
      expect(setupPanelSource).toContain("archiveLeaveType");
      expect(setupPanelSource).toContain("deduplicateLeaveTypes");
      expect(setupPanelSource).toContain("AlertDialog");
    });

    it("verifies LeavesView.tsx and GuidedSystemSetupWizard.tsx enforce click locks, edit/archive, and normalized dedup", () => {
      expect(leavesViewSource).toContain("createTypeLockRef");
      expect(leavesViewSource).toContain("updateLeaveType");
      expect(leavesViewSource).toContain("archiveLeaveType");
      expect(leavesViewSource).toContain("deduplicateLeaveTypes");
      expect(leavesViewSource).toContain('data-testid="leaves-edit-type-btn"');
      expect(leavesViewSource).toContain('data-testid="leaves-archive-type-btn"');
      expect(leavesViewSource).toContain('data-testid="leaves-deduplicate-types-btn"');

      expect(wizardSource).toContain("leaveActionLockRef");
      expect(wizardSource).toContain("normalizeLeaveTypeName");
      expect(wizardSource).toContain("activatedLeaveNames");
    });

    it("verifies drizzle/migrations/0023_leave_type_crud_and_dedup_guard.sql hardens create/update/archive RPCs", () => {
      const stripped = stripSqlComments(migration0023Sql).trim();

      for (const rpc of ["create_leave_type", "update_leave_type", "archive_leave_type"]) {
        expect(stripped, `Missing RPC public.${rpc}`).toMatch(
          new RegExp(`CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+public\\.${rpc}\\s*\\(`, "i"),
        );

        expect(stripped, `Missing REVOKE FROM PUBLIC, anon on public.${rpc}`).toMatch(
          new RegExp(
            `REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${rpc}\\s*\\([^\\r\\n;]*\\)\\s+FROM\\s+PUBLIC\\s*,\\s*anon\\s*;`,
            "i",
          ),
        );

        expect(stripped, `Missing GRANT EXECUTE TO authenticated on public.${rpc}`).toMatch(
          new RegExp(
            `GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${rpc}\\s*\\([^\\r\\n;]*\\)\\s+TO\\s+authenticated\\b`,
            "i",
          ),
        );
      }

      const secDefHeaders =
        stripped.match(/CREATE\s+OR\s+REPLACE\s+FUNCTION[\s\S]*?AS\s+\$/gi) ?? [];
      const secDefCount = secDefHeaders.filter((h) => /\bSECURITY\s+DEFINER\b/i.test(h)).length;
      expect(secDefCount).toBeGreaterThanOrEqual(3);

      for (const header of secDefHeaders) {
        if (/\bSECURITY\s+DEFINER\b/i.test(header)) {
          expect(header).toMatch(/\bSET\s+search_path\s*=\s*public\s*,\s*pg_temp\b/i);
        }
      }

      expect(stripped).toMatch(/NOTIFY\s+pgrst\s*,\s*'reload schema'\s*;$/i);
    });
  });
});
