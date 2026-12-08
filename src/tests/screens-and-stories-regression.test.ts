// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SCREENS, USER STORIES, AI COPILOT & COUNTRY PACKS REGRESSION / CONTRACT SUITE
// src/tests/screens-and-stories-regression.test.ts
// ============================================================================

import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

import {
  roundHalfUp,
  sanitizeNonNegativeNumber,
  parseValidDate,
} from "../lib/domains/country-packs/numeric-guards";
import {
  calculateEOSByCountry,
  createImmutablePayrollStatutorySnapshot,
  COUNTRY_PACK_CATALOG,
  type CountryCode,
} from "../lib/domains/country-packs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const USER_STORIES_DIR = path.join(REPO_ROOT, "docs", "user-stories");
const AUTHENTICATED_ROUTES_DIR = path.join(REPO_ROOT, "src", "routes", "_authenticated");
const AI_REPOSITORY_PATH = path.join(REPO_ROOT, "src", "lib", "data", "ai-repository.ts");
const AI_COPILOT_VIEW_PATH = path.join(REPO_ROOT, "src", "components", "ai", "AICopilotView.tsx");

const EXPECTED_STORY_FILES = [
  "01-core-hr-auth-stories.md",
  "02-time-leaves-ops-stories.md",
  "03-payroll-finance-stories.md",
  "04-talent-performance-stories.md",
  "05-ai-governance-assets-stories.md",
] as const;

function collectAuthenticatedRoutes(dir: string, baseDir: string = dir): string[] {
  const routes: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      routes.push(...collectAuthenticatedRoutes(fullPath, baseDir));
    } else if (entry.isFile() && entry.name.endsWith(".tsx")) {
      const relativePosix = path.relative(baseDir, fullPath).split(path.sep).join("/");
      const normalized = ("/" + relativePosix)
        .replace(/\.tsx$/, "")
        .replace(/\/index$/, "");
      routes.push(normalized);
    }
  }
  return routes.sort();
}

// ============================================================================
// 1. USER STORIES DOCUMENTATION & 100% ROUTE COVERAGE CONTRACT
// ============================================================================

describe("User Stories Documentation & Route Coverage Contract", () => {
  it("verifies all 5 sector User Story documents (01–05) and README.md exist and are non-empty", () => {
    const readmePath = path.join(USER_STORIES_DIR, "README.md");
    expect(fs.existsSync(readmePath)).toBe(true);
    const readmeContent = fs.readFileSync(readmePath, "utf-8");
    expect(readmeContent.trim().length).toBeGreaterThan(200);

    for (const fileName of EXPECTED_STORY_FILES) {
      const filePath = path.join(USER_STORIES_DIR, fileName);
      expect(fs.existsSync(filePath), `Missing story document: ${fileName}`).toBe(true);
      const content = fs.readFileSync(filePath, "utf-8");
      expect(content.trim().length, `Empty story document: ${fileName}`).toBeGreaterThan(500);
      expect(readmeContent, `README.md must link to ${fileName}`).toContain(fileName);
    }
  });

  it("contains >= 170 unique User Stories (US-) across documents 01–05 with BDD Given/When/Then criteria", () => {
    const uniqueStoryIds = new Set<string>();

    for (const fileName of EXPECTED_STORY_FILES) {
      const content = fs.readFileSync(path.join(USER_STORIES_DIR, fileName), "utf-8");
      const matches = content.match(/US-[A-Z0-9-]+/g) ?? [];
      const docUnique = new Set(matches);

      expect(
        docUnique.size,
        `Document ${fileName} should define substantial unique US- stories`
      ).toBeGreaterThanOrEqual(25);
      expect(content, `${fileName} should include Given acceptance criteria`).toContain("Given");
      expect(content, `${fileName} should include When acceptance criteria`).toContain("When");
      expect(content, `${fileName} should include Then acceptance criteria`).toContain("Then");

      for (const id of docUnique) {
        uniqueStoryIds.add(id);
      }
    }

    expect(uniqueStoryIds.size).toBeGreaterThanOrEqual(170);
  });

  it("covers every route in src/routes/_authenticated/ plus /login across docs/user-stories/ (01–05 & README.md)", () => {
    const discoveredAuthRoutes = collectAuthenticatedRoutes(AUTHENTICATED_ROUTES_DIR);
    expect(discoveredAuthRoutes.length).toBeGreaterThanOrEqual(30);

    const allRequiredRoutes = ["/login", ...discoveredAuthRoutes];
    const combinedStories = EXPECTED_STORY_FILES.map((fileName) =>
      fs.readFileSync(path.join(USER_STORIES_DIR, fileName), "utf-8")
    ).join("\n");
    const readmeContent = fs.readFileSync(path.join(USER_STORIES_DIR, "README.md"), "utf-8");

    const missingInStories = allRequiredRoutes.filter((route) => !combinedStories.includes(route));
    const missingInReadme = allRequiredRoutes.filter((route) => !readmeContent.includes(route));

    expect(
      missingInStories,
      `Routes missing from docs/user-stories/01–05: ${missingInStories.join(", ")}`
    ).toEqual([]);
    expect(
      missingInReadme,
      `Routes missing from docs/user-stories/README.md: ${missingInReadme.join(", ")}`
    ).toEqual([]);
  });
});

