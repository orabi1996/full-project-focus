import { expect, it } from "vitest";
import { directorySelectionScope } from "./directory-selection";

const rows = [{ id: "a" }, { id: "b" }];
const filters = { page: 1, pageSize: 25, sort: "name" };
const initial = directorySelectionScope(filters, rows);

it("retains selection for equivalent results across table and card renders", () => {
  expect(directorySelectionScope({ ...filters }, rows.map((r) => ({ ...r })))).toBe(initial);
});

it("invalidates selection on query changes even while previous rows are displayed", () => {
  for (const change of [{ page: 2 }, { pageSize: 50 }, { sort: "date" }, { search: "none" }, { status: "active" }]) {
    expect(directorySelectionScope({ ...filters, ...change }, rows)).not.toBe(initial);
  }
});

it("invalidates selection on empty or replaced results even with identical counts", () => {
  expect(directorySelectionScope(filters, [])).not.toBe(initial);
  expect(directorySelectionScope(filters, [{ id: "c" }, { id: "d" }])).not.toBe(initial);
});
