// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppMutationError } from "@/lib/data/reliable-mutation";
import {
  COMPETENCY_CATEGORY_LABELS_AR,
  CYCLE_STATUS_LABELS_AR,
  DEVELOPMENT_STATUS_LABELS_AR,
  GOAL_STATUS_LABELS_AR,
  PARTICIPANT_STATUS_LABELS_AR,
  PERFORMANCE_COMPETENCY_PRESETS,
  PERFORMANCE_KPI_PRESETS,
  PERFORMANCE_PRESET_DEPARTMENTS,
  PIP_STATUS_LABELS_AR,
  REVIEW_STATUS_LABELS_AR,
  computeCompanyTaskPerformanceRollup,
  computeEmployeeTaskPerformanceMap,
  getCompetencyCategoryLabelAr,
  getCycleStatusLabelAr,
  getDevelopmentStatusLabelAr,
  getGoalStatusLabelAr,
  getParticipantStatusLabelAr,
  getPipStatusLabelAr,
  getReviewStatusLabelAr,
  getTaskSignalLabelAr,
  normalizePerformanceLabel,
  type EmployeeTaskPerformanceSummary,
  type OperationalTaskForPerformance,
  type PerformanceDepartmentKey,
} from "@/lib/business/performance-tasks-bridge";
import {
  buildCalibrationCsv,
  buildDevelopmentAndPipCsv,
  buildEmployeePerformanceCardElement,
  buildNineBoxCsv,
} from "@/lib/utils/performance-export";

type QueryResult = { data: any; error: { message: string; code?: string } | null };

const mockState = vi.hoisted(() => {
  const tableResponses = new Map<string, QueryResult[]>();
  const rpcMock = vi.fn<
    (fn: string, params: Record<string, unknown>) => Promise<QueryResult>
  >(async () => ({ data: null, error: null }));
  const mutations: Array<{
    table: string;
    op: string;
    payload: unknown;
    filters: Array<{ op: string; col: string; val: unknown }>;
  }> = [];

  function nextTableResponse(table: string): QueryResult {
    const queue = tableResponses.get(table);
    if (queue && queue.length > 0) {
      return queue.shift()!;
    }
    return { data: [], error: null };
  }

  function makeChain(
    table: string,
    op = "select",
    payload?: unknown,
    filters: Array<{ op: string; col: string; val: unknown }> = [],
  ) {
    let record: {
      table: string;
      op: string;
      payload: unknown;
      filters: Array<{ op: string; col: string; val: unknown }>;
    } | null = null;
    if (op !== "select") {
      record = { table, op, payload, filters: [...filters] };
      mutations.push(record);
    }

    const chain: Record<string, any> = {
      select: () => chain,
      insert: (p: unknown) => makeChain(table, "insert", p),
      update: (p: unknown) => makeChain(table, "update", p),
      delete: () => makeChain(table, "delete"),
      eq: (col: string, val: unknown) => {
        if (record) record.filters.push({ op: "eq", col, val });
        return chain;
      },
      neq: (col: string, val: unknown) => {
        if (record) record.filters.push({ op: "neq", col, val });
        return chain;
      },
      in: () => chain,
      or: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: () => Promise.resolve(nextTableResponse(table)),
      single: () => Promise.resolve(nextTableResponse(table)),
      then: (resolveFn: (v: QueryResult) => unknown, rejectFn?: (e: unknown) => unknown) =>
        Promise.resolve(nextTableResponse(table)).then(resolveFn, rejectFn),
    };
    return chain;
  }

  const fakeClient = {
    rpc: rpcMock,
    from(table: string) {
      return makeChain(table);
    },
  };

  return { tableResponses, rpcMock, mutations, fakeClient };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: mockState.fakeClient,
}));

import {
  archivePerformanceCycle,
  createCompetency,
  createPerformanceCycle,
  updatePerformanceCycle,
  type CycleParticipant,
  type DevelopmentPlan,
  type PIP,
  type PerformanceCycle,
  type PerformanceGoal,
} from "@/lib/data/performance-repository";

// ============================================================================
// TEST FIXTURES
// ============================================================================

const REFERENCE_DATE = new Date("2026-06-15T12:00:00Z");

function makeTask(
  overrides: Partial<OperationalTaskForPerformance> & { id: string },
): OperationalTaskForPerformance {
  return {
    companyId: "comp-1",
    taskNumber: `TSK-${overrides.id}`,
    titleAr: `مهمة تشغيلية ${overrides.id}`,
    titleEn: `Operational Task ${overrides.id}`,
    category: "approvals",
    priority: "medium",
    status: "completed",
    dueDate: "2026-06-20T12:00:00Z",
    entityType: "leave_request",
    entityId: `ent-${overrides.id}`,
    isSlaBreached: false,
    escalationLevel: 0,
    createdAt: "2026-06-01T08:00:00Z",
    updatedAt: "2026-06-10T08:00:00Z",
    ...overrides,
  };
}

function makeCycle(overrides: Partial<PerformanceCycle> = {}): PerformanceCycle {
  return {
    id: "cyc-2026-q2",
    companyId: "comp-1",
    code: "CYC-2026-Q2",
    titleAr: "دورة تقييم الأداء النصف سنوية 2026",
    titleEn: "H1 2026 Performance Cycle",
    periodType: "semi_annual",
    startDate: "2026-01-01",
    endDate: "2026-06-30",
    status: "calibration",
    ratingScaleMin: 1,
    ratingScaleMax: 5,
    ratingScaleStep: 0.5,
    goalsWeightPct: 60,
    competenciesWeightPct: 40,
    allowPeerReviews: true,
    peerReviewMinCount: 1,
    peerReviewMaxCount: 3,
    anonymousPeerReviews: true,
    isLocked: false,
    participantsCount: 25,
    completionRate: 92,
    ...overrides,
  };
}