// ============================================================================
// 2. AI REPOSITORY & AI COPILOT OPERATIONAL VIEW CONTRACT
// ============================================================================

describe("AI Repository & AICopilotView Regression Contracts", () => {
  it("contains zero broken singular /workflow) or \"/workflow\" route links in src/lib/data/ai-repository.ts", () => {
    expect(fs.existsSync(AI_REPOSITORY_PATH)).toBe(true);
    const source = fs.readFileSync(AI_REPOSITORY_PATH, "utf-8");

    // Explicit forbidden singular patterns
    expect(source).not.toContain("/workflow)");
    expect(source).not.toContain('"/workflow"');
    expect(source).not.toContain("'/workflow'");

    // Guard against any other singular /workflow route occurrence (must be /workflows)
    const singularRouteMatches = source.match(/\/workflow(?![s\w-])/g) ?? [];
    expect(singularRouteMatches).toEqual([]);

    // Ensure canonical plural /workflows route links are actively present
    expect(source).toContain('"/workflows"');
    expect(source).toContain("(/workflows)");
  });

  it("exposes all required operational agent data-testid hooks in AICopilotView.tsx and removes OpenAI key blocker", () => {
    expect(fs.existsSync(AI_COPILOT_VIEW_PATH)).toBe(true);
    const source = fs.readFileSync(AI_COPILOT_VIEW_PATH, "utf-8");

    const requiredTestIds = [
      "ai-copilot-view",
      "ai-quick-prompts",
      "ai-chat-input",
      "ai-chat-send-btn",
      "ai-employee-confirmation-card",
      "ai-confirm-employee-btn",
      "ai-chat-form",
      "ai-chat-messages",
    ] as const;

    for (const testId of requiredTestIds) {
      expect(
        source,
        `AICopilotView.tsx must expose data-testid="${testId}"`
      ).toContain(`data-testid="${testId}"`);
    }

    // Legacy external API key prompt must never reappear in the operational Copilot view
    expect(source).not.toContain("أدخل مفتاح OpenAI");
  });
});

// ============================================================================
// 3. HARDENED COUNTRY PACK NUMERIC GUARDS, EOS & STATUTORY SNAPSHOTS
// ============================================================================

