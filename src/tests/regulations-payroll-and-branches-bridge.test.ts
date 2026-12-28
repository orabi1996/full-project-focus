import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: () => chain, validator: () => chain, handler: () => vi.fn() };
  return { createServerFn: () => chain };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

import { computePayrollRun } from "../lib/business/payroll.functions";
import {
  evaluatePayrollBankCommissions,
  evaluatePayrollGosiSummary,
  evaluatePayrollRegulationsSummary,
} from "../lib/domains/payroll/regulations-payroll-bridge";
import { computeMultiBranchExecutiveAnalytics } from "../lib/domains/organization/branch-analytics-engine";
import { createDefaultBasicDataSetupState } from "../lib/domains/setup/basic-data-setup-store";
import {
  ANDALUS_40_REAL_BRANCHES,
  generateRealisticAndalusEmployees,
} from "../lib/business/andalus-realistic-seed";
import type { Employee, WorkLocation } from "../types";

function buildMockEmployeesFromAndalus(): {
  workLocations: WorkLocation[];
  employees: Employee[];
} {
  const workLocations: WorkLocation[] = ANDALUS_40_REAL_BRANCHES.map((b, idx) => ({
    id: `loc-${idx + 1}`,
    companyId: "comp-andalus",
    code: b.code,
    nameAr: b.nameAr,
    nameEn: b.nameEn,
    city: b.city,
    country: "SA",
    address: b.address,
    latitude: b.latitude,
    longitude: b.longitude,
    radiusMeters: b.radiusMeters,
    locationType: "branch",
    timezone: "Asia/Riyadh",
    status: "active",
  }));

  const generated = generateRealisticAndalusEmployees(500);
  const employees: Employee[] = generated.map((g, idx) => ({
    id: `emp-${idx + 1}`,
    companyId: "comp-andalus",
    employeeNo: g.employeeNo,
    firstNameAr: g.firstNameAr,
    lastNameAr: g.lastNameAr,
    firstNameEn: g.firstNameEn,
    lastNameEn: g.lastNameEn,
    email: g.email,
    phone: g.phone,
    nationalIdOrIqama: g.nationalIdOrIqama,
    nationality: g.nationality,
    gender: g.gender,
    birthDate: g.birthDate,
    maritalStatus: g.maritalStatus,
    subsidiaryId: "",
    departmentId: "unassigned",
    jobTitleAr: g.jobTitleAr,
    jobTitleEn: g.jobTitleEn,
    workLocationId: workLocations[idx % workLocations.length].id,
    hireDate: g.hireDate,
    contractType: "full_time",
    status: "active",
    completionScore: 96,
    basicSalary: g.basicSalary,
    housingAllowance: g.housingAllowance,
    transportAllowance: g.transportAllowance,
    otherAllowances: g.otherAllowances,
    totalSalary: g.totalSalary,
    bankName: g.bankName,
    iban: g.iban,
    nationalIdExpiry: idx < 5 ? "2027-01-15" : "2029-12-31",
  }));

  return { workLocations, employees };
}

