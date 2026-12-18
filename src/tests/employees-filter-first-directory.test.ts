import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_EMPLOYEE_FILTER_DRAFT,
  PRIMARY_STATUS_CARDS,
  countActiveEmployeeFilters,
  getEmployeeStatusFilterLabel,
  buildEmployeeDirectoryFilterSummary,
} from "../components/employees/employee-directory-filters";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

describe("Filter-First Employees Directory & 4 Core Status Filters", () => {
  describe("Pure filter helpers (employee-directory-filters.ts)", () => {
    it("exposes all 4 primary HR status cards: active, suspended, payroll_hold, settled", () => {
      const values = PRIMARY_STATUS_CARDS.map((c) => c.value);
      expect(values).toEqual(["active", "suspended", "payroll_hold", "settled"]);
    });

    it("counts active filter criteria accurately and ignores default values", () => {
      expect(countActiveEmployeeFilters(DEFAULT_EMPLOYEE_FILTER_DRAFT)).toBe(0);
      expect(
        countActiveEmployeeFilters({
          ...DEFAULT_EMPLOYEE_FILTER_DRAFT,
          status: "payroll_hold",
          search: "أحمد",
          departmentId: "dept-1",
        }),
      ).toBe(3);
    });

    it("returns clear Arabic labels for active, suspended, payroll_hold, and settled", () => {
      expect(getEmployeeStatusFilterLabel("active")).toContain("مفعّل");
      expect(getEmployeeStatusFilterLabel("suspended")).toContain("موقوف");
      expect(getEmployeeStatusFilterLabel("payroll_hold")).toContain("مسير");
      expect(getEmployeeStatusFilterLabel("settled")).toContain("تصفي");
    });

    it("builds human-readable Arabic filter summary chips with lookup resolution including job classification filters", () => {
      const chips = buildEmployeeDirectoryFilterSummary(
        {
          ...DEFAULT_EMPLOYEE_FILTER_DRAFT,
          status: "settled",
          mainDepartment: "العمليات",
          departmentId: "dept-1",
          jobCategory: "تخصصي / فني",
          jobGrade: "المستوى الثالث",
          specialization: "محاسبة",
          workType: "hybrid",
          search: "1001",
        },
        {
          departments: [{ id: "dept-1", nameAr: "المالية" }],
        },
      );
      expect(chips.some((c) => c.includes("تصفي"))).toBe(true);
      expect(chips.some((c) => c.includes("العمليات"))).toBe(true);
      expect(chips.some((c) => c.includes("تخصصي / فني"))).toBe(true);
      expect(chips.some((c) => c.includes("المستوى الثالث"))).toBe(true);
      expect(chips.some((c) => c.includes("محاسبة"))).toBe(true);
      expect(chips.some((c) => c.includes("هجين"))).toBe(true);
      expect(chips.some((c) => c.includes("المالية"))).toBe(true);
      expect(chips.some((c) => c.includes("1001"))).toBe(true);
    });
  });

  describe("EmployeesView Filter-First UX Contract", () => {
    const viewSource = fs.readFileSync(
      path.join(REPO_ROOT, "src", "components", "employees", "EmployeesView.tsx"),
      "utf-8",
    );

    it("starts with hasAppliedQuery = false and gates useEmployeeDirectory behind enabled: hasAppliedQuery", () => {
      expect(viewSource).toContain("const [hasAppliedQuery, setHasAppliedQuery] = useState(false);");
      expect(viewSource).toContain("useEmployeeDirectory(directoryFilters, { enabled: hasAppliedQuery })");
    });

    it("renders EmployeeFilterGateway before any results and EmployeeActiveQueryBanner after applying filters", () => {
      expect(viewSource).toContain("{!hasAppliedQuery ? (");
      expect(viewSource).toContain("<EmployeeFilterGateway");
      expect(viewSource).toContain("<EmployeeActiveQueryBanner");
    });

    it("exposes status options and badges for active, suspended, payroll_hold, and settled", () => {
      expect(viewSource).toContain('value="payroll_hold"');
      expect(viewSource).toContain('value="settled"');
      expect(viewSource).toContain("موقوف مسير");
      expect(viewSource).toContain("تمت تصفيته");
      expect(viewSource).toContain("useSetEmployeePayrollHold");
    });
  });

  describe("Migration 0017 & Product Story Contract", () => {
    it("contains Drizzle migration 0017 with payroll_hold, extended statuses, supports_extended_statuses, and schema reload", () => {
      const sqlPath = path.join(
        REPO_ROOT,
        "drizzle",
        "migrations",
        "0017_employee_directory_status_and_payroll_hold.sql",
      );
      expect(fs.existsSync(sqlPath)).toBe(true);
      const sql = fs.readFileSync(sqlPath, "utf-8");

      expect(sql).toContain("ADD COLUMN IF NOT EXISTS payroll_hold");
      expect(sql).toContain("CREATE OR REPLACE FUNCTION public.get_employee_directory");
      expect(sql).toContain("CREATE OR REPLACE FUNCTION public.get_employee_directory_kpis");
      expect(sql).toContain("CREATE OR REPLACE FUNCTION public.set_employee_payroll_hold");
      expect(sql).toContain("'supports_extended_statuses', true");
      expect(sql).toContain("payroll_hold_count");
      expect(sql).toContain("settled_count");
      expect(sql).toContain("suspended_count");
      expect(sql).toContain("NOTIFY pgrst, 'reload schema';");
    });

    it("registers migration 0017 in drizzle/_journal.json and docs/product-stories/employees-filter-first-directory.md", () => {
      const journal = JSON.parse(
        fs.readFileSync(
          path.join(REPO_ROOT, "drizzle", "migrations", "meta", "_journal.json"),
          "utf-8",
        ),
      );
      expect(
        journal.entries.some(
          (e: { idx: number; tag: string }) =>
            e.idx === 17 && e.tag === "0017_employee_directory_status_and_payroll_hold",
        ),
      ).toBe(true);
      expect(
        fs.existsSync(
          path.join(REPO_ROOT, "docs", "product-stories", "employees-filter-first-directory.md"),
        ),
      ).toBe(true);
    });
  });
});
