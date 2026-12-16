import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { canManageModule } from "../lib/auth/permissions";
import {
  COUNTRY_SETUP_PRESETS,
  QUICK_LEAVE_PRESETS,
  QUICK_SHIFT_PRESETS,
  buildLeaveTypeInputFromPreset,
  buildShiftPayloadFromPreset,
  filterMissingLeavePresets,
  filterMissingShiftPresets,
  resolveWizardInitialStep,
  type SupportedCountryCode,
} from "../lib/domains/setup/quick-setup-presets";
import { isValidIbanMod97 } from "../lib/utils/export-helpers";

const readProjectFile = (relPath: string): string =>
  readFileSync(resolve(process.cwd(), relPath), "utf8");

const wizardSource = readProjectFile("src/components/setup/GuidedSystemSetupWizard.tsx");
const setupDashboardSource = readProjectFile("src/components/setup/SetupDashboard.tsx");
const companyProfileSource = readProjectFile("src/components/organization/CompanyProfilePanel.tsx");
const shiftSetupSource = readProjectFile("src/components/setup/ShiftDefinitionsSetupPanel.tsx");
const leaveSetupSource = readProjectFile("src/components/setup/LeavePoliciesSetupPanel.tsx");
const setupBannerSource = readProjectFile("src/components/setup/SetupProgressBanner.tsx");

