import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import {
  evaluatePayrollRunEligibilityAndAdjustments,
  getEmployeeExcelAdjustmentsForMonth,
} from "../lib/domains/payroll/payroll-hold-and-adjustments";
import {
  BULK_PHASE2_MODULES,
  buildPhase2TemplateHeaders,
  buildPhase2ExampleRow,
  normalizePhase2Row,
  validatePhase2Rows,
} from "../lib/business/bulk-excel-phase2-rules";
import {
  CENTRALIZED_SETUP_LINKS,
  getCentralizedSetupPath,
} from "../lib/setup/setup-unification-registry";
import { computeHrProactiveAlerts } from "../components/dashboard/HrProactiveAlertsRadar";
import type { Employee } from "../types";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

describe("Sprint 13 — 9-Developer Expansion Wave Verification", () => {
  describe("DEV-06 أحمد السالم: Payroll Hold & Excel Adjustments Engine", () => {
    it("excludes payrollHold employees and aggregates matching monthly + period-specific Excel earnings/deductions", () => {
      const emps = [
        {
          id: "e1",
          employeeNo: "EMP-101",
          firstNameAr: "أحمد",
          lastNameAr: "سالم",
          payrollHold: false,
          metadata: {
            earnings: [
              { titleAr: "بدل إضافي", amount: 500, recurrence: "monthly", effectiveDate: "2026-01-01" },
              { titleAr: "مكافأة ديسمبر", amount: 1200, recurrence: "one_time", payrollMonth: "2026-12" },
              { titleAr: "مكافأة قديمة", amount: 999, recurrence: "one_time", payrollMonth: "2026-10" },
            ],
            deductions: [
              { titleAr: "خصم تأخير", amount: 200, recurrence: "one_time", effectiveDate: "2026-12-05" },
            ],
          },
        },
        {
          id: "e2",
          employeeNo: "EMP-102",
          firstNameAr: "خالد",
          lastNameAr: "العتيبي",
          payrollHold: true,
          payrollHoldReason: "مراجعة عهدة مالية",
          metadata: {
            earnings: [{ titleAr: "بدل", amount: 300, recurrence: "monthly" }],
          },
        },
      ];

      const report = evaluatePayrollRunEligibilityAndAdjustments(emps, "2026-12");
      expect(report.eligibleEmployees).toHaveLength(1);
      expect(report.eligibleEmployees[0].id).toBe("e1");
      expect(report.heldEmployees).toHaveLength(1);
      expect(report.heldEmployees[0].reason).toBe("مراجعة عهدة مالية");
      expect(report.totalExcelEarnings).toBe(1700);
      expect(report.totalExcelDeductions).toBe(200);

      const single = getEmployeeExcelAdjustmentsForMonth(emps[0], "2026-12");
      expect(single.extraEarnings).toBe(1700);
      expect(single.extraDeductions).toBe(200);
    });
  });

  describe("DEV-11 نواف الشمري: Bulk Excel Phase 2 (Leave Balances & Loans)", () => {
    it("validates sample rows cleanly for both leave_balances and loans modules", () => {
      for (const moduleId of ["leave_balances", "loans"] as const) {
        expect(BULK_PHASE2_MODULES[moduleId]).toBeDefined();
        const headers = buildPhase2TemplateHeaders(moduleId);
        const example = buildPhase2ExampleRow(moduleId);
        const raw: Record<string, unknown> = { __sheetRow: 2 };
        headers.forEach((h, i) => {
          raw[h] = example[i];
        });
        const normalized = normalizePhase2Row(moduleId, raw);
        const res = validatePhase2Rows(moduleId, [normalized]);
        expect(res.errors, `${moduleId} sample must pass validation`).toEqual([]);
        expect(res.valid).toHaveLength(1);
      }
    });
  });

  describe("DEV-12 ريم الدوسري: Proactive HR Alerts Radar", () => {
    it("detects identity expiry, contract expiry, probation ending, and payroll holds accurately", () => {
      const now = new Date("2026-12-18T00:00:00Z");
      const mockEmp = {
        id: "emp-radar-1",
        employeeNo: "EMP-900",
        firstNameAr: "فهد",
        lastNameAr: "الدوسري",
        status: "probation",
        nationalIdExpiry: "2027-01-05",
        contractEndDate: "2027-01-20",
        probationEndDate: "2026-12-28",
        payrollHold: true,
        payrollHoldReason: "توقف مؤقت",
      } as unknown as Employee;

      const radar = computeHrProactiveAlerts([mockEmp], now);
      expect(radar.hasAlerts).toBe(true);
      expect(radar.byCategory.identity_expiry.items).toHaveLength(1);
      expect(radar.byCategory.contract_expiry.items).toHaveLength(1);
      expect(radar.byCategory.probation_ending.items).toHaveLength(1);
      expect(radar.byCategory.payroll_hold.items).toHaveLength(1);
    });
  });

  describe("DEV-14 سلمى الغامدي: Centralized Setup Unification Registry", () => {
    it("maps core operational modules to valid /setup?tab=... paths in a single unified hub", () => {
      expect(Object.keys(CENTRALIZED_SETUP_LINKS).length).toBeGreaterThanOrEqual(14);
      expect(getCentralizedSetupPath("payroll")).toContain("/setup?tab=");
      expect(getCentralizedSetupPath("leaves")).toContain("/setup?tab=");
      expect(getCentralizedSetupPath("attendance")).toContain("/setup?tab=");
      expect(getCentralizedSetupPath("shifts")).toContain("/setup?tab=");
      expect(getCentralizedSetupPath("unknown_module")).toBe("/setup");
    });
  });

  describe("DEV-07, DEV-10, DEV-13 & Screen Wiring Contracts", () => {
    it("wires all new panels cleanly into PayrollView, EmployeeFullProfileView, DashboardView, and 8-tab Excel Hub", () => {
      const payrollSrc = fs.readFileSync(
        path.join(REPO_ROOT, "src", "components", "payroll", "PayrollView.tsx"),
        "utf-8",
      );
      const profileSrc = fs.readFileSync(
        path.join(REPO_ROOT, "src", "components", "employees", "EmployeeFullProfileView.tsx"),
        "utf-8",
      );
      const dashSrc = fs.readFileSync(
        path.join(REPO_ROOT, "src", "components", "dashboard", "DashboardView.tsx"),
        "utf-8",
      );
      const excelSrc = fs.readFileSync(
        path.join(REPO_ROOT, "src", "components", "data-update", "EmployeeExcelImport.tsx"),
        "utf-8",
      );
      const mig19 = fs.readFileSync(
        path.join(REPO_ROOT, "drizzle", "migrations", "0019_restore_attendance_and_leave_setup_rpcs.sql"),
        "utf-8",
      );

      expect(payrollSrc).toContain("<PayrollHoldSummaryBanner");
      expect(payrollSrc).toContain("<SettlementClearanceLetterModal");
      expect(payrollSrc).toContain('<CentralizedSetupRedirectBanner moduleId="payroll"');
      expect(payrollSrc).toContain("if (emp.payrollHold) return false;");

      expect(profileSrc).toContain("<EmployeeExtendedRecordsPanel");
      expect(dashSrc).toContain("<HrProactiveAlertsRadar");
      expect(excelSrc).toContain("leave_balances");
      expect(excelSrc).toContain("loans");

      expect(mig19).toContain("CREATE OR REPLACE FUNCTION public.save_attendance_policy");
      expect(mig19).toContain("CREATE OR REPLACE FUNCTION public.adjust_leave_balance");
      expect(mig19).toContain("CREATE OR REPLACE FUNCTION public.decide_leave_request");
      expect(mig19).toContain("NOTIFY pgrst, 'reload schema';");
    });
  });
});
