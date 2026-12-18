import { expect, it } from "vitest";
import { assetConflict, claimTotals, validMoney } from "./entry-checks";

it("rejects non-positive and sub-cent inputs", () => {
  for (const amount of [0, -1, NaN, Infinity, 1.005]) expect(validMoney(amount)).toBe(false);
  expect(validMoney(10.35)).toBe(true);
});
it("never converts or adds amounts across currencies", () => {
  expect(claimTotals([{ currency: "USD", amount: 0.1 }, { currency: "SAR", amount: 2 }, { currency: "USD", amount: 0.2 }]))
    .toEqual([{ currency: "USD", amount: 0.3 }, { currency: "SAR", amount: 2 }]);
});
it("checks both identifiers without changing the original values", () => {
  const rows = [{ assetTag: "TAG-1", serialNumber: "SN-1" }];
  expect(assetConflict(rows, " tag-1 ", "")).toBeTruthy();
  expect(assetConflict(rows, "", "sn-1")).toBeTruthy();
  expect(assetConflict(rows, "TAG-2", "SN-2")).toBe("");
});
