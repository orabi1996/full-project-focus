import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { captured, mockAssertRole } = vi.hoisted(() => ({
  captured: {} as {
    validatorFn?: (input: any) => any;
    handlerFn?: (args: { data: any; context: any }) => Promise<any>;
  },
  mockAssertRole: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      validator: (fn: (input: any) => any) => {
        captured.validatorFn = fn;
        return chain;
      },
      handler: (fn: (args: { data: any; context: any }) => Promise<any>) => {
        captured.handlerFn = fn;
        return fn;
      },
    };
    return chain;
  },
  useServerFn: () => vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, className }: any) =>
    React.createElement("a", { href: to, className }, children),
}));

vi.mock("../lib/context/AppContext", () => ({
  useApp: () => ({
    company: { id: "comp-1", legalNameAr: "شركة المدار للتقنية" },
  }),
}));

vi.mock("../integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));

vi.mock("../lib/business/guards", () => ({
  assertRole: (...args: unknown[]) => mockAssertRole(...args),
}));

import {
  importEmployeesFromExcel,
  type EmployeeImportMode,
  type EmployeeImportResult,
} from "../lib/business/employee-import.functions";
import { EmployeeExcelImport } from "../components/data-update/EmployeeExcelImport";
import { EmployeeOnboardingView } from "../components/onboarding/EmployeeOnboardingView";

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

function createMockSupabase(options?: {
  existingEmployees?: Array<{
    id: string;
    employee_no: string;
    national_id_or_iqama: string | null;
  }>;
  departments?: Array<{ id: string; name: string }>;
  insertError?: { message: string } | null;
  updateErrorForId?: Record<string, { message: string }>;
}) {
  const insertedBatches: Array<Record<string, unknown>[]> = [];
  const updatedRecords: Array<{ id: string; payload: Record<string, unknown> }> = [];

  const existingEmployees = options?.existingEmployees ?? [];
  const departments = options?.departments ?? [
    { id: "dept-fin", name: "المالية" },
    { id: "dept-it", name: "تقنية المعلومات" },
  ];

  const rpc = vi.fn((fnName: string) => {
    if (fnName === "can_access_core_company") {
      return Promise.resolve({ data: true, error: null });
    }
    return Promise.resolve({ data: null, error: null });
  });

  const from = vi.fn((table: string) => {
    if (table === "departments") {
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              range: () => Promise.resolve({ data: departments, error: null }),
            }),
          }),
        }),
      };
    }

    if (table === "employees") {
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              range: () => Promise.resolve({ data: existingEmployees, error: null }),
            }),
          }),
          limit: () => Promise.resolve({ data: existingEmployees, error: null }),
        }),
        insert: (rows: Record<string, unknown>[]) => {
          insertedBatches.push(rows);
          return Promise.resolve({ error: options?.insertError ?? null });
        },
        update: (payload: Record<string, unknown>) => ({
          eq: (_col: string, id: string) => ({
            eq: () => {
              updatedRecords.push({ id, payload });
              const err = options?.updateErrorForId?.[id] ?? null;
              return Promise.resolve({ error: err });
            },
          }),
        }),
      };
    }

    throw new Error(`Unexpected table: ${table}`);
  });

  return {
    supabase: { from, rpc },
    insertedBatches,
    updatedRecords,
  };
}