describe("Live Regulations-to-Payroll Bridge & 40-Branch Al-Andalus Executive Analytics", () => {
  it("auto-detects new_1445 gradual GOSI cohort on server payroll for Saudis hired on/after 2024-07-03", async () => {
    const legacyEmpId = "20000000-0000-0000-0000-000000000011";
    const newEmpId = "20000000-0000-0000-0000-000000000012";
    const companyId = "10000000-0000-0000-0000-000000000001";

    const tables: Record<string, unknown> = {
      companies: { country: "SA", currency: "SAR" },
      payroll_country_policies: [],
      employees: [
        {
          id: legacyEmpId,
          company_id: companyId,
          employee_no: "AND-1001",
          full_name: "موظف قديم",
          hire_date: "2022-08-15",
          basic_salary: 10000,
          nationality: "سعودي",
          status: "active",
        },
        {
          id: newEmpId,
          company_id: companyId,
          employee_no: "AND-1002",
          full_name: "موظف جديد",
          hire_date: "2025-09-01",
          basic_salary: 10000,
          nationality: "سعودي",
          status: "active",
        },
      ],
      salary_profiles: [
        { employee_id: legacyEmpId, effective_from: "2022-08-15", basic_salary: 10000 },
        { employee_id: newEmpId, effective_from: "2025-09-01", basic_salary: 10000 },
      ],
      attendance_records: [],
      loans: [],
      payroll_runs: null,
    };

    const from = vi.fn((table: string) => {
      const response = { data: tables[table] ?? [], error: null };
      const query: any = { then: (resolve: any) => Promise.resolve(response).then(resolve) };
      for (const method of ["select", "in", "lte", "gte", "eq", "or", "order", "range", "is", "maybeSingle", "single"]) {
        query[method] = () => query;
      }
      return query;
    });
    const rpc = vi.fn(async () => ({ data: "40000000-0000-0000-0000-000000000001", error: null }));

    // December 2026: legacy = 9.75% (975 SAR), new_1445 = 10.75% (1075 SAR)
    const preview = await computePayrollRun({ from, rpc }, { year: 2026, month: 12 }, true);
    expect(preview.employees).toBe(2);
    // Total employee GOSI deductions = 975 + 1075 = 2050 -> totalNet = 20000 - 2050 = 17950
    expect(preview.totalNet).toBe(17950);
    // Total employer GOSI = 1175 + 1275 = 2450
    expect(preview.totalEmployerGosi).toBe(2450);
  });

  it("evaluates live GOSI 2024-2028 summary, per-bank WPS commissions, and regulation coverage across 500 employees", () => {
    const setupState = createDefaultBasicDataSetupState("مدارس الأندلس");
    const { employees } = buildMockEmployeesFromAndalus();

    const gosi = evaluatePayrollGosiSummary(employees, setupState.gosiSchedule, "2026-12-28");
    expect(gosi.activeEmployeesCount).toBe(500);
    expect(gosi.legacySaudiCount + gosi.newSaudiCount + gosi.nonSaudiCount).toBe(500);
    expect(gosi.legacySaudiCount).toBeGreaterThan(150);
    expect(gosi.newSaudiCount).toBeGreaterThan(80);
    expect(gosi.nonSaudiCount).toBeGreaterThan(80);
    expect(gosi.activeNewTierEmployeeRate).toBe(10.75);
    expect(gosi.activeNewTierEmployerRate).toBe(12.75);
    expect(gosi.nextStepDate).toBe("2027-07-01");
    expect(gosi.nextStepEmployeeRate).toBe(11.25);
    expect(gosi.totalCombinedGosi).toBeCloseTo(gosi.totalEmployeeGosi + gosi.totalEmployerGosi, 1);

    const bankComm = evaluatePayrollBankCommissions(
      employees,
      setupState.bankCommissions,
      "مصرف الراجحي",
    );
    expect(bankComm.totalEmployeesCovered).toBe(500);
    expect(bankComm.byBank.length).toBeGreaterThanOrEqual(5);
    expect(bankComm.byBank.reduce((s, r) => s + r.employeesCount, 0)).toBe(500);
    expect(bankComm.totalCombinedFee).toBeCloseTo(
      bankComm.totalCompanyFee + bankComm.totalEmployeeFee,
      2,
    );

    const coverage = evaluatePayrollRegulationsSummary(setupState);
    expect(coverage.activeEarningsCount).toBeGreaterThanOrEqual(7);
    expect(coverage.activeDeductionsCount).toBeGreaterThanOrEqual(6);
    expect(coverage.article93CappedDeductionsCount).toBeGreaterThan(0);
  });

  it("computes multi-branch executive analytics across all 40 Al-Andalus branches and 500 staff", () => {
    const setupState = createDefaultBasicDataSetupState("مدارس الأندلس");
    const { workLocations, employees } = buildMockEmployeesFromAndalus();

    const analytics = computeMultiBranchExecutiveAnalytics({
      workLocations,
      employees,
      loans: [],
      basicDataSetupState: setupState,
      referenceDateIso: "2026-12-28",
    });

    expect(analytics.totalBranches).toBe(40);
    expect(analytics.activeBranchesWithStaff).toBe(40);
    expect(analytics.totalEmployees).toBe(500);
    expect(analytics.overallSaudizationPct).toBeGreaterThan(60);
    expect(analytics.totalMonthlyGross).toBeGreaterThan(4_000_000);
    expect(analytics.totalExpiringDocs90Days).toBe(5);
    expect(analytics.cities.some((c) => c.city === "جدة")).toBe(true);
    expect(analytics.cities.some((c) => c.city === "الرياض")).toBe(true);
    expect(analytics.cities.some((c) => c.city === "مكة المكرمة")).toBe(true);

    // Verify UI wiring in PayrollView & ReportsView
    const payrollViewSource = readFileSync(
      resolve(process.cwd(), "src/components/payroll/PayrollView.tsx"),
      "utf8",
    );
    expect(payrollViewSource).toContain("<PayrollRegulationsLiveCard");
    expect(payrollViewSource).toContain("<BranchLoanBudgetsStrip");

    const reportsViewSource = readFileSync(
      resolve(process.cwd(), "src/components/reports/ReportsView.tsx"),
      "utf8",
    );
    expect(reportsViewSource).toContain("<BranchAnalyticsExecutivePanel />");
  });
});