describe("Sprint 10 — Smooth System Setup & Guided Quick-Start Wizard", () => {
  describe("1. Quick-Setup Presets Domain Engine (quick-setup-presets.ts)", () => {
    it("covers all 7 supported Arab countries with valid ISO currencies and IANA timezones", () => {
      const expectedCodes: SupportedCountryCode[] = ["SA", "EG", "AE", "QA", "KW", "OM", "BH"];

      expect(Object.isFrozen(COUNTRY_SETUP_PRESETS)).toBe(true);
      expect(COUNTRY_SETUP_PRESETS).toHaveLength(7);
      expect(COUNTRY_SETUP_PRESETS.map((c) => c.code)).toEqual(expectedCodes);
      expect(new Set(COUNTRY_SETUP_PRESETS.map((c) => c.code)).size).toBe(7);

      for (const preset of COUNTRY_SETUP_PRESETS) {
        expect(preset.nameAr.trim().length).toBeGreaterThan(2);
        expect(preset.nameEn.trim().length).toBeGreaterThan(2);
        expect(preset.flagLabel.trim().length).toBeGreaterThan(0);
        expect(preset.currency).toMatch(/^[A-Z]{3}$/);
        expect(preset.fiscalYearStartMonth).toBeGreaterThanOrEqual(1);
        expect(preset.fiscalYearStartMonth).toBeLessThanOrEqual(12);

        // Verify valid IANA timezone via Intl.DateTimeFormat
        expect(() => Intl.DateTimeFormat("en-US", { timeZone: preset.timezone })).not.toThrow();
        const resolvedTz = Intl.DateTimeFormat("en-US", { timeZone: preset.timezone }).resolvedOptions()
          .timeZone;
        expect(resolvedTz).toBeTruthy();
      }
    });

    it("provides 3 valid shift presets and builds compliant ShiftDefinition payloads", () => {
      expect(Object.isFrozen(QUICK_SHIFT_PRESETS)).toBe(true);
      expect(QUICK_SHIFT_PRESETS).toHaveLength(3);
      expect(QUICK_SHIFT_PRESETS.map((p) => p.id)).toEqual([
        "morning_standard",
        "flexible_office",
        "evening_ops",
      ]);

      for (const preset of QUICK_SHIFT_PRESETS) {
        expect(preset.startTime).toMatch(/^\d{2}:\d{2}$/);
        expect(preset.endTime).toMatch(/^\d{2}:\d{2}$/);

        const payload = buildShiftPayloadFromPreset(preset, {
          companyId: "comp-test-1",
          effectiveFrom: "2026-01-01",
        });

        expect(payload.companyId).toBe("comp-test-1");
        expect(payload.code).toBe(preset.code);
        expect(payload.nameAr).toBe(preset.nameAr);
        expect(payload.nameEn).toBe(preset.nameEn);
        expect(payload.type).toBe(preset.type);
        expect(payload.startTime).toBe(preset.startTime);
        expect(payload.endTime).toBe(preset.endTime);
        expect(payload.graceMinutesArrival).toBe(preset.graceMinutesArrival);
        expect(payload.graceMinutesDeparture).toBe(preset.graceMinutesDeparture);
        expect(payload.minRestHoursAfter).toBe(preset.minRestHoursAfter);
        expect(payload.overtimeEligible).toBe(preset.overtimeEligible);
        expect(payload.allowSinglePunch).toBe(preset.allowSinglePunch);
        expect(payload.breakType).toBe(preset.breakType);
        expect(payload.autoDeductBreaks).toBe(preset.breakType === "unpaid");
        expect(payload.effectiveFrom).toBe("2026-01-01");

        if (preset.type === "flexible") {
          expect(payload.flexibleHours).toBe(preset.flexibleHours ?? 8);
        } else {
          expect(payload.flexibleHours).toBeUndefined();
        }
      }

      // Default effectiveFrom falls back to ISO date (YYYY-MM-DD)
      const defaultPayload = buildShiftPayloadFromPreset(QUICK_SHIFT_PRESETS[0]);
      expect(defaultPayload.effectiveFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it("provides 5 statutory leave presets (including 84-day maternity) and builds valid CreateLeaveTypeInput", () => {
      expect(Object.isFrozen(QUICK_LEAVE_PRESETS)).toBe(true);
      expect(QUICK_LEAVE_PRESETS).toHaveLength(5);
      expect(QUICK_LEAVE_PRESETS.map((p) => p.id)).toEqual([
        "annual_21",
        "annual_30",
        "sick_30",
        "maternity_84",
        "emergency_5",
      ]);

      const maternity = QUICK_LEAVE_PRESETS.find((p) => p.id === "maternity_84");
      expect(maternity).toBeDefined();
      expect(maternity?.maxDaysPerYear).toBe(84);
      expect(maternity?.isPaid).toBe(true);
      expect(maternity?.requiresAttachment).toBe(true);

      for (const preset of QUICK_LEAVE_PRESETS) {
        const input = buildLeaveTypeInputFromPreset(preset, {
          companyId: "comp-test-1",
          jurisdiction: "SA",
        });

        expect(input.code).toBe(preset.code);
        expect(input.nameAr).toBe(preset.nameAr);
        expect(input.nameEn).toBe(preset.nameEn);
        expect(input.color).toBe(preset.color);
        expect(input.maxDaysPerYear).toBe(preset.maxDaysPerYear);
        expect(input.isPaid).toBe(preset.isPaid);
        expect(input.deductFromWorkingDaysOnly).toBe(preset.deductWorkingDaysOnly);
        expect(input.allowHalfDay).toBe(preset.allowHalfDay);
        expect(input.allowNegativeBalance).toBe(preset.allowNegativeBalance);
        expect(input.requiresAttachment).toBe(preset.requiresAttachment);
        expect(input.accrualMethod).toBe(preset.accrualMethod);
        expect(input.carryoverLimitDays).toBe(preset.carryoverLimit);
        expect(input.carryoverExpiryMonths).toBe(preset.carryoverExpiryMonths);
        expect(input.companyId).toBe("comp-test-1");
        expect(input.jurisdiction).toBe("SA");
      }
    });

    it("deduplicates shift presets accurately by code OR nameAr (case-insensitive & trimmed)", () => {
      // No existing shifts -> all 3 returned
      expect(filterMissingShiftPresets([])).toHaveLength(3);

      // Match by code (lowercase + extra whitespace) and by nameAr (whitespace padded)
      const remaining = filterMissingShiftPresets([
        { code: "  sh-morn  ", nameAr: "اسم مختلف" },
        { code: "CUSTOM-CODE", nameAr: "  الدوام المكتبي المرن  " },
        { code: null, nameAr: undefined },
      ]);

      expect(remaining).toHaveLength(1);
      expect(remaining[0].id).toBe("evening_ops");

      // All 3 present -> empty array
      const noneLeft = filterMissingShiftPresets([
        { code: "SH-MORN" },
        { nameAr: "الدوام المكتبي المرن" },
        { code: "sh-eve" },
      ]);
      expect(noneLeft).toEqual([]);
    });

    it("deduplicates leave presets accurately by nameAr (case-insensitive & trimmed)", () => {
      expect(filterMissingLeavePresets([])).toHaveLength(5);

      const remaining = filterMissingLeavePresets([
        { nameAr: "  إجازة سنوية (21 يوماً)  " },
        { nameAr: "إجازة وضع وأمومة" },
        { nameAr: null },
        { nameAr: undefined },
      ]);

      expect(remaining).toHaveLength(3);
      expect(remaining.map((p) => p.id)).toEqual(["annual_30", "sick_30", "emergency_5"]);

      // Custom ASCII/mixed-case preset verifies case-insensitive matching
      const customPresets = [
        { ...QUICK_LEAVE_PRESETS[0], nameAr: "Annual Leave Standard" },
      ];
      expect(
        filterMissingLeavePresets([{ nameAr: "  annual leave standard  " }], customPresets),
      ).toEqual([]);

      // All 5 present -> empty array
      const allExisting = QUICK_LEAVE_PRESETS.map((p) => ({ nameAr: ` ${p.nameAr} ` }));
      expect(filterMissingLeavePresets(allExisting)).toEqual([]);
    });

    it("resolves wizard initial step sequentially from 1 → 2 → 3 → 4 → 5", () => {
      expect(
        resolveWizardInitialStep({
          hasCompany: false,
          hasOrg: false,
          hasShifts: false,
          hasLeaves: false,
        }),
      ).toBe(1);

      // Missing company always takes precedence even if later modules exist
      expect(
        resolveWizardInitialStep({
          hasCompany: false,
          hasOrg: true,
          hasShifts: true,
          hasLeaves: true,
        }),
      ).toBe(1);

      expect(
        resolveWizardInitialStep({
          hasCompany: true,
          hasOrg: false,
          hasShifts: false,
          hasLeaves: false,
        }),
      ).toBe(2);

      expect(
        resolveWizardInitialStep({
          hasCompany: true,
          hasOrg: true,
          hasShifts: false,
          hasLeaves: false,
        }),
      ).toBe(3);

      expect(
        resolveWizardInitialStep({
          hasCompany: true,
          hasOrg: true,
          hasShifts: true,
          hasLeaves: false,
        }),
      ).toBe(4);

      expect(
        resolveWizardInitialStep({
          hasCompany: true,
          hasOrg: true,
          hasShifts: true,
          hasLeaves: true,
        }),
      ).toBe(5);
    });
  });

  describe("2. Guided Quick-Start Setup Wizard & SetupDashboard.tsx Wiring", () => {
    it("enforces setup RBAC cleanly via canManageModule('setup')", () => {
      expect(canManageModule("super_admin", "setup")).toBe(true);
      expect(canManageModule("hr_manager", "setup")).toBe(true);
      expect(canManageModule("employee", "setup")).toBe(false);
      expect(canManageModule("line_manager", "setup")).toBe(false);
      expect(canManageModule("payroll_officer", "setup")).toBe(false);
      expect(canManageModule("auditor", "setup")).toBe(false);
    });

    it("wires GuidedSystemSetupWizard with real mutations, RBAC guard, and all 5 wizard steps", () => {
      expect(wizardSource).toContain('data-testid="guided-system-setup-wizard"');
      expect(wizardSource).toContain('data-testid="wizard-stepper"');
      expect(wizardSource).toContain('data-testid="wizard-readonly-notice"');

      // Real domain mutations (zero local mocks)
      expect(wizardSource).toContain("updateCompany");
      expect(wizardSource).toContain("addShift");
      expect(wizardSource).toContain("addLeaveType");
      expect(wizardSource).toContain("refreshCoreData");

      // RBAC guard
      expect(wizardSource).toContain('canManageModule(currentRole, "setup")');

      // All 5 steps rendered and navigable
      for (const step of [1, 2, 3, 4, 5]) {
        expect(wizardSource).toContain(`data-testid="wizard-step-${step}-panel"`);
        expect(wizardSource).toContain(`step: ${step}`);
      }
      expect(wizardSource).toContain("data-testid={`wizard-step-btn-${item.step}`}");
      expect(wizardSource).toContain('data-testid="wizard-country-presets"');
      expect(wizardSource).toContain('data-testid="wizard-save-company-btn"');
      expect(wizardSource).toContain('data-testid="wizard-jump-org-btn"');
      expect(wizardSource).toContain('data-testid="wizard-activate-all-leaves-btn"');
      expect(wizardSource).toContain('data-testid="wizard-review-checklist"');
      expect(wizardSource).toContain('data-testid="wizard-go-to-dashboard-btn"');

      // Deduplication and payload helpers wired from quick-setup-presets
      expect(wizardSource).toContain("filterMissingShiftPresets");
      expect(wizardSource).toContain("filterMissingLeavePresets");
      expect(wizardSource).toContain("buildShiftPayloadFromPreset");
      expect(wizardSource).toContain("buildLeaveTypeInputFromPreset");
      expect(wizardSource).toContain("resolveWizardInitialStep");
    });

    it("mounts GuidedSystemSetupWizard in SetupDashboard with trigger button and ?wizard=1 auto-open", () => {
      expect(setupDashboardSource).toContain("<GuidedSystemSetupWizard");
      expect(setupDashboardSource).toContain('data-testid="open-quick-setup-wizard-btn"');
      expect(setupDashboardSource).toContain('params.get("wizard") === "1"');
      expect(setupDashboardSource).toContain('url.searchParams.delete("wizard")');
    });
  });

  describe("3. Inner Setup Panels UX Upgrades", () => {
    it("CompanyProfilePanel wires country presets, live ISO Mod-97 IBAN validation, and unsaved indicator", () => {
      expect(companyProfileSource).toContain('data-testid="company-country-presets"');
      expect(companyProfileSource).toContain('data-testid="company-bank-iban-status"');
      expect(companyProfileSource).toContain("isValidIbanMod97");
      expect(companyProfileSource).toContain('data-testid="company-unsaved-indicator"');

      for (const code of ["SA", "EG", "AE", "QA", "KW", "OM", "BH"]) {
        expect(companyProfileSource).toContain(`code: "${code}"`);
      }

      // Runtime verification of ISO Mod-97 IBAN helper wired in CompanyProfilePanel
      expect(isValidIbanMod97("SA0380000000608010167519")).toBe(true);
      expect(isValidIbanMod97("SA0080000000608010167519")).toBe(false);
      expect(isValidIbanMod97("INVALID-IBAN")).toBe(false);
    });

    it("ShiftDefinitionsSetupPanel wires quick presets bar, real addShift, duplicate detection, and eliminates window.confirm", () => {
      expect(shiftSetupSource).toContain('data-testid="shift-quick-presets-bar"');
      expect(shiftSetupSource).toContain("useShiftMutations");
      expect(shiftSetupSource).toContain("addShift");
      expect(shiftSetupSource).toContain("مضافة مسبقاً");
      expect(shiftSetupSource).not.toContain("window.confirm");
      expect(shiftSetupSource).not.toContain("confirm(");
    });

    it("LeavePoliciesSetupPanel wires 4 statutory presets including 84-day maternity, real addLeaveType, and zero legacy tenant text", () => {
      expect(leaveSetupSource).toContain('data-testid="leave-quick-presets-bar"');
      expect(leaveSetupSource).toContain("useLeaveMutations");
      expect(leaveSetupSource).toContain("addLeaveType");

      // 4 statutory presets including 84-day maternity (Saudi Labor Law 2026)
      expect(leaveSetupSource).toContain('key: "annual_21"');
      expect(leaveSetupSource).toContain('key: "annual_30"');
      expect(leaveSetupSource).toContain('key: "sick_30"');
      expect(leaveSetupSource).toContain('key: "maternity_84"');
      expect(leaveSetupSource).toContain("maxDaysPerYear: 84");
      expect(leaveSetupSource).toContain("مضافة مسبقاً");

      // Legacy hardcoded tenant name completely removed
      expect(leaveSetupSource).not.toContain("الأندلس");
    });

    it("SetupProgressBanner eliminates legacy tenant text, deep-links via evaluateSetupSectionStatuses, and exposes quick wizard CTA", () => {
      expect(setupBannerSource).not.toContain("الأندلس");
      expect(setupBannerSource).toContain("evaluateSetupSectionStatuses");
      expect(setupBannerSource).toContain("/setup?tab=${nextRecommendedTab}");
      expect(setupBannerSource).toContain('data-testid="banner-continue-setup-btn"');
      expect(setupBannerSource).toContain('data-testid="banner-quick-wizard-btn"');
      expect(setupBannerSource).toContain('navigate({ href: "/setup?wizard=1" })');
      expect(setupBannerSource).toContain('canManageModule(currentRole, "setup")');
    });
  });
});