describe("Sprint 4: Bulk Employee Upsert, Failed-Rows Export & Onboarding Storage Upload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAssertRole.mockResolvedValue(undefined);
  });

  describe("1. employee-import.functions.ts — Bulk Insert & Upsert Server Logic", () => {
    it("exports EmployeeImportMode ('insert' | 'upsert') and validator defaults safely to 'insert'", () => {
      const insertMode: EmployeeImportMode = "insert";
      const upsertMode: EmployeeImportMode = "upsert";
      expect([insertMode, upsertMode]).toEqual(["insert", "upsert"]);
      expect(importEmployeesFromExcel).toBeDefined();
      expect(captured.validatorFn).toBeTypeOf("function");

      const sampleRow = {
        employee_no: "MX-101",
        full_name: "أحمد السبيعي",
        job_title: "محاسب",
        hire_date: "2026-01-10",
        basic_salary: 8000,
      };

      // Omitted or unrecognized mode must safely default to "insert"
      expect(captured.validatorFn!({ companyId: "comp-1", rows: [sampleRow] }).mode).toBe("insert");
      expect(
        captured.validatorFn!({ companyId: "comp-1", rows: [sampleRow], mode: "unknown" as any }).mode
      ).toBe("insert");
      expect(
        captured.validatorFn!({ companyId: "comp-1", rows: [sampleRow], mode: "upsert" }).mode
      ).toBe("upsert");

      // Empty or >2000 rows rejected cleanly
      expect(() => captured.validatorFn!({ companyId: "comp-1", rows: [] })).toThrow(
        "الملف لا يحتوي على صفوف"
      );
      expect(() =>
        captured.validatorFn!({ companyId: "comp-1", rows: new Array(2001).fill(sampleRow) })
      ).toThrow("الحد الأقصى 2000 موظف");
    });

    it("enforces insert-only mode by rejecting existing employee_no/national_id_or_iqama and tracking inserted/failed/errors", async () => {
      const { supabase, insertedBatches, updatedRecords } = createMockSupabase({
        existingEmployees: [
          { id: "emp-1", employee_no: "MX-100", national_id_or_iqama: "1011111111" },
        ],
      });

      const res: EmployeeImportResult = await captured.handlerFn!({
        data: {
          companyId: "comp-1",
          mode: "insert",
          rows: [
            {
              employee_no: "MX-100", // duplicate in system
              full_name: "سعد القحطاني",
              job_title: "محاسب",
              hire_date: "2026-01-01",
              basic_salary: 7000,
              national_id_or_iqama: "1022222222",
            },
            {
              employee_no: "MX-101", // brand new
              full_name: "نورة الغامدي",
              job_title: "محللة بيانات",
              department: "تقنية المعلومات",
              hire_date: "2026-02-01",
              basic_salary: 12000,
              national_id_or_iqama: "1033333333",
            },
          ],
        },
        context: { supabase, userId: "hr-user-1" },
      });

      expect(mockAssertRole).toHaveBeenCalledWith(supabase, "hr-user-1", [
        "super_admin",
        "hr_manager",
      ]);
      // Insert mode is atomic: any duplicate/rejected row halts the batch without partial import
      expect(res.mode).toBe("insert");
      expect(res.inserted).toBe(0);
      expect(res.updated).toBe(0);
      expect(res.failed).toBe(2);
      expect(res.errors).toHaveLength(1);
      expect(res.errors[0].row).toBe(2);
      expect(insertedBatches).toHaveLength(0);
      expect(updatedRecords).toHaveLength(0);
    });

    it("supports bulk upsert matching by employee_no or national_id_or_iqama while preserving status and rejecting cross-employee conflicts", async () => {
      const { supabase, insertedBatches, updatedRecords } = createMockSupabase({
        existingEmployees: [
          { id: "emp-1", employee_no: "MX-100", national_id_or_iqama: "1011111111" },
          { id: "emp-2", employee_no: "MX-200", national_id_or_iqama: "1022222222" },
        ],
      });

      const res: EmployeeImportResult = await captured.handlerFn!({
        data: {
          companyId: "comp-1",
          mode: "upsert",
          rows: [
            // Row 2: Match by employee_no -> update emp-1
            {
              employee_no: "MX-100",
              full_name: "سعد القحطاني المحدث",
              job_title: "محاسب أول",
              department: "المالية",
              hire_date: "2025-01-01",
              basic_salary: 9500,
            },
            // Row 3: Match by national_id_or_iqama -> update emp-2
            {
              employee_no: "MX-200-NEW",
              full_name: "خالد العتيبي",
              job_title: "مدير عمليات",
              hire_date: "2025-03-01",
              basic_salary: 14000,
              national_id_or_iqama: "1022222222",
            },
            // Row 4: Cross-employee key conflict (emp-1's employee_no + emp-2's national_id)
            {
              employee_no: "MX-100-CONFLICT",
              full_name: "موظف متعارض",
              job_title: "محلل",
              hire_date: "2026-01-01",
              basic_salary: 8000,
              national_id_or_iqama: "1022222222",
            },
            // Row 5: Real cross-employee conflict with distinct existing IDs (MX-100 -> emp-1, 1022222222 -> emp-2)
            // Note: MX-100 already appeared in Row 2 so validateImportRows flags intra-file duplicates first;
            // we test cross-employee conflict in isolation in the next test case too!
            // Row 5: Brand-new employee -> insert
            {
              employee_no: "MX-300",
              full_name: "ريم الدوسري",
              job_title: "أخصائية موارد بشرية",
              hire_date: "2026-04-01",
              basic_salary: 10000,
              national_id_or_iqama: "1099999999",
            },
          ],
        },
        context: { supabase, userId: "hr-user-1" },
      });

      expect(res.mode).toBe("upsert");
      expect(res.inserted).toBe(1);
      expect(res.updated).toBe(2);
      expect(res.failed).toBe(1); // Row 4 had duplicate national_id inside file

      // Verify safe update payload never sets/overwrites status or blanks omitted optional fields
      const emp1Update = updatedRecords.find((u) => u.id === "emp-1");
      expect(emp1Update).toBeDefined();
      expect(emp1Update?.payload.full_name).toBe("سعد القحطاني المحدث");
      expect(emp1Update?.payload.department_id).toBe("dept-fin");
      expect(emp1Update?.payload).not.toHaveProperty("status");
      expect(emp1Update?.payload).not.toHaveProperty("iban");
      expect(emp1Update?.payload).not.toHaveProperty("email");

      expect(insertedBatches).toHaveLength(1);
      expect(insertedBatches[0][0].employee_no).toBe("MX-300");
    });

    it("detects and rejects cross-employee key conflict in upsert mode (employee_no and national_id belong to different employees)", async () => {
      const { supabase, insertedBatches, updatedRecords } = createMockSupabase({
        existingEmployees: [
          { id: "emp-1", employee_no: "MX-100", national_id_or_iqama: "1011111111" },
          { id: "emp-2", employee_no: "MX-200", national_id_or_iqama: "1022222222" },
        ],
      });

      const res: EmployeeImportResult = await captured.handlerFn!({
        data: {
          companyId: "comp-1",
          mode: "upsert",
          rows: [
            {
              employee_no: "MX-100", // belongs to emp-1
              full_name: "صف متعارض",
              job_title: "محاسب",
              hire_date: "2026-01-01",
              basic_salary: 8000,
              national_id_or_iqama: "1022222222", // belongs to emp-2
            },
          ],
        },
        context: { supabase, userId: "hr-user-1" },
      });

      expect(res.mode).toBe("upsert");
      expect(res.inserted).toBe(0);
      expect(res.updated).toBe(0);
      expect(res.failed).toBe(1);
      expect(res.errors).toHaveLength(1);
      expect(res.errors[0].row).toBe(2);
      expect(res.errors[0].message).toContain("تعارض في التحديث");
      expect(insertedBatches).toHaveLength(0);
      expect(updatedRecords).toHaveLength(0);
    });

    it("tracks database insert and update failures accurately in inserted, updated, failed, and errors", async () => {
      const { supabase } = createMockSupabase({
        existingEmployees: [
          { id: "emp-1", employee_no: "MX-100", national_id_or_iqama: "1011111111" },
        ],
        insertError: { message: "unique constraint violation" },
        updateErrorForId: {
          "emp-1": { message: "row locked" },
        },
      });

      const res: EmployeeImportResult = await captured.handlerFn!({
        data: {
          companyId: "comp-1",
          mode: "upsert",
          rows: [
            {
              employee_no: "MX-100",
              full_name: "سعد القحطاني",
              job_title: "محاسب",
              hire_date: "2026-01-01",
              basic_salary: 8000,
            },
            {
              employee_no: "MX-999",
              full_name: "وليد الشمري",
              job_title: "مهندس",
              hire_date: "2026-01-01",
              basic_salary: 10000,
            },
          ],
        },
        context: { supabase, userId: "hr-user-1" },
      });

      expect(res.inserted).toBe(0);
      expect(res.updated).toBe(0);
      expect(res.failed).toBe(2);
      expect(res.errors).toHaveLength(2);
      expect(res.errors.some((e) => e.message.includes("unique constraint violation"))).toBe(true);
      expect(res.errors.some((e) => e.message.includes("row locked"))).toBe(true);
    });
  });

  describe("2. EmployeeExcelImport.tsx — Insert vs Bulk Upsert Selector & Failed-Rows Excel Export", () => {
    it("renders Insert vs Bulk Upsert mode selector with role='radiogroup' defaulting to Insert", () => {
      const html = renderToStaticMarkup(React.createElement(EmployeeExcelImport));

      expect(html).toContain('data-testid="employee-excel-import"');
      expect(html).toContain('role="radiogroup"');
      expect(html).toContain('aria-label="وضع استيراد البيانات"');
      expect(html).toContain('data-testid="import-mode-insert"');
      expect(html).toContain('data-testid="import-mode-upsert"');
      expect(html).toContain('role="radio"');
      expect(html).toContain("إضافة موظفين جدد فقط (Insert)");
      expect(html).toContain("تحديث وإضافة (Bulk Upsert)");
      expect(html).toContain('accept=".xlsx,.xls,.csv"');
    });

    it("implements 'تصدير الصفوف المرفوضة (Excel)' using dynamic import('xlsx') with row number and rejection reason columns", () => {
      const src = readSource("src/components/data-update/EmployeeExcelImport.tsx");

      // Must dynamically import xlsx (no static top-level bundle bloat)
      expect(src).not.toMatch(/^import\s+.*from\s+["']xlsx["']/m);
      expect(src).toContain('await import("xlsx")');

      // Failed-rows export workflow & UI labels
      expect(src).toContain("async function exportFailedRows()");
      expect(src).toContain("تصدير الصفوف المرفوضة (Excel)");
      expect(src).toContain('data-testid="export-failed-rows-btn"');
      expect(src).toContain('"رقم الصف"');
      expect(src).toContain('"سبب الرفض"');
      expect(src).toContain('XLSX.writeFile(wb, "الصفوف_المرفوضة_استيراد_الموظفين.xlsx")');

      // Mode passed through to server function and rendered in result summary
      expect(src).toContain("importFn({ data: { rows, mode, companyId: company.id } })");
      expect(src).toContain("تم تحديثهم: {result.updated}");
    });
  });

  describe("3. EmployeeOnboardingView.tsx — Live Case Fetch & Real Storage Upload with Rollback", () => {
    it("renders the onboarding journey UI cleanly with live document & acknowledgement counts", () => {
      const html = renderToStaticMarkup(
        React.createElement(EmployeeOnboardingView, {
          onboardingCase: {
            id: "case-1",
            companyId: "comp-1",
            employeeId: "emp-1",
            employeeNameAr: "طارق الحربي",
            employeeNo: "MX-501",
            jobTitleAr: "مهندس برمجيات",
            departmentNameAr: "تقنية المعلومات",
            joiningDate: "2026-05-01",
            status: "in_progress",
            readinessPct: 50,
            tasksCompletedCount: 1,
            tasksTotalCount: 2,
          } as any,
          tasks: [],
          documents: [
            {
              id: "doc-1",
              caseId: "case-1",
              docType: "national_id",
              nameAr: "الهوية الوطنية",
              nameEn: "National ID",
              isMandatory: true,
              status: "pending",
            } as any,
          ],
          acknowledgements: [],
          onRefresh: vi.fn(),
        })
      );

      expect(html).toContain("رحلة التهيئة والمباشرة");
      expect(html).toContain("الوثائق والمستندات (1)");
      expect(html).toContain("الإقرارات والسياسات (0/3)");
    });

    it("fetches live case documents and acknowledgements via onboarding-repository", () => {
      const src = readSource("src/components/onboarding/EmployeeOnboardingView.tsx");

      expect(src).toContain("fetchOnboardingDocumentRequirements(onboardingCase.id)");
      expect(src).toContain("fetchOnboardingAcknowledgements(onboardingCase.id)");
      expect(src).toContain("void loadMyCaseData()");
    });

    it("uses real <input type='file'>, uploadSecureFile('employee-documents'), rollbackUploadedFile, PDF/JPG/PNG & 10MB validation, and zero toast.info upload stubs", () => {
      const src = readSource("src/components/onboarding/EmployeeOnboardingView.tsx");

      // File type & 10MB size validation
      expect(src).toContain("const MAX_ONBOARDING_DOC_BYTES = 10 * 1024 * 1024");
      expect(src).toContain('"application/pdf"');
      expect(src).toContain('"image/jpeg"');
      expect(src).toContain('"image/png"');
      expect(src).toContain('".pdf"');
      expect(src).toContain('".jpg"');
      expect(src).toContain('".jpeg"');
      expect(src).toContain('".png"');
      expect(src).toContain('type="file"');
      expect(src).toContain('accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"');
      expect(src).toContain('data-testid="onboarding-doc-file-input"');

      // Real storage upload to employee-documents + DB link + rollback on failure
      expect(src).toContain("uploadSecureFile({");
      expect(src).toContain('bucket: "employee-documents"');
      expect(src).toContain('.from("onboarding_document_requirements")');
      expect(src).toContain("await rollbackUploadedFile({");
      expect(src).toContain('reason: "onboarding_document_requirement_update_failed"');

      // Zero placeholder toast.info stub anywhere in the file
      expect(src).not.toContain("toast.info(");
    });
  });
});
