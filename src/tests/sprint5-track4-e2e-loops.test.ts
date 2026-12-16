// @vitest-environment happy-dom
// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SPRINT 5 — TRACK 4 VERIFICATION SUITE:
// CROSS-MODULE BUSINESS LOOPS (WORKFORCE -> ATS -> ONBOARDING,
// PERFORMANCE IDP -> LEARNING, ASSETS CLEARANCE <-> DOCUMENTS)
// src/tests/sprint5-track4-e2e-loops.test.ts
// ============================================================================

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Enable React act() environment flag for happy-dom
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// ============================================================================
// HOISTED MOCK STATE & CONTROLS
// ============================================================================

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  toastInfo: vi.fn(),
  appContext: {
    company: { id: "comp-1", legalNameAr: "شركة مداركس للتقنية" },
    orgUnits: [
      { id: "dept-eng", nameAr: "الهندسة وتقنية المعلومات", nameEn: "Engineering & IT" },
      { id: "dept-hr", nameAr: "الموارد البشرية", nameEn: "Human Resources" },
      { id: "dept-fin", nameAr: "المالية", nameEn: "Finance" },
    ],
    workLocations: [
      { id: "loc-ruh", nameAr: "المقر الرئيسي - الرياض", nameEn: "Riyadh HQ" },
    ],
    employees: [
      {
        id: "emp-1",
        employeeNo: "EMP-2026-0001",
        firstNameAr: "خالد",
        lastNameAr: "العتيبي",
      },
      {
        id: "emp-2",
        employeeNo: "EMP-2026-0002",
        firstNameAr: "سارة",
        lastNameAr: "الغامدي",
      },
    ],
    assets: [] as Array<Record<string, unknown>>,
    companyDocs: [] as Array<Record<string, unknown>>,
    currentRole: "super_admin",
    currentUser: { id: "user-admin-1", email: "admin@madarx.sa" },
    language: "ar",
    t: {
      assets: { catalog: "سجل العهد والأصول", companyDocs: "وثائق ولوائح المنشأة" },
      performance: { cycles: "دورات التقييم" },
    },
    addAsset: vi.fn().mockResolvedValue(true),
    addCompanyDocument: vi.fn().mockResolvedValue(true),
    acknowledgeDocument: vi.fn().mockResolvedValue(true),
    openEmployeeProfile: vi.fn(),
  },
  workforce: {
    plans: [] as Array<Record<string, unknown>>,
    planLines: [] as Array<Record<string, unknown>>,
    forecasts: [] as Array<Record<string, unknown>>,
    requests: [] as Array<Record<string, unknown>>,
    kpis: {
      totalEmployed: 24,
      totalPlannedHires: 5,
      openVacancies: 3,
      approvedHcRequests: 1,
      approvedPlans: 1,
      pendingPlans: 0,
      totalCompensationBudget: 2400000,
      avgMonthlyPayroll: 180000,
    },
    actualHc: {
      totalEmployed: 24,
      totalActive: 22,
      totalOnLeave: 2,
      fteTotal: 23.5,
      saudizationPct: 55,
      saudiCount: 13,
      expatCount: 11,
      deptBreakdown: [],
    },
    planVsActual: null as Record<string, unknown> | null,
    approveHeadcountRequest: vi.fn().mockResolvedValue({ ok: true }),
    createPlan: vi.fn().mockResolvedValue({ ok: true }),
    createHeadcountRequest: vi.fn().mockResolvedValue({ ok: true }),
    submitPlan: vi.fn().mockResolvedValue({ ok: true }),
    approvePlan: vi.fn().mockResolvedValue({ ok: true }),
    generateForecast: vi.fn().mockResolvedValue({ ok: true }),
  },
  recruitment: {
    kpis: {
      totalRequisitions: 2,
      pendingRequisitions: 0,
      activeJobOpenings: 2,
      totalTargetOpenings: 4,
      totalCandidates: 2,
      pipelineCandidates: 2,
      scheduledInterviews: 0,
      completedInterviews: 1,
      totalOffers: 1,
      acceptedOffers: 1,
    },
    requisitions: [] as Array<Record<string, unknown>>,
    openings: [] as Array<Record<string, unknown>>,
    candidates: [] as Array<Record<string, unknown>>,
    interviews: [] as Array<Record<string, unknown>>,
    offers: [] as Array<Record<string, unknown>>,
    talentPool: [] as Array<Record<string, unknown>>,
    convertCandidateToEmployee: vi.fn().mockResolvedValue({ id: "emp-new-1" }),
    createRequisition: vi.fn().mockResolvedValue({ ok: true }),
    createJobOpening: vi.fn().mockResolvedValue({ ok: true }),
    applyCandidate: vi.fn().mockResolvedValue({ ok: true }),
    scheduleInterview: vi.fn().mockResolvedValue({ ok: true }),
    submitScorecard: vi.fn().mockResolvedValue({ ok: true }),
    createJobOffer: vi.fn().mockResolvedValue({ ok: true }),
    addToTalentPool: vi.fn().mockResolvedValue({ ok: true }),
    moveCandidateStage: vi.fn().mockResolvedValue({ ok: true }),
  },
  performance: {
    cycles: [
      {
        id: "cyc-2026",
        titleAr: "دورة الأداء السنوية 2026",
        status: "open",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        goalsWeightPct: 60,
        competenciesWeightPct: 40,
        completionRate: 50,
        participantsCount: 2,
        ratingScaleMin: 1,
        ratingScaleMax: 5,
      },
    ],
    devPlans: [] as Array<Record<string, unknown>>,
    pips: [] as Array<Record<string, unknown>>,
  },
}));

