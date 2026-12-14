import { expect, it, vi } from "vitest";
import { readInbox } from "./read-inbox";

it("allows recipient-only retry on a missing company column", async () => {
  const query = vi.fn(async (legacy: boolean) => ({error: legacy ? null : {code: "42703", message: "column notifications_inbox.company_id does not exist"}}));
  expect((await readInbox(query)).error).toBeNull();
  expect(query.mock.calls).toEqual([[false], [true]]);
});
it.each([null, {code:"42501",message:"company_id"}, {code:"42703",message:"recipient_id"}, {message:"network"}])("does not retry other responses %o", async error => {
  const query = vi.fn(async () => ({error}));
  expect((await readInbox(query)).error).toEqual(error);
  expect(query).toHaveBeenCalledOnce();
});
