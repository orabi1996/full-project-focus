import { expect, it, vi } from "vitest";
import { attendanceLabel, attendanceMonth } from "./attendance-display";

it("distinguishes leave and remote work from absence", () => {
  expect(["present", "late", "absent", "leave", "remote", "unknown"].map(attendanceLabel))
    .toEqual(["حاضر بالموعد", "متأخر", "غائب", "إجازة", "عمل عن بُعد", "غير محدد"]);
});

it("uses the company's day at year and leap-month boundaries", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2025-12-31T21:05:00Z"));
    expect(attendanceMonth("Asia/Riyadh")).toEqual({ from: "2026-01-01", to: "2026-01-01" });
    expect(attendanceMonth("UTC")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    vi.setSystemTime(new Date("2024-02-29T20:59:00Z"));
    expect(attendanceMonth("Asia/Riyadh")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
  } finally {
    vi.useRealTimers();
  }
});