// ============================================================================
// MODULE MOCKS
// ============================================================================

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
}));

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => mocks.toastError(...args),
    success: (...args: unknown[]) => mocks.toastSuccess(...args),
    info: (...args: unknown[]) => mocks.toastInfo(...args),
  },
}));

// Lightweight deterministic Tabs & Dialog implementations for happy-dom
vi.mock("../components/ui/tabs", () => {
  const TabsCtx = React.createContext<{
    value: string;
    onValueChange?: (v: string) => void;
  }>({ value: "" });

  const Tabs: React.FC<{
    value?: string;
    defaultValue?: string;
    onValueChange?: (v: string) => void;
    children?: React.ReactNode;
    className?: string;
  }> = ({ value, defaultValue = "", onValueChange, children, className }) => {
    const [internal, setInternal] = React.useState(defaultValue);
    const current = value !== undefined ? value : internal;
    const handleChange = (v: string) => {
      if (value === undefined) setInternal(v);
      onValueChange?.(v);
    };
    return React.createElement(
      TabsCtx.Provider,
      { value: { value: current, onValueChange: handleChange } },
      React.createElement("div", { className, "data-tabs-root": current }, children),
    );
  };

  const TabsList: React.FC<{ children?: React.ReactNode; className?: string }> = ({
    children,
    className,
  }) => React.createElement("div", { role: "tablist", className }, children);

  const TabsTrigger: React.FC<{
    value: string;
    children?: React.ReactNode;
    className?: string;
  }> = ({ value, children, className }) => {
    const ctx = React.useContext(TabsCtx);
    const active = ctx.value === value;
    return React.createElement(
      "button",
      {
        type: "button",
        role: "tab",
        "data-tab-value": value,
        "data-state": active ? "active" : "inactive",
        "aria-selected": active,
        className,
        onClick: () => ctx.onValueChange?.(value),
      },
      children,
    );
  };

  const TabsContent: React.FC<{
    value: string;
    children?: React.ReactNode;
    className?: string;
  }> = ({ value, children, className }) => {
    const ctx = React.useContext(TabsCtx);
    if (ctx.value !== value) return null;
    return React.createElement(
      "div",
      { role: "tabpanel", "data-tab-panel": value, className },
      children,
    );
  };

  return { Tabs, TabsList, TabsTrigger, TabsContent };
});

vi.mock("../components/ui/dialog", () => {
  const Dialog: React.FC<{
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    children?: React.ReactNode;
  }> = ({ open, children }) =>
    open ? React.createElement("div", { role: "dialog", "data-dialog-open": "true" }, children) : null;

  const PassThrough: React.FC<{ children?: React.ReactNode; className?: string }> = ({
    children,
    className,
  }) => React.createElement("div", { className }, children);

  return {
    Dialog,
    DialogContent: PassThrough,
    DialogHeader: PassThrough,
    DialogFooter: PassThrough,
    DialogTitle: PassThrough,
    DialogDescription: PassThrough,
    DialogTrigger: PassThrough,
    DialogClose: PassThrough,
    DialogPortal: PassThrough,
    DialogOverlay: PassThrough,
  };
});

vi.mock("../components/ui/IconSymbol", () => ({
  IconSymbol: ({ name }: { name: string }) =>
    React.createElement("span", { "data-icon": name }),
}));

vi.mock("../lib/context/AppContext", () => ({
  useApp: () => mocks.appContext,
}));

vi.mock("../lib/storage", () => ({
  createSignedDownloadUrl: vi.fn().mockResolvedValue({ signedUrl: "https://example.test/cv.pdf" }),
  getSignedUrlForFileId: vi.fn().mockResolvedValue({ signedUrl: "https://example.test/cv.pdf" }),
}));

vi.mock("../lib/domains/workforce-planning", () => ({
  useWorkforcePlans: () => ({ data: mocks.workforce.plans, isLoading: false, refetch: vi.fn() }),
  useWorkforcePlanLines: () => ({ data: mocks.workforce.planLines, isLoading: false }),
  useWorkforcePlanForecasts: () => ({ data: mocks.workforce.forecasts, isLoading: false }),
  useHeadcountRequests: () => ({ data: mocks.workforce.requests, isLoading: false }),
  useWorkforceKPIs: () => ({ data: mocks.workforce.kpis, isLoading: false, refetch: vi.fn() }),
  useActualHeadcount: () => ({
    data: mocks.workforce.actualHc,
    isLoading: false,
    refetch: vi.fn(),
  }),
  usePlanVsActual: () => ({ data: mocks.workforce.planVsActual, isLoading: false }),
  useWorkforcePlanningDomain: () => ({
    isCreatingPlan: false,
    isCreatingRequest: false,
    isSubmittingPlan: false,
    isApprovingPlan: false,
    isGeneratingForecast: false,
    createPlan: mocks.workforce.createPlan,
    createHeadcountRequest: mocks.workforce.createHeadcountRequest,
    submitPlan: mocks.workforce.submitPlan,
    approvePlan: mocks.workforce.approvePlan,
    generateForecast: mocks.workforce.generateForecast,
    approveHeadcountRequest: mocks.workforce.approveHeadcountRequest,
  }),
}));

