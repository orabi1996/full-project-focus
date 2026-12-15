import { expect, it } from "vitest";
import { absentLetterAmount, missingLetterPay } from "./letter-eligibility";

it.each(["salary_certificate", "employment_contract"])("checks both amounts for %s", type => {
  expect(missingLetterPay(type, undefined, 100)).toBe(true);
  expect(missingLetterPay(type, 100, null)).toBe(true);
  expect(missingLetterPay(type, 0, 0)).toBe(false);
});
it.each(["embassy_visa_letter", "bank_account_letter"])("requires a finite total for %s", type => {
  expect(missingLetterPay(type, null, 200)).toBe(false);
  expect(missingLetterPay(type, 200, NaN)).toBe(true);
  expect(missingLetterPay(type, 200, -1)).toBe(true);
});
it.each(["experience_certificate", "clearance_letter"])("does not require pay for %s", type => {
  expect(missingLetterPay(type, undefined, null)).toBe(false);
});

it("distinguishes missing source amounts from recorded zero", () => {
  for (const amount of [null, undefined, "", " ", NaN, "invalid", -1]) expect(absentLetterAmount(amount)).toBe(true);
  for (const amount of [0, "0", 100, "100.5"]) expect(absentLetterAmount(amount)).toBe(false);
});
