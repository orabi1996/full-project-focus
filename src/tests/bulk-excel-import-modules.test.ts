import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import {
  BULK_EXCEL_MODULES,
  BULK_EXCEL_MODULE_IDS,
  isValidIbanMod97,
  normalizeBulkModuleRow,
  validateBulkModuleRows,
  buildBulkModuleTemplateHeaders,
  buildBulkModuleExampleRow,
} from "../lib/business/bulk-excel-modules-rules";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

describe("Bulk Excel Upload Hub (5 New Modules + Migration 0018)", () => {
  it("defines all 5 requested Excel modules with Arabic headers and valid sample rows", () => {
    expect(BULK_EXCEL_MODULE_IDS).toEqual([
      "earnings",
      "deductions",
      "contracts",
      "bank_accounts",
      "dependents",
    ]);

    for (const moduleId of BULK_EXCEL_MODULE_IDS) {
      const headers = buildBulkModuleTemplateHeaders(moduleId);
      const example = buildBulkModuleExampleRow(moduleId);
      expect(headers.length).toBeGreaterThanOrEqual(5);
      expect(example.length).toBe(headers.length);

      const rawObj: Record<string, unknown> = { __sheetRow: 2 };
      headers.forEach((h, idx) => {
        rawObj[h] = example[idx];
      });
      const normalized = normalizeBulkModuleRow(moduleId, rawObj);
      const validated = validateBulkModuleRows(moduleId, [normalized]);
      expect(validated.errors, `Sample row for ${moduleId} must pass validation`).toEqual([]);
      expect(validated.valid).toHaveLength(1);
    }
  });

  it("validates Saudi IBAN using ISO 13616 Mod-97 checksum", () => {
    expect(isValidIbanMod97("SA0380000000608010167519")).toBe(true);
    expect(isValidIbanMod97("SA03 8000 0000 6080 1016 7519")).toBe(true);
    expect(isValidIbanMod97("SA9980000000608010167519")).toBe(false);
    expect(isValidIbanMod97("SA12345")).toBe(false);
  });

  it("rejects negative/zero amounts in earnings & deductions and invalid date ranges in contracts", () => {
    const earningErr = validateBulkModuleRows("earnings", [
      { employee_no: "EMP-1", title_ar: "بدل", amount: -100, effective_date: "2026-12-01", __sheetRow: 2 },
    ]);
    expect(earningErr.errors.length).toBeGreaterThan(0);

    const deductionErr = validateBulkModuleRows("deductions", [
      { employee_no: "EMP-1", title_ar: "خصم", amount: 0, effective_date: "2026-12-01", __sheetRow: 2 },
    ]);
    expect(deductionErr.errors.length).toBeGreaterThan(0);

    const contractErr = validateBulkModuleRows("contracts", [
      {
        employee_no: "EMP-1",
        contract_type: "full_time",
        contract_start_date: "2026-06-01",
        contract_end_date: "2026-05-01",
        basic_salary: 5000,
        __sheetRow: 2,
      },
    ]);
    expect(contractErr.errors.length).toBeGreaterThan(0);
  });

  it("normalizes Arabic numerals, Arabic enum labels, and Excel serial dates for dependents & contracts", () => {
    const depRow = normalizeBulkModuleRow("dependents", {
      "الرقم الوظيفي *": "EMP-٠٠١",
      "اسم المرافق بالعربية *": "محمد أحمد",
      "صلة القرابة *": "ابن",
      "الجنس": "ذكر",
      "تاريخ الميلاد": 43831, // 2020-01-01
      __sheetRow: 2,
    });
    const res = validateBulkModuleRows("dependents", [depRow]);
    expect(res.errors).toEqual([]);
    expect(res.valid[0].employeeNo).toBe("EMP-001");
    expect(res.valid[0].record.relationship).toBe("son");
    expect(res.valid[0].record.gender).toBe("male");
    expect(res.valid[0].record.birth_date).toBe("2020-01-01");
  });

  it("wires all 6 tabs in EmployeeExcelImport.tsx and uses dynamic xlsx import in BulkModuleExcelPanel.tsx", () => {
    const hubSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src", "components", "data-update", "EmployeeExcelImport.tsx"),
      "utf-8",
    );
    const panelSrc = fs.readFileSync(
      path.join(REPO_ROOT, "src", "components", "data-update", "BulkModuleExcelPanel.tsx"),
      "utf-8",
    );

    expect(hubSrc).toContain("استيراد / رفع البيانات عن طريق شيت إكسيل");
    expect(hubSrc).toContain("إضافة استحقاق");
    expect(hubSrc).toContain("إضافة استقطاع");
    expect(hubSrc).toContain("إضافة وتحديث العقود");
    expect(hubSrc).toContain("الحسابات البنكية");
    expect(hubSrc).toContain("بيانات المرافقين");
    expect(hubSrc).toContain("<BulkModuleExcelPanel moduleId={activeTab} />");
    expect(panelSrc).not.toMatch(/^import\s+.*from\s+["']xlsx["']/m);
    expect(panelSrc).toContain('await import("xlsx")');
  });

  it("registers Drizzle migration 0018 with RLS-protected tables and PostgREST schema reload", () => {
    const sqlPath = path.join(
      REPO_ROOT,
      "drizzle",
      "migrations",
      "0018_bulk_excel_import_modules.sql",
    );
    expect(fs.existsSync(sqlPath)).toBe(true);
    const sql = fs.readFileSync(sqlPath, "utf-8");

    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.employee_payroll_adjustments");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.employee_contracts");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.employee_dependents");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
    expect(BULK_EXCEL_MODULES.bank_accounts.supportsUpsert).toBe(true);
  });
});