describe("Hardened Country Pack Numeric Guards & Date Validation", () => {
  it("sanitizeNonNegativeNumber clamps NaN, +/-Infinity, negatives, and -0 to +0 while preserving positive finite values", () => {
    expect(sanitizeNonNegativeNumber(1500.75)).toBe(1500.75);
    expect(sanitizeNonNegativeNumber(0.001)).toBe(0.001);

    const zeroCases = [0, -0, -1, -99999.99, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const input of zeroCases) {
      const result = sanitizeNonNegativeNumber(input);
      expect(result).toBe(0);
      expect(Object.is(result, 0)).toBe(true);
    }
  });

  it("roundHalfUp enforces deterministic HALF_UP rounding, IEEE-754 drift tolerance, 3-decimal currencies, and non-finite guards", () => {
    // Classic IEEE-754 binary floating-point edge cases
    expect(roundHalfUp(1.005, 2)).toBe(1.01);
    expect(roundHalfUp(35.855, 2)).toBe(35.86);
    expect(roundHalfUp(2.675, 2)).toBe(2.68);
    expect(roundHalfUp(123.454, 2)).toBe(123.45);
    expect(roundHalfUp(123.455, 2)).toBe(123.46);

    // 3-decimal precision (KWD, OMR, BHD)
    expect(roundHalfUp(1.0005, 3)).toBe(1.001);
    expect(roundHalfUp(12.3455, 3)).toBe(12.346);
    expect(roundHalfUp(99.1234, 3)).toBe(99.123);

    // Negative half-away-from-zero & negative-zero normalization
    expect(roundHalfUp(-1.005, 2)).toBe(-1.01);
    expect(roundHalfUp(-2.5, 0)).toBe(-3);
    expect(Object.is(roundHalfUp(-0.0001, 2), 0)).toBe(true);
    expect(Object.is(roundHalfUp(-0, 2), 0)).toBe(true);

    // Non-finite inputs return +0
    expect(Object.is(roundHalfUp(Number.NaN, 2), 0)).toBe(true);
    expect(Object.is(roundHalfUp(Number.POSITIVE_INFINITY, 2), 0)).toBe(true);
    expect(Object.is(roundHalfUp(Number.NEGATIVE_INFINITY, 3), 0)).toBe(true);

    // Out-of-bounds or non-integer precision falls back safely to 2 decimals
    expect(roundHalfUp(12.345, -1)).toBe(12.35);
    expect(roundHalfUp(12.345, 9)).toBe(12.35);
    expect(roundHalfUp(12.345, 2.5)).toBe(12.35);
  });

  it("parseValidDate rejects calendar rollovers and malformed strings while accepting valid leap days", () => {
    expect(parseValidDate("2026-02-31")).toBeNull();
    expect(parseValidDate("2025-02-29")).toBeNull();
    expect(parseValidDate("2026-04-31")).toBeNull();
    expect(parseValidDate("")).toBeNull();
    expect(parseValidDate(null)).toBeNull();
    expect(parseValidDate(undefined)).toBeNull();
    expect(parseValidDate("not-a-date")).toBeNull();

    const leapDay = parseValidDate("2024-02-29");
    expect(leapDay).not.toBeNull();
    expect(leapDay?.toISOString().slice(0, 10)).toBe("2024-02-29");
  });
});

