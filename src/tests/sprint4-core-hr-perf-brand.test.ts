import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { IconSymbol } from "../components/ui/IconSymbol";
import {
  calculateWeightedNitaqatRate,
  getSaudiNitaqatWageWeight,
} from "../lib/domains/country-packs";
import { SAUDI_NITAQAT_2026_THRESHOLDS } from "../lib/domains/country-packs/saudi-arabia";
import { isSaudiNationality } from "../lib/domains/employees/completion";

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

function collectFilesRecursively(dirPath: string, extension = ".tsx"): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dirPath)) {
    const fullPath = join(dirPath, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      results.push(...collectFilesRecursively(fullPath, extension));
    } else if (fullPath.endsWith(extension)) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

const employeesViewSource = readSource("src/components/employees/EmployeesView.tsx");
const dashboardViewSource = readSource("src/components/dashboard/DashboardView.tsx");
const iconSymbolSource = readSource("src/components/ui/IconSymbol.tsx");
const appMotionSource = readSource("src/lib/theme/AppMotion.tsx");

describe("Sprint 4 Verification: Core HR Compliance, Performance & Brand Integrity", () => {
  // ===========================================================================
  // 1. EmployeesView.tsx — Qiwa Art. 37 Non-Saudi Fixed-Term Enforcement
  // ===========================================================================
  describe("1. EmployeesView.tsx — Qiwa Article 37 Non-Saudi Fixed-Term Enforcement", () => {
    it("identifies Saudi vs non-Saudi nationalities accurately via isSaudiNationality", () => {
      expect(isSaudiNationality("سعودي")).toBe(true);
      expect(isSaudiNationality("سعودية")).toBe(true);
      expect(isSaudiNationality("Saudi")).toBe(true);
      expect(isSaudiNationality("SA")).toBe(true);
      expect(isSaudiNationality("KSA")).toBe(true);

      expect(isSaudiNationality("مصري")).toBe(false);
      expect(isSaudiNationality("فلبيني")).toBe(false);
      expect(isSaudiNationality("Egyptian")).toBe(false);
      expect(isSaudiNationality("Indian")).toBe(false);
      expect(isSaudiNationality("")).toBe(false);
      expect(isSaudiNationality(undefined)).toBe(false);
    });

    it("auto-coerces non-Saudi indefinite contracts to fixed_term with auto-renew and 1-year end date", () => {
      expect(employeesViewSource).toContain("const isNonSaudiNewEmp = Boolean(");
      expect(employeesViewSource).toContain("!isSaudiNationality(newEmp.nationality.trim())");
      expect(employeesViewSource).toContain("const computeFixedTermOneYearEndDate =");
      expect(employeesViewSource).toContain("parsed.setFullYear(parsed.getFullYear() + 1)");
      expect(employeesViewSource).toMatch(
        /useEffect\(\(\)\s*=>\s*\{\s*if\s*\(isNonSaudiNewEmp\s*&&\s*newEmp\.contractDurationType\s*===\s*"indefinite"\)\s*\{[\s\S]*?contractDurationType:\s*"fixed_term"[\s\S]*?contractAutoRenew:\s*true[\s\S]*?contractEndDate:\s*prev\.contractEndDate\s*\|\|\s*defaultEndDate/,
      );
    });

    it("disables the indefinite contract option and displays the Article 37 Qiwa compliance badge for non-Saudis", () => {
      expect(employeesViewSource).toContain(
        '<option value="indefinite" disabled={isNonSaudiNewEmp}>',
      );
      expect(employeesViewSource).toContain(
        "عقد غير محدد المدة (محظور لغير السعوديين — المادة 37)",
      );
      expect(employeesViewSource).toContain(
        "المادة 37 (نظام العمل / قوى): عقد غير السعودي محدد المدة نظاماً (سنة متجددة تلقائياً)",
      );
      // Select onChange also guards against forced indefinite selection
      expect(employeesViewSource).toContain(
        'if (isNonSaudiNewEmp && rawDur === "indefinite")',
      );
      expect(employeesViewSource).toContain(
        'isNonSaudiNewEmp && rawDur === "indefinite" ? "fixed_term" : rawDur',
      );
    });

    it("blocks employee creation on submit if a non-Saudi contract is indefinite and redirects to step 4", () => {
      expect(employeesViewSource).toMatch(
        /if\s*\(isNonSaudiNewEmp\s*&&\s*newEmp\.contractDurationType\s*===\s*"indefinite"\)\s*\{\s*toast\.error\(\s*"وفق المادة 37 من نظام العمل السعودي ومنصة قوى، يجب أن يكون عقد الموظف غير السعودي محدد المدة\.",?\s*\);\s*setWizardStep\(4\);\s*return;\s*\}/,
      );
      // Saudi employees remain permitted to have indefinite contracts
      expect(employeesViewSource).toContain(
        'newEmp.contractDurationType === "indefinite" && !isNonSaudiNewEmp',
      );
    });
  });

  // ===========================================================================
  // 2. DashboardView.tsx & calculateWeightedNitaqatRate — 2026 Weighted Nitaqat
  // ===========================================================================
  describe("2. DashboardView.tsx & calculateWeightedNitaqatRate — 2026 Weighted Nitaqat", () => {
    it("enforces official 2026 MHRSD Nitaqat wage thresholds via getSaudiNitaqatWageWeight", () => {
      expect(SAUDI_NITAQAT_2026_THRESHOLDS.FULL_WEIGHT_MIN_WAGE).toBe(4000);
      expect(SAUDI_NITAQAT_2026_THRESHOLDS.HALF_WEIGHT_MIN_WAGE).toBe(3000);

      // 4,000+ SAR => 1.0
      expect(getSaudiNitaqatWageWeight(4000, true)).toBe(1);
      expect(getSaudiNitaqatWageWeight(7500, true)).toBe(1);

      // 3,000..3,999.99 SAR => 0.5
      expect(getSaudiNitaqatWageWeight(3500, true)).toBe(0.5);
      expect(getSaudiNitaqatWageWeight(3000, true)).toBe(0.5);
      expect(getSaudiNitaqatWageWeight(3999.99, true)).toBe(0.5);

      // < 3,000 SAR => 0.0
      expect(getSaudiNitaqatWageWeight(2500, true)).toBe(0);
      expect(getSaudiNitaqatWageWeight(2999.99, true)).toBe(0);
      expect(getSaudiNitaqatWageWeight(0, true)).toBe(0);
      expect(getSaudiNitaqatWageWeight(-500, true)).toBe(0);

      // Expat => always 0 weight regardless of salary
      expect(getSaudiNitaqatWageWeight(4000, false)).toBe(0);
      expect(getSaudiNitaqatWageWeight(18000, false)).toBe(0);
    });

    it("calculates exact weights for 4,000 SAR = 1.0, 3,500 SAR = 0.5, 2,500 SAR = 0.0, and expat = 0/1", () => {
      // Saudi 4,000 SAR => 1.0 / 1 (100%)
      const fullRes = calculateWeightedNitaqatRate([{ nationality: "سعودي", monthlyWage: 4000 }]);
      expect(fullRes).toMatchObject({
        weightedSaudiCount: 1,
        totalEmployees: 1,
        weightedRate: 100,
        fullWeightSaudiCount: 1,
        halfWeightSaudiCount: 0,
        zeroWeightSaudiCount: 0,
        nonSaudiCount: 0,
        ruleVersion: "SA-NITAQAT-2026.1",
      });

      // Saudi 3,500 SAR => 0.5 / 1 (50%)
      const halfRes = calculateWeightedNitaqatRate([{ nationality: "Saudi", monthlyWage: 3500 }]);
      expect(halfRes).toMatchObject({
        weightedSaudiCount: 0.5,
        totalEmployees: 1,
        weightedRate: 50,
        fullWeightSaudiCount: 0,
        halfWeightSaudiCount: 1,
        zeroWeightSaudiCount: 0,
        nonSaudiCount: 0,
      });

      // Saudi 2,500 SAR => 0.0 / 1 (0%)
      const zeroRes = calculateWeightedNitaqatRate([{ nationality: "سعودية", monthlyWage: 2500 }]);
      expect(zeroRes).toMatchObject({
        weightedSaudiCount: 0,
        totalEmployees: 1,
        weightedRate: 0,
        fullWeightSaudiCount: 0,
        halfWeightSaudiCount: 0,
        zeroWeightSaudiCount: 1,
        nonSaudiCount: 0,
      });

      // Expat => 0 numerator / 1 denominator (0%)
      const expatRes = calculateWeightedNitaqatRate([{ nationality: "مصري", monthlyWage: 9000 }]);
      expect(expatRes).toMatchObject({
        weightedSaudiCount: 0,
        totalEmployees: 1,
        weightedRate: 0,
        fullWeightSaudiCount: 0,
        halfWeightSaudiCount: 0,
        zeroWeightSaudiCount: 0,
        nonSaudiCount: 1,
      });

      // Combined 4-employee cohort: (1.0 + 0.5 + 0.0 + 0.0) / 4 = 1.5 / 4 = 37.5%
      const combined = calculateWeightedNitaqatRate([
        { nationality: "سعودي", monthlyWage: 4000 },
        { nationality: "سعودي", monthlyWage: 3500 },
        { nationality: "سعودية", monthlyWage: 2500 },
        { nationality: "فلبيني", monthlyWage: 6000 },
      ]);
      expect(combined).toEqual({
        weightedRate: 37.5,
        weightedSaudiCount: 1.5,
        totalEmployees: 4,
        fullWeightSaudiCount: 1,
        halfWeightSaudiCount: 1,
        zeroWeightSaudiCount: 1,
        nonSaudiCount: 1,
        ruleVersion: "SA-NITAQAT-2026.1",
      });
    });

    it("resolves GOSI wage from basicSalary + housingAllowance and handles empty employee arrays safely", () => {
      const empty = calculateWeightedNitaqatRate([]);
      expect(empty.weightedRate).toBe(0);
      expect(empty.weightedSaudiCount).toBe(0);
      expect(empty.totalEmployees).toBe(0);

      // DashboardView passes basicSalary + housingAllowance
      const fromComponents = calculateWeightedNitaqatRate([
        { nationality: "سعودي", basicSalary: 3200, housingAllowance: 800 }, // 4,000 => 1.0
        { nationality: "سعودي", basicSalary: 2800, housingAllowance: 700 }, // 3,500 => 0.5
        { nationality: "سعودي", basicSalary: 2000, housingAllowance: 500 }, // 2,500 => 0.0
        { nationality: "أردني", basicSalary: 10000, housingAllowance: 2500 }, // expat => 0/1
      ]);
      expect(fromComponents.weightedSaudiCount).toBe(1.5);
      expect(fromComponents.totalEmployees).toBe(4);
      expect(fromComponents.weightedRate).toBe(37.5);
      expect(fromComponents.fullWeightSaudiCount).toBe(1);
      expect(fromComponents.halfWeightSaudiCount).toBe(1);
      expect(fromComponents.zeroWeightSaudiCount).toBe(1);
      expect(fromComponents.nonSaudiCount).toBe(1);
    });

    it("integrates calculateWeightedNitaqatRate in DashboardView for active employed headcount and displays 2026 weighted metrics", () => {
      expect(dashboardViewSource).toContain(
        'import { calculateWeightedNitaqatRate } from "../../lib/domains/country-packs"',
      );
      expect(dashboardViewSource).toMatch(
        /const weightedNitaqat = useMemo\(\(\) => \{\s*const employedActive = employees\.filter\(\(e\) =>\s*\["active", "probation", "on_leave"\]\.includes\(e\.status\),\s*\);\s*return calculateWeightedNitaqatRate\(/,
      );
      // KPI card display
      expect(dashboardViewSource).toContain(
        "نطاقات الموزون 2026: {weightedNitaqat.weightedRate.toFixed(1)}%",
      );
      // Saudization Radar card detailed tier breakdown
      expect(dashboardViewSource).toContain("التوطين الموزون (نطاقات 2026):");
      expect(dashboardViewSource).toContain("{weightedNitaqat.fullWeightSaudiCount}");
      expect(dashboardViewSource).toContain("{weightedNitaqat.halfWeightSaudiCount}");
      expect(dashboardViewSource).toContain("{weightedNitaqat.zeroWeightSaudiCount}");
    });
  });

  // ===========================================================================
  // 3. IconSymbol.tsx — Tree-Shakeable Imports, Zero Phosphor, Clean Fallback
  // ===========================================================================
  describe("3. IconSymbol.tsx — No Wildcard Imports, No @phosphor-icons/react, Clean Fallback", () => {
    it("uses explicit named lucide-react imports with zero wildcard imports and zero @phosphor-icons/react", () => {
      expect(iconSymbolSource).not.toMatch(/import\s+\*\s+as\s+/);
      expect(iconSymbolSource).not.toContain("@phosphor-icons/react");
      expect(iconSymbolSource).toMatch(/from\s+"lucide-react"/);
      expect(iconSymbolSource).toContain("const FALLBACK_ICON: LucideIcon = LayoutGrid;");
      expect(iconSymbolSource).toContain("resolveIconComponent(name) ?? FALLBACK_ICON");
    });

    it("renders Material, Lucide, legacy phosphor, badge, and unknown fallback icons cleanly to SVG", () => {
      // Known Material icon
      const materialHtml = renderToStaticMarkup(
        React.createElement(IconSymbol, { name: "dashboard", source: "material", size: 20 }),
      );
      expect(materialHtml).toContain("<svg");
      expect(materialHtml).not.toContain(">dashboard<");

      // Known Lucide icon
      const lucideHtml = renderToStaticMarkup(
        React.createElement(IconSymbol, { name: "ShieldCheck", source: "lucide", size: 18 }),
      );
      expect(lucideHtml).toContain("<svg");

      // Legacy "phosphor" source resolves safely without @phosphor-icons/react
      const phosphorHtml = renderToStaticMarkup(
        React.createElement(IconSymbol, { name: "users", source: "phosphor", size: 18 }),
      );
      expect(phosphorHtml).toContain("<svg");

      // Unknown icon name falls back cleanly to FALLBACK_ICON (LayoutGrid SVG) with zero raw text leak
      const fallbackHtml = renderToStaticMarkup(
        React.createElement(IconSymbol, { name: "unknown_nonexistent_icon_999", size: 20 }),
      );
      expect(fallbackHtml).toContain("<svg");
      expect(fallbackHtml).not.toContain("unknown_nonexistent_icon_999");

      // Flaticon badge wrapper with fallback icon
      const badgeHtml = renderToStaticMarkup(
        React.createElement(IconSymbol, {
          name: "unknown_badge_xyz",
          source: "flaticon",
          size: 16,
        }),
      );
      expect(badgeHtml).toContain("flaticon-badge-blue");
      expect(badgeHtml).toContain("<svg");
    });
  });

  // ===========================================================================
  // 4. AppMotion.tsx — <main> Scoped MutationObserver & Debounce
  // ===========================================================================
  describe("4. AppMotion.tsx — <main> Scoped Observer, Shallow Dialog Watcher & Debounce", () => {
    it("scopes subtree MutationObserver to <main> with safe document.body fallback", () => {
      expect(appMotionSource).toContain('const mainTarget = document.querySelector("main");');
      expect(appMotionSource).toContain("const observerTarget = mainTarget ?? document.body;");
      expect(appMotionSource).toMatch(
        /mainObserver\.observe\(observerTarget,\s*\{\s*childList:\s*true,\s*subtree:\s*true,\s*attributes:\s*true,\s*attributeFilter:\s*\["data-state",\s*"hidden"\],?\s*\}\);/,
      );
      // Never blindly observes document.body with subtree: true when <main> exists
      expect(appMotionSource).not.toMatch(
        /observe\(document\.body,\s*\{[^}]*subtree:\s*true/,
      );
    });

    it("adds a shallow (subtree: false) dialog portal watcher on document.body only when <main> is scoped", () => {
      expect(appMotionSource).toContain("if (mainTarget && mainTarget !== document.body)");
      expect(appMotionSource).toContain("hasAddedDialogNode(mutations)");
      expect(appMotionSource).toMatch(
        /dialogPortalObserver\.observe\(document\.body,\s*\{\s*childList:\s*true,\s*subtree:\s*false,?\s*\}\);/,
      );
    });

    it("debounces mutation handling and cleans up observers, timers, animation frames, and reduced-motion media", () => {
      expect(appMotionSource).toMatch(/const MUTATION_DEBOUNCE_MS = \d+;/);
      expect(appMotionSource).toContain("const scheduleDebounced = () => {");
      expect(appMotionSource).toContain("window.clearTimeout(debounceTimer);");
      expect(appMotionSource).toContain("debounceTimer = window.setTimeout(");
      expect(appMotionSource).toContain("}, MUTATION_DEBOUNCE_MS);");
      expect(appMotionSource).toContain('"(prefers-reduced-motion: no-preference)"');
      expect(appMotionSource).toContain('void import("gsap")');
      expect(appMotionSource).toContain("mainObserver.disconnect();");
      expect(appMotionSource).toContain("dialogPortalObserver?.disconnect();");
      expect(appMotionSource).toContain("cancelAnimationFrame(frame);");
      expect(appMotionSource).toContain("cleanup = () => media.revert();");
    });
  });

  // ===========================================================================
  // 5. src/routes/_authenticated/ — Dual Brand Consistency (Focus HRMS — MadarX ERP)
  // ===========================================================================
  describe('5. src/routes/_authenticated/ — Official "Focus HRMS — MadarX ERP" Titles', () => {
    const authRoutesDir = resolve(process.cwd(), "src/routes/_authenticated");
    const routeFiles = collectFilesRecursively(authRoutesDir, ".tsx");

    it("scans all authenticated route files (at least 30 routes discovered)", () => {
      expect(routeFiles.length).toBeGreaterThanOrEqual(30);
    });

    it('brands every authenticated route document title with "Focus HRMS" as the HR product', () => {
      const missingProductTitles: string[] = [];

      for (const filePath of routeFiles) {
        const content = readFileSync(filePath, "utf8");
        const titleMatches = [...content.matchAll(/title:\s*["'`]([^"'`]+)["'`]/g)];
        if (
          titleMatches.length === 0 ||
          titleMatches.some((match) => !match[1]?.includes("Focus HRMS"))
        ) {
          missingProductTitles.push(relative(process.cwd(), filePath));
        }
      }

      expect(missingProductTitles).toEqual([]);
    });

    it('brands every authenticated route document title with "MadarX ERP" as the parent ERP suite', () => {
      const missingBrandTitles: string[] = [];

      for (const filePath of routeFiles) {
        const content = readFileSync(filePath, "utf8");
        const titleMatches = [...content.matchAll(/title:\s*["'`]([^"'`]+)["'`]/g)];
        if (
          titleMatches.length === 0 ||
          titleMatches.some((match) => !match[1]?.includes("MadarX ERP"))
        ) {
          missingBrandTitles.push(relative(process.cwd(), filePath));
        }
      }

      expect(missingBrandTitles).toEqual([]);
    });
  });
});
