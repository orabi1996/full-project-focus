import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const { mockRpc, mockFrom } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mockRpc,
    from: mockFrom,
  },
}));

vi.mock("../lib/data/enterprise-client", () => ({
  enterpriseSupabase: {
    rpc: mockRpc,
    from: mockFrom,
  },
}));

import {
  fetchShiftDefinitions,
  generateShiftCode,
  createShiftDefinition,
  updateShiftDefinition,
  archiveShiftDefinition,
  updateCompanyWorkweek,
} from "../lib/data/shifts-repository";
import { createLeaveTypeRecord } from "../lib/data/operational-repository";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

describe("Setup RPC Migration 0016 & Schema-Cache Resilience", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Drizzle Migration 0016 Contract", () => {
    it("registers 0016_restore_setup_shift_and_leave_rpcs in drizzle journal and defines all hardened setup RPCs", () => {
      const sqlPath = path.join(
        REPO_ROOT,
        "drizzle",
        "migrations",
        "0016_restore_setup_shift_and_leave_rpcs.sql",
      );
      const journalPath = path.join(REPO_ROOT, "drizzle", "migrations", "meta", "_journal.json");

      expect(fs.existsSync(sqlPath)).toBe(true);
      const sql = fs.readFileSync(sqlPath, "utf-8");
      const journal = JSON.parse(fs.readFileSync(journalPath, "utf-8"));

      expect(journal.entries.some((e: { idx: number; tag: string }) => e.idx === 16 && e.tag === "0016_restore_setup_shift_and_leave_rpcs")).toBe(true);

      const expectedFunctions = [
        "public.check_roster_admin_permission",
        "public.generate_shift_code",
        "public.create_shift_definition",
        "public.update_shift_definition",
        "public.archive_shift_definition",
        "public.save_workweek_config",
        "public.create_leave_type",
      ];
      for (const fn of expectedFunctions) {
        expect(sql).toContain(`CREATE OR REPLACE FUNCTION ${fn}`);
      }

      expect(sql).toContain("SECURITY DEFINER");
      expect(sql).toContain("SET search_path = public, pg_temp");
      expect(sql).toContain("REVOKE ALL ON FUNCTION public.create_shift_definition(jsonb) FROM PUBLIC, anon");
      expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.create_shift_definition(jsonb) TO authenticated, service_role");
      expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
    });
  });

  describe("shifts-repository PGRST202 / PGRST204 Schema-Cache Fallbacks", () => {
    it("creates a shift via legacy shifts table when create_shift_definition RPC is missing in schema cache and extended columns are absent", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: {
          code: "PGRST202",
          message: "Could not find the function public.create_shift_definition(p_payload) in the schema cache",
        },
      });

      const insertedRow = {
        id: "shift-1",
        code: "SH-DAY",
        name_ar: "الدوام الصباحي القياسي",
        name_en: "Standard Day Shift",
        color: "#0284c7",
        type: "fixed",
        start_time: "08:00:00",
        end_time: "16:00:00",
        grace_minutes_arrival: 15,
        grace_minutes_departure: 0,
        allow_single_punch: false,
        overtime_eligible: true,
      };

      const insertSpy = vi.fn();
      mockFrom.mockImplementation((table: string) => {
        expect(table).toBe("shifts");
        return {
          insert: (row: Record<string, unknown>) => {
            insertSpy(row);
            return {
              select: () => ({
                single: () => {
                  if ("company_id" in row) {
                    return Promise.resolve({
                      data: null,
                      error: {
                        code: "PGRST204",
                        message: "Could not find the 'company_id' column of 'shifts' in the schema cache",
                      },
                    });
                  }
                  return Promise.resolve({ data: insertedRow, error: null });
                },
              }),
            };
          },
        };
      });

      const created = await createShiftDefinition({
        companyId: "comp-1",
        code: "SH-DAY",
        nameAr: "الدوام الصباحي القياسي",
        nameEn: "Standard Day Shift",
        type: "fixed",
        startTime: "08:00",
        endTime: "16:00",
        graceMinutesArrival: 15,
        graceMinutesDeparture: 0,
        overtimeEligible: true,
        effectiveFrom: "2026-12-18",
      });

      expect(insertSpy).toHaveBeenCalledTimes(2);
      expect(insertSpy.mock.calls[1][0]).not.toHaveProperty("company_id");
      expect(created.id).toBe("shift-1");
      expect(created.code).toBe("SH-DAY");
      expect(created.startTime).toBe("08:00");
    });

    it("does NOT swallow authorization errors (42501) on createShiftDefinition", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: {
          code: "42501",
          message: "غير مصرح: لا تملك صلاحية إدارة الجداول والورديات لهذه المنشأة",
        },
      });

      await expect(
        createShiftDefinition({
          companyId: "comp-1",
          nameAr: "وردية",
          type: "fixed",
          startTime: "08:00",
          endTime: "16:00",
        }),
      ).rejects.toThrow("غير مصرح");
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("falls back cleanly on fetchShiftDefinitions when shift_segments relation is missing", async () => {
      let selectCalls = 0;
      mockFrom.mockImplementation(() => ({
        select: () => ({
          order: () => {
            selectCalls += 1;
            if (selectCalls === 1) {
              return {
                eq: () =>
                  Promise.resolve({
                    data: null,
                    error: {
                      code: "PGRST200",
                      message: "Could not find a relationship between 'shifts' and 'shift_segments' in the schema cache",
                    },
                  }),
              };
            }
            return Promise.resolve({
              data: [
                {
                  id: "sh-1",
                  code: "SH-001",
                  name_ar: "صباحي",
                  name_en: "Morning",
                  type: "fixed",
                  start_time: "08:00",
                  end_time: "16:00",
                  allow_single_punch: false,
                },
              ],
              error: null,
            });
          },
        }),
      }));

      const list = await fetchShiftDefinitions("comp-1");
      expect(list).toHaveLength(1);
      expect(list[0].code).toBe("SH-001");
    });

    it("generates next shift code cleanly when generate_shift_code RPC is missing", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: {
          code: "PGRST202",
          message: "Could not find the function public.generate_shift_code(p_company_id) in the schema cache",
        },
      });
      mockFrom.mockReturnValueOnce({
        select: () =>
          Promise.resolve({
            data: [{ code: "SH-001" }, { code: "SH-004" }],
            error: null,
          }),
      });

      const nextCode = await generateShiftCode("comp-1");
      expect(nextCode).toBe("SH-005");
    });

    it("updates and archives shifts cleanly when update/archive RPCs are missing in schema cache", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { code: "PGRST202", message: "Could not find the function public.update_shift_definition" },
      });
      mockFrom.mockImplementationOnce(() => ({
        update: () => ({
          eq: () => ({
            select: () => ({
              single: () =>
                Promise.resolve({
                  data: {
                    id: "sh-1",
                    code: "SH-001",
                    name_ar: "صباحي محدّث",
                    name_en: "Morning Updated",
                    type: "fixed",
                    start_time: "08:30",
                    end_time: "16:30",
                    allow_single_punch: false,
                  },
                  error: null,
                }),
            }),
          }),
        }),
      }));

      const updated = await updateShiftDefinition("sh-1", { nameAr: "صباحي محدّث" });
      expect(updated.nameAr).toBe("صباحي محدّث");

      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { code: "PGRST202", message: "Could not find the function public.archive_shift_definition" },
      });
      mockFrom.mockImplementationOnce(() => ({
        update: () => ({
          eq: () =>
            Promise.resolve({
              error: { code: "42703", message: 'column "status" of relation "shifts" does not exist' },
            }),
        }),
      }));
      mockFrom.mockImplementationOnce(() => ({
        delete: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
      }));

      const archived = await archiveShiftDefinition("sh-1");
      expect(archived).toBe(true);
    });

    it("persists workweek config into org_settings when save_workweek_config RPC and companies.workweek_config are absent", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { code: "PGRST202", message: "Could not find the function public.save_workweek_config" },
      });

      const insertSpy = vi.fn().mockResolvedValue({ error: null });
      mockFrom.mockImplementation((table: string) => {
        if (table === "companies") {
          return {
            update: () => ({
              eq: () =>
                Promise.resolve({
                  error: { code: "PGRST204", message: "Could not find the 'workweek_config' column" },
                }),
            }),
          };
        }
        if (table === "org_settings") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: () => Promise.resolve({ data: null, error: null }),
              }),
            }),
            insert: insertSpy,
          };
        }
        throw new Error(`Unexpected table ${table}`);
      });

      await updateCompanyWorkweek("comp-1", {
        weekendDays: [5, 6],
        maxConsecutiveWorkDays: 6,
        minWeeklyRestHours: 24,
        defaultDailyHours: 8,
      });

      expect(insertSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          key: "workweek_config:comp-1",
        }),
      );
    });
  });

  describe("createLeaveTypeRecord PGRST202 Schema-Cache Fallback", () => {
    it("falls back to direct leave_types insert when create_leave_type RPC is missing from schema cache", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: {
          code: "PGRST202",
          message: "Could not find the function public.create_leave_type in the schema cache",
        },
      });

      const insertSpy = vi.fn();
      mockFrom.mockImplementation((table: string) => {
        expect(table).toBe("leave_types");
        return {
          insert: (row: Record<string, unknown>) => {
            insertSpy(row);
            return {
              select: () => ({
                single: () => {
                  if ("carryover_limit_days" in row) {
                    return Promise.resolve({
                      data: null,
                      error: {
                        code: "PGRST204",
                        message: "Could not find the 'carryover_limit_days' column of 'leave_types' in the schema cache",
                      },
                    });
                  }
                  return Promise.resolve({
                    data: { id: "lt-1", code: "ANNUAL" },
                    error: null,
                  });
                },
              }),
            };
          },
        };
      });

      const res = await createLeaveTypeRecord({
        nameAr: "إجازة سنوية",
        nameEn: "Annual Leave",
        code: "ANNUAL",
        maxDaysPerYear: 21,
        isPaid: true,
        deductFromWorkingDaysOnly: false,
        allowHalfDay: false,
        allowNegativeBalance: false,
        requiresAttachment: false,
        accrualMethod: "yearly_frontloaded",
        carryoverLimitDays: 10,
        carryoverExpiryMonths: 3,
        companyId: "comp-1",
      });

      expect(insertSpy).toHaveBeenCalledTimes(2);
      expect(res).toMatchObject({ ok: true, id: "lt-1", code: "ANNUAL" });
    });
  });
});