describe("Hardened Country Pack EOS Calculations (AE, KW & Edge Cases)", () => {
  it("computes UAE (AE) Decree-Law 33/2021 Article 51 EOS across <=5 yrs, >5 yrs, and 2-year (24-month) statutory cap", () => {
    // 4 years @ 10,000 AED => 4 * 10000 * (21/30) = 28,000 AED
    const underFive = calculateEOSByCountry("AE", "2022-01-01", "2026-01-01", 10000);
    expect(underFive.currencyCode).toBe("AED");
    expect(underFive.decimalPrecision).toBe(2);
    expect(underFive.serviceYearsDecimal).toBe(4);
    expect(underFive.finalEOSAmount).toBe(28000);

    // 8 years @ 10,000 AED => 5 * 7,000 + 3 * 10,000 = 65,000 AED
    const overFive = calculateEOSByCountry("AE", "2018-01-01", "2026-01-01", 10000);
    expect(overFive.serviceYearsDecimal).toBe(8);
    expect(overFive.finalEOSAmount).toBe(65000);

    // 30 years @ 10,000 AED => uncapped = 35,000 + 250,000 = 285,000 -> capped at 24 * 10,000 = 240,000 AED
    const capped = calculateEOSByCountry("AE", "1996-01-01", "2026-01-01", 10000);
    expect(capped.finalEOSAmount).toBe(240000);
    expect(capped.baseEOS).toBe(240000);
  });

  it("computes Kuwait (KW) Law 6/2010 EOS across termination tiers, 1.5-year cap, and resignation multipliers with 3-decimal KWD precision", () => {
    // 4 years termination @ 1,000 KWD => 4 * 500 = 2,000 KWD
    const termUnderFive = calculateEOSByCountry("KW", "2022-01-01", "2026-01-01", 1000, "termination_by_employer");
    expect(termUnderFive.currencyCode).toBe("KWD");
    expect(termUnderFive.decimalPrecision).toBe(3);
    expect(termUnderFive.finalEOSAmount).toBe(2000);

    // 8 years termination @ 1,000 KWD => 5 * 500 + 3 * 1000 = 5,500 KWD
    const termOverFive = calculateEOSByCountry("KW", "2018-01-01", "2026-01-01", 1000, "termination_by_employer");
    expect(termOverFive.finalEOSAmount).toBe(5500);

    // 25 years termination @ 1,000 KWD => uncapped = 22,500 -> capped at 18 * 1,000 = 18,000 KWD
    const capped = calculateEOSByCountry("KW", "2001-01-01", "2026-01-01", 1000, "termination_by_employer");
    expect(capped.finalEOSAmount).toBe(18000);

    // Resignation brackets: <3 yrs = 0%, 3–<5 yrs = 50%, 5–<10 yrs = 66.67%, >=10 yrs = 100%
    const resignUnder3 = calculateEOSByCountry("KW", "2024-01-01", "2026-01-01", 1000, "resignation");
    expect(resignUnder3.resignationMultiplier).toBe(0);
    expect(resignUnder3.finalEOSAmount).toBe(0);

    const resign3To5 = calculateEOSByCountry("KW", "2022-01-01", "2026-01-01", 1000, "resignation");
    expect(resign3To5.resignationMultiplier).toBe(0.5);
    expect(resign3To5.finalEOSAmount).toBe(1000);

    const resign5To10 = calculateEOSByCountry("KW", "2019-01-01", "2026-01-01", 1000, "resignation");
    expect(resign5To10.resignationMultiplier).toBe(0.6667);
    expect(resign5To10.baseEOS).toBe(4500);
    expect(resign5To10.finalEOSAmount).toBe(3000.15);

    const resign10Plus = calculateEOSByCountry("KW", "2016-01-01", "2026-01-01", 1000, "resignation");
    expect(resign10Plus.resignationMultiplier).toBe(1);
    expect(resign10Plus.finalEOSAmount).toBe(7500);
  });

  it("defends calculateEOSByCountry against 0/NaN/negative/Infinity wages, invalid or reversed dates, and extreme unpaid days", () => {
    const invalidWages = [0, -0, -5000, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const country of ["AE", "KW", "SA", "EG"] as CountryCode[]) {
      for (const wage of invalidWages) {
        const res = calculateEOSByCountry(country, "2020-01-01", "2026-01-01", wage);
        expect(res.wageBasis).toBe(0);
        expect(res.baseEOS).toBe(0);
        expect(res.finalEOSAmount).toBe(0);
        expect(Number.isFinite(res.finalEOSAmount)).toBe(true);
      }
    }

    // Invalid calendar rollover date
    const badDate = calculateEOSByCountry("AE", "2020-02-31", "2026-01-01", 10000);
    expect(badDate.serviceYearsDecimal).toBe(0);
    expect(badDate.netServiceDays).toBe(0);
    expect(badDate.finalEOSAmount).toBe(0);

    // Reversed start/end dates
    const reversed = calculateEOSByCountry("KW", "2026-01-01", "2020-01-01", 1000);
    expect(reversed.serviceYearsDecimal).toBe(0);
    expect(reversed.netServiceDays).toBe(0);
    expect(reversed.finalEOSAmount).toBe(0);

    // Unpaid days exceeding total service days clamps cleanly to 0
    const excessiveUnpaid = calculateEOSByCountry("AE", "2025-01-01", "2026-01-01", 10000, "termination_by_employer", 9999);
    expect(excessiveUnpaid.netServiceDays).toBe(0);
    expect(excessiveUnpaid.serviceYearsDecimal).toBe(0);
    expect(excessiveUnpaid.finalEOSAmount).toBe(0);

    // Negative or NaN unpaid days are sanitized to 0 (do not inflate EOS)
    const cleanBaseline = calculateEOSByCountry("KW", "2022-01-01", "2026-01-01", 1000, "termination_by_employer", 0);
    const negUnpaid = calculateEOSByCountry("KW", "2022-01-01", "2026-01-01", 1000, "termination_by_employer", -365);
    const nanUnpaid = calculateEOSByCountry("KW", "2022-01-01", "2026-01-01", 1000, "termination_by_employer", Number.NaN);
    expect(negUnpaid.finalEOSAmount).toBe(cleanBaseline.finalEOSAmount);
    expect(nanUnpaid.finalEOSAmount).toBe(cleanBaseline.finalEOSAmount);
  });
});

