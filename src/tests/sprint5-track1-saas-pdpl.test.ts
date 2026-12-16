// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SPRINT 5 — TRACK 1 VERIFICATION SUITE:
// SAAS PLAN FEATURE FLAGS, SEAT METERING, ZATCA QUOTING & SDAIA PDPL PRIVACY CENTER
// src/tests/sprint5-track1-saas-pdpl.test.ts
// ============================================================================

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { REGISTERED_MODULE_IDS } from "../lib/auth/permissions";
import {
  DEFAULT_ACTIVE_PLAN_TIER,
  IMMUTABLE_COMPLIANCE_INVARIANTS,
  SAAS_PLAN_CATALOG,
  SAAS_PLAN_ORDER,
  SAAS_PRICING_CONSTANTS,
  calculateSubscriptionQuote,
  countEnabledModulesForPlan,
  evaluateSeatUsage,
  getPlanFeatureFlags,
  isModuleEnabledForPlan,
  type SaasPlanTier,
} from "../lib/domains/billing/plan-feature-flags";
import {
  PDPL_DSAR_SLA_DAYS,
  PDPL_REQUEST_TYPE_META,
  PDPL_RETENTION_SUMMARY,
  VALID_PDPL_REQUEST_TYPES,
  calculateDsarDueDate,
  createDefaultPdplConsents,
  createDsarRequestRecord,
  evaluateErasureEligibility,
  type PdplDataCategory,
  type PdplRequestType,
} from "../lib/domains/compliance/pdpl-consent";
import { PdplPrivacyPanel } from "../components/compliance/PdplPrivacyPanel";

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const setupDashboardSource = readSource("src/components/setup/SetupDashboard.tsx");
const subscriptionPlanPanelSource = readSource("src/components/setup/SubscriptionPlanPanel.tsx");
const pdplPrivacyPanelSource = readSource("src/components/compliance/PdplPrivacyPanel.tsx");
const essMobileViewSource = readSource("src/components/ess/EssMobileView.tsx");
const recruitmentViewSource = readSource("src/components/recruitment/RecruitmentView.tsx");

// ============================================================================
// 1. SAAS PLAN CATALOG, FEATURE FLAGS, INVARIANTS, SEAT METERING & ZATCA QUOTES
// ============================================================================

