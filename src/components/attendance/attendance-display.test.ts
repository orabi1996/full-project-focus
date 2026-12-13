import { expect, it } from "vitest";
import { attendanceLabel, attendanceMonth } from "./attendance-display";

it("distinguishes leave and remote work from absence", () => {
  expect(["present", "late", "absent", "leave", "remote", "unknown"].map(attendanceLabel))
    .toEqual(["حاضر بالموعد", "متأخر", "غائب", "إجازة", "عمل عن بُعد", "غير محدد"]);
});

it("keeps local month boundaries at midnight including leap years", () => {
  expect(attendanceMonth(new Date(2026, 0, 1, 0, 5))).toEqual({ from: "2026-01-01", to: "2026-01-01" });
  expect(attendanceMonth(new Date(2024, 1, 29, 23, 59))).toEqual({ from: "2024-02-01", to: "2024-02-29" });
});
