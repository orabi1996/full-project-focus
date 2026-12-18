import { describe, it, expect } from "vitest";
import { IMPORT_COLUMNS, templateHeaders, validateImportRows, normalizeRowKeys } from "../lib/business/employee-import-rules";

const base = { employee_no: "A1", full_name: "علي", job_title: "محاسب", hire_date: "2026-01-01", basic_salary: 5000 };

describe("employee excel import rules", () => {
  it("accepts a complete row with Arabic headers", () => {
    const r = validateImportRows([normalizeRowKeys({ "الرقم الوظيفي *": "A1", "الاسم الكامل": "علي", "المسمى الوظيفي": "محاسب", "تاريخ التعيين": "01/02/2026", "الراتب الأساسي": "٥٠٠٠" })]);
    expect(r.valid[0].record.hire_date).toBe("2026-02-01");
    expect(r.valid[0].record.basic_salary).toBe(5000);
  });
  it("rejects duplicate employee numbers in file and in system", () => {
    const r = validateImportRows([base, base, { ...base, employee_no: "OLD" }], { existingNos: new Set(["OLD"]) });
    expect(r.valid).toHaveLength(1);
    expect(r.errors).toHaveLength(2);
  });
  it("rejects invalid national id and IBAN", () => {
    const r = validateImportRows([{ ...base, national_id_or_iqama: "3123", iban: "SA12" }]);
    expect(r.valid).toHaveLength(0);
  });
});

describe("employee workbook and add form parity", () => {
  it("round-trips every template header without duplicate aliases", () => {
    const mapped = normalizeRowKeys(Object.fromEntries(templateHeaders().map((h, i) => [h, i])));
    expect(Object.keys(mapped)).toHaveLength(IMPORT_COLUMNS.length);
    IMPORT_COLUMNS.forEach((col, i) => expect(mapped[col.key]).toBe(i));
  });
  it("stores allowances using the same metadata as manual entry", () => {
    const {valid} = validateImportRows([{...base, full_name:"", first_name_ar:"علي", last_name_ar:"حسن", work_email:"qa@example.org", housing_allowance:500, transport_allowance:200, other_allowances:100}]);
    expect(valid[0].record).toMatchObject({full_name:"علي حسن",email:"qa@example.org", total_salary:5800,
      metadata:{housingAllowance:500, transportAllowance:200, otherAllowances:100}});
    expect(valid[0].record).not.toHaveProperty("housing_allowance");
  });
  it.each([{birth_date:"2026-01-01"}, {hire_date:"2026-02-30"}, {email:"a@example.org", work_email:"b@example.org"},
    {housing_allowance:100, total_salary:5000}, {contract_type:"?"}, {personal_email:"bad"}])("preserves source row on invalid cells %o", invalid => {
      const result = validateImportRows([{...base, ...invalid, __sheetRow:12}]);
      expect(result.valid).toHaveLength(0);
      expect(result.errors[0].row).toBe(12);
  });
});