vi.mock("../lib/domains/recruitment", () => ({
  useRecruitmentKpisQuery: () => ({ data: mocks.recruitment.kpis, isLoading: false }),
  useRecruitmentRequisitionsQuery: () => ({ data: mocks.recruitment.requisitions, isLoading: false }),
  useJobOpeningsQuery: () => ({ data: mocks.recruitment.openings, isLoading: false }),
  useCandidatePipelineQuery: () => ({ data: mocks.recruitment.candidates, isLoading: false }),
  useCandidateInterviewsQuery: () => ({ data: mocks.recruitment.interviews, isLoading: false }),
  useInterviewScorecardsQuery: () => ({ data: [], isLoading: false }),
  useJobOffersQuery: () => ({ data: mocks.recruitment.offers, isLoading: false }),
  useTalentPoolQuery: () => ({ data: mocks.recruitment.talentPool, isLoading: false }),
  useRecruitmentDomain: () => ({
    convertCandidateToEmployee: mocks.recruitment.convertCandidateToEmployee,
    createRequisition: mocks.recruitment.createRequisition,
    createJobOpening: mocks.recruitment.createJobOpening,
    applyCandidate: mocks.recruitment.applyCandidate,
    scheduleInterview: mocks.recruitment.scheduleInterview,
    submitScorecard: mocks.recruitment.submitScorecard,
    createJobOffer: mocks.recruitment.createJobOffer,
    addToTalentPool: mocks.recruitment.addToTalentPool,
    moveCandidateStage: mocks.recruitment.moveCandidateStage,
  }),
}));

vi.mock("../lib/domains/performance", () => ({
  usePerformance: () => ({ performanceCycles: mocks.performance.cycles }),
  usePerformanceMutations: () => ({
    createCycle: { mutateAsync: vi.fn().mockResolvedValue(true) },
    launchCycle: vi.fn().mockResolvedValue(true),
    finalizeCycle: vi.fn().mockResolvedValue(true),
    submitGoal: vi.fn().mockResolvedValue(true),
    updateGoalProgress: vi.fn().mockResolvedValue(true),
    submitReview: vi.fn().mockResolvedValue(true),
    assignPeerReviewers: vi.fn().mockResolvedValue(true),
    adjustCalibration: vi.fn().mockResolvedValue(true),
    assessPotential: vi.fn().mockResolvedValue(true),
    saveDevelopmentPlan: vi.fn().mockResolvedValue(true),
    createPIP: vi.fn().mockResolvedValue(true),
  }),
  usePerformanceCycles: () => ({
    data: mocks.performance.cycles,
    isLoading: false,
    refetch: vi.fn(),
  }),
  useCycleParticipants: () => ({ data: [], isLoading: false }),
  usePerformanceGoals: () => ({ data: [], isLoading: false }),
  useReviewAssignments: () => ({ data: [], isLoading: false }),
  useMyReviews: () => ({ data: [], isLoading: false }),
  useTeamReviews: () => ({ data: [], isLoading: false }),
  useCalibrationSessions: () => ({ data: [], isLoading: false }),
  useNineBoxData: () => ({ data: { totalWorkforce: 2, cells: [] }, isLoading: false }),
  useDevelopmentPlans: () => ({ data: mocks.performance.devPlans, isLoading: false }),
  usePIPs: () => ({ data: mocks.performance.pips, isLoading: false }),
  usePerformanceKPIs: () => ({ data: { activeCyclesCount: 1, idpCount: mocks.performance.devPlans.length, pipCount: 0 } }),
  useCompetencyFrameworks: () => ({ data: [] }),
  useCompetencies: () => ({ data: [] }),
}));

// Import views under test AFTER mocks are declared
import { WorkforcePlanningView } from "../components/workforce/WorkforcePlanningView";
import { RecruitmentView } from "../components/recruitment/RecruitmentView";
import { PerformanceView } from "../components/performance/PerformanceView";
import { AssetsView } from "../components/assets/AssetsView";

// ============================================================================
// TEST HARNESS HELPERS
// ============================================================================

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function mount(element: React.ReactElement): Promise<HTMLDivElement> {
  if (root) {
    await act(async () => {
      root?.unmount();
    });
    root = null;
  }
  if (container && container.parentNode) {
    container.parentNode.removeChild(container);
  }
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(element);
  });
  return container;
}

async function clickEl(el: Element | null) {
  expect(el, "Expected clickable element to exist in DOM").not.toBeNull();
  await act(async () => {
    (el as HTMLElement).click();
  });
}