describe("Hardened createImmutablePayrollStatutorySnapshot (AE, KW & 0/NaN/Invalid Wages)", () => {
  it("generates frozen UAE (AE) statutory snapshots with GPSSA rates, floor (1,000), cap (70,000), and expat exemption", () => {
    const nationalMid = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-ae-mid",
      payrollRunId: "run-2026-06-ae",
      employeeId: "emp-ae-1",
      countryCode: "AE",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 20000,
      isNational: true,
    });
    expect(Object.isFrozen(nationalMid)).toBe(true);
    expect(nationalMid.isLocked).toBe(true);
    expect(nationalMid.currencyCode).toBe("AED");
    expect(nationalMid.decimalPrecision).toBe(2);
    expect(nationalMid.countryPackVersion).toBe("AE-2024-V1");
    expect(nationalMid.socialInsuranceEmployee).toBe(2200);
    expect(nationalMid.socialInsuranceEmployer).toBe(3000);
    expect(nationalMid.incomeTaxMonthly).toBe(0);
    expect(nationalMid.netPay).toBe(17800);
    expect(nationalMid.calculationTrace.wageBasis).toBe(20000);

    // Above 70,000 AED ceiling
    const nationalCapped = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-ae-cap",
      payrollRunId: "run-2026-06-ae",
      employeeId: "emp-ae-2",
      countryCode: "AE",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 90000,
      isNational: true,
    });
    expect(nationalCapped.calculationTrace.wageBasis).toBe(70000);
    expect(nationalCapped.socialInsuranceEmployee).toBe(7700);
    expect(nationalCapped.socialInsuranceEmployer).toBe(10500);
    expect(nationalCapped.netPay).toBe(82300);

    // Below 1,000 AED floor (positive wage still respects statutory floor)
    const nationalFloor = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-ae-floor",
      payrollRunId: "run-2026-06-ae",
      employeeId: "emp-ae-3",
      countryCode: "AE",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 800,
      isNational: true,
    });
    expect(nationalFloor.calculationTrace.wageBasis).toBe(1000);
    expect(nationalFloor.socialInsuranceEmployee).toBe(110);
    expect(nationalFloor.socialInsuranceEmployer).toBe(150);
    expect(nationalFloor.netPay).toBe(690);

    // Expat pays 0% GPSSA
    const expat = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-ae-expat",
      payrollRunId: "run-2026-06-ae",
      employeeId: "emp-ae-4",
      countryCode: "AE",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 25000,
      isNational: false,
    });
    expect(expat.socialInsuranceEmployee).toBe(0);
    expect(expat.socialInsuranceEmployer).toBe(0);
    expect(expat.incomeTaxMonthly).toBe(0);
    expect(expat.netPay).toBe(25000);
  });

  it("generates frozen Kuwait (KW) statutory snapshots with PIFSS rates, floor (230), cap (2,750), 3-decimal KWD precision, and expat exemption", () => {
    const nationalMid = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-kw-mid",
      payrollRunId: "run-2026-06-kw",
      employeeId: "emp-kw-1",
      countryCode: "KW",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 1500,
      isNational: true,
    });
    expect(Object.isFrozen(nationalMid)).toBe(true);
    expect(nationalMid.isLocked).toBe(true);
    expect(nationalMid.currencyCode).toBe("KWD");
    expect(nationalMid.decimalPrecision).toBe(3);
    expect(nationalMid.countryPackVersion).toBe("KW-2024-V1");
    expect(nationalMid.socialInsuranceEmployee).toBe(157.5);
    expect(nationalMid.socialInsuranceEmployer).toBe(172.5);
    expect(nationalMid.incomeTaxMonthly).toBe(0);
    expect(nationalMid.netPay).toBe(1342.5);

    // Above 2,750 KWD ceiling
    const nationalCapped = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-kw-cap",
      payrollRunId: "run-2026-06-kw",
      employeeId: "emp-kw-2",
      countryCode: "KW",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 4000,
      isNational: true,
    });
    expect(nationalCapped.calculationTrace.wageBasis).toBe(2750);
    expect(nationalCapped.socialInsuranceEmployee).toBe(288.75);
    expect(nationalCapped.socialInsuranceEmployer).toBe(316.25);
    expect(nationalCapped.netPay).toBe(3711.25);

    // Below 230 KWD floor
    const nationalFloor = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-kw-floor",
      payrollRunId: "run-2026-06-kw",
      employeeId: "emp-kw-3",
      countryCode: "KW",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 150,
      isNational: true,
    });
    expect(nationalFloor.calculationTrace.wageBasis).toBe(230);
    expect(nationalFloor.socialInsuranceEmployee).toBe(24.15);
    expect(nationalFloor.socialInsuranceEmployer).toBe(26.45);
    expect(nationalFloor.netPay).toBe(125.85);

    // Fractional 3-decimal KWD precision check
    const nationalFractional = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-kw-frac",
      payrollRunId: "run-2026-06-kw",
      employeeId: "emp-kw-4",
      countryCode: "KW",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 1234.567,
      isNational: true,
    });
    expect(nationalFractional.socialInsuranceEmployee).toBe(129.63);
    expect(nationalFractional.socialInsuranceEmployer).toBe(141.975);
    expect(nationalFractional.netPay).toBe(1104.937);

    // Expat pays 0% PIFSS
    const expat = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-kw-expat",
      payrollRunId: "run-2026-06-kw",
      employeeId: "emp-kw-5",
      countryCode: "KW",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 2000,
      isNational: false,
    });
    expect(expat.socialInsuranceEmployee).toBe(0);
    expect(expat.socialInsuranceEmployer).toBe(0);
    expect(expat.netPay).toBe(2000);
  });

  it("handles 0, NaN, negative, and +/-Infinity gross wages cleanly across all 7 Country Packs without NaN or negative deductions", () => {
    const allCountries = Object.keys(COUNTRY_PACK_CATALOG) as CountryCode[];
    expect(allCountries).toEqual(["EG", "SA", "QA", "OM", "BH", "AE", "KW"]);

    const edgeWages = [0, -0, Number.NaN, -10000, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];

    for (const countryCode of allCountries) {
      for (const isNational of [true, false]) {
        for (const grossWage of edgeWages) {
          const snap = createImmutablePayrollStatutorySnapshot({
            snapshotId: `snap-${countryCode}-${isNational ? "nat" : "exp"}-${String(grossWage)}`,
            payrollRunId: `run-edge-${countryCode}`,
            employeeId: `emp-edge-${countryCode}`,
            countryCode,
            periodStart: "2026-06-01",
            periodEnd: "2026-06-30",
            grossWage,
            isNational,
          });

          expect(Object.isFrozen(snap)).toBe(true);
          expect(snap.isLocked).toBe(true);
          expect(snap.socialInsuranceEmployee).toBe(0);
          expect(snap.socialInsuranceEmployer).toBe(0);
          expect(snap.incomeTaxMonthly).toBe(0);
          expect(snap.netPay).toBe(0);
          expect(snap.calculationTrace.wageBasis).toBe(0);
          expect(snap.calculationTrace.employeeAmount).toBe(0);
          expect(snap.calculationTrace.employerAmount).toBe(0);
          expect(Number.isFinite(snap.netPay)).toBe(true);
          expect(Object.is(snap.netPay, 0)).toBe(true);
        }
      }
    }
  });
});
