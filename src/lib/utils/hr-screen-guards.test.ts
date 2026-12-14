import { describe, expect, it } from "vitest";
import { notificationPath, normalizeHrSearch, validDocumentOwner } from "./hr-screen-guards";

describe("HR screen boundaries", () => {
  const staff = [{id: "employee"}];
  it("requires a selected, current employee for contracts", () => {
    for (const id of ["", "removed", "company-hq"]) expect(validDocumentOwner(id, "contract", staff)).toBe(false);
    expect(validDocumentOwner("employee", "contract", staff)).toBe(true);
  });
  it("keeps company records separate", () => {
    expect(validDocumentOwner("company-hq", "company", staff)).toBe(true);
    expect(validDocumentOwner("employee", "policy", staff)).toBe(false);
  });
  it("matches localized IDs and missing optional fields", () => {
    expect(normalizeHrSearch(" EMP-١۲3 ")).toBe("emp-123");
    expect(normalizeHrSearch(null)).toBe("");
  });
  it("keeps notification navigation internal", () => {
    expect(notificationPath("/documents?q=1#top")).toBe("/documents?q=1#top");
    for (const path of [null, "", "//example.org", "https://example.org", "/\\example.org", "/..//example.org"]) {
      expect(notificationPath(path)).toBeUndefined();
    }
  });
});