describe("Sprint 5 Track 1 — SaaS PlanFeatureFlags, Seat Metering & ZATCA Quoting Engine", () => {
  describe("SAAS_PLAN_CATALOG, getPlanFeatureFlags & isModuleEnabledForPlan", () => {
    it("defines all 3 commercial tiers in canonical order with frozen definitions and sovereign_ai default", () => {
      expect(DEFAULT_ACTIVE_PLAN_TIER).toBe("sovereign_ai");
      expect(SAAS_PLAN_ORDER).toEqual(["growth", "enterprise", "sovereign_ai"]);
      expect(Object.isFrozen(SAAS_PLAN_CATALOG)).toBe(true);
      expect(Object.isFrozen(SAAS_PLAN_ORDER)).toBe(true);
      expect(Object.isFrozen(SAAS_PRICING_CONSTANTS)).toBe(true);

      // Verify commercial tier pricing, country caps, legal entity caps, and minimum seats
      expect(SAAS_PLAN_CATALOG.growth).toMatchObject({
        tier: "growth",
        nameEn: "MadarX Growth",
        monthlyPepmSar: 29,
        annualPepmSar: 23,
        minContractedSeats: 25,
        maxCountries: 1,
        maxLegalEntities: 1,
      });

      expect(SAAS_PLAN_CATALOG.enterprise).toMatchObject({
        tier: "enterprise",
        nameEn: "MadarX Enterprise",
        monthlyPepmSar: 59,
        annualPepmSar: 47,
        minContractedSeats: 100,
        maxCountries: 3,
        maxLegalEntities: 5,
      });

      expect(SAAS_PLAN_CATALOG.sovereign_ai).toMatchObject({
        tier: "sovereign_ai",
        nameEn: "MadarX Sovereign AI",
        monthlyPepmSar: 95,
        annualPepmSar: 76,
        minContractedSeats: 250,
        maxCountries: 7,
        maxLegalEntities: null,
      });

      // Every tier definition and its flags object are frozen
      for (const tier of SAAS_PLAN_ORDER) {
        const def = SAAS_PLAN_CATALOG[tier];
        expect(Object.isFrozen(def)).toBe(true);
        expect(Object.isFrozen(def.flags)).toBe(true);
        expect(Object.isFrozen(def.flags.moduleGates)).toBe(true);
        expect(Object.isFrozen(def.flags.quotas)).toBe(true);
        expect(Object.isFrozen(def.flags.governanceFlags)).toBe(true);
        expect(Object.isFrozen(def.flags.sla)).toBe(true);
      }
    });

    it("synchronizes moduleGates 1-to-1 with all 32 REGISTERED_MODULE_IDS in permissions.ts", () => {
      const expectedModules = [...REGISTERED_MODULE_IDS].sort();
      expect(expectedModules).toHaveLength(32);

      for (const tier of SAAS_PLAN_ORDER) {
        const flags = getPlanFeatureFlags(tier);
        expect(flags.schemaVersion).toBe("1.0.0");
        expect(flags.planTier).toBe(tier);
        expect(Object.keys(flags.moduleGates).sort()).toEqual(expectedModules);
      }
    });

    it("enforces tiered module gating across growth, enterprise, and sovereign_ai", () => {
      // Growth enables core HR/payroll/attendance/ESS/country_packs and disables advanced talent/ATS/AI modules
      expect(isModuleEnabledForPlan("growth", "dashboard")).toBe(true);
      expect(isModuleEnabledForPlan("growth", "employees")).toBe(true);
      expect(isModuleEnabledForPlan("growth", "payroll")).toBe(true);
      expect(isModuleEnabledForPlan("growth", "attendance")).toBe(true);
      expect(isModuleEnabledForPlan("growth", "ess")).toBe(true);
      expect(isModuleEnabledForPlan("growth", "country_packs")).toBe(true);

      const growthDisabledModules = [
        "movements",
        "compensation",
        "ats",
        "workforce",
        "performance",
        "learning",
        "talent",
        "employee_relations",
        "assets",
        "ai_copilot",
      ] as const;
      for (const mod of growthDisabledModules) {
        expect(isModuleEnabledForPlan("growth", mod), `growth should disable ${mod}`).toBe(false);
        expect(isModuleEnabledForPlan("enterprise", mod), `enterprise should enable ${mod}`).toBe(true);
        expect(isModuleEnabledForPlan("sovereign_ai", mod), `sovereign_ai should enable ${mod}`).toBe(true);
      }

      // Module counts progress strictly from Growth -> Enterprise == Sovereign AI (32/32)
      expect(countEnabledModulesForPlan("growth")).toBe(22);
      expect(countEnabledModulesForPlan("enterprise")).toBe(32);
      expect(countEnabledModulesForPlan("sovereign_ai")).toBe(32);

      // Tier capability differentiation for AI copilot, audit, and multi-currency consolidation
      expect(getPlanFeatureFlags("growth").moduleGates.ai_copilot).toBe("off");
      expect(getPlanFeatureFlags("enterprise").moduleGates.ai_copilot).toBe("advisory_only");
      expect(getPlanFeatureFlags("sovereign_ai").moduleGates.ai_copilot).toBe("governed_operations_agent");

      expect(getPlanFeatureFlags("growth").multiCurrencyConsolidation).toBe(false);
      expect(getPlanFeatureFlags("enterprise").multiCurrencyConsolidation).toBe(false);
      expect(getPlanFeatureFlags("sovereign_ai").multiCurrencyConsolidation).toBe(true);

      // Auth is always enabled on all tiers; unknown module IDs return false
      for (const tier of SAAS_PLAN_ORDER) {
        expect(isModuleEnabledForPlan(tier, "auth")).toBe(true);
        expect(isModuleEnabledForPlan(tier, "nonexistent_module_xyz")).toBe(false);
      }

      // Unknown tier falls back safely to DEFAULT_ACTIVE_PLAN_TIER (sovereign_ai)
      const fallbackFlags = getPlanFeatureFlags("unknown_tier" as SaasPlanTier);
      expect(fallbackFlags.planTier).toBe("sovereign_ai");
    });

    it("always enforces IMMUTABLE_COMPLIANCE_INVARIANTS across all 3 tiers and freezes them", () => {
      expect(Object.isFrozen(IMMUTABLE_COMPLIANCE_INVARIANTS)).toBe(true);
      expect(IMMUTABLE_COMPLIANCE_INVARIANTS).toEqual({
        aiZeroPiiProxyEnforced: true,
        aiHitlApprovalRequired: true,
        engagementMinGroupSuppression: 5,
      });

      for (const tier of SAAS_PLAN_ORDER) {
        const gov = getPlanFeatureFlags(tier).governanceFlags;
        expect(gov.aiZeroPiiProxyEnforced).toBe(true);
        expect(gov.aiHitlApprovalRequired).toBe(true);
        expect(gov.engagementMinGroupSuppression).toBe(5);
      }

      // Sovereign AI additionally enables sovereign governance controls
      expect(getPlanFeatureFlags("sovereign_ai").governanceFlags).toMatchObject({
        auditHashChainEnabled: true,
        dedicatedKsaHosting: true,
        ssoSamlEnabled: true,
        mfaMandatoryForAdmins: true,
        pdplAutoRetentionPurge: true,
        ...IMMUTABLE_COMPLIANCE_INVARIANTS,
      });
    });
  });

  describe("evaluateSeatUsage — ok / 10% soft_overage / hard_limit", () => {
    it("returns 'ok' when active employees are within or equal to contracted seats", () => {
      const below = evaluateSeatUsage(80, 100);
      expect(below).toEqual({
        status: "ok",
        activeEmployees: 80,
        contractedSeats: 100,
        softOveragePct: 10,
        softLimitSeats: 110,
        overageSeats: 0,
        utilizationPct: 80,
        allowsEmployeeCreation: true,
        trueUpRequired: false,
      });

      const exact = evaluateSeatUsage(100, 100);
      expect(exact.status).toBe("ok");
      expect(exact.overageSeats).toBe(0);
      expect(exact.utilizationPct).toBe(100);
      expect(exact.allowsEmployeeCreation).toBe(true);
      expect(exact.trueUpRequired).toBe(false);
    });

    it("returns 'soft_overage' inside the +10% grace window while keeping employee creation unblocked", () => {
      const firstOverage = evaluateSeatUsage(101, 100);
      expect(firstOverage).toEqual({
        status: "soft_overage",
        activeEmployees: 101,
        contractedSeats: 100,
        softOveragePct: 10,
        softLimitSeats: 110,
        overageSeats: 1,
        utilizationPct: 101,
        allowsEmployeeCreation: true,
        trueUpRequired: true,
      });

      const exactSoftBoundary = evaluateSeatUsage(110, 100);
      expect(exactSoftBoundary.status).toBe("soft_overage");
      expect(exactSoftBoundary.overageSeats).toBe(10);
      expect(exactSoftBoundary.utilizationPct).toBe(110);
      expect(exactSoftBoundary.allowsEmployeeCreation).toBe(true);
      expect(exactSoftBoundary.trueUpRequired).toBe(true);
    });

    it("returns 'hard_limit' above the +10% soft limit and blocks new employee creation", () => {
      const overHard = evaluateSeatUsage(111, 100);
      expect(overHard).toEqual({
        status: "hard_limit",
        activeEmployees: 111,
        contractedSeats: 100,
        softOveragePct: 10,
        softLimitSeats: 110,
        overageSeats: 11,
        utilizationPct: 111,
        allowsEmployeeCreation: false,
        trueUpRequired: true,
      });
    });

    it("handles non-positive, fractional, NaN, and custom softOveragePct inputs defensively", () => {
      const zeroActive = evaluateSeatUsage(0, 25);
      expect(zeroActive.status).toBe("ok");
      expect(zeroActive.activeEmployees).toBe(0);
      expect(zeroActive.softLimitSeats).toBe(27); // floor(25 * 1.10) = 27
      expect(zeroActive.utilizationPct).toBe(0);

      const badInputs = evaluateSeatUsage(-5, 0, Number.NaN);
      expect(badInputs.activeEmployees).toBe(0);
      expect(badInputs.contractedSeats).toBe(1);
      expect(badInputs.softOveragePct).toBe(10);
      expect(badInputs.status).toBe("ok");

      // Custom softOveragePct is capped at 50%
      const cappedSoft = evaluateSeatUsage(150, 100, 999);
      expect(cappedSoft.softOveragePct).toBe(50);
      expect(cappedSoft.softLimitSeats).toBe(150);
      expect(cappedSoft.status).toBe("soft_overage");
      expect(evaluateSeatUsage(151, 100, 999).status).toBe("hard_limit");
    });
  });

  describe("calculateSubscriptionQuote — Monthly, Annual 20%, Pilot 35%, KSA 15% VAT vs 0% Export", () => {
    it("calculates monthly KSA quote with 15% ZATCA VAT and enforces minContractedSeats floor", () => {
      // Growth minContractedSeats = 25, monthlyPepmSar = 29
      const quote = calculateSubscriptionQuote({
        tier: "growth",
        employeesCount: 10, // below min 25 => billedSeats = 25
        billingCycle: "monthly",
        isPilotPromo: false,
        isKsaCustomer: true,
      });

      // 25 * 29 = 725 SAR; 15% VAT = 108.75; Grand Total = 833.75
      expect(quote).toEqual({
        tier: "growth",
        billingCycle: "monthly",
        employeesCount: 10,
        billedSeats: 25,
        monthsInCycle: 1,
        baseMonthlyUnitSar: 29,
        effectiveMonthlyUnitSar: 29,
        grossCycleSubtotalSar: 725,
        annualDiscountSar: 0,
        pilotPromoDiscountSar: 0,
        netMonthlySar: 725,
        netCycleSubtotalSar: 725,
        vatRate: 0.15,
        vatExemptionCode: null,
        vatAmountSar: 108.75,
        grandTotalSar: 833.75,
        currency: "SAR",
      });
    });

    it("calculates annual billing quote with ~20% annual discount and 15% KSA VAT", () => {
      // Sovereign AI: monthly = 95, annual = 76 (exact 20% discount), minSeats = 250
      const quote = calculateSubscriptionQuote({
        tier: "sovereign_ai",
        employeesCount: 300,
        billingCycle: "annual",
        isPilotPromo: false,
        isKsaCustomer: true,
      });

      // Gross: 300 * 95 * 12 = 342,000
      // Post-annual: 300 * 76 * 12 = 273,600 (exact 20% discount = 68,400)
      // VAT 15%: 41,040; Grand Total: 314,640
      expect(quote).toEqual({
        tier: "sovereign_ai",
        billingCycle: "annual",
        employeesCount: 300,
        billedSeats: 300,
        monthsInCycle: 12,
        baseMonthlyUnitSar: 95,
        effectiveMonthlyUnitSar: 76,
        grossCycleSubtotalSar: 342000,
        annualDiscountSar: 68400,
        pilotPromoDiscountSar: 0,
        netMonthlySar: 22800,
        netCycleSubtotalSar: 273600,
        vatRate: 0.15,
        vatExemptionCode: null,
        vatAmountSar: 41040,
        grandTotalSar: 314640,
        currency: "SAR",
      });
    });

    it("applies 35% Founding Partner Pilot Year-1 promo on top of annual billing with KSA 15% VAT", () => {
      // Enterprise: monthly = 59, annual = 47, minSeats = 100
      const quote = calculateSubscriptionQuote({
        tier: "enterprise",
        employeesCount: 100,
        billingCycle: "annual",
        isPilotPromo: true,
        isKsaCustomer: true,
      });

      // Gross: 100 * 59 * 12 = 70,800
      // Post-annual: 100 * 47 * 12 = 56,400 -> annualDiscount = 14,400
      // Pilot 35% of 56,400 = 19,740 -> netCycleSubtotal = 36,660
      // netMonthly = 36,660 / 12 = 3,055; effectiveMonthlyUnit = 30.55
      // VAT 15% of 36,660 = 5,499; grandTotal = 42,159
      expect(quote).toEqual({
        tier: "enterprise",
        billingCycle: "annual",
        employeesCount: 100,
        billedSeats: 100,
        monthsInCycle: 12,
        baseMonthlyUnitSar: 59,
        effectiveMonthlyUnitSar: 30.55,
        grossCycleSubtotalSar: 70800,
        annualDiscountSar: 14400,
        pilotPromoDiscountSar: 19740,
        netMonthlySar: 3055,
        netCycleSubtotalSar: 36660,
        vatRate: 0.15,
        vatExemptionCode: null,
        vatAmountSar: 5499,
        grandTotalSar: 42159,
        currency: "SAR",
      });
    });

    it("applies 0% Export VAT with ZATCA exemption code VATEX-SA-32 for non-KSA customers and defaults isKsaCustomer to true", () => {
      const exportQuote = calculateSubscriptionQuote({
        tier: "enterprise",
        employeesCount: 200,
        billingCycle: "monthly",
        isPilotPromo: true,
        isKsaCustomer: false,
      });

      // Gross: 200 * 59 = 11,800; Pilot 35%: 4,130; Net: 7,670; VAT 0%; Grand Total: 7,670
      expect(exportQuote.vatRate).toBe(0);
      expect(exportQuote.vatExemptionCode).toBe("VATEX-SA-32");
      expect(exportQuote.vatAmountSar).toBe(0);
      expect(exportQuote.netCycleSubtotalSar).toBe(7670);
      expect(exportQuote.grandTotalSar).toBe(7670);

      // Omitting isKsaCustomer defaults to domestic KSA 15% VAT
      const defaultKsaQuote = calculateSubscriptionQuote({
        tier: "growth",
        employeesCount: 50,
        billingCycle: "monthly",
      });
      expect(defaultKsaQuote.vatRate).toBe(0.15);
      expect(defaultKsaQuote.vatExemptionCode).toBeNull();
      expect(defaultKsaQuote.vatAmountSar).toBe(217.5);
      expect(defaultKsaQuote.grandTotalSar).toBe(1667.5);

      // Zero or negative employees yields zeroed quote cleanly
      const zeroQuote = calculateSubscriptionQuote({
        tier: "growth",
        employeesCount: 0,
        billingCycle: "annual",
      });
      expect(zeroQuote.billedSeats).toBe(0);
      expect(zeroQuote.grandTotalSar).toBe(0);
      expect(zeroQuote.effectiveMonthlyUnitSar).toBe(0);
    });
  });
});

