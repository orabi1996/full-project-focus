import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  calculateDailyOvertimeFromAttendance,
  formatOvertimeDurationAr,
} from "../lib/domains/attendance/overtime-calculator";
import { buildRequestAttachmentPath } from "../lib/storage/storage-paths";
import { validateStorageFile } from "../lib/storage/storage-validation";
import type { ShiftDefinition } from "../types";

const morningSchoolShift: ShiftDefinition = {
  id: "shift-edu-1",
  code: "AND-SH-EDU",
  nameAr: "الدوام المدرسي الصباحي",
  nameEn: "Morning School Shift",
  color: "#0ea5e9",
  type: "fixed",
  startTime: "07:00",
  endTime: "13:00",
  graceMinutesArrival: 10,
  graceMinutesDeparture: 10,
  overtimeEligible: true,
  allowSinglePunch: false,
  workDays: [0, 1, 2, 3, 4], // Sun–Thu
  restDays: [5, 6], // Fri–Sat
  isOvernight: false,
  breakMinutes: 0,
  status: "active",
};

function readSrc(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), "utf8");
}

describe("Automatic Overtime Calculator & Managed Request Attachments", () => {
  it("auto-computes exact 2 hours (120 mins) when shift is 07:00–13:00 and check-out is 15:00", () => {
    const res = calculateDailyOvertimeFromAttendance({
      workDate: "2027-01-04", // Monday (working day)
      employee: { id: "emp-1", shiftId: "shift-edu-1" },
      shifts: [morningSchoolShift],
      attendanceSnapshot: {
        workDate: "2027-01-04",
        checkIn: "07:00",
        checkOut: "15:00",
        scheduledIn: "07:00",
        scheduledOut: "13:00",
        recordedOvertimeMinutes: 0,
        workedMinutes: 480,
        status: "present",
        source: "attendance_records",
      },
    });

    expect(res.status).toBe("detected");
    expect(res.overtimeMinutes).toBe(120);
    expect(res.overtimeHours).toBe(2);
    expect(res.overtimeFormattedAr).toBe("ساعتان (120 دقيقة)");
    expect(res.rateType).toBe("regular_150");
    expect(res.rateMultiplier).toBe(1.5);
  });

  it("computes partial hours & minutes cleanly (e.g. 1h 45m = 105 mins)", () => {
    const res = calculateDailyOvertimeFromAttendance({
      workDate: "2027-01-04",
      employee: { id: "emp-1", shiftId: "shift-edu-1" },
      shifts: [morningSchoolShift],
      attendanceSnapshot: {
        workDate: "2027-01-04",
        checkIn: "07:05", // within 10 min grace
        checkOut: "14:45",
        scheduledIn: "07:00",
        scheduledOut: "13:00",
        recordedOvertimeMinutes: 0,
        workedMinutes: 460,
        status: "present",
        source: "punches",
      },
    });

    expect(res.status).toBe("detected");
    expect(res.overtimeMinutes).toBe(105);
    expect(res.overtimeHours).toBe(1.75);
    expect(res.overtimeFormattedAr).toBe("ساعة واحدة و 45 دقيقة (105 دقيقة)");
  });

  it("guards against double-counting late arrivals beyond grace period as overtime", () => {
    const res = calculateDailyOvertimeFromAttendance({
      workDate: "2027-01-04",
      employee: { id: "emp-1", shiftId: "shift-edu-1" },
      shifts: [morningSchoolShift],
      attendanceSnapshot: {
        workDate: "2027-01-04",
        checkIn: "07:30", // 30 mins late (past 10m grace)
        checkOut: "15:00", // 2h past shift end, but worked 7.5h vs 6h shift -> 90m net
        scheduledIn: "07:00",
        scheduledOut: "13:00",
        recordedOvertimeMinutes: 0,
        workedMinutes: 450,
        status: "late",
        source: "attendance_records",
      },
    });

    expect(res.status).toBe("detected");
    expect(res.overtimeMinutes).toBe(90);
    expect(res.overtimeHours).toBe(1.5);
  });

  it("marks full worked duration on a weekly rest day (Friday) as holiday 200% overtime", () => {
    const res = calculateDailyOvertimeFromAttendance({
      workDate: "2027-01-01", // Friday (rest day)
      employee: { id: "emp-1", shiftId: "shift-edu-1" },
      shifts: [morningSchoolShift],
      attendanceSnapshot: {
        workDate: "2027-01-01",
        checkIn: "09:00",
        checkOut: "12:30",
        scheduledIn: null,
        scheduledOut: null,
        recordedOvertimeMinutes: 0,
        workedMinutes: 210,
        status: "present",
        source: "punches",
      },
    });

    expect(res.isRestDay).toBe(true);
    expect(res.status).toBe("detected");
    expect(res.overtimeMinutes).toBe(210);
    expect(res.overtimeHours).toBe(3.5);
    expect(res.rateType).toBe("holiday_200");
    expect(res.rateMultiplier).toBe(2.0);
  });

  it("returns within_shift / missing_checkout / no_attendance accurately with 0 overtime", () => {
    const within = calculateDailyOvertimeFromAttendance({
      workDate: "2027-01-04",
      employee: { id: "emp-1", shiftId: "shift-edu-1" },
      shifts: [morningSchoolShift],
      attendanceSnapshot: {
        workDate: "2027-01-04",
        checkIn: "07:00",
        checkOut: "13:00",
        scheduledIn: "07:00",
        scheduledOut: "13:00",
        recordedOvertimeMinutes: 0,
        workedMinutes: 360,
        status: "present",
        source: "attendance_records",
      },
    });
    expect(within.status).toBe("within_shift");
    expect(within.overtimeMinutes).toBe(0);

    const missingOut = calculateDailyOvertimeFromAttendance({
      workDate: "2027-01-04",
      employee: { id: "emp-1", shiftId: "shift-edu-1" },
      shifts: [morningSchoolShift],
      attendanceSnapshot: {
        workDate: "2027-01-04",
        checkIn: "07:00",
        checkOut: null,
        scheduledIn: "07:00",
        scheduledOut: "13:00",
        recordedOvertimeMinutes: 0,
        workedMinutes: 0,
        status: "incomplete",
        source: "punches",
      },
    });
    expect(missingOut.status).toBe("missing_checkout");
    expect(missingOut.overtimeMinutes).toBe(0);

    const none = calculateDailyOvertimeFromAttendance({
      workDate: "2027-01-04",
      employee: { id: "emp-1", shiftId: "shift-edu-1" },
      shifts: [morningSchoolShift],
      attendanceSnapshot: null,
    });
    expect(none.status).toBe("no_attendance");
    expect(none.overtimeMinutes).toBe(0);
    expect(formatOvertimeDurationAr(0)).toBe("0 دقيقة");
    expect(formatOvertimeDurationAr(45)).toBe("45 دقيقة");
  });

  it("validates request-attachments private bucket rules and deterministic paths", () => {
    const validPdf = validateStorageFile("request-attachments", {
      name: "تقرير_طبي.pdf",
      size: 1024 * 500,
      type: "application/pdf",
    });
    expect(validPdf.valid).toBe(true);

    const validXlsx = validateStorageFile("request-attachments", {
      name: "overtime_sheet.xlsx",
      size: 1024 * 200,
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    expect(validXlsx.valid).toBe(true);

    const blockedExe = validateStorageFile("request-attachments", {
      name: "virus.exe",
      size: 2048,
    });
    expect(blockedExe.valid).toBe(false);

    const safePath = buildRequestAttachmentPath({
      employeeId: "emp-123",
      requestType: "overtime",
      filename: "proof_photo.png",
    });
    expect(safePath).toMatch(/^requests\/emp-123\/overtime\/[a-z0-9]+_proof_photo\.png$/);
  });

  it("eliminates all raw attachment URL text inputs across Workflow, Assets, Setup & Engagement modals", () => {
    const workflow = readSrc("src/components/workflow/WorkflowView.tsx");
    expect(workflow).toContain("ManagedAttachmentUploader");
    expect(workflow).toContain("ManagedAttachmentViewerList");
    expect(workflow).toContain('data-testid="workflow-overtime-auto-duration"');
    expect(workflow).toContain('data-testid="workflow-overtime-breakdown-card"');
    expect(workflow).not.toContain('type="url"');
    expect(workflow).not.toContain("رابط المرفق");
    expect(workflow).not.toContain("reqAttachmentUrl");

    const assets = readSrc("src/components/assets/AssetsView.tsx");
    expect(assets).toContain("ManagedAttachmentUploader");
    expect(assets).not.toContain("رابط الملف / المستند");

    const assetsSetup = readSrc("src/components/setup/AssetsDocumentsSetupPanel.tsx");
    expect(assetsSetup).toContain("ManagedAttachmentUploader");
    expect(assetsSetup).not.toContain("رابط الملف المرجعي");

    const nomination = readSrc("src/components/engagement/NominateCampaignModal.tsx");
    expect(nomination).toContain("ManagedAttachmentUploader");
    expect(nomination).not.toContain("رابط الأدلة");
  });

  it("enforces private storage and scoped RLS in 20270101170000_request_attachments_storage.sql", () => {
    const migPath = resolve(
      process.cwd(),
      "supabase/migrations/20270101170000_request_attachments_storage.sql",
    );
    expect(existsSync(migPath)).toBe(true);
    const sql = readFileSync(migPath, "utf8");
    expect(sql).toContain("'request-attachments'");
    expect(sql).toContain("can_access_storage_object('request-attachments', name)");
    expect(sql).not.toMatch(/public\s*=\s*true/i);
    expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    expect(sql).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
  });
});