async function setInputValue(input: HTMLInputElement | HTMLSelectElement | null, value: string) {
  expect(input, "Expected form input/select to exist in DOM").not.toBeNull();
  await act(async () => {
    const proto =
      input instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    setter?.call(input, value);
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  mocks.appContext.currentRole = "super_admin";
  mocks.workforce.plans = [];
  mocks.workforce.planLines = [];
  mocks.workforce.requests = [];
  mocks.workforce.planVsActual = null;
  mocks.recruitment.requisitions = [];
  mocks.recruitment.openings = [];
  mocks.recruitment.candidates = [];
  mocks.recruitment.offers = [];
  mocks.recruitment.convertCandidateToEmployee.mockResolvedValue({ id: "emp-new-1" });
  mocks.performance.devPlans = [];
  mocks.performance.pips = [];
  mocks.appContext.assets = [];
  mocks.appContext.companyDocs = [];
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root?.unmount();
    });
    root = null;
  }
  if (container && container.parentNode) {
    container.parentNode.removeChild(container);
    container = null;
  }
  window.sessionStorage.clear();
});

// ============================================================================
// 1. WORKFORCE PLANNING -> ATS HANDOFF
// ============================================================================

describe("Sprint 5 Track 4 Loop 1 — Workforce Planning -> ATS Handoff", () => {
  it("exposes workforce-open-ats-btn only on approved headcount requests, saves madarx_ats_prefill_requisition, and navigates to /recruitment", async () => {
    mocks.workforce.requests = [
      {
        id: "req-approved-1",
        companyId: "comp-1",
        requestNo: "HCR-2026-001",
        positionTitleAr: "مهندس أمن سيبراني أول",
        departmentId: "dept-eng",
        // Omit departmentName intentionally to verify orgUnits fallback resolution
        requestedHeadcount: 3,
        approvedHeadcount: 2,
        priority: "high",
        status: "approved",
      },
      {
        id: "req-draft-2",
        companyId: "comp-1",
        requestNo: "HCR-2026-002",
        positionTitleAr: "محلل بيانات",
        departmentId: "dept-fin",
        departmentName: "المالية",
        requestedHeadcount: 1,
        priority: "normal",
        status: "draft",
      },
    ];

    const host = await mount(React.createElement(WorkforcePlanningView));

    // Switch to the Headcount Requests tab
    const requestsTab = host.querySelector('[data-tab-value="requests"]');
    await clickEl(requestsTab);

    // Only the approved request should render workforce-open-ats-btn (draft gets 'اعتماد' only)
    const atsButtons = host.querySelectorAll('[data-testid="workforce-open-ats-btn"]');
    expect(atsButtons).toHaveLength(1);
    expect(atsButtons[0].textContent).toContain("فتح شاغر في التوظيف (ATS)");

    // Click handoff button
    await clickEl(atsButtons[0]);

    // Verify sessionStorage payload persisted under madarx_ats_prefill_requisition
    const raw = window.sessionStorage.getItem("madarx_ats_prefill_requisition");
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed).toEqual({
      departmentId: "dept-eng",
      departmentName: "الهندسة وتقنية المعلومات",
      titleAr: "مهندس أمن سيبراني أول",
      requestedCount: 2, // Uses approvedHeadcount (2) over requestedHeadcount (3)
      sourceRequestId: "req-approved-1",
    });

    // Verify router navigation to /recruitment
    expect(mocks.navigate).toHaveBeenCalledTimes(1);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/recruitment" });
  });

  it("exposes workforce-open-ats-btn on plan lines with hiresPlanned > 0 and plan gap rows with vacancy > 0", async () => {
    mocks.workforce.plans = [
      {
        id: "plan-2026",
        planCode: "WFP-2026-01",
        versionNumber: 1,
        fiscalYear: 2026,
        titleAr: "خطة توسع 2026",
        planType: "annual",
        status: "approved",
        departmentId: "dept-eng",
        departmentName: "الهندسة وتقنية المعلومات",
        targetHeadcount: 15,
        plannedHires: 4,
        plannedExits: 0,
        fteBudget: 15,
        totalCompensationBudget: 1800000,
        saudizationTargetPct: 60,
      },
    ];
    mocks.workforce.planLines = [
      {
        id: "line-hire-1",
        positionTitleAr: "مطور منصات سحابية",
        departmentId: "dept-eng",
        departmentName: "الهندسة وتقنية المعلومات",
        plannedHeadcount: 5,
        targetHeadcount: 5,
        hiresPlanned: 3,
        ftePerHead: 1,
        avgMonthlyCompensation: 18000,
        employmentType: "full_time",
      },
      {
        id: "line-zero-2",
        positionTitleAr: "مدير مشروع",
        departmentId: "dept-eng",
        plannedHeadcount: 2,
        targetHeadcount: 2,
        hiresPlanned: 0, // Must NOT render ATS button
        ftePerHead: 1,
        avgMonthlyCompensation: 20000,
        employmentType: "full_time",
      },
    ];
    mocks.workforce.planVsActual = {
      plannedTargetHeadcount: 15,
      actualEmployed: 11,
      headcountGap: 4,
      actualFte: 11,
      fteGap: 4,
      planLines: [
        {
          line_id: "gap-line-1",
          department_id: "dept-eng",
          position_title_ar: "مهندس بنية تحتية",
          target_headcount: 6,
          actual_in_dept: 2, // gap = +4 -> button rendered
        },
        {
          line_id: "gap-line-2",
          department_id: "dept-eng",
          position_title_ar: "دعم فني",
          target_headcount: 3,
          actual_in_dept: 3, // gap = 0 -> no button
        },
      ],
    };

    const host = await mount(React.createElement(WorkforcePlanningView));

    // Open plan detail panel by clicking the plan in Overview -> Recent Plans
    const planItem = Array.from(host.querySelectorAll("p")).find((p) =>
      p.textContent?.includes("خطة توسع 2026"),
    );
    await clickEl(planItem!.closest("div.cursor-pointer"));

    // 1) Plan Lines tab
    await clickEl(host.querySelector('[data-tab-value="lines"]'));
    const lineButtons = host.querySelectorAll('[data-testid="workforce-open-ats-btn"]');
    expect(lineButtons).toHaveLength(1);
    await clickEl(lineButtons[0]);

    expect(JSON.parse(window.sessionStorage.getItem("madarx_ats_prefill_requisition")!)).toEqual({
      departmentId: "dept-eng",
      departmentName: "الهندسة وتقنية المعلومات",
      titleAr: "مطور منصات سحابية",
      requestedCount: 3,
      sourceRequestId: "line-hire-1",
    });
    expect(mocks.navigate).toHaveBeenLastCalledWith({ to: "/recruitment" });

    // 2) Gap Analysis tab
    window.sessionStorage.clear();
    mocks.navigate.mockClear();
    await clickEl(host.querySelector('[data-tab-value="gap"]'));
    const gapButtons = host.querySelectorAll('[data-testid="workforce-open-ats-btn"]');
    expect(gapButtons).toHaveLength(1);
    await clickEl(gapButtons[0]);

    expect(JSON.parse(window.sessionStorage.getItem("madarx_ats_prefill_requisition")!)).toEqual({
      departmentId: "dept-eng",
      departmentName: "الهندسة وتقنية المعلومات",
      titleAr: "مهندس بنية تحتية",
      requestedCount: 4,
      sourceRequestId: "gap-line-1",
    });
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/recruitment" });
  });

  it("passes source-level contract verification for WorkforcePlanningView ATS handoff", () => {
    const src = readSource("src/components/workforce/WorkforcePlanningView.tsx");
    expect(src).toContain('const ATS_PREFILL_STORAGE_KEY = "madarx_ats_prefill_requisition";');
    expect(src).toContain("window.sessionStorage.setItem(");
    expect(src).toContain('navigate({ to: "/recruitment" as any })');
    const occurrences = src.match(/data-testid="workforce-open-ats-btn"/g) ?? [];
    expect(occurrences.length).toBeGreaterThanOrEqual(3);
  });
});