// ============================================================================
// 2. SETUP DASHBOARD & SUBSCRIPTION PLAN PANEL WIRING
// ============================================================================

describe("Sprint 5 Track 1 — SetupDashboard & SubscriptionPlanPanel Wiring", () => {
  it("SetupDashboard.tsx imports and mounts SubscriptionPlanPanel under tab 'subscription_plan'", () => {
    expect(setupDashboardSource).toContain(
      'import { SubscriptionPlanPanel } from "./SubscriptionPlanPanel";',
    );
    // Query param tab allowlist includes subscription_plan
    expect(setupDashboardSource).toContain('"subscription_plan"');
    // TabsTrigger, overview Step 19 CTA, and TabsContent all wire subscription_plan cleanly
    expect(setupDashboardSource).toContain('<TabsTrigger value="subscription_plan"');
    expect(setupDashboardSource).toContain('onClick={() => handleTabChange("subscription_plan")}');
    expect(setupDashboardSource).toMatch(
      /<TabsContent value="subscription_plan"[^>]*>\s*<SubscriptionPlanPanel \/>\s*<\/TabsContent>/,
    );
  });

  it("SubscriptionPlanPanel.tsx integrates plan flags, seat meter, immutable invariants, RBAC guard, and ZATCA quote", () => {
    expect(subscriptionPlanPanelSource).toContain("DEFAULT_ACTIVE_PLAN_TIER");
    expect(subscriptionPlanPanelSource).toContain("IMMUTABLE_COMPLIANCE_INVARIANTS");
    expect(subscriptionPlanPanelSource).toContain("SAAS_PLAN_CATALOG");
    expect(subscriptionPlanPanelSource).toContain("SAAS_PLAN_ORDER");
    expect(subscriptionPlanPanelSource).toContain("evaluateSeatUsage");
    expect(subscriptionPlanPanelSource).toContain("calculateSubscriptionQuote");
    expect(subscriptionPlanPanelSource).toContain('canManageModule(currentRole, "setup")');
    expect(subscriptionPlanPanelSource).toContain("ZATCA Phase 2");
    expect(subscriptionPlanPanelSource).toContain("VATEX-SA-32");
    expect(subscriptionPlanPanelSource).toContain("Zero-PII AI Proxy");
  });
});

