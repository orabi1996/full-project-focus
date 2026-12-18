import { expect, it } from "vitest";
import { canSubmitSelection } from "./inbox-selection";

it("never submits an invisible request or a refreshing selection", () => {
  const page = [{ id: "a" }, { id: "b" }];
  expect(canSubmitSelection(["a"], page, false)).toBe(true);
  expect(canSubmitSelection(["a", "c"], page, false)).toBe(false);
  expect(canSubmitSelection(["a"], [], false)).toBe(false);
  expect(canSubmitSelection([], page, false)).toBe(false);
  expect(canSubmitSelection(["a"], page, true)).toBe(false);
});