// ============================================================================
// 2. ATS -> ONBOARDING HANDOFF (CONSUMING WORKFORCE PREFILL + POST-HIRE BANNER)
// ============================================================================

describe("Sprint 5 Track 4 Loop 2 — ATS Workforce Prefill & Post-Hire -> Onboarding Handoff", () => {
  it("reads madarx_ats_prefill_requisition on mount, renders ats-workforce-handoff-banner, prefills job modal, and clears storage", async () => {
    window.sessionStorage.setItem(
      "madarx_ats_prefill_requisition",
      JSON.stringify({
        departmentId: "dept-eng",
        departmentName: "الهندسة وتقنية المعلومات",
        titleAr: "مهندس ذكاء اصطناعي",
        requestedCount: 3,
        sourceRequestId: "req-wf-900",
      }),
    );

    const host = await mount(React.createElement(RecruitmentView));

    // Banner renders with workforce requisition context
    const banner = host.querySelector('[data-testid="ats-workforce-handoff-banner"]');
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain("مهندس ذكاء اصطناعي");
    expect(banner!.textContent).toContain("3 شاغر");
    expect(banner!.textContent).toContain("الهندسة وتقنية المعلومات");
    expect(banner!.textContent).toContain("req-wf-900");

    // Click prefill CTA to open Add Job modal pre-populated
    const prefillBtn = Array.from(banner!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("فتح نموذج الوظيفة الشاغرة مسبق التعبئة"),
    );
    await clickEl(prefillBtn ?? null);

    // Banner dismissed and sessionStorage cleared
    expect(host.querySelector('[data-testid="ats-workforce-handoff-banner"]')).toBeNull();
    expect(window.sessionStorage.getItem("madarx_ats_prefill_requisition")).toBeNull();

    // Job modal is open and prefilled with titleAr & departmentId
    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    const titleInput = dialog!.querySelector(
      'input[placeholder="مثال: مطور واجهات أمامية"]',
    ) as HTMLInputElement | null;
    expect(titleInput?.value).toBe("مهندس ذكاء اصطناعي");
    const deptSelect = dialog!.querySelector("select") as HTMLSelectElement | null;
    expect(deptSelect?.value).toBe("dept-eng");
  });

  it("handles malformed madarx_ats_prefill_requisition JSON gracefully and allows manual dismissal", async () => {
    window.sessionStorage.setItem("madarx_ats_prefill_requisition", "{bad-json");
    const host1 = await mount(React.createElement(RecruitmentView));
    expect(host1.querySelector('[data-testid="ats-workforce-handoff-banner"]')).toBeNull();

    // Valid payload dismissed via "تجاهل"
    window.sessionStorage.setItem(
      "madarx_ats_prefill_requisition",
      JSON.stringify({ titleAr: "مصمم منتجات", requestedCount: 1 }),
    );
    const host2 = await mount(React.createElement(RecruitmentView));
    const banner = host2.querySelector('[data-testid="ats-workforce-handoff-banner"]');
    expect(banner).not.toBeNull();
    const dismissBtn = Array.from(banner!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("تجاهل"),
    );
    await clickEl(dismissBtn ?? null);
    expect(host2.querySelector('[data-testid="ats-workforce-handoff-banner"]')).toBeNull();
    expect(window.sessionStorage.getItem("madarx_ats_prefill_requisition")).toBeNull();
  });

  it("passes jobPositionId during candidate conversion and renders ats-post-hire-onboarding-banner + ats-go-to-onboarding-btn linking to /onboarding", async () => {
    mocks.recruitment.openings = [
      {
        id: "job-101",
        titleAr: "مهندس برمجيات رئيسي",
        departmentId: "dept-eng",
        locationId: "loc-ruh",
        employmentType: "full_time",
        publishedStatus: "published",
        status: "open",
        jobPositionId: "pos-swe-principal-01",
      },
    ];
    mocks.recruitment.offers = [
      {
        id: "offer-1",
        candidateId: "cand-77",
        jobId: "job-101",
        status: "accepted",
        basicSalary: 16000,
        housingAllowance: 4000,
        transportAllowance: 1500,
        otherAllowances: 0,
        totalSalary: 21500,
        proposedStartDate: "2026-07-01",
      },
    ];
    mocks.recruitment.candidates = [
      {
        id: "cand-77",
        jobId: "job-101",
        jobTitle: "مهندس برمجيات رئيسي",
        fullName: "فيصل الدوسري",
        firstNameAr: "فيصل",
        lastNameAr: "الدوسري",
        email: "faisal@example.com",
        stage: "job_offer",
        candidateCode: "CND-2026-077",
      },
    ];

    const host = await mount(
      React.createElement(RecruitmentView, { initialTab: "pipeline" }),
    );

    // Click "تعيين كموظف" on candidate in job_offer stage
    const hireBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("تعيين كموظف"),
    );
    await clickEl(hireBtn ?? null);

    // Onboarding wizard dialog should open with prefilled offer data
    const dialog = host.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    const dateInput = dialog!.querySelector('input[type="date"]') as HTMLInputElement | null;
    expect(dateInput?.value).toBe("2026-07-01");

    // Submit conversion
    const confirmBtn = Array.from(dialog!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("تأكيد التعيين وإدراج الموظف"),
    );
    await clickEl(confirmBtn ?? null);

    // Verify convertCandidateToEmployee received jobPositionId along with core hire payload
    expect(mocks.recruitment.convertCandidateToEmployee).toHaveBeenCalledTimes(1);
    expect(mocks.recruitment.convertCandidateToEmployee).toHaveBeenCalledWith(
      expect.objectContaining({
        candidateId: "cand-77",
        firstNameAr: "فيصل",
        lastNameAr: "الدوسري",
        departmentId: "dept-eng",
        workLocationId: "loc-ruh",
        hireDate: "2026-07-01",
        basicSalary: 16000,
        housingAllowance: 4000,
        transportAllowance: 1500,
        jobPositionId: "pos-swe-principal-01",
      }),
    );

    // Post-hire onboarding banner and CTA button must appear
    const postHireBanner = host.querySelector('[data-testid="ats-post-hire-onboarding-banner"]');
    expect(postHireBanner).not.toBeNull();
    expect(postHireBanner!.textContent).toContain("فيصل الدوسري");
    expect(postHireBanner!.textContent).toContain("مهندس برمجيات رئيسي");

    const goToOnboardingBtn = host.querySelector('[data-testid="ats-go-to-onboarding-btn"]');
    expect(goToOnboardingBtn).not.toBeNull();
    await clickEl(goToOnboardingBtn);

    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/onboarding" });
  });

  it("falls back to requisition.jobPositionId when jobOpening.jobPositionId is absent", async () => {
    mocks.recruitment.requisitions = [
      {
        id: "req-pos-2",
        titleAr: "مدير مالي",
        status: "approved",
        jobPositionId: "pos-cfo-req-99",
      },
    ];
    mocks.recruitment.openings = [
      {
        id: "job-202",
        requisitionId: "req-pos-2",
        titleAr: "مدير مالي",
        departmentId: "dept-fin",
        locationId: "loc-ruh",
        employmentType: "full_time",
        publishedStatus: "published",
        status: "open",
        // jobPositionId intentionally undefined on opening -> falls back to requisition
      },
    ];
    mocks.recruitment.candidates = [
      {
        id: "cand-88",
        jobId: "job-202",
        requisitionId: "req-pos-2",
        jobTitle: "مدير مالي",
        fullName: "نورة القحطاني",
        firstNameAr: "نورة",
        lastNameAr: "القحطاني",
        email: "noura@example.com",
        stage: "job_offer",
      },
    ];

    const host = await mount(
      React.createElement(RecruitmentView, { initialTab: "pipeline" }),
    );

    const hireBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("تعيين كموظف"),
    );
    await clickEl(hireBtn ?? null);

    const dialog = host.querySelector('[role="dialog"]');
    const dateInput = dialog!.querySelector('input[type="date"]') as HTMLInputElement | null;
    await setInputValue(dateInput, "2026-08-15");

    const confirmBtn = Array.from(dialog!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("تأكيد التعيين وإدراج الموظف"),
    );
    await clickEl(confirmBtn ?? null);

    expect(mocks.recruitment.convertCandidateToEmployee).toHaveBeenCalledWith(
      expect.objectContaining({
        candidateId: "cand-88",
        jobPositionId: "pos-cfo-req-99",
      }),
    );
    expect(host.querySelector('[data-testid="ats-post-hire-onboarding-banner"]')).not.toBeNull();
  });

  it("chains WorkforcePlanningView -> sessionStorage -> RecruitmentView seamlessly end-to-end", async () => {
    mocks.workforce.requests = [
      {
        id: "req-chain-1",
        companyId: "comp-1",
        requestNo: "HCR-2026-500",
        positionTitleAr: "مهندس معماري للأنظمة",
        departmentId: "dept-eng",
        departmentName: "الهندسة وتقنية المعلومات",
        requestedHeadcount: 2,
        approvedHeadcount: 2,
        priority: "critical",
        status: "approved",
      },
    ];

    // Step 1: WorkforcePlanningView triggers ATS handoff
    const wfHost = await mount(React.createElement(WorkforcePlanningView));
    await clickEl(wfHost.querySelector('[data-tab-value="requests"]'));
    await clickEl(wfHost.querySelector('[data-testid="workforce-open-ats-btn"]'));
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/recruitment" });

    // Step 2: Mount RecruitmentView (simulating route transition to /recruitment)
    const atsHost = await mount(React.createElement(RecruitmentView));
    const banner = atsHost.querySelector('[data-testid="ats-workforce-handoff-banner"]');
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain("مهندس معماري للأنظمة");
    expect(banner!.textContent).toContain("2 شاغر");
    expect(banner!.textContent).toContain("req-chain-1");
  });
});