function makeParticipant(overrides: Partial<CycleParticipant> = {}): CycleParticipant {
  return {
    id: "part-1",
    companyId: "comp-1",
    cycleId: "cyc-2026-q2",
    employeeId: "emp-1",
    employeeNo: "EMP-1001",
    employeeNameAr: "فيصل العتيبي",
    employeeNameEn: "Faisal Al-Otaibi",
    departmentId: "dept-eng",
    departmentName: "الهندسة والتقنية",
    jobTitle: "مهندس برمجيات أول",
    managerEmployeeId: "emp-mgr-1",
    managerName: "خالد الدوسري",
    status: "calibrated",
    finalGoalScore: 4.4,
    finalCompetencyScore: 4.2,
    finalOverallScore: 4.32,
    calibratedScore: 4.5,
    finalRatingLabel: "Outstanding",
    nineBoxPerformance: "high",
    nineBoxPotential: "high",
    nineBoxCell: "1A",
    isLocked: true,
    ...overrides,
  };
}

function makeGoal(overrides: Partial<PerformanceGoal> = {}): PerformanceGoal {
  return {
    id: "goal-1",
    companyId: "comp-1",
    cycleId: "cyc-2026-q2",
    employeeId: "emp-1",
    category: "operational",
    level: "individual",
    titleAr: "رفع جاهزية منصة الرواتب إلى 99.95%",
    metricType: "percentage",
    startValue: 98,
    targetValue: 99.95,
    currentValue: 99.97,
    weight: 50,
    progressPercentage: 100,
    status: "completed",
    isLocked: false,
    createdAt: "2026-01-05T08:00:00Z",
    updatedAt: "2026-06-10T08:00:00Z",
    ...overrides,
  };
}

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF]/;
const RAW_ENGLISH_TOKEN_REGEX = /^[a-z0-9_ -]+$/i;

// ============================================================================
// TEST SUITE
// ============================================================================

