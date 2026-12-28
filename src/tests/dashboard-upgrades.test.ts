import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildWorkforceDistributionSeries,
  mergeDashboardDocumentAlerts,
  resolveEstimatedNitaqatTier,
  resolveSmartQuickPunch,
} from "../lib/domains/dashboard/dashboard-view-helpers";
import type { ComplianceExpiryRadarSummary } from "../lib/domains/compliance/expiry-radar-engine";
import type { MultiBranchExecutiveSummary } from "../lib/domains/organization/branch-analytics-engine";
import type { DailyAttendanceRecord, OrgUnit } from "../types";

const TODAY = "2026-12-28";

function makeAttendance(
  overrides: Partial<DailyAttendanceRecord>,
): DailyAttendanceRecord {
  return {
    id: "att-1",
    employeeId: "emp-1",
    employeeNo: "AND-1001",
    employeeName: "أحمد العتيبي",
    departmentName: "الإدارة",
    workDate: TODAY,
    status: "present",
    lateMinutes: 0,
    earlyDepartureMinutes: 0,
    workedHours: 0,
    overtimeHours: 0,
    punchSource: "mobile_gps",
    geofenceValid: true,
    violationsCount: 0,
    reviewedByPayroll: false,
    ...overrides,
  };
}

describe("Dashboard Executive Upgrades (Smart Punch, 40-Branch Chart, Nitaqat 2026 & Unified 90/60/30 Radar)", () => {
  it("resolves smart quick punch state accurately across check-in, check-out, and completed day", () => {
    // 1. No punch today (only yesterday or another employee) -> ready_to_check_in
    const beforeCheckIn = resolveSmartQuickPunch({
      attendanceRecords: [
        makeAttendance({ employeeId: "emp-1", workDate: "2026-12-27", actualIn: "08:00" }),
        makeAttendance({ employeeId: "emp-2", employeeNo: "AND-1002", workDate: TODAY, actualIn: "08:10" }),
      ],
      employeeId: "emp-1",
      employeeNo: "AND-1001",
      todayIso: TODAY,
    });
    expect(beforeCheckIn.status).toBe("ready_to_check_in");
    expect(beforeCheckIn.nextPunchType).toBe("in");
    expect(beforeCheckIn.checkInTime).toBeNull();

    // 2. Checked in today (ISO timestamp) without check-out -> ready_to_check_out
    const checkedIn = resolveSmartQuickPunch({
      attendanceRecords: [
        makeAttendance({
          employeeId: "emp-1",
          workDate: TODAY,
          actualIn: "2026-12-28T07:55:00Z",
          actualOut: undefined,
        }),
      ],
      employeeId: "emp-1",
      todayIso: TODAY,
    });
    expect(checkedIn.status).toBe("ready_to_check_out");
    expect(checkedIn.nextPunchType).toBe("out");
    expect(checkedIn.checkInTime).toBe("07:55");
    expect(checkedIn.labelAr).toContain("07:55");

    // 3. Checked in and checked out today -> day_completed
    const completed = resolveSmartQuickPunch({
      attendanceRecords: [
        makeAttendance({
          employeeId: "emp-1",
          workDate: TODAY,
          actualIn: "08:00:00",
          actualOut: "16:30:00",
        }),
      ],
      employeeId: "emp-1",
      todayIso: TODAY,
    });
    expect(completed.status).toBe("day_completed");
    expect(completed.checkInTime).toBe("08:00");
    expect(completed.checkOutTime).toBe("16:30");
  });

  it("builds sorted workforce distribution series for Branches, Cities, and Departments", () => {
    const branchAnalytics: MultiBranchExecutiveSummary = {
      totalBranches: 3,
      activeBranchesWithStaff: 3,
      totalEmployees: 65,
      totalSaudi: 38,
      overallSaudizationPct: 58.5,
      totalMonthlyGross: 520000,
      totalEmployerGosi: 45000,
      totalEmployeeGosi: 32000,
      totalNewGosiCohort: 12,
      totalExpiringDocs90Days: 4,
      cities: [
        { city: "الرياض", branchCount: 1, headcount: 20 },
        { city: "جدة", branchCount: 2, headcount: 45 },
      ],
      rows: [
        {
          branchId: "br-jed-1",
          code: "AND-01",
          nameAr: "مدارس الأندلس - فرع الحمدانية بنين",
          city: "جدة",
          headcount: 30,
          saudiCount: 18,
          expatCount: 12,
          saudizationPct: 60,
          nitaqatBand: "platinum",
          monthlyBasicTotal: 180000,
          monthlyAllowancesTotal: 60000,
          monthlyGrossTotal: 240000,
          estimatedGosiEmployee: 14000,
          estimatedGosiEmployer: 20000,
          newGosiCohortCount: 5,
          plannedHeadcountLimit: 35,
          headcountVariance: 5,
          loanBudgetAllocated: 50000,
          loanBudgetUsed: 0,
          loanBudgetUtilizationPct: 0,
          expiringDocs90Days: 2,
        },
        {
          branchId: "br-ruh-1",
          code: "AND-02",
          nameAr: "مدارس الأندلس - فرع الياسمين بنات",
          city: "الرياض",
          headcount: 20,
          saudiCount: 12,
          expatCount: 8,
          saudizationPct: 60,
          nitaqatBand: "platinum",
          monthlyBasicTotal: 120000,
          monthlyAllowancesTotal: 40000,
          monthlyGrossTotal: 160000,
          estimatedGosiEmployee: 10000,
          estimatedGosiEmployer: 14000,
          newGosiCohortCount: 4,
          plannedHeadcountLimit: 25,
          headcountVariance: 5,
          loanBudgetAllocated: 40000,
          loanBudgetUsed: 0,
          loanBudgetUtilizationPct: 0,
          expiringDocs90Days: 1,
        },
        {
          branchId: "__unassigned__",
          code: "UNASSIGNED",
          nameAr: "موظفون غير مرتبطين بفرع محدد",
          city: "غير مصنّف",
          headcount: 15,
          saudiCount: 8,
          expatCount: 7,
          saudizationPct: 53.3,
          nitaqatBand: "platinum",
          monthlyBasicTotal: 90000,
          monthlyAllowancesTotal: 30000,
          monthlyGrossTotal: 120000,
          estimatedGosiEmployee: 8000,
          estimatedGosiEmployer: 11000,
          newGosiCohortCount: 3,
          plannedHeadcountLimit: null,
          headcountVariance: null,
          loanBudgetAllocated: 0,
          loanBudgetUsed: 0,
          loanBudgetUtilizationPct: 0,
          expiringDocs90Days: 1,
        },
      ],
    };

    const orgUnits: OrgUnit[] = [
      {
        id: "dept-1",
        companyId: "comp-1",
        code: "EDU",
        nameAr: "إدارة الشؤون التعليمية",
        nameEn: "Academic Affairs",
        type: "department",
        employeeCount: 42,
        status: "active",
      },
      {
        id: "dept-empty",
        companyId: "comp-1",
        code: "EMPTY",
        nameAr: "إدارة فارغة",
        nameEn: "Empty Dept",
        type: "department",
        employeeCount: 0,
        status: "active",
      },
    ];

    const branchesSeries = buildWorkforceDistributionSeries({
      mode: "branches",
      branchAnalytics,
      orgUnits,
      language: "ar",
      maxBranches: 10,
    });
    expect(branchesSeries).toHaveLength(2); // excludes __unassigned__
    expect(branchesSeries[0].count).toBe(30);
    expect(branchesSeries[0].fullName).toContain("الحمدانية");
    expect(branchesSeries[0].name).not.toContain("مدارس الأندلس");

    const citiesSeries = buildWorkforceDistributionSeries({
      mode: "cities",
      branchAnalytics,
      orgUnits,
      language: "ar",
    });
    expect(citiesSeries.map((c) => c.name)).toEqual(["جدة", "الرياض"]);
    expect(citiesSeries[0].branchCount).toBe(2);

    const deptSeries = buildWorkforceDistributionSeries({
      mode: "departments",
      branchAnalytics,
      orgUnits,
      language: "ar",
    });
    expect(deptSeries).toHaveLength(1);
    expect(deptSeries[0].count).toBe(42);
  });

  it("classifies estimated Nitaqat 2026 tiers accurately across all thresholds", () => {
    expect(resolveEstimatedNitaqatTier(55).band).toBe("platinum");
    expect(resolveEstimatedNitaqatTier(40).band).toBe("high_green");
    expect(resolveEstimatedNitaqatTier(28).band).toBe("mid_green");
    expect(resolveEstimatedNitaqatTier(18).band).toBe("low_green");
    expect(resolveEstimatedNitaqatTier(10).band).toBe("red");
  });

  it("unifies 90/60/30-day document compliance alerts while strictly respecting RBAC", () => {
    const emptyRadar: ComplianceExpiryRadarSummary = {
      referenceDate: TODAY,
      expiredCount: 2,
      critical30Count: 4,
      warning60Count: 3,
      upcoming90Count: 5,
      totalAlerts: 14,
      byCategory: {
        iqama_id: 4,
        passport: 2,
        probation: 2,
        contract: 3,
        branch_license: 3,
      },
      byBranch: {},
      branchBreakdown: [],
      items: [],
    };

    // Unauthorized server response must stay unavailable
    const unauthorized = mergeDashboardDocumentAlerts({
      serverDocuments: {
        available: false,
        reasonUnavailable: "unauthorized",
        expired: 0,
        within7d: 0,
        within30d: 0,
        within60d: 0,
      },
      expiryRadar: emptyRadar,
    });
    expect(unauthorized.available).toBe(false);
    expect(unauthorized.reasonUnavailable).toBe("unauthorized");
    expect(unauthorized.total90d).toBe(0);

    // Authorized server response merges cleanly via max per bucket
    const unified = mergeDashboardDocumentAlerts({
      serverDocuments: {
        available: true,
        expired: 1,
        within7d: 3,
        within30d: 3,
        within60d: 2,
      },
      expiryRadar: emptyRadar,
    });
    expect(unified.available).toBe(true);
    expect(unified.expired).toBe(2);
    expect(unified.critical30).toBe(6); // max(4, 3+3)
    expect(unified.warning60).toBe(3);
    expect(unified.upcoming90).toBe(5);
    expect(unified.total90d).toBe(16);
    expect(unified.urgentTotal).toBe(8);
  });

  it("verifies DashboardView, ExecutiveComplianceOverviewCard, HrProactiveAlertsRadar & route query-param wiring", () => {
    const dashSrc = readFileSync(
      resolve(process.cwd(), "src/components/dashboard/DashboardView.tsx"),
      "utf8",
    );
    const execSrc = readFileSync(
      resolve(process.cwd(), "src/components/dashboard/ExecutiveComplianceOverviewCard.tsx"),
      "utf8",
    );
    const radarSrc = readFileSync(
      resolve(process.cwd(), "src/components/dashboard/HrProactiveAlertsRadar.tsx"),
      "utf8",
    );
    const routeSrc = readFileSync(
      resolve(process.cwd(), "src/routes/_authenticated/dashboard.tsx"),
      "utf8",
    );

    // DashboardView upgrades
    expect(dashSrc).toContain('data-testid="dashboard-smart-punch-btn"');
    expect(dashSrc).toContain("handleQuickPunch(smartPunch.nextPunchType)");
    expect(dashSrc).toContain('data-testid="dashboard-distribution-toggle"');
    expect(dashSrc).toContain('data-testid="dashboard-nitaqat-tier-badge"');
    expect(dashSrc).not.toContain("غير محدد (يتطلب ربط وزارة الموارد)");
    expect(dashSrc).toContain('onNavigate("/documents?tab=radar")');
    expect(dashSrc).toContain('onNavigate("/regulations-setup?screen=labor_law_auto_setup")');
    expect(dashSrc).toContain('onNavigate("/reports?tab=branches")');
    expect(dashSrc).toContain('onNavigate("/data-update")');

    // Unified expiry radar inside ExecutiveComplianceOverviewCard
    expect(execSrc).toContain("computeComplianceExpiryRadar");

    // Collapsible proactive alerts bar
    expect(radarSrc).toContain('data-testid="hr-proactive-alerts-toggle"');

    // Route preserves query params (e.g. ?tab=radar, ?tab=branches, ?screen=...)
    expect(routeSrc).toContain("URLSearchParams(queryString)");
  });
});