// ============================================================================
// 3. PERFORMANCE IDP -> LEARNING HANDOFF
// ============================================================================

describe("Sprint 5 Track 4 Loop 3 — Performance IDP -> Learning Handoff", () => {
  it("renders idp-enroll-learning-btn on IDP items, writes madarx_learning_idp_context to sessionStorage, and navigates to /learning", async () => {
    mocks.performance.devPlans = [
      {
        id: "idp-1",
        employeeId: "emp-1",
        employeeName: "خالد العتيبي",
        titleAr: "خطة القيادة التنفيذية 2026",
        status: "active",
        overallProgressPct: 40,
        items: [
          {
            id: "idp-item-1",
            objectiveAr: "إتقان هندسة السحابة والحوكمة",
            activityDescription: "برنامج تدريبي معتمد AWS & Governance",
          },
          {
            id: "idp-item-2",
            objectiveAr: "القيادة الاستراتيجية وإدارة الفرق",
            activityDescription: "ورشة عمل قيادية متقدمة",
          },
        ],
      },
      {
        id: "idp-2",
        employeeId: "emp-2",
        employeeName: "سارة الغامدي",
        titleAr: "تطوير مهارات تحليل البيانات المالية",
        status: "active",
        overallProgressPct: 25,
        items: [], // Fallback button at IDP card level using dp.titleAr
      },
    ];

    const host = await mount(React.createElement(PerformanceView));

    // Switch to Tab 8: Development Plans & PIP
    await clickEl(host.querySelector('[data-tab-value="development"]'));

    // 2 item buttons (idp-1) + 1 fallback card button (idp-2) = 3 buttons
    const enrollBtns = host.querySelectorAll('[data-testid="idp-enroll-learning-btn"]');
    expect(enrollBtns).toHaveLength(3);

    // 1) Click first IDP item enroll button
    await clickEl(enrollBtns[0]);
    expect(JSON.parse(window.sessionStorage.getItem("madarx_learning_idp_context")!)).toEqual({
      employeeId: "emp-1",
      employeeName: "خالد العتيبي",
      skillOrGoal: "إتقان هندسة السحابة والحوكمة",
    });
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/learning" });

    // 2) Click fallback enroll button on IDP without sub-items
    mocks.navigate.mockClear();
    await clickEl(enrollBtns[2]);
    expect(JSON.parse(window.sessionStorage.getItem("madarx_learning_idp_context")!)).toEqual({
      employeeId: "emp-2",
      employeeName: "سارة الغامدي",
      skillOrGoal: "تطوير مهارات تحليل البيانات المالية",
    });
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/learning" });
  });

  it("passes source-level contract verification for PerformanceView IDP -> Learning handoff", () => {
    const src = readSource("src/components/performance/PerformanceView.tsx");
    expect(src).toContain('const LEARNING_IDP_CONTEXT_KEY = "madarx_learning_idp_context";');
    expect(src).toContain("window.sessionStorage.setItem(");
    expect(src).toContain('navigate({ to: "/learning" as any })');
    const occurrences = src.match(/data-testid="idp-enroll-learning-btn"/g) ?? [];
    expect(occurrences.length).toBe(2);
  });
});

