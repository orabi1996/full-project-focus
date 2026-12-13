import { expect, it } from "vitest";
import { isEmptyDirectory } from "./directory-empty-state";

it("only treats a zero unfiltered count as an empty directory", () => {
  expect(isEmptyDirectory(0, false)).toBe(true);
  expect(isEmptyDirectory(0, true)).toBe(false);
  expect(isEmptyDirectory(818, false)).toBe(false);
  expect(isEmptyDirectory(818, true)).toBe(false);
});
