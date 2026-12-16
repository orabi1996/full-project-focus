import { expect, it } from "vitest";
import { employeeStepError } from "./employee-wizard-validation";

const data = {
  firstNameAr: "اسم", lastNameAr: "اختبار", nationality: "مصر", email: "user@example.test",
  personalEmail: "", hireDate: "2026-05-01", birthDate: "", contractStartDate: "",
  contractEndDate: "", contractDurationType: "fixed_term", weeklyWorkDays: 5,
  basicSalary: 0, housingAllowance: 0, transportAllowance: 0, customAllowances: [], customDeductions: [],
};

it("accepts required fields without forcing optional manager or pay", () => {
  for (let step = 1; step <= 5; step++) expect(employeeStepError(data, step)).toBe("");
});
it("rejects empty names and nationality", () => {
  for (const key of ["firstNameAr", "lastNameAr", "nationality"]) expect(employeeStepError({...data, [key]: "  "}, 1)).toBeTruthy();
});
it("checks work and optional personal addresses", () => {
  expect(employeeStepError({...data, email: "invalid"}, 2)).toBeTruthy();
  expect(employeeStepError({...data, personalEmail: "wrong@"}, 2)).toBeTruthy();
});
it("checks birth and hire chronology", () => {
  expect(employeeStepError({...data, birthDate: data.hireDate}, 3)).toBeTruthy();
  expect(employeeStepError({...data, hireDate: ""}, 3)).toBeTruthy();
});
it("checks contract chronology and working days", () => {
  expect(employeeStepError({...data, contractEndDate: "2026-04-30"}, 4)).toBeTruthy();
  expect(employeeStepError({...data, weeklyWorkDays: 8}, 4)).toBeTruthy();
});
it("rejects negative pay and invalid deductions", () => {
  expect(employeeStepError({...data, basicSalary: -1}, 5)).toBeTruthy();
  expect(employeeStepError({...data, customDeductions: [{amount: NaN}]}, 5)).toBeTruthy();
});