// ============================================================================
// 3. SDAIA PDPL CONSENT, RETENTION & DSAR DOMAIN ENGINE (pdpl-consent.ts)
// ============================================================================

describe("Sprint 5 Track 1 — SDAIA PDPL Domain Engine (pdpl-consent.ts)", () => {
  describe("calculateDsarDueDate (+30 UTC calendar days + invalid date throw)", () => {
    it("adds exactly 30 UTC calendar days across standard, month-end, leap-year, and year-end boundaries", () => {
      expect(PDPL_DSAR_SLA_DAYS).toBe(30);

      // Standard mid-month
      expect(calculateDsarDueDate("2026-06-01T10:15:30.250Z")).toBe(
        "2026-07-01T10:15:30.250Z",
      );

      // 31-day month rollover (Jan 15 + 30 days = Feb 14)
      expect(calculateDsarDueDate("2026-01-15T08:00:00.000Z")).toBe(
        "2026-02-14T08:00:00.000Z",
      );

      // Non-leap February rollover (Feb 10, 2026 + 30 days = Mar 12, 2026)
      expect(calculateDsarDueDate("2026-02-10T00:00:00.000Z")).toBe(
        "2026-03-12T00:00:00.000Z",
      );

      // Leap-year February rollover (Feb 10, 2028 + 30 days = Mar 11, 2028)
      expect(calculateDsarDueDate("2028-02-10T00:00:00.000Z")).toBe(
        "2028-03-11T00:00:00.000Z",
      );

      // Year-end rollover (Dec 15, 2026 + 30 days = Jan 14, 2027)
      expect(calculateDsarDueDate("2026-12-15T23:59:59.000Z")).toBe(
        "2027-01-14T23:59:59.000Z",
      );
    });

    it("throws RangeError for empty, whitespace, or malformed date strings", () => {
      expect(() => calculateDsarDueDate("")).toThrow(RangeError);
      expect(() => calculateDsarDueDate("   ")).toThrow(RangeError);
      expect(() => calculateDsarDueDate("not-a-valid-date")).toThrow(RangeError);
      expect(() => calculateDsarDueDate("2026-99-99T00:00:00Z")).toThrow(RangeError);
    });
  });

  describe("createDsarRequestRecord (frozen status 'submitted', DSAR-YYYY-XXXX, validation)", () => {
    it("creates a deeply frozen DSAR record with status 'submitted', DSAR-YYYY-XXXX reference, and 30-day due date", () => {
      const submittedAtIso = "2026-05-10T12:30:00.000Z";
      const record = createDsarRequestRecord({
        subjectId: "  emp-1042  ",
        subjectName: "  سارة العتيبي  ",
        requestType: "portability",
        details: "  أرغب في الحصول على نسخة PDF من بياناتي الوظيفية والإجازات.  ",
        submittedAtIso,
      });

      expect(Object.isFrozen(record)).toBe(true);
      expect(record.status).toBe("submitted");
      expect(record.slaDays).toBe(30);
      expect(record.referenceNo).toMatch(/^DSAR-2026-\d{4}$/);
      expect(record.id).toMatch(/^dsar-\d+-\d{4}$/);
      expect(record.subjectId).toBe("emp-1042");
      expect(record.subjectName).toBe("سارة العتيبي");
      expect(record.requestType).toBe("portability");
      expect(record.submittedAt).toBe(submittedAtIso);
      expect(record.dueDate).toBe("2026-06-09T12:30:00.000Z");
      expect(record.statutoryNoteAr).toContain("sdaia.gov.sa");

      // Attempting mutation on frozen record fails in strict mode
      expect(() => {
        (record as { status: string }).status = "completed";
      }).toThrow(TypeError);
    });

    it("attaches statutory retention exception note for erasure requests and supports all 5 valid PDPL request types", () => {
      expect(VALID_PDPL_REQUEST_TYPES).toEqual([
        "access",
        "correction",
        "erasure",
        "withdraw_consent",
        "portability",
      ]);

      for (const reqType of VALID_PDPL_REQUEST_TYPES) {
        expect(PDPL_REQUEST_TYPE_META[reqType]).toBeDefined();
        const rec = createDsarRequestRecord({
          subjectId: "emp-01",
          subjectName: "خالد الحربي",
          requestType: reqType,
          details: "طلب ممارسة حق صاحب البيانات وفق نظام حماية البيانات الشخصية.",
          submittedAtIso: "2026-04-01T09:00:00.000Z",
        });
        expect(rec.status).toBe("submitted");
        expect(rec.referenceNo).toMatch(/^DSAR-2026-\d{4}$/);
        if (reqType === "erasure") {
          expect(rec.statutoryNoteAr).toContain("10 سنوات");
          expect(rec.statutoryNoteAr).toContain("5 سنوات");
        }
      }
    });

    it("validates required fields, requestType allowlist, and details length bounds", () => {
      expect(() =>
        createDsarRequestRecord({
          subjectId: "   ",
          subjectName: "أحمد",
          requestType: "access",
          details: "تفاصيل صالحة للطلب",
        }),
      ).toThrow();

      expect(() =>
        createDsarRequestRecord({
          subjectId: "emp-1",
          subjectName: "",
          requestType: "access",
          details: "تفاصيل صالحة للطلب",
        }),
      ).toThrow();

      expect(() =>
        createDsarRequestRecord({
          subjectId: "emp-1",
          subjectName: "أحمد",
          requestType: "invalid_type" as PdplRequestType,
          details: "تفاصيل صالحة للطلب",
        }),
      ).toThrow();

      // Too short (< 5 chars)
      expect(() =>
        createDsarRequestRecord({
          subjectId: "emp-1",
          subjectName: "أحمد",
          requestType: "correction",
          details: "1234",
        }),
      ).toThrow();

      // Too long (> 2000 chars)
      expect(() =>
        createDsarRequestRecord({
          subjectId: "emp-1",
          subjectName: "أحمد",
          requestType: "correction",
          details: "أ".repeat(2001),
        }),
      ).toThrow();
    });
  });

  describe("evaluateErasureEligibility & Default Consents", () => {
    it("marks candidate_talent_pool and optional_preferences as immediately erasable (delete_or_anonymize)", () => {
      const erasableCategories: PdplDataCategory[] = [
        "candidate_talent_pool",
        "optional_preferences",
      ];

      for (const category of erasableCategories) {
        const res = evaluateErasureEligibility(category);
        expect(res.category).toBe(category);
        expect(res.eligible).toBe(true);
        expect(res.action).toBe("delete_or_anonymize");
        expect(res.explanationAr.length).toBeGreaterThan(20);
      }
    });

    it("blocks immediate erasure for statutory 10y payroll, 5y ER/hash-chain audit, contracts, and attendance GPS", () => {
      // 10-year statutory payroll retention
      const payroll = evaluateErasureEligibility("payroll_financial");
      expect(payroll.eligible).toBe(false);
      expect(payroll.action).toBe("restricted_statutory_retention");
      expect(payroll.retentionPeriodAr).toContain("10");
      expect(payroll.explanationAr).toContain("10 سنوات");

      // 5-year ER & append-only hash-chain audit retention
      const audit = evaluateErasureEligibility("employee_relations_audit");
      expect(audit.eligible).toBe(false);
      expect(audit.action).toBe("pseudonymize_preserving_hash_chain");
      expect(audit.retentionPeriodAr).toContain("5");
      expect(audit.explanationAr).toContain("Append-Only");

      // Employment contracts (service + 5 years)
      const contract = evaluateErasureEligibility("employment_contract");
      expect(contract.eligible).toBe(false);
      expect(contract.action).toBe("restricted_statutory_retention");
      expect(contract.retentionPeriodAr).toContain("5 سنوات");

      // Attendance GPS (3 years / 5 years in dispute)
      const attendance = evaluateErasureEligibility("attendance_gps");
      expect(attendance.eligible).toBe(false);
      expect(attendance.action).toBe("restricted_statutory_retention");
      expect(attendance.retentionPeriodAr).toContain("3 سنوات");

      // Every rule in PDPL_RETENTION_SUMMARY agrees with evaluateErasureEligibility
      expect(PDPL_RETENTION_SUMMARY).toHaveLength(6);
      for (const rule of PDPL_RETENTION_SUMMARY) {
        const evaluated = evaluateErasureEligibility(rule.category);
        expect(evaluated.eligible).toBe(rule.erasureAllowedDuringRetention);
      }
    });

    it("creates withdrawable explicit-consent defaults scoped to subjectId", () => {
      const ts = "2026-05-01T00:00:00.000Z";
      const defaults = createDefaultPdplConsents("emp-99", ts);
      expect(defaults).toHaveLength(3);
      expect(defaults.map((c) => c.purpose)).toEqual([
        "optional_profile_photo",
        "optional_ai_analytics",
        "internal_announcements",
      ]);
      for (const item of defaults) {
        expect(item.subjectId).toBe("emp-99");
        expect(item.legalBasis).toBe("explicit_consent");
        expect(item.withdrawable).toBe(true);
        expect(item.updatedAt).toBe(ts);
      }
    });
  });
});

