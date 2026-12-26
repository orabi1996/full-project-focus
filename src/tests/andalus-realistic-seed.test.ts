import { describe, expect, it } from "vitest";
import {
  ANDALUS_40_REAL_BRANCHES,
  ANDALUS_REALISTIC_SEED_BATCH_ID,
  ANDALUS_SCHOOL_TARGET_PROFILE,
  buildAndalusCleanResetSql,
  generateRealisticAndalusEmployees,
  toExcelImportRow,
  toSupabaseEmployeeInsertRow,
  toSupabaseWorkLocationRow,
} from "../lib/business/andalus-realistic-seed";
import { validateImportRows } from "../lib/business/employee-import-rules";

function verifyMod97Iban(iban: string): boolean {
  if (!/^SA\d{22}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + "2810" + iban.slice(2, 4);
  let rem = 0;
  for (let i = 0; i < rearranged.length; i += 1) {
    rem = (rem * 10 + Number(rearranged[i])) % 97;
  }
  return rem === 1;
}

describe("Al-Andalus Schools (مدارس الأندلس) 40 Real Branches & 500 Realistic Employees Generator", () => {
  it("defines 40 unique real Saudi Al-Andalus branches with valid GPS coordinates and reset SQL", () => {
    expect(ANDALUS_40_REAL_BRANCHES).toHaveLength(40);
    const codes = new Set(ANDALUS_40_REAL_BRANCHES.map((b) => b.code));
    const names = new Set(ANDALUS_40_REAL_BRANCHES.map((b) => b.nameAr));
    expect(codes.size).toBe(40);
    expect(names.size).toBe(40);

    for (const branch of ANDALUS_40_REAL_BRANCHES) {
      expect(branch.latitude).toBeGreaterThan(16);
      expect(branch.latitude).toBeLessThan(33);
      expect(branch.longitude).toBeGreaterThan(34);
      expect(branch.longitude).toBeLessThan(56);
      const row = toSupabaseWorkLocationRow(branch, "a0000000-0000-0000-0000-000000000001");
      expect(row.status).toBe("active");
      expect(row.code).toBe(branch.code);
    }

    const sql = buildAndalusCleanResetSql("a0000000-0000-0000-0000-000000000001");
    expect(sql).toContain("مدارس الأندلس");
    expect(sql).toContain("DELETE FROM public.employees;");
    expect(sql).toContain("DELETE FROM public.requests;");
    expect(sql).toContain("DELETE FROM public.attendance_records;");
  });

  it("generates 500 unique realistic employees with valid Saudi IDs, Mod-97 IBANs, and 0 Excel validation errors", () => {
    expect(ANDALUS_SCHOOL_TARGET_PROFILE.legalNameAr).toBe("مدارس الأندلس");

    const list = generateRealisticAndalusEmployees(500);
    expect(list).toHaveLength(500);

    const empNos = new Set(list.map((e) => e.employeeNo));
    const nids = new Set(list.map((e) => e.nationalIdOrIqama));
    const phones = new Set(list.map((e) => e.phone));
    const ibans = new Set(list.map((e) => e.iban));

    expect(empNos.size).toBe(500);
    expect(nids.size).toBe(500);
    expect(phones.size).toBe(500);
    expect(ibans.size).toBe(500);

    // Every single IBAN must pass ISO-7064 Mod-97 validation
    for (const emp of list) {
      expect(verifyMod97Iban(emp.iban)).toBe(true);
      expect(emp.totalSalary).toBe(
        emp.basicSalary + emp.housingAllowance + emp.transportAllowance + emp.otherAllowances,
      );
      expect(emp.birthDate < emp.hireDate).toBe(true);
    }

    // Realistic demographic & GOSI cohort balance
    const saudiCount = list.filter((e) => e.nationality.startsWith("سعودي")).length;
    const femaleCount = list.filter((e) => e.gender === "female").length;
    const newGosiCohortCount = list.filter((e) => e.hireDate >= "2024-07-03").length;
    expect(saudiCount).toBeGreaterThan(300);
    expect(femaleCount).toBeGreaterThan(150);
    expect(newGosiCohortCount).toBeGreaterThan(100);
    expect(newGosiCohortCount).toBeLessThan(350);

    // 100% pass rate through canonical Excel validator
    const excelRows = list.map(toExcelImportRow);
    const { valid, errors } = validateImportRows(excelRows);
    expect(errors).toHaveLength(0);
    expect(valid).toHaveLength(500);

    // Direct Supabase insert payload is strictly pure employee record with batch marker
    const payload = toSupabaseEmployeeInsertRow(list[0], "a0000000-0000-0000-0000-000000000001");
    expect(payload.status).toBe("active");
    expect((payload.metadata as Record<string, unknown>).seedBatch).toBe(
      ANDALUS_REALISTIC_SEED_BATCH_ID,
    );
  });
});
