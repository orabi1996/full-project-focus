import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import { evaluateAttendanceLeavePayrollSync } from "../lib/domains/attendance/attendance-leave-payroll-bridge";
import { reconcileLeaveBalancesWithRequests } from "../lib/domains/leaves/leave-balance-reconciliation";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

describe("Sprint 14 — Attendance ↔ Leaves ↔ Payroll Auto-Sync & Unified Setup", () => {
  describe("DEV-06 أحمد السالم: Attendance → Leaves & Payroll Bridge", () => {
    it("detects duplicate punches, missing check-outs, leave overlaps, unapproved overtime, and computes unpaid leave deduction", () => {
      const report = evaluateAttendanceLeavePayrollSync({
        periodMonth: "2026-12",
        daysBasis: 30,
        employees: [
          { id: "e1", employeeNo: "EMP-1", firstNameAr: "سالم", lastNameAr: "العنزي", basicSalary: 9000 },
          { id: "e2", employeeNo: "EMP-2", firstNameAr: "فاطمة", lastNameAr: "الحربي", basicSalary: 6000, payrollHold: true },
        ],
        attendanceRecords: [
          { id: "a1", employeeId: "e1", workDate: "2026-12-02", status: "present", checkIn: "08:00", checkOut: "16:00", overtimeMinutes: 120, overtimeApproved: true },
          { id: "a2", employeeId: "e1", workDate: "2026-12-02", status: "present", checkIn: "08:05", checkOut: "16:05" },
          { id: "a3", employeeId: "e1", workDate: "2026-12-03", status: "late", checkIn: "08:40", checkOut: null, lateMinutes: 40, overtimeMinutes: 60, overtimeApproved: false },
          { id: "a4", employeeId: "e1", workDate: "2026-12-10", status: "present", checkIn: "08:00", checkOut: "16:00" },
          { id: "a5", employeeId: "e2", workDate: "2026-12-11", status: "absent" },
          { id: "a6", employeeId: "e1", workDate: "2026-11-15", status: "absent" }, // outside period
        ],
        leaveRequests: [
          { id: "l1", employeeId: "e1", startDate: "2026-12-10", endDate: "2026-12-11", status: "approved", isPaid: false, leaveTypeName: "بدون أجر" },
          { id: "l2", employeeId: "e1", startDate: "2026-12-20", endDate: "2026-12-22", status: "approved", isPaid: true, leaveTypeName: "سنوية" },
        ],
      });

      expect(report.totalRecords).toBe(5);
      expect(report.duplicatePunchCount).toBe(1);
      expect(report.missingCheckoutCount).toBe(1);
      expect(report.leaveOverlapCount).toBe(1);
      expect(report.isReadyForPayroll).toBe(false);
      expect(report.totalApprovedOvertimeHours).toBe(2);
      expect(report.totalUnapprovedOvertimeHours).toBe(1);
      expect(report.totalPaidLeaveDays).toBe(3);
      expect(report.totalUnpaidLeaveDays).toBe(2);
      expect(report.totalEstimatedUnpaidLeaveDeduction).toBe(600); // (9000/30)*2
      expect(report.anomalies.some((a) => a.type === "unapproved_overtime")).toBe(true);
    });
  });

  describe("DEV-07 عمر الفاروق: Leave Balance Reconciliation Engine", () => {
    it("flags negative balances, usage mismatches, pending overflows, and unpaid leave payroll impact", () => {
      const report = reconcileLeaveBalancesWithRequests({
        year: 2026,
        balances: [
          { id: "b1", employeeId: "e1", employeeName: "علي", leaveTypeId: "annual", leaveTypeName: "سنوية", entitledDays: 21, usedDays: 2, remainingDays: 19, year: 2026 },
          { id: "b2", employeeId: "e2", employeeName: "منى", leaveTypeId: "sick", leaveTypeName: "مرضية", entitledDays: 5, usedDays: 7, remainingDays: -2, year: 2026 },
        ],
        requests: [
          { id: "r1", employeeId: "e1", employeeName: "علي", leaveTypeId: "annual", leaveTypeName: "سنوية", startDate: "2026-05-01", endDate: "2026-05-05", days: 5, status: "approved", isPaid: true },
          { id: "r2", employeeId: "e1", employeeName: "علي", leaveTypeId: "annual", leaveTypeName: "سنوية", startDate: "2026-08-01", endDate: "2026-08-25", days: 25, status: "pending", isPaid: true },
          { id: "r3", employeeId: "e1", employeeName: "علي", leaveTypeId: "unpaid", leaveTypeName: "بدون أجر", startDate: "2026-12-01", endDate: "2026-12-03", days: 3, status: "approved", isPaid: false },
        ],
      });

      expect(report.isReconciled).toBe(false);
      expect(report.negativeBalancesCount).toBe(1);
      expect(report.mismatchCount).toBeGreaterThanOrEqual(1);
      expect(report.totalApprovedUnpaidDays).toBe(3);
      expect(report.issues.some((i) => i.kind === "negative_balance")).toBe(true);
      expect(report.issues.some((i) => i.kind === "usage_mismatch")).toBe(true);
      expect(report.issues.some((i) => i.kind === "pending_request_overflow")).toBe(true);
      expect(report.issues.some((i) => i.kind === "unpaid_leave_payroll_impact")).toBe(true);
    });
  });

  describe("DEV-08, DEV-09, DEV-10 Wiring & Centralized Setup Rollout", () => {
    const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf-8");

    it("wires AttendancePayrollSyncCard, LeaveBalanceSyncPanel, and PayrollAttendanceLeaveBridgeBanner cleanly", () => {
      expect(read("src/components/attendance/AttendanceView.tsx")).toContain("<AttendancePayrollSyncCard");
      expect(read("src/components/leaves/LeavesView.tsx")).toContain("<LeaveBalanceSyncPanel");
      expect(read("src/components/payroll/PayrollView.tsx")).toContain("<PayrollAttendanceLeaveBridgeBanner");
      expect(read("src/components/payroll/PayrollView.tsx")).toContain("unpaidLeaveByEmployee: unpaidLeaveByEmployeePayload");
      expect(read("src/lib/business/payroll.functions.ts")).toContain("getEmployeeExcelAdjustmentsForMonth");
      expect(read("src/lib/business/payroll.functions.ts")).toContain("heldEmployeesCount");
    });

    it("mounts CentralizedSetupRedirectBanner across all 12 core operational views", () => {
      const views = [
        "src/components/payroll/PayrollView.tsx",
        "src/components/attendance/AttendanceView.tsx",
        "src/components/leaves/LeavesView.tsx",
        "src/components/shifts/ShiftsView.tsx",
        "src/components/performance/PerformanceView.tsx",
        "src/components/recruitment/RecruitmentView.tsx",
        "src/components/expenses/ExpensesView.tsx",
        "src/components/assets/AssetsView.tsx",
        "src/components/documents/DocumentVaultView.tsx",
        "src/components/workflow/WorkflowView.tsx",
        "src/components/learning/LearningView.tsx",
        "src/components/rbac/RbacView.tsx",
      ];
      for (const file of views) {
        expect(read(file), `${file} must mount CentralizedSetupRedirectBanner`).toContain(
          "<CentralizedSetupRedirectBanner",
        );
      }
    });
  });
});