describe("Package A2 — Performance 360° & Operational Tasks Bridge Upgrade Suite", () => {
  beforeEach(() => {
    mockState.tableResponses.clear();
    mockState.mutations.length = 0;
    mockState.rpcMock.mockReset();
  });

  // --------------------------------------------------------------------------
  // 1. normalizePerformanceLabel
  // --------------------------------------------------------------------------
  describe("1. normalizePerformanceLabel (Arabic hamza, ta-marbuta, whitespace, case)", () => {
    it("normalizes hamza variants (أ/إ/آ/ٱ -> ا), ta-marbuta (ة -> ه), and alef-maqsura (ى -> ي)", () => {
      expect(normalizePerformanceLabel("أداء وإنجاز وآفاق ٱلعمل")).toBe("اداء وانجاز وافاق العمل");
      expect(normalizePerformanceLabel("دورة تقييم الأداء السنوية")).toBe("دوره تقييم الاداء السنويه");
      expect(normalizePerformanceLabel("مبادرة رفع مستوى الرضى")).toBe("مبادره رفع مستوي الرضي");
    });

    it("strips Arabic diacritics (tashkeel) and tatweel while collapsing whitespace and lowercasing Latin", () => {
      expect(normalizePerformanceLabel("  تَقْيِيمُ   الأَدَاءِ   السَّنَوِيّ   Q2   2026  ")).toBe(
        "تقييم الاداء السنوي q2 2026",
      );
      expect(normalizePerformanceLabel("جــدارة   القيــادة   \t\n  LEADERSHIP ")).toBe(
        "جداره القياده leadership",
      );
    });

    it("collapses equivalent Arabic/English spelling variants to identical keys and handles empty input", () => {
      expect(normalizePerformanceLabel("  دورة  تقييم   الأداء السنوية  ")).toBe(
        normalizePerformanceLabel("دوره تقييم الاداء السنويه"),
      );
      expect(normalizePerformanceLabel("Annual  REVIEW  2026")).toBe(
        normalizePerformanceLabel("  annual review 2026 "),
      );
      expect(normalizePerformanceLabel("")).toBe("");
      expect(normalizePerformanceLabel("   ")).toBe("");
    });
  });

  // --------------------------------------------------------------------------
  // 2. All 7 Arabic enum label functions
  // --------------------------------------------------------------------------
  describe("2. Arabic enum label mappers (zero raw English leakage for known statuses)", () => {
    function assertArabicNoEnglishLeak(
      fn: (v: string | null | undefined) => string,
      knownKeys: readonly string[],
      mapperName: string,
    ) {
      for (const key of knownKeys) {
        const label = fn(key);
        expect(label, `${mapperName}("${key}") should contain Arabic text`).toMatch(
          ARABIC_CHAR_REGEX,
        );
        expect(label, `${mapperName}("${key}") must not leak raw English enum`).not.toMatch(
          RAW_ENGLISH_TOKEN_REGEX,
        );
        expect(label.toLowerCase()).not.toBe(key.toLowerCase());

        // Case and surrounding whitespace resilience
        expect(fn(`  ${key.toUpperCase()}  `)).toBe(label);
      }

      // Null/undefined safe fallback
      expect(fn(null)).toBe("غير محدد");
      expect(fn(undefined)).toBe("غير محدد");
      expect(fn("")).toBe("غير محدد");
    }

    it("maps all Cycle statuses via getCycleStatusLabelAr", () => {
      assertArabicNoEnglishLeak(
        getCycleStatusLabelAr,
        Object.keys(CYCLE_STATUS_LABELS_AR),
        "getCycleStatusLabelAr",
      );
      expect(getCycleStatusLabelAr("draft")).toBe("مسودة");
      expect(getCycleStatusLabelAr("calibration")).toBe("قيد المعايرة");
      expect(getCycleStatusLabelAr("finalized")).toBe("معتمدة ومقفلة");
    });

    it("maps all Participant statuses & fallbacks via getParticipantStatusLabelAr", () => {
      assertArabicNoEnglishLeak(
        getParticipantStatusLabelAr,
        [
          ...Object.keys(PARTICIPANT_STATUS_LABELS_AR),
          "eligible",
          "in_progress",
          "completed",
          "exempted",
        ],
        "getParticipantStatusLabelAr",
      );
      expect(getParticipantStatusLabelAr("self_submitted")).toBe("تم تسليم التقييم الذاتي");
      expect(getParticipantStatusLabelAr("calibrated")).toBe("تمت المعايرة");
    });

    it("maps all Review statuses & fallbacks via getReviewStatusLabelAr", () => {
      assertArabicNoEnglishLeak(
        getReviewStatusLabelAr,
        [
          ...Object.keys(REVIEW_STATUS_LABELS_AR),
          "assigned",
          "not_started",
          "pending",
          "returned",
          "locked",
        ],
        "getReviewStatusLabelAr",
      );
      expect(getReviewStatusLabelAr("submitted")).toBe("مُسلَّم");
      expect(getReviewStatusLabelAr("acknowledged")).toBe("تم الإقرار");
    });

    it("maps all Goal statuses & fallbacks via getGoalStatusLabelAr", () => {
      assertArabicNoEnglishLeak(
        getGoalStatusLabelAr,
        [
          ...Object.keys(GOAL_STATUS_LABELS_AR),
          "submitted_for_approval",
          "approved",
          "in_progress",
        ],
        "getGoalStatusLabelAr",
      );
      expect(getGoalStatusLabelAr("pending_approval")).toBe("بانتظار الاعتماد");
      expect(getGoalStatusLabelAr("completed")).toBe("مكتمل");
    });

    it("maps all Development Plan statuses & fallbacks via getDevelopmentStatusLabelAr", () => {
      assertArabicNoEnglishLeak(
        getDevelopmentStatusLabelAr,
        [...Object.keys(DEVELOPMENT_STATUS_LABELS_AR), "planned", "delayed", "archived"],
        "getDevelopmentStatusLabelAr",
      );
      expect(getDevelopmentStatusLabelAr("on_hold")).toBe("معلقة مؤقتاً");
      expect(getDevelopmentStatusLabelAr("completed")).toBe("مكتملة");
    });

    it("maps all PIP statuses & fallbacks via getPipStatusLabelAr", () => {
      assertArabicNoEnglishLeak(
        getPipStatusLabelAr,
        [...Object.keys(PIP_STATUS_LABELS_AR), "successful", "unsuccessful"],
        "getPipStatusLabelAr",
      );
      expect(getPipStatusLabelAr("completed_success")).toBe("مكتملة بنجاح");
      expect(getPipStatusLabelAr("completed_failed")).toBe("لم تتحقق الأهداف");
    });

    it("maps all Competency categories via getCompetencyCategoryLabelAr", () => {
      assertArabicNoEnglishLeak(
        getCompetencyCategoryLabelAr,
        Object.keys(COMPETENCY_CATEGORY_LABELS_AR),
        "getCompetencyCategoryLabelAr",
      );
      expect(getCompetencyCategoryLabelAr("core")).toBe("جدارة أساسية");
      expect(getCompetencyCategoryLabelAr("leadership")).toBe("جدارة قيادية");
      expect(getCompetencyCategoryLabelAr("technical")).toBe("جدارة تقنية");
    });
  });

  // --------------------------------------------------------------------------
  // 3. PERFORMANCE_COMPETENCY_PRESETS & PERFORMANCE_KPI_PRESETS
  // --------------------------------------------------------------------------
  describe("3. Department Competency & KPI Presets (5 departments × 4 presets summing to 100%)", () => {
    const EXPECTED_DEPARTMENTS: readonly PerformanceDepartmentKey[] = [
      "sales",
      "engineering",
      "hr",
      "finance",
      "leadership",
    ];

    it("declares all 5 expected departments in PERFORMANCE_PRESET_DEPARTMENTS", () => {
      const deptKeys = PERFORMANCE_PRESET_DEPARTMENTS.map((d) => d.key);
      expect(deptKeys).toEqual(EXPECTED_DEPARTMENTS);
      for (const dept of PERFORMANCE_PRESET_DEPARTMENTS) {
        expect(dept.nameAr).toMatch(ARABIC_CHAR_REGEX);
        expect(dept.nameEn.trim().length).toBeGreaterThan(0);
      }
    });

    it("provides 4 competency presets per department with defaultWeight summing strictly to 100", () => {
      expect(PERFORMANCE_COMPETENCY_PRESETS).toHaveLength(20);
      const uniqueKeys = new Set(PERFORMANCE_COMPETENCY_PRESETS.map((p) => p.key));
      const uniqueCodes = new Set(PERFORMANCE_COMPETENCY_PRESETS.map((p) => p.code));
      expect(uniqueKeys.size).toBe(20);
      expect(uniqueCodes.size).toBe(20);

      for (const dept of EXPECTED_DEPARTMENTS) {
        const items = PERFORMANCE_COMPETENCY_PRESETS.filter((p) => p.departmentKey === dept);
        expect(items, `Competency preset count for ${dept}`).toHaveLength(4);

        const totalWeight = items.reduce((sum, item) => sum + item.defaultWeight, 0);
        expect(totalWeight, `Competency preset weight sum for ${dept}`).toBe(100);

        for (const item of items) {
          expect(item.defaultWeight).toBeGreaterThan(0);
          expect(item.nameAr).toMatch(ARABIC_CHAR_REGEX);
          expect(item.descriptionAr).toMatch(ARABIC_CHAR_REGEX);
          expect(item.targetMetricAr).toMatch(ARABIC_CHAR_REGEX);
          expect(Object.keys(COMPETENCY_CATEGORY_LABELS_AR)).toContain(item.category);
        }
      }
    });

    it("provides 4 KPI presets per department with defaultWeight summing strictly to 100", () => {
      expect(PERFORMANCE_KPI_PRESETS).toHaveLength(20);
      const uniqueKeys = new Set(PERFORMANCE_KPI_PRESETS.map((p) => p.key));
      const uniqueCodes = new Set(PERFORMANCE_KPI_PRESETS.map((p) => p.code));
      expect(uniqueKeys.size).toBe(20);
      expect(uniqueCodes.size).toBe(20);

      for (const dept of EXPECTED_DEPARTMENTS) {
        const items = PERFORMANCE_KPI_PRESETS.filter((p) => p.departmentKey === dept);
        expect(items, `KPI preset count for ${dept}`).toHaveLength(4);

        const totalWeight = items.reduce((sum, item) => sum + item.defaultWeight, 0);
        expect(totalWeight, `KPI preset weight sum for ${dept}`).toBe(100);

        for (const item of items) {
          expect(item.defaultWeight).toBeGreaterThan(0);
          expect(item.nameAr).toMatch(ARABIC_CHAR_REGEX);
          expect(item.descriptionAr).toMatch(ARABIC_CHAR_REGEX);
          expect(item.targetMetricAr).toMatch(ARABIC_CHAR_REGEX);
          expect(Object.keys(COMPETENCY_CATEGORY_LABELS_AR)).toContain(item.category);
        }
      }
    });
  });

  // --------------------------------------------------------------------------
  // 4. computeEmployeeTaskPerformanceMap & computeCompanyTaskPerformanceRollup
  // --------------------------------------------------------------------------
  describe("4. Operational Tasks / SLA -> Performance 360° Bridge & Truthfulness", () => {
    it("computes completionRatePct, slaCompliancePct, overdueTasks, slaBreachedTasks, score (1..5), and signals (exceeds/meets/needs_support)", () => {
      const employees = [
        { id: "emp-exceeds", userId: "usr-exceeds" },
        { id: "emp-meets", user_id: "usr-meets" },
        { id: "emp-support", userId: "usr-support" },
        { id: "emp-zero", userId: "usr-zero" },
      ];

      const tasks: OperationalTaskForPerformance[] = [
        // emp-exceeds: 4/4 completed on time, 0 SLA breaches -> 100% / 100% -> score 5.0 -> exceeds
        makeTask({ id: "e1", assignedToUserId: "usr-exceeds", status: "completed" }),
        makeTask({ id: "e2", assignedToUserId: "usr-exceeds", status: "completed" }),
        makeTask({ id: "e3", assignedToEmployeeId: "emp-exceeds", status: "completed" }),
        makeTask({ id: "e4", assignedToUserId: "usr-exceeds", status: "completed" }),
        // Cancelled task should be completely ignored
        makeTask({
          id: "e-cancelled",
          assignedToUserId: "usr-exceeds",
          status: "cancelled",
          isSlaBreached: true,
          dueDate: "2026-01-01T00:00:00Z",
        }),

        // emp-meets: 3/4 completed, 1 in_progress (future dueDate), 1 SLA breach (completed after slaBreachAt)
        // completionRate=75%, slaCompliance=75%, overdue=0 -> composite=0.75 -> score=4.00 -> meets
        makeTask({ id: "m1", assignedToUserId: "usr-meets", status: "completed" }),
        makeTask({ id: "m2", assignedToUserId: "usr-meets", status: "completed" }),
        makeTask({
          id: "m3",
          assignedToUserId: "usr-meets",
          status: "completed",
          slaBreachAt: "2026-06-05T12:00:00Z",
          completedAt: "2026-06-06T12:00:00Z",
        }),
        makeTask({
          id: "m4",
          assignedToUserId: "usr-meets",
          status: "in_progress",
          dueDate: "2026-06-25T12:00:00Z",
        }),

        // emp-support: 1/4 completed, 2 overdue (1 status=overdue, 1 past dueDate), 2 SLA breached
        // completionRate=25%, slaCompliance=50%, overdue=2 -> composite=0.25*0.55+0.5*0.45-0.5*0.1=0.3125 -> score=2.25 -> needs_support
        makeTask({ id: "s1", assignedToUserId: "usr-support", status: "completed" }),
        makeTask({
          id: "s2",
          assignedToUserId: "usr-support",
          status: "overdue",
          isSlaBreached: true,
        }),
        makeTask({
          id: "s3",
          assignedToUserId: "usr-support",
          status: "in_progress",
          dueDate: "2026-06-01T12:00:00Z",
          slaBreachAt: "2026-06-10T12:00:00Z",
        }),
        makeTask({
          id: "s4",
          assignedToUserId: "usr-support",
          status: "pending",
          dueDate: "2026-06-25T12:00:00Z",
        }),
      ];

      const map = computeEmployeeTaskPerformanceMap(tasks, employees, REFERENCE_DATE);

      // Exceeds
      expect(map["emp-exceeds"]).toEqual({
        employeeId: "emp-exceeds",
        totalTasks: 4,
        completedTasks: 4,
        inProgressTasks: 0,
        overdueTasks: 0,
        slaBreachedTasks: 0,
        completionRatePct: 100,
        slaCompliancePct: 100,
        objectiveSupportScore: 5,
        recommendedSignal: "exceeds",
      });

      // Meets
      expect(map["emp-meets"]).toEqual({
        employeeId: "emp-meets",
        totalTasks: 4,
        completedTasks: 3,
        inProgressTasks: 1,
        overdueTasks: 0,
        slaBreachedTasks: 1,
        completionRatePct: 75,
        slaCompliancePct: 75,
        objectiveSupportScore: 4,
        recommendedSignal: "meets",
      });

      // Needs support
      expect(map["emp-support"]).toEqual({
        employeeId: "emp-support",
        totalTasks: 4,
        completedTasks: 1,
        inProgressTasks: 1,
        overdueTasks: 2,
        slaBreachedTasks: 2,
        completionRatePct: 25,
        slaCompliancePct: 50,
        objectiveSupportScore: 2.25,
        recommendedSignal: "needs_support",
      });

      // Bounds guarantee (1..5)
      for (const empId of ["emp-exceeds", "emp-meets", "emp-support"]) {
        const score = map[empId].objectiveSupportScore!;
        expect(score).toBeGreaterThanOrEqual(1);
        expect(score).toBeLessThanOrEqual(5);
      }

      // Truthfulness guarantee: zero tasks -> null score & "no_data"
      expect(map["emp-zero"]).toEqual({
        employeeId: "emp-zero",
        totalTasks: 0,
        completedTasks: 0,
        inProgressTasks: 0,
        overdueTasks: 0,
        slaBreachedTasks: 0,
        completionRatePct: 0,
        slaCompliancePct: 0,
        objectiveSupportScore: null,
        recommendedSignal: "no_data",
      });

      // Company-wide rollup across all 12 non-cancelled tasks
      const rollup = computeCompanyTaskPerformanceRollup(tasks, REFERENCE_DATE);
      expect(rollup.totalTasks).toBe(12);
      expect(rollup.completedTasks).toBe(8);
      expect(rollup.activeTasks).toBe(4);
      expect(rollup.overdueTasks).toBe(2);
      expect(rollup.slaBreachedTasks).toBe(3);
      expect(rollup.completionRatePct).toBe(66.7);
      expect(rollup.slaCompliancePct).toBe(75);
      expect(rollup.averageObjectiveScore).not.toBeNull();
      expect(rollup.averageObjectiveScore!).toBeGreaterThanOrEqual(1);
      expect(rollup.averageObjectiveScore!).toBeLessThanOrEqual(5);
    });

    it("never fabricates scores when an employee only has cancelled tasks or company has 0 active tasks", () => {
      const onlyCancelled: OperationalTaskForPerformance[] = [
        makeTask({
          id: "c1",
          assignedToEmployeeId: "emp-cancelled",
          status: "cancelled",
        }),
      ];

      const map = computeEmployeeTaskPerformanceMap(
        onlyCancelled,
        [{ id: "emp-cancelled", userId: "usr-cancelled" }],
        REFERENCE_DATE,
      );

      expect(map["emp-cancelled"].totalTasks).toBe(0);
      expect(map["emp-cancelled"].objectiveSupportScore).toBeNull();
      expect(map["emp-cancelled"].recommendedSignal).toBe("no_data");
      expect(getTaskSignalLabelAr(map["emp-cancelled"].recommendedSignal)).toBe("لا توجد مهام مسندة");

      const emptyRollup = computeCompanyTaskPerformanceRollup(onlyCancelled, REFERENCE_DATE);
      expect(emptyRollup).toEqual({
        totalTasks: 0,
        completedTasks: 0,
        activeTasks: 0,
        overdueTasks: 0,
        slaBreachedTasks: 0,
        completionRatePct: 0,
        slaCompliancePct: 0,
        averageObjectiveScore: null,
      });
    });
  });

  // --------------------------------------------------------------------------
  // 5. CSV Exports (UTF-8 BOM, Arabic headers/statuses, formula neutralization)
  // --------------------------------------------------------------------------
  describe("5. CSV Export Builders (UTF-8 BOM, Arabic labels, formula injection neutralization)", () => {
    it("buildCalibrationCsv starts with UTF-8 BOM, uses Arabic headers & statuses, enriches SLA data, and neutralizes formulas", () => {
      const participant = makeParticipant({
        employeeId: "emp-1",
        employeeNameAr: "=SUM(A1:A5)",
        departmentName: "+cmd|'/C calc'!A0",
        jobTitle: "-1+1",
        managerName: "@eval(1)",
        status: "calibrated",
        nineBoxCell: "1A",
        isLocked: true,
      });

      const taskMap = new Map<string, EmployeeTaskPerformanceSummary>([
        [
          "emp-1",
          {
            employeeId: "emp-1",
            totalTasks: 10,
            completedTasks: 9,
            inProgressTasks: 1,
            overdueTasks: 0,
            slaBreachedTasks: 1,
            completionRatePct: 90,
            slaCompliancePct: 90,
            objectiveSupportScore: 4.6,
            recommendedSignal: "exceeds",
          },
        ],
      ]);

      const csv = buildCalibrationCsv([participant], "  =HYPERLINK(\"http://evil\")", taskMap);

      expect(csv.startsWith("\uFEFF")).toBe(true);

      const lines = csv.slice(1).split("\n");
      expect(lines).toHaveLength(2);

      // Arabic headers
      expect(lines[0]).toContain("الدورة");
      expect(lines[0]).toContain("اسم الموظف");
      expect(lines[0]).toContain("الحالة");
      expect(lines[0]).toContain("الدرجة المعايرة");
      expect(lines[0]).toContain("الالتزام بـ SLA %");
      expect(lines[0]).toContain("المؤشر التشغيلي");

      // Mapped Arabic statuses & operational evidence
      expect(lines[1]).toContain("تمت المعايرة");
      expect(lines[1]).toContain("استثنائي");
      expect(lines[1]).toContain("1A - قادة المستقبل");
      expect(lines[1]).toContain("90%");
      expect(lines[1]).toContain("4.60");
      expect(lines[1]).toContain("يتجاوز التوقعات التشغيلية");
      expect(lines[1]).toContain("مقفل ومعتمد");

      // Formula neutralization (prefixed with single quote)
      expect(lines[1]).toContain("'=SUM(A1:A5)");
      expect(lines[1]).toContain("'+cmd|'/C calc'!A0");
      expect(lines[1]).toContain("'-1+1");
      expect(lines[1]).toContain("'@eval(1)");
      expect(lines[1]).toContain(`"'  =HYPERLINK(""http://evil"")"`);
    });

    it("buildNineBoxCsv starts with UTF-8 BOM, maps 9-Box Arabic labels, and neutralizes CSV formulas", () => {
      const participant = makeParticipant({
        employeeNameAr: "=IMPORTXML(\"http://attacker\",\"//a\")",
        departmentName: "+2+3",
        jobTitle: "-500",
        managerName: "@SUM(B1:B9)",
        nineBoxPerformance: "high",
        nineBoxPotential: "medium",
        nineBoxCell: "1B",
        isLocked: false,
      });

      const csv = buildNineBoxCsv([participant], "دورة المواهب 2026");

      expect(csv.startsWith("\uFEFF")).toBe(true);
      const lines = csv.slice(1).split("\n");
      expect(lines).toHaveLength(2);

      expect(lines[0]).toContain("مستوى الأداء");
      expect(lines[0]).toContain("مستوى الإمكانات");
      expect(lines[0]).toContain("تصنيف 9-Box");

      // Arabic 9-Box labels (no raw "high"/"medium")
      expect(lines[1]).toContain("مرتفع");
      expect(lines[1]).toContain("متوسط");
      expect(lines[1]).toContain("نجوم الأداء العالي");
      expect(lines[1]).toContain("مفتوح");

      // Formula injection neutralized
      expect(lines[1]).toContain(`"'=IMPORTXML(""http://attacker"",""//a"")"`);
      expect(lines[1]).toContain("'+2+3");
      expect(lines[1]).toContain("'-500");
      expect(lines[1]).toContain("'@SUM(B1:B9)");
    });

    it("buildDevelopmentAndPipCsv starts with UTF-8 BOM, maps IDP & PIP Arabic statuses, and neutralizes CSV formulas", () => {
      const devPlans: DevelopmentPlan[] = [
        {
          id: "idp-1",
          companyId: "comp-1",
          employeeId: "emp-1",
          employeeName: "=1+1",
          titleAr: "+خطة تطوير القيادة",
          status: "active",
          overallProgressPct: 65,
          targetCompletionDate: "2026-12-31",
          items: [
            {
              id: "item-1",
              planId: "idp-1",
              objectiveAr: "إتمام شهادة معمارية",
              actionType: "certification",
              activityDescription: "دورة متقدمة",
              successMetric: "اجتياز الاختبار",
              targetDate: "2026-10-01",
              status: "in_progress",
              progressPct: 65,
            },
          ],
        },
      ];

      const pipPlans: PIP[] = [
        {
          id: "pip-1",
          companyId: "comp-1",
          employeeId: "emp-2",
          employeeName: "-خالد",
          managerEmployeeId: "emp-mgr-1",
          managerName: "@مدير",
          status: "successful",
          startDate: "2026-03-01",
          endDate: "2026-05-30",
          reviewFrequencyDays: 14,
          performanceDeficiencies: "=SUM(C1:C5)",
          expectedOutcomes: "+تحسين الالتزام بـ SLA",
          hrNotes: "@alert",
        },
      ];

      const csv = buildDevelopmentAndPipCsv(devPlans, pipPlans, "دورة 2026");

      expect(csv.startsWith("\uFEFF")).toBe(true);
      const lines = csv.slice(1).split("\n");
      expect(lines).toHaveLength(3);

      expect(lines[0]).toContain("نوع الخطة");
      expect(lines[0]).toContain("الحالة");
      expect(lines[0]).toContain("العنوان / أوجه القصور");

      // IDP row
      expect(lines[1]).toContain("خطة تطوير فردية (IDP)");
      expect(lines[1]).toContain("نشطة");
      expect(lines[1]).toContain("65%");
      expect(lines[1]).toContain("1 بند تطويري");
      expect(lines[1]).toContain("'=1+1");
      expect(lines[1]).toContain("'+خطة تطوير القيادة");

      // PIP row
      expect(lines[2]).toContain("خطة تحسين أداء (PIP)");
      expect(lines[2]).toContain("مكتملة بنجاح");
      expect(lines[2]).toContain("'-خالد");
      expect(lines[2]).toContain("'@مدير");
      expect(lines[2]).toContain("'=SUM(C1:C5)");
      expect(lines[2]).toContain("'+تحسين الالتزام بـ SLA");
      expect(lines[2]).toContain("'@alert");
    });
  });

  // --------------------------------------------------------------------------
  // 6. buildEmployeePerformanceCardElement (A4 RTL DOM card + XSS escaping)
  // --------------------------------------------------------------------------
  describe("6. buildEmployeePerformanceCardElement (content rendering & XSS escaping)", () => {
    it("renders company, employee, cycle, goals, calibrated score, and operational tasks/SLA evidence block", () => {
      const cycle = makeCycle();
      const participant = makeParticipant();
      const goals = [
        makeGoal({ id: "g1", titleAr: "إطلاق خدمة الفوترة الإلكترونية", weight: 60, progressPercentage: 100 }),
        makeGoal({ id: "g2", titleAr: "تقليل زمن الاستجابة إلى أقل من 150ms", weight: 40, progressPercentage: 90 }),
      ];
      const taskSummary: EmployeeTaskPerformanceSummary = {
        employeeId: "emp-1",
        totalTasks: 8,
        completedTasks: 8,
        inProgressTasks: 0,
        overdueTasks: 0,
        slaBreachedTasks: 0,
        completionRatePct: 100,
        slaCompliancePct: 100,
        objectiveSupportScore: 5,
        recommendedSignal: "exceeds",
      };

      const card = buildEmployeePerformanceCardElement(
        {
          companyNameAr: "شركة فوكس للتقنية المتقدمة",
          companyNameEn: "Focus Advanced Technology Co.",
          crNumber: "1010998877",
          cycle,
          participant,
          goals,
          taskSummary,
        },
        document,
      );

      const text = card.textContent ?? "";
      expect(text).toContain("شركة فوكس للتقنية المتقدمة");
      expect(text).toContain("Focus Advanced Technology Co.");
      expect(text).toContain("1010998877");
      expect(text).toContain("فيصل العتيبي");
      expect(text).toContain("دورة تقييم الأداء النصف سنوية 2026");
      expect(text).toContain("قيد المعايرة");
      expect(text).toContain("تمت المعايرة");
      expect(text).toContain("4.50 / 5.0");
      expect(text).toContain("1A — قادة المستقبل");
      expect(text).toContain("إطلاق خدمة الفوترة الإلكترونية");
      expect(text).toContain("تقليل زمن الاستجابة إلى أقل من 150ms");
      expect(text).toContain("100%"); // total weight in tfoot
      // Operational tasks/SLA evidence block
      expect(card.querySelector(".evidence-box")).not.toBeNull();
      expect(text).toContain("الأدلة التشغيلية الموضوعية");
      expect(text).toContain("8 (مكتملة: 8)");
      expect(text).toContain("5.00 / 5.00");
      expect(text).toContain("يتجاوز التوقعات التشغيلية");
    });

    it("omits the operational tasks/SLA evidence block when taskSummary has 0 tasks (truthfulness)", () => {
      const card = buildEmployeePerformanceCardElement(
        {
          companyNameAr: "شركة الأندلس",
          cycle: makeCycle(),
          participant: makeParticipant(),
          goals: [],
          taskSummary: {
            employeeId: "emp-1",
            totalTasks: 0,
            completedTasks: 0,
            inProgressTasks: 0,
            overdueTasks: 0,
            slaBreachedTasks: 0,
            completionRatePct: 0,
            slaCompliancePct: 0,
            objectiveSupportScore: null,
            recommendedSignal: "no_data",
          },
        },
        document,
      );

      expect(card.querySelector(".evidence-box")).toBeNull();
      expect(card.textContent).toContain("لا توجد أهداف مسجلة لهذا الموظف في هذه الدورة");
    });

    it("escapes untrusted HTML/script payloads across all fields with zero DOM injection", () => {
      const payload = `<script>window.__xss=1</script><img src=x onerror="alert(1)"><iframe src="javascript:alert(2)"></iframe>`;

      const card = buildEmployeePerformanceCardElement(
        {
          companyNameAr: `شركة ${payload}`,
          companyNameEn: `Corp ${payload}`,
          crNumber: payload,
          cycle: makeCycle({ titleAr: `دورة ${payload}`, code: payload }),
          participant: makeParticipant({
            employeeNameAr: `موظف ${payload}`,
            departmentName: `قسم ${payload}`,
            managerName: `مدير ${payload}`,
          }),
          goals: [makeGoal({ titleAr: `هدف ${payload}` })],
        },
        document,
      );

      // Zero injected executable elements
      expect(card.querySelectorAll("script").length).toBe(0);
      expect(card.querySelectorAll("img").length).toBe(0);
      expect(card.querySelectorAll("iframe").length).toBe(0);

      // Literal payload preserved safely as text, HTML-escaped in innerHTML
      expect(card.textContent).toContain(payload);
      expect(card.innerHTML).not.toContain("<script>");
      expect(card.innerHTML).toContain("&lt;script&gt;");
    });
  });

  // --------------------------------------------------------------------------
  // 7. performance-repository.ts Cycle & Competency Guards
  // --------------------------------------------------------------------------
  describe("7. performance-repository.ts Cycle & Competency Guards", () => {
    it("createPerformanceCycle rejects duplicate active normalized Arabic cycle name with conflict 23505", async () => {
      mockState.tableResponses.set("performance_cycles", [
        {
          data: [
            {
              id: "cyc-existing-1",
              company_id: "comp-1",
              title_ar: "دورة تقييم الأداء السنوية 2026",
              period_type: "annual",
              start_date: "2026-01-01",
              end_date: "2026-12-31",
              status: "open",
            },
          ],
          error: null,
        },
      ]);

      let caught: unknown;
      try {
        await createPerformanceCycle({
          companyId: "comp-1",
          titleAr: "  دوره   تقييم الاداء السنويه 2026 ",
          periodType: "quarterly",
          startDate: "2026-04-01",
          endDate: "2026-06-30",
          goalsWeightPct: 60,
          competenciesWeightPct: 40,
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppMutationError);
      expect((caught as AppMutationError).kind).toBe("conflict");
      expect((caught as AppMutationError).code).toBe("23505");
      expect(mockState.mutations.filter((m) => m.op === "insert")).toHaveLength(0);
    });

    it("createPerformanceCycle rejects exact overlapping active period (same periodType + startDate + endDate) with conflict 23505", async () => {
      mockState.tableResponses.set("performance_cycles", [
        {
          data: [
            {
              id: "cyc-existing-period",
              company_id: "comp-1",
              title_ar: "دورة الربع الثاني الأساسية",
              period_type: "quarterly",
              start_date: "2026-04-01",
              end_date: "2026-06-30",
              status: "draft",
            },
          ],
          error: null,
        },
      ]);

      let caught: unknown;
      try {
        await createPerformanceCycle({
          companyId: "comp-1",
          titleAr: "اسم مختلف تماماً",
          periodType: "quarterly",
          startDate: "2026-04-01",
          endDate: "2026-06-30",
          goalsWeightPct: 70,
          competenciesWeightPct: 30,
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppMutationError);
      expect((caught as AppMutationError).kind).toBe("conflict");
      expect((caught as AppMutationError).code).toBe("23505");
      expect(mockState.mutations.filter((m) => m.op === "insert")).toHaveLength(0);
    });

    it("createPerformanceCycle rejects weights that do not sum to 100 and endDate < startDate", async () => {
      await expect(
        createPerformanceCycle({
          companyId: "comp-1",
          titleAr: "دورة اختبار أوزان",
          periodType: "quarterly",
          startDate: "2026-07-01",
          endDate: "2026-09-30",
          goalsWeightPct: 55,
          competenciesWeightPct: 35,
        }),
      ).rejects.toMatchObject({ kind: "validation", code: "22023" });

      await expect(
        createPerformanceCycle({
          companyId: "comp-1",
          titleAr: "دورة اختبار تواريخ",
          periodType: "quarterly",
          startDate: "2026-09-30",
          endDate: "2026-07-01",
          goalsWeightPct: 60,
          competenciesWeightPct: 40,
        }),
      ).rejects.toMatchObject({ kind: "validation", code: "22023" });
    });

    it("updatePerformanceCycle rejects when goalsWeightPct + competenciesWeightPct !== 100", async () => {
      mockState.tableResponses.set("performance_cycles", [
        {
          data: {
            id: "cyc-1",
            company_id: "comp-1",
            title_ar: "دورة الربع الأول 2026",
            period_type: "quarterly",
            start_date: "2026-01-01",
            end_date: "2026-03-31",
            status: "draft",
            goals_weight_pct: 60,
            competencies_weight_pct: 40,
            is_locked: false,
          },
          error: null,
        },
      ]);

      let caught: unknown;
      try {
        await updatePerformanceCycle({
          id: "cyc-1",
          goalsWeightPct: 75,
          competenciesWeightPct: 30,
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppMutationError);
      expect((caught as AppMutationError).kind).toBe("validation");
      expect((caught as AppMutationError).code).toBe("22023");
      expect(mockState.mutations.filter((m) => m.op === "update")).toHaveLength(0);
    });

    it("updatePerformanceCycle rejects locked, finalized, or archived cycles without issuing an update", async () => {
      const blockedStates = [
        { is_locked: true, status: "calibration" },
        { is_locked: false, status: "finalized" },
        { is_locked: false, status: "archived" },
      ];

      for (const state of blockedStates) {
        mockState.mutations.length = 0;
        mockState.tableResponses.set("performance_cycles", [
          {
            data: {
              id: "cyc-locked",
              company_id: "comp-1",
              title_ar: "دورة مقفلة",
              period_type: "annual",
              start_date: "2026-01-01",
              end_date: "2026-12-31",
              goals_weight_pct: 60,
              competencies_weight_pct: 40,
              ...state,
            },
            error: null,
          },
        ]);

        let caught: unknown;
        try {
          await updatePerformanceCycle({
            id: "cyc-locked",
            titleAr: "محاولة تعديل",
          });
        } catch (err) {
          caught = err;
        }

        expect(caught).toBeInstanceOf(AppMutationError);
        expect((caught as AppMutationError).kind).toBe("conflict");
        expect((caught as AppMutationError).code).toBe("23505");
        expect(mockState.mutations.filter((m) => m.op === "update")).toHaveLength(0);
      }
    });

    it("updatePerformanceCycle NEVER swallows 42501 authorization errors from Supabase or empty RLS update", async () => {
      // Case A: explicit Postgres 42501 on update
      mockState.tableResponses.set("performance_cycles", [
        {
          data: {
            id: "cyc-auth-1",
            company_id: "comp-1",
            title_ar: "دورة مفتوحة",
            period_type: "quarterly",
            start_date: "2026-01-01",
            end_date: "2026-03-31",
            status: "open",
            goals_weight_pct: 60,
            competencies_weight_pct: 40,
            is_locked: false,
          },
          error: null,
        },
        // duplicate check -> none
        { data: [], error: null },
        // update -> 42501 RLS denial
        {
          data: null,
          error: {
            code: "42501",
            message: "new row violates row-level security policy for table performance_cycles",
          },
        },
      ]);

      let caught: unknown;
      try {
        await updatePerformanceCycle({
          id: "cyc-auth-1",
          titleAr: "تحديث غير مصرح",
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppMutationError);
      expect((caught as AppMutationError).kind).toBe("authorization");
      expect((caught as AppMutationError).code).toBe("42501");

      // Case B: RLS silently filters row -> data: null, error: null -> must still throw 42501 authorization
      mockState.tableResponses.set("performance_cycles", [
        {
          data: {
            id: "cyc-auth-2",
            company_id: "comp-1",
            title_ar: "دورة أخرى",
            period_type: "quarterly",
            start_date: "2026-04-01",
            end_date: "2026-06-30",
            status: "draft",
            goals_weight_pct: 60,
            competencies_weight_pct: 40,
            is_locked: false,
          },
          error: null,
        },
        { data: [], error: null },
        { data: null, error: null },
      ]);

      await expect(
        updatePerformanceCycle({ id: "cyc-auth-2", titleAr: "تعديل محجوب" }),
      ).rejects.toMatchObject({ kind: "authorization", code: "42501" });
    });

    it("archivePerformanceCycle NEVER swallows 42501 authorization errors and succeeds when permitted", async () => {
      // Explicit 42501
      mockState.tableResponses.set("performance_cycles", [
        {
          data: null,
          error: {
            code: "42501",
            message: "permission denied for table performance_cycles",
          },
        },
      ]);

      let caught: unknown;
      try {
        await archivePerformanceCycle("cyc-1");
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppMutationError);
      expect((caught as AppMutationError).kind).toBe("authorization");
      expect((caught as AppMutationError).code).toBe("42501");

      // Null data (RLS filtered) -> still 42501
      mockState.tableResponses.set("performance_cycles", [{ data: null, error: null }]);
      await expect(archivePerformanceCycle("cyc-1")).rejects.toMatchObject({
        kind: "authorization",
        code: "42501",
      });

      // Authorized success path
      mockState.tableResponses.set("performance_cycles", [
        { data: { id: "cyc-1", status: "archived" }, error: null },
      ]);
      const archived = await archivePerformanceCycle("cyc-1");
      expect(archived).toEqual({ id: "cyc-1", status: "archived" });
    });

    it("createCompetency rejects duplicate active normalized Arabic name with conflict 23505 and inserts when unique", async () => {
      mockState.tableResponses.set("competencies", [
        {
          data: [
            {
              id: "comp-existing-1",
              company_id: "comp-1",
              title_ar: "القيادة الاستراتيجية واتخاذ القرار",
              is_active: true,
            },
          ],
          error: null,
        },
      ]);

      let caught: unknown;
      try {
        await createCompetency({
          companyId: "comp-1",
          category: "leadership",
          titleAr: "  القياده   الاستراتيجيه  واتخاذ القرار ",
          weightPct: 25,
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppMutationError);
      expect((caught as AppMutationError).kind).toBe("conflict");
      expect((caught as AppMutationError).code).toBe("23505");
      expect(mockState.mutations.filter((m) => m.table === "competencies" && m.op === "insert")).toHaveLength(0);

      // Unique competency succeeds
      mockState.tableResponses.set("competencies", [
        { data: [], error: null },
        {
          data: {
            id: "comp-new-1",
            company_id: "comp-1",
            framework_id: null,
            category: "technical",
            code: "COMP-ENG-99",
            title_ar: "هندسة الأنظمة الموزعة",
            title_en: "Distributed Systems Engineering",
            description_ar: "تصميم خدمات عالية التوافر",
            target_proficiency_level: 4,
            weight_pct: 30,
            behavioral_indicators: [],
            is_active: true,
          },
          error: null,
        },
      ]);

      const created = await createCompetency({
        companyId: "comp-1",
        category: "technical",
        code: "COMP-ENG-99",
        titleAr: "هندسة الأنظمة الموزعة",
        titleEn: "Distributed Systems Engineering",
        descriptionAr: "تصميم خدمات عالية التوافر",
        targetProficiencyLevel: 4,
        weightPct: 30,
      });

      expect(created.id).toBe("comp-new-1");
      expect(created.titleAr).toBe("هندسة الأنظمة الموزعة");
      expect(created.weightPct).toBe(30);
      expect(mockState.mutations.filter((m) => m.table === "competencies" && m.op === "insert")).toHaveLength(1);
    });
  });
});
