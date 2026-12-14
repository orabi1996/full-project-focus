import { it, expect } from "vitest";
import { eligiblePeer, requestProblem } from "./workflow-form";

it("requires ordered dates but allows same-day leave", () => {
  expect(requestProblem("leave", "2026-12-14", "2026-12-13", "", "")).toBeTruthy();
  expect(requestProblem("leave", "2026-12-14", "2026-12-14", "", "")).toBe("");
  expect(requestProblem("overtime", "", "", "", 1)).toBeTruthy();
});
it("rejects non-positive financial amounts", () => {
  expect(requestProblem("loan_advance", "", "", -1, "")).toBeTruthy();
  expect(requestProblem("expense_claim", "", "", 0, "")).toBeTruthy();
  expect(requestProblem("expense_claim", "", "", 5, "")).toBe("");
});
it("requires a distinct active account in the same company", () => {
  const owner = { id: "a", user_id: "u", company_id: "one" };
  const peer = { id: "b", user_id: "v", company_id: "one", status: "active" };
  expect(eligiblePeer(peer, owner)).toBe(true);
  for (const change of [{ user_id: "u" }, { user_id: null }, { company_id: "two" }, { status: "terminated" }]) {
    expect(eligiblePeer({ ...peer, ...change }, owner)).toBe(false);
  }
  expect(eligiblePeer(peer, { ...owner, company_id: null })).toBe(false);
});