// ============================================================================
// 4. UI WIRING: PdplPrivacyPanel, EssMobileView & RecruitmentView
// ============================================================================

describe("Sprint 5 Track 1 — PDPL Privacy Notice, Consent Toggles & DSAR UI Wiring", () => {
  it("PdplPrivacyPanel renders privacy notice, 6 retention rules, 3 consent toggles, and DSAR form hooks cleanly", () => {
    const html = renderToStaticMarkup(
      React.createElement(PdplPrivacyPanel, {
        subjectId: "emp-777",
        subjectName: "دانا السبيعي",
        companyName: "شركة الأندلس للتقنية",
        dpoEmail: "dpo@alandalus.sa",
      }),
    );

    // Root container & Privacy Notice metadata
    expect(html).toContain('data-testid="pdpl-privacy-panel"');
    expect(html).toContain("SDAIA PDPL");
    expect(html).toContain("شركة الأندلس للتقنية");
    expect(html).toContain("Focus HRMS");
    expect(html).toContain("مدار إكس ERP");
    expect(html).toContain("dpo@alandalus.sa");
    expect(html).toContain("GPS Geofencing");
    expect(html).toContain("Human-in-the-Loop");
    expect(html).toContain("sdaia.gov.sa");

    // Statutory retention summary (10y payroll, 5y audit, 12m talent pool)
    expect(html).toContain("10 سنوات");
    expect(html).toContain("5 سنوات");
    expect(html).toContain("12 شهراً بموافقة صريحة");

    // Non-mandatory consent switches with accessible role="switch"
    expect(html).toContain('data-testid="pdpl-consent-toggle-optional_profile_photo"');
    expect(html).toContain('data-testid="pdpl-consent-toggle-optional_ai_analytics"');
    expect(html).toContain('data-testid="pdpl-consent-toggle-internal_announcements"');
    expect(html).toContain('role="switch"');

    // DSAR submission form hooks & all 5 PDPL request type options
    expect(html).toContain('data-testid="pdpl-dsar-form"');
    expect(html).toContain('data-testid="pdpl-dsar-type"');
    expect(html).toContain('data-testid="pdpl-dsar-details"');
    expect(html).toContain('data-testid="pdpl-dsar-submit"');
    for (const reqType of VALID_PDPL_REQUEST_TYPES) {
      expect(html).toContain(`value="${reqType}"`);
    }

    // Source-level verification for erasure statutory alert, persistence, and callback hook
    expect(pdplPrivacyPanelSource).toContain('requestType === "erasure"');
    expect(pdplPrivacyPanelSource).toContain('evaluateErasureEligibility("payroll_financial")');
    expect(pdplPrivacyPanelSource).toContain('evaluateErasureEligibility("employee_relations_audit")');
    expect(pdplPrivacyPanelSource).toContain("createDsarRequestRecord({");
    expect(pdplPrivacyPanelSource).toContain("onRequestSubmitted?.(created)");
    expect(pdplPrivacyPanelSource).toContain("madarx_pdpl_consents_");
    expect(pdplPrivacyPanelSource).toContain("madarx_pdpl_dsar_");
  });

  it("EssMobileView.tsx wires PdplPrivacyPanel modal and both Services + Profile PDPL launch buttons", () => {
    expect(essMobileViewSource).toContain(
      'import { PdplPrivacyPanel } from "../compliance/PdplPrivacyPanel";',
    );
    expect(essMobileViewSource).toContain("const [isPdplModalOpen, setIsPdplModalOpen] = useState(false);");
    // Services directory CTA + Profile header CTA
    expect(essMobileViewSource).toContain('data-testid="ess-pdpl-open-btn"');
    expect(essMobileViewSource).toContain('data-testid="ess-profile-pdpl-btn"');
    expect(essMobileViewSource).toContain("onClick={() => setIsPdplModalOpen(true)}");
    // Modal 8 mounts PdplPrivacyPanel with employee identity & company controller name
    expect(essMobileViewSource).toContain(
      "<Dialog open={isPdplModalOpen} onOpenChange={setIsPdplModalOpen}>",
    );
    expect(essMobileViewSource).toContain("<PdplPrivacyPanel");
    expect(essMobileViewSource).toContain("subjectId={empProfile.id || currentUser?.id || \"emp-self\"}");
    expect(essMobileViewSource).toContain("companyName={company?.legalNameAr}");
  });

  it("RecruitmentView.tsx enforces explicit PDPL applicant consent and wires collapsible candidate privacy notice", () => {
    expect(recruitmentViewSource).toContain(
      'import { PDPL_DSAR_SLA_DAYS, evaluateErasureEligibility } from "../../lib/domains/compliance/pdpl-consent";',
    );
    expect(recruitmentViewSource).toContain("const [applicantConsent, setApplicantConsent] = useState(false);");
    expect(recruitmentViewSource).toContain("const [showPdplNotice, setShowPdplNotice] = useState(false);");

    // Explicit consent gate in both submit handler and submit button disabled attribute
    expect(recruitmentViewSource).toContain("if (!applicantConsent)");
    expect(recruitmentViewSource).toContain("consentGiven: applicantConsent");
    expect(recruitmentViewSource).toContain("disabled={!applicantConsent}");

    // Collapsible PDPL notice toggle, accessible aria-expanded, talent pool retention rule & 30-day SLA
    expect(recruitmentViewSource).toContain('data-testid="recruitment-pdpl-notice-toggle"');
    expect(recruitmentViewSource).toContain("aria-expanded={showPdplNotice}");
    expect(recruitmentViewSource).toContain('data-testid="recruitment-pdpl-notice-summary"');
    expect(recruitmentViewSource).toContain('evaluateErasureEligibility("candidate_talent_pool").explanationAr');
    expect(recruitmentViewSource).toContain("{PDPL_DSAR_SLA_DAYS}");
    expect(recruitmentViewSource).toContain("sdaia.gov.sa");
  });
});