// ============================================================================
// 4. ASSETS CLEARANCE <-> DOCUMENTS BRIDGE
// ============================================================================

describe("Sprint 5 Track 4 Loop 4 — Assets Clearance <-> Documents Bridge", () => {
  it("renders assets-documents-bridge-btn linking to /documents and displays explicit asset-offboarding-clearance-status badges for assigned vs available assets", async () => {
    mocks.appContext.assets = [
      {
        id: "ast-1",
        assetTag: "TAG-2026-001",
        nameAr: "MacBook Pro 16 M3",
        nameEn: "MacBook Pro 16 M3",
        category: "laptop",
        serialNumber: "SN-MBP-9001",
        assignedToEmployeeId: "emp-1",
        assignedToEmployeeName: "خالد العتيبي",
        status: "assigned",
      },
      {
        id: "ast-2",
        assetTag: "TAG-2026-002",
        nameAr: "iPhone 16 Pro Work",
        nameEn: "iPhone 16 Pro Work",
        category: "phone",
        serialNumber: "SN-IPH-9002",
        status: "available",
      },
      {
        id: "ast-3",
        assetTag: "TAG-2026-003",
        nameAr: "بطاقة دخول المقر الرئيسي",
        nameEn: "HQ Access Badge",
        category: "security_card",
        serialNumber: "SN-SEC-9003",
        status: "returned",
      },
    ];
    mocks.appContext.companyDocs = [
      {
        id: "doc-1",
        titleAr: "لائحة تنظيم العمل الداخلية 2026",
        version: "v2.0",
        acknowledgedCount: 18,
      },
    ];

    const host = await mount(React.createElement(AssetsView));

    // 1) Header bridge button to /documents
    const bridgeBtn = host.querySelector('[data-testid="assets-documents-bridge-btn"]');
    expect(bridgeBtn).not.toBeNull();
    expect(bridgeBtn!.textContent).toContain("/documents");
    await clickEl(bridgeBtn);
    expect(mocks.navigate).toHaveBeenCalledTimes(1);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/documents" });

    // 2) Summary KPI strip reflects assigned (1) vs cleared/available (2) out of total (3)
    expect(host.textContent).toContain("عهد مسندة تتطلب إخلاء طرف");
    expect(host.textContent).toContain("عهد مخلاة ومتاحة بالمستودع");

    // 3) Explicit per-asset offboarding clearance status badges
    const clearanceBadges = host.querySelectorAll(
      '[data-testid="asset-offboarding-clearance-status"]',
    );
    expect(clearanceBadges).toHaveLength(3);

    // Assigned asset -> requires return / clearance (amber)
    expect(clearanceBadges[0].textContent).toContain("حالة إخلاء الطرف: مطلوب استرجاع العهدة");
    expect(clearanceBadges[0].className).toContain("border-amber-500/30");

    // Available & returned assets -> cleared & available in warehouse (emerald)
    expect(clearanceBadges[1].textContent).toContain(
      "حالة إخلاء الطرف: مخلاة ومتاحة في المستودع",
    );
    expect(clearanceBadges[1].className).toContain("border-emerald-500/25");

    expect(clearanceBadges[2].textContent).toContain(
      "حالة إخلاء الطرف: مخلاة ومتاحة في المستودع",
    );
    expect(clearanceBadges[2].className).toContain("border-emerald-500/25");

    // 4) Documents tab secondary bridge also navigates to /documents
    mocks.navigate.mockClear();
    await clickEl(host.querySelector('[data-tab-value="docs"]'));
    const docsTabBridgeBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("الانتقال إلى خزينة المستندات (/documents)"),
    );
    await clickEl(docsTabBridgeBtn ?? null);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/documents" });
  });

  it("passes source-level contract verification for AssetsView Documents bridge and clearance badges", () => {
    const src = readSource("src/components/assets/AssetsView.tsx");
    expect(src).toContain('data-testid="assets-documents-bridge-btn"');
    expect(src).toContain('navigate({ to: "/documents" as any })');
    expect(src).toContain('data-testid="asset-offboarding-clearance-status"');
    expect(src).toContain("حالة إخلاء الطرف: مطلوب استرجاع العهدة");
    expect(src).toContain("حالة إخلاء الطرف: مخلاة ومتاحة في المستودع");
  });
});
