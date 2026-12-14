import { it, expect } from "vitest";
import { matchesAssignment } from "./request-scope";
it("requires current assignment in the same company and rejects self approval", () => {
  const step = { step_order: 1, approver_user_id: "me", status: "pending" };
  const check = (company: string | null, owner = "other", index = 1, actor = "me", status = "pending") =>
    matchesAssignment({ ...step, approver_user_id: actor, status }, "me", index, company, new Set(["a"]), owner);
  expect(check("a")).toBe(true);
  expect(check(null)).toBe(false);
  expect(check("b")).toBe(false);
  expect(check("a", "me")).toBe(false);
  expect(check("a", "other", 2)).toBe(false);
  expect(check("a", "other", 1, "another")).toBe(false);
  expect(check("a", "other", 1, "me", "approved")).toBe(false);
});
