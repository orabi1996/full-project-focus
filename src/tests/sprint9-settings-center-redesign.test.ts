import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SETTINGS_CATEGORIES,
  SETTINGS_SECTIONS,
  VALID_SETUP_TABS,
  evaluateSetupSectionStatuses,
  filterSettingsCatalog,
  getAdjacentSettingsSection,
  isValidSetupTab,
} from "../lib/domains/setup/settings-catalog";

const setupDashboardSource = readFileSync(
  resolve(process.cwd(), "src/components/setup/SetupDashboard.tsx"),
  "utf8",
);

describe("Sprint 9 — Focus HRMS Enterprise Settings Center Redesign", () => {
  describe("1. Settings Catalog Structure & Integrity", () => {
    it("organizes all 19 setup tabs into 5 unique domain categories with zero duplicate IDs", () => {
      expect(SETTINGS_CATEGORIES).toHaveLength(5);
      expect(SETTINGS_SECTIONS).toHaveLength(19);
      expect(VALID_SETUP_TABS).toHaveLength(19);

      const uniqueIds = new Set(SETTINGS_SECTIONS.map((s) => s.id));
      expect(uniqueIds.size).toBe(19);

      const categoryIds = new Set(SETTINGS_CATEGORIES.map((c) => c.id));
      for (const sec of SETTINGS_SECTIONS) {
        expect(categoryIds.has(sec.categoryId)).toBe(true);
        expect(sec.titleAr.trim().length).toBeGreaterThan(2);
        expect(sec.keywords.length).toBeGreaterThanOrEqual(3);
      }
    });

    it("validates allowed tab IDs strictly via isValidSetupTab", () => {
      expect(isValidSetupTab("overview")).toBe(true);
      expect(isValidSetupTab("payroll_statutory")).toBe(true);
      expect(isValidSetupTab("subscription_plan")).toBe(true);
      expect(isValidSetupTab("nonexistent_tab")).toBe(false);
      expect(isValidSetupTab("")).toBe(false);
      expect(isValidSetupTab(null)).toBe(false);
    });
  });

  describe("2. Live Search & Category Filtering (filterSettingsCatalog)", () => {
    it("returns all 5 groups when query is empty and categoryFilter is 'all'", () => {
      const groups = filterSettingsCatalog("", "all");
      expect(groups).toHaveLength(5);
      const totalSections = groups.reduce((acc, g) => acc + g.sections.length, 0);
      expect(totalSections).toBe(19);
    });

    it("filters accurately by Arabic and English keywords (WPS, ZATCA, إجازات, ذكاء)", () => {
      const wpsGroups = filterSettingsCatalog("WPS");
      expect(wpsGroups.some((g) => g.sections.some((s) => s.id === "payroll_statutory"))).toBe(true);

      const zatcaGroups = filterSettingsCatalog("ZATCA");
      expect(zatcaGroups).toHaveLength(1);
      expect(zatcaGroups[0].sections[0].id).toBe("subscription_plan");

      const leaveGroups = filterSettingsCatalog("إجازات");
      expect(leaveGroups.some((g) => g.sections.some((s) => s.id === "leaves"))).toBe(true);

      const aiGroups = filterSettingsCatalog("ذكاء");
      expect(aiGroups.some((g) => g.sections.some((s) => s.id === "ai_governance"))).toBe(true);
    });

    it("filters strictly by categoryId and returns empty array for unmatched queries", () => {
      const payrollOnly = filterSettingsCatalog("", "payroll_finance");
      expect(payrollOnly).toHaveLength(1);
      expect(payrollOnly[0].sections.map((s) => s.id)).toEqual([
        "payroll_statutory",
        "compensation_setup",
        "expenses_setup",
      ]);

      expect(filterSettingsCatalog("zzzz_unmatched_setting_999")).toEqual([]);
    });
  });

  describe("3. Guided Step-by-Step Navigation (getAdjacentSettingsSection)", () => {
    it("steps smoothly across all 18 configurable sections with accurate prev/next boundaries", () => {
      const overviewNav = getAdjacentSettingsSection("overview");
      expect(overviewNav.prev).toBeNull();
      expect(overviewNav.next?.id).toBe("company");
      expect(overviewNav.stepNumber).toBeNull();
      expect(overviewNav.totalSteps).toBe(18);

      const firstNav = getAdjacentSettingsSection("company");
      expect(firstNav.prev).toBeNull();
      expect(firstNav.next?.id).toBe("org");
      expect(firstNav.stepNumber).toBe(1);

      const lastNav = getAdjacentSettingsSection("subscription_plan");
      expect(lastNav.prev?.id).toBe("ai_governance");
      expect(lastNav.next).toBeNull();
      expect(lastNav.stepNumber).toBe(18);
    });
  });

  describe("4. Live Readiness & Next Recommended Step (evaluateSetupSectionStatuses)", () => {
    it("recommends the first incomplete core setup step in priority order (company → org → shifts → leaves)", () => {
      const emptyState = evaluateSetupSectionStatuses({
        company: null,
        orgUnits: [],
        workLocations: [],
        costCenters: [],
        jobPositions: [],
        shifts: [],
        leaveTypes: [],
      });
      expect(emptyState.coreCompletedCount).toBe(0);
      expect(emptyState.nextRecommendedTab).toBe("company");
      expect(emptyState.statusMap.company.status).toBe("needs_setup");

      const partialState = evaluateSetupSectionStatuses({
        company: {
          id: "c1",
          legalNameAr: "شركة المدار",
          legalNameEn: "AlMadar Co",
          taxNumber: "300000000000003",
          crNumber: "1010123456",
          country: "SA",
          currency: "SAR",
          timezone: "Asia/Riyadh",
          headquartersAddress: "الرياض",
          fiscalYearStartMonth: 1,
        },
        orgUnits: [{ id: "u1", companyId: "c1", nameAr: "التقنية", nameEn: "Tech", code: "IT", type: "department", status: "active", employeeCount: 5 }],
        workLocations: [{ id: "l1", companyId: "c1", nameAr: "المقر", nameEn: "HQ", code: "HQ", address: "الرياض", radiusMeters: 150, status: "active" }],
        costCenters: [],
        jobPositions: [],
        shifts: [],
        leaveTypes: [],
      });
      expect(partialState.coreCompletedCount).toBe(2);
      expect(partialState.statusMap.company.status).toBe("configured");
      expect(partialState.statusMap.org.status).toBe("configured");
      expect(partialState.nextRecommendedTab).toBe("shifts");
    });
  });

  describe("5. SetupDashboard.tsx 2-Column Redesign & Zero Hardcoded Tenant Contract", () => {
    it("wires Focus HRMS Settings Center header, searchable vertical rail, 5 category groups, and Prev/Next bar", () => {
      expect(setupDashboardSource).toContain('data-testid="focus-hrms-settings-center"');
      expect(setupDashboardSource).toContain('data-testid="settings-center-header"');
      expect(setupDashboardSource).toContain('data-testid="settings-navigation-rail"');
      expect(setupDashboardSource).toContain('data-testid="settings-search-input"');
      expect(setupDashboardSource).toContain('data-testid="settings-content-canvas"');
      expect(setupDashboardSource).toContain('data-testid="settings-active-section-header"');
      expect(setupDashboardSource).toContain('data-testid="settings-category-filter-pills"');
      expect(setupDashboardSource).toContain("مركز إعدادات نظام Focus HRMS");
      expect(setupDashboardSource).not.toContain("شركة «الأندلس»");
      expect(setupDashboardSource).not.toContain("لشركة الأندلس");
    });

    it("mounts all 18 existing setup panels cleanly inside TabsContent", () => {
      for (const tabId of VALID_SETUP_TABS) {
        expect(setupDashboardSource).toContain(`<TabsContent value="${tabId}"`);
      }
    });
  });
});
