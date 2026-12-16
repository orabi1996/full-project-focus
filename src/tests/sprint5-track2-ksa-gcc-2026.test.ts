// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SPRINT 5 — TRACK 2 VERIFICATION SUITE:
// KSA/GCC 2026 COMPLIANCE RADAR, SSOC QUOTAS, 7 SAUDI BANK WPS, MUDAD PARITY,
// EG-2026-V1 / BH-2026-V1 STATUTORY RULES & AE/KW REGIONAL CONNECTORS
// src/tests/sprint5-track2-ksa-gcc-2026.test.ts
// ============================================================================

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  BAHRAIN_SIO_RULE_VERSIONS,
  BAHRAIN_SOURCES,
  EGYPT_NOSI_2026_LIMITS,
  EGYPT_SOURCES,
  SSOC_2026_SECTOR_QUOTAS,
  VERSIONED_STATUTORY_RULE_REGISTRY,
  calculateBahrainSocialInsurance,
  calculateEgyptSocialInsurance,
  createImmutablePayrollStatutorySnapshot,
  evaluateMhrsdViolationRisks,
  evaluateSsocSectorQuotas,
  resolveEstablishmentClass,
  resolveStatutoryRuleSet,
  simulateRuleVersionImpact,
  type EstablishmentClass,
  type KsaComplianceEmployeeInput,
  type SsocSectorKey,
} from "../lib/domains/country-packs";
import {
  MUDAD_JUSTIFICATION_CODES,
  SAUDI_BANK_WPS_TEMPLATES,
  buildSaudiBankWPSContent,
  validateMudadSalaryParity,
  type MudadJustificationCode,
  type SaudiWpsBankKey,
} from "../lib/utils/export-helpers";
import {
  GCC_REGIONAL_CONNECTOR_CATALOG,
  getRegionalStatutoryConnectorsByCountry,
  validateConnectorConfig,
} from "../lib/domains/integrations";

// Mock AppContext for live SSR testing of Ksa2026ComplianceRadarPanel
const mockUseApp = vi.fn();
vi.mock("../lib/context/AppContext", () => ({
  useApp: () => mockUseApp(),
}));

import { Ksa2026ComplianceRadarPanel } from "../components/country-packs/Ksa2026ComplianceRadarPanel";

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const ksaRadarPanelSource = readSource(
  "src/components/country-packs/Ksa2026ComplianceRadarPanel.tsx",
);
const countryPacksViewSource = readSource(
  "src/components/country-packs/CountryPacksView.tsx",
);

const VALID_SAUDI_IBAN = "SA0380000000608010167519";

function makeCompliantSaudiEmployee(
  overrides: Partial<KsaComplianceEmployeeInput> = {},
): KsaComplianceEmployeeInput {
  return {
    id: "emp-sa-1",
    isSaudi: true,
    nationality: "SA",
    nationalId: "1098765432",
    basicSalary: 6000,
    housingAllowance: 1500,
    iban: VALID_SAUDI_IBAN,
    wpsEnrolled: true,
    qiwaContractAuthenticated: true,
    gosiRegistered: true,
    probationDays: 90,
    status: "active",
    ...overrides,
  };
}

// ============================================================================
// 1. MHRSD 2026 VIOLATION RISK EVALUATOR (CLASSES A/B/C & ALL STATUTORY CHECKS)
// ============================================================================

describe("Sprint 5 Track 2 — evaluateMhrsdViolationRisks & resolveEstablishmentClass", () => {
  it("resolves MHRSD establishment classes accurately (C <= 20, B 21..49, A >= 50)", () => {
    expect(resolveEstablishmentClass(0)).toBe("C");
    expect(resolveEstablishmentClass(-10)).toBe("C");
    expect(resolveEstablishmentClass(1)).toBe("C");
    expect(resolveEstablishmentClass(20)).toBe("C");
    expect(resolveEstablishmentClass(21)).toBe("B");
    expect(resolveEstablishmentClass(49)).toBe("B");
    expect(resolveEstablishmentClass(50)).toBe("A");
    expect(resolveEstablishmentClass(250)).toBe("A");
  });

  it("returns 100% compliance score and zero exposure for a clean compliant workforce", () => {
    const cleanEmployees: KsaComplianceEmployeeInput[] = [
      // Engineering: 1/3 Saudi = 33.33% >= 30%
      makeCompliantSaudiEmployee({ id: "eng-1", sectorKey: "engineering" }),
      makeCompliantSaudiEmployee({
        id: "eng-2",
        isSaudi: false,
        nationality: "EG",
        nationalId: "2098765432",
        sectorKey: "engineering",
      }),
      makeCompliantSaudiEmployee({
        id: "eng-3",
        isSaudi: false,
        nationality: "IN",
        nationalId: "2098765433",
        sectorKey: "engineering",
      }),
      // Sales & Marketing: 3/5 Saudi = 60% >= 60%
      makeCompliantSaudiEmployee({ id: "sal-1", sectorKey: "sales_marketing" }),
      makeCompliantSaudiEmployee({ id: "sal-2", sectorKey: "sales_marketing" }),
      makeCompliantSaudiEmployee({ id: "sal-3", sectorKey: "sales_marketing" }),
      makeCompliantSaudiEmployee({
        id: "sal-4",
        isSaudi: false,
        nationality: "JO",
        sectorKey: "sales_marketing",
      }),
      makeCompliantSaudiEmployee({
        id: "sal-5",
        isSaudi: false,
        nationality: "EG",
        sectorKey: "sales_marketing",
      }),
      // Procurement: 7/10 Saudi = 70% >= 70%
      ...Array.from({ length: 7 }, (_, i) =>
        makeCompliantSaudiEmployee({ id: `proc-sa-${i}`, sectorKey: "procurement" }),
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        makeCompliantSaudiEmployee({
          id: `proc-ex-${i}`,
          isSaudi: false,
          nationality: "PK",
          sectorKey: "procurement",
        }),
      ),
      // Finance: 1/2 Saudi = 50% >= 50%
      makeCompliantSaudiEmployee({ id: "fin-1", sectorKey: "finance_accounting" }),
      makeCompliantSaudiEmployee({
        id: "fin-2",
        isSaudi: false,
        nationality: "EG",
        sectorKey: "finance_accounting",
      }),
      // Admin Support: 2/2 Saudi = 100% >= 100%
      makeCompliantSaudiEmployee({ id: "adm-1", sectorKey: "admin_support" }),
      makeCompliantSaudiEmployee({
        id: "adm-2",
        sectorKey: "admin_support",
        basicSalary: 4000, // exactly at 4,000 SAR Nitaqat threshold -> compliant
        housingAllowance: 0,
        probationDays: 180,
        hasWrittenProbationExtension: true,
      }),
    ];

    // 22 active employees => auto Class B
    const result = evaluateMhrsdViolationRisks({
      employees: cleanEmployees,
      expiringOrExpiredDocsCount: 0,
      article93BreachCount: 0,
    });

    expect(result.establishmentClass).toBe("B");
    expect(result.totalViolationsCount).toBe(0);
    expect(result.totalEstimatedExposureSar).toBe(0);
    expect(result.complianceScorePct).toBe(100);
    expect(result.risks).toEqual([]);
  });

  it("scales identical violation fines monotonically across Class A > Class B > Class C", () => {
    const violatingEmployees: KsaComplianceEmployeeInput[] = [
      // Missing IBAN + unauthenticated Qiwa + unregistered GOSI + Saudi wage < 4,000 + probation > 90
      makeCompliantSaudiEmployee({
        id: "v-1",
        iban: "",
        qiwaContractAuthenticated: false,
        gosiRegistered: false,
        basicSalary: 3200,
        housingAllowance: 500, // 3,700 < 4,000
        probationDays: 120,
        hasWrittenProbationExtension: false,
      }),
      // Invalid IBAN format + hasQiwaContract === false + expat in admin_support (100% Saudi sector => gap 1)
      makeCompliantSaudiEmployee({
        id: "v-2",
        isSaudi: false,
        nationality: "EG",
        sectorKey: "admin_support",
        iban: "EG1234567890", // non-SA IBAN
        hasQiwaContract: false,
        basicSalary: 2500, // non-Saudi < 4,000 must NOT count as Saudi Nitaqat low wage
        housingAllowance: 0,
      }),
      // wpsEnrolled === false
      makeCompliantSaudiEmployee({
        id: "v-3",
        wpsEnrolled: false,
        iban: VALID_SAUDI_IBAN,
        gosiWage: 3999, // < 4,000 -> counts as low Saudi wage
      }),
    ];

    const classes: EstablishmentClass[] = ["A", "B", "C"];
    const evaluations = Object.fromEntries(
      classes.map((cls) => [
        cls,
        evaluateMhrsdViolationRisks({
          employees: violatingEmployees,
          expiringOrExpiredDocsCount: 2,
          article93BreachCount: 1,
          establishmentClass: cls,
        }),
      ]),
    ) as Record<EstablishmentClass, ReturnType<typeof evaluateMhrsdViolationRisks>>;

    // Expected affected counts across every class:
    // MHRSD_EXPIRED_DOCS: 2 (A:10000, B:5000, C:2500)
    // MHRSD_ARTICLE_93_DEDUCTION_CAP: 1 (A:5000, B:2500, C:1000)
    // MHRSD_SSOC_QUOTA_ADMIN_SUPPORT: 1 (A:8000, B:4000, C:2000)
    // MHRSD_GOSI_UNREGISTERED: 1 (A:10000, B:5000, C:2000)
    // MHRSD_WPS_MISSING_IBAN: 3 (A:5000, B:3000, C:1500)
    // MHRSD_QIWA_UNAUTHENTICATED_CONTRACT: 2 (A:4000, B:2000, C:1000)
    // MHRSD_NITAQAT_LOW_SAUDI_WAGE: 2 (A:2000, B:1000, C:500)
    // MHRSD_ARTICLE_53_PROBATION_CAP: 1 (A:3000, B:1500, C:1000)
    // Total affected = 2 + 1 + 1 + 1 + 3 + 2 + 2 + 1 = 13
    for (const cls of classes) {
      expect(evaluations[cls].establishmentClass).toBe(cls);
      expect(evaluations[cls].totalViolationsCount).toBe(13);
      expect(evaluations[cls].risks).toHaveLength(8);
    }

    // Class A exposure = 2*10000 + 1*5000 + 1*8000 + 1*10000 + 3*5000 + 2*4000 + 2*2000 + 1*3000 = 73,000
    expect(evaluations.A.totalEstimatedExposureSar).toBe(73000);
    // Class B exposure = 2*5000 + 1*2500 + 1*4000 + 1*5000 + 3*3000 + 2*2000 + 2*1000 + 1*1500 = 38,000
    expect(evaluations.B.totalEstimatedExposureSar).toBe(38000);
    // Class C exposure = 2*2500 + 1*1000 + 1*2000 + 1*2000 + 3*1500 + 2*1000 + 2*500 + 1*1000 = 18,500
    expect(evaluations.C.totalEstimatedExposureSar).toBe(18500);

    expect(evaluations.A.totalEstimatedExposureSar).toBeGreaterThan(
      evaluations.B.totalEstimatedExposureSar,
    );
    expect(evaluations.B.totalEstimatedExposureSar).toBeGreaterThan(
      evaluations.C.totalEstimatedExposureSar,
    );

    // Verify per-code fines and severities on Class A
    const byCodeA = new Map(evaluations.A.risks.map((r) => [r.code, r]));
    expect(byCodeA.get("MHRSD_EXPIRED_DOCS")).toMatchObject({
      severity: "critical",
      affectedCount: 2,
      finePerViolationSar: 10000,
      estimatedTotalExposureSar: 20000,
    });
    expect(byCodeA.get("MHRSD_ARTICLE_93_DEDUCTION_CAP")).toMatchObject({
      severity: "critical",
      affectedCount: 1,
      finePerViolationSar: 5000,
      estimatedTotalExposureSar: 5000,
    });
    expect(byCodeA.get("MHRSD_SSOC_QUOTA_ADMIN_SUPPORT")).toMatchObject({
      severity: "critical",
      affectedCount: 1,
      finePerViolationSar: 8000,
      estimatedTotalExposureSar: 8000,
    });
    expect(byCodeA.get("MHRSD_GOSI_UNREGISTERED")).toMatchObject({
      severity: "critical",
      affectedCount: 1,
      finePerViolationSar: 10000,
      estimatedTotalExposureSar: 10000,
    });
    expect(byCodeA.get("MHRSD_WPS_MISSING_IBAN")).toMatchObject({
      severity: "high",
      affectedCount: 3,
      finePerViolationSar: 5000,
      estimatedTotalExposureSar: 15000,
    });
    expect(byCodeA.get("MHRSD_QIWA_UNAUTHENTICATED_CONTRACT")).toMatchObject({
      severity: "high",
      affectedCount: 2,
      finePerViolationSar: 4000,
      estimatedTotalExposureSar: 8000,
    });
    expect(byCodeA.get("MHRSD_NITAQAT_LOW_SAUDI_WAGE")).toMatchObject({
      severity: "medium",
      affectedCount: 2,
      finePerViolationSar: 2000,
      estimatedTotalExposureSar: 4000,
    });
    expect(byCodeA.get("MHRSD_ARTICLE_53_PROBATION_CAP")).toMatchObject({
      severity: "medium",
      affectedCount: 1,
      finePerViolationSar: 3000,
      estimatedTotalExposureSar: 3000,
    });

    // Verify risks are sorted by severity (critical -> high -> medium) then exposure descending
    expect(evaluations.A.risks.map((r) => r.code)).toEqual([
      "MHRSD_EXPIRED_DOCS", // critical, 20,000
      "MHRSD_GOSI_UNREGISTERED", // critical, 10,000
      "MHRSD_SSOC_QUOTA_ADMIN_SUPPORT", // critical, 8,000
      "MHRSD_ARTICLE_93_DEDUCTION_CAP", // critical, 5,000
      "MHRSD_WPS_MISSING_IBAN", // high, 15,000
      "MHRSD_QIWA_UNAUTHENTICATED_CONTRACT", // high, 8,000
      "MHRSD_NITAQAT_LOW_SAUDI_WAGE", // medium, 4,000
      "MHRSD_ARTICLE_53_PROBATION_CAP", // medium, 3,000
    ]);

    // Heavy cumulative violations clamp compliance score cleanly at 0%
    expect(evaluations.A.complianceScorePct).toBe(0);
  });

  it("computes exact complianceScorePct for moderate risk combinations and detects auto Class A/B/C", () => {
    // 1 expired doc (critical, 1 => penalty min(30, 12+4)=16)
    // 1 missing IBAN (high, 1 => penalty min(20, 8+3)=11)
    // 1 low Saudi wage (medium, 1 => penalty min(12, 4+2)=6)
    // Total penalty = 33 => complianceScorePct = 67
    const employees: KsaComplianceEmployeeInput[] = [
      makeCompliantSaudiEmployee({
        id: "m-1",
        iban: null,
        monthlyWage: 3500,
      }),
    ];

    const evalC = evaluateMhrsdViolationRisks({
      employees,
      expiringOrExpiredDocsCount: 1,
    });
    expect(evalC.establishmentClass).toBe("C");
    expect(evalC.complianceScorePct).toBe(67);
    expect(evalC.totalViolationsCount).toBe(3);
    // Class C fines: expired_docs 2500 + wps_iban 1500 + nitaqat_wage 500 = 4500
    expect(evalC.totalEstimatedExposureSar).toBe(4500);

    // 55 compliant employees + 1 Article 93 breach => auto Class A
    const fiftyFiveEmployees = Array.from({ length: 55 }, (_, i) =>
      makeCompliantSaudiEmployee({ id: `a-${i}` }),
    );
    const evalA = evaluateMhrsdViolationRisks({
      employees: fiftyFiveEmployees,
      article93BreachCount: 1,
    });
    expect(evalA.establishmentClass).toBe("A");
    expect(evalA.totalViolationsCount).toBe(1);
    expect(evalA.totalEstimatedExposureSar).toBe(5000);
    // 1 critical breach => penalty 16 => score 84
    expect(evalA.complianceScorePct).toBe(84);
  });
});

// ============================================================================
// 2. SSOC 2026 SECTOR QUOTAS EVALUATOR (5 REGULATED SECTORS)
// ============================================================================

describe("Sprint 5 Track 2 — evaluateSsocSectorQuotas (5 Regulated Sectors)", () => {
  it("defines exact 2026 required percentages for all 5 SSOC sectors", () => {
    expect(SSOC_2026_SECTOR_QUOTAS.engineering.requiredPct).toBe(30);
    expect(SSOC_2026_SECTOR_QUOTAS.sales_marketing.requiredPct).toBe(60);
    expect(SSOC_2026_SECTOR_QUOTAS.procurement.requiredPct).toBe(70);
    expect(SSOC_2026_SECTOR_QUOTAS.finance_accounting.requiredPct).toBe(50);
    expect(SSOC_2026_SECTOR_QUOTAS.admin_support.requiredPct).toBe(100);
  });

  it("computes exact actualPct, gapCount, and compliant=false for deficits across all 5 sectors", () => {
    const workforce: KsaComplianceEmployeeInput[] = [
      // Engineering (30%): 2 Saudi / 10 total => 20%, required ceil(3)=3, gap=1
      ...Array.from({ length: 2 }, (_, i) => ({
        id: `eng-sa-${i}`,
        isSaudi: true,
        sectorKey: "engineering" as const,
      })),
      ...Array.from({ length: 8 }, (_, i) => ({
        id: `eng-ex-${i}`,
        isSaudi: false,
        sectorKey: "engineering" as const,
      })),

      // Sales & Marketing (60%): 2 Saudi / 5 total => 40%, required ceil(3)=3, gap=1
      ...Array.from({ length: 2 }, (_, i) => ({
        id: `sal-sa-${i}`,
        nationality: "سعودي",
        jobTitle: "Sales Executive",
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        id: `sal-ex-${i}`,
        nationality: "EG",
        department: "التسويق والمبيعات",
      })),

      // Procurement (70%): 5 Saudi / 10 total => 50%, required ceil(7)=7, gap=2
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `proc-sa-${i}`,
        nationalId: `100000000${i}`,
        department: "المشتريات وسلاسل الإمداد",
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `proc-ex-${i}`,
        nationalId: `200000000${i}`,
        jobTitle: "Senior Buyer",
      })),

      // Finance & Accounting (50%): 2 Saudi / 6 total => 33.33%, required ceil(3)=3, gap=1
      ...Array.from({ length: 2 }, (_, i) => ({
        id: `fin-sa-${i}`,
        nationality: "Saudi Arabia",
        jobTitle: "محاسب أول",
      })),
      ...Array.from({ length: 4 }, (_, i) => ({
        id: `fin-ex-${i}`,
        nationality: "JO",
        departmentName: "Finance",
      })),

      // Admin Support (100%): 3 Saudi / 4 total => 75%, required ceil(4)=4, gap=1
      ...Array.from({ length: 3 }, (_, i) => ({
        id: `adm-sa-${i}`,
        nationality: "سعودية",
        department: "إدارة الدعم الإداري",
      })),
      {
        id: "adm-ex-0",
        nationality: "PH",
        jobTitle: "Administrative Secretary",
      },
    ];

    const results = evaluateSsocSectorQuotas(workforce);
    expect(results).toHaveLength(5);

    const byKey = Object.fromEntries(results.map((r) => [r.sectorKey, r])) as Record<
      SsocSectorKey,
      (typeof results)[number]
    >;

    expect(byKey.engineering).toMatchObject({
      requiredPct: 30,
      totalInSector: 10,
      saudiInSector: 2,
      actualPct: 20,
      gapCount: 1,
      compliant: false,
    });
    expect(byKey.sales_marketing).toMatchObject({
      requiredPct: 60,
      totalInSector: 5,
      saudiInSector: 2,
      actualPct: 40,
      gapCount: 1,
      compliant: false,
    });
    expect(byKey.procurement).toMatchObject({
      requiredPct: 70,
      totalInSector: 10,
      saudiInSector: 5,
      actualPct: 50,
      gapCount: 2,
      compliant: false,
    });
    expect(byKey.finance_accounting).toMatchObject({
      requiredPct: 50,
      totalInSector: 6,
      saudiInSector: 2,
      actualPct: 33.33,
      gapCount: 1,
      compliant: false,
    });
    expect(byKey.admin_support).toMatchObject({
      requiredPct: 100,
      totalInSector: 4,
      saudiInSector: 3,
      actualPct: 75,
      gapCount: 1,
      compliant: false,
    });
  });

  it("marks sectors compliant at exact thresholds and treats empty sectors as compliant with 0 gap", () => {
    const empty = evaluateSsocSectorQuotas([]);
    expect(empty).toHaveLength(5);
    for (const sector of empty) {
      expect(sector.totalInSector).toBe(0);
      expect(sector.saudiInSector).toBe(0);
      expect(sector.actualPct).toBe(0);
      expect(sector.gapCount).toBe(0);
      expect(sector.compliant).toBe(true);
    }

    const exactCompliant = evaluateSsocSectorQuotas([
      // Engineering: 3/10 = 30%
      ...Array.from({ length: 3 }, () => ({ isSaudi: true, ssocSector: "engineering" })),
      ...Array.from({ length: 7 }, () => ({ isSaudi: false, ssocSector: "engineering" })),
      // Sales & Marketing: 3/5 = 60%
      ...Array.from({ length: 3 }, () => ({ isSaudi: true, ssocSector: "sales_marketing" })),
      ...Array.from({ length: 2 }, () => ({ isSaudi: false, ssocSector: "sales_marketing" })),
      // Procurement: 7/10 = 70%
      ...Array.from({ length: 7 }, () => ({ isSaudi: true, ssocSector: "procurement" })),
      ...Array.from({ length: 3 }, () => ({ isSaudi: false, ssocSector: "procurement" })),
      // Finance & Accounting: 3/6 = 50%
      ...Array.from({ length: 3 }, () => ({ isSaudi: true, ssocSector: "finance_accounting" })),
      ...Array.from({ length: 3 }, () => ({ isSaudi: false, ssocSector: "finance_accounting" })),
      // Admin Support: 4/4 = 100%
      ...Array.from({ length: 4 }, () => ({ isSaudi: true, ssocSector: "admin_support" })),
    ]);

    for (const sector of exactCompliant) {
      expect(sector.actualPct).toBe(sector.requiredPct);
      expect(sector.gapCount).toBe(0);
      expect(sector.compliant).toBe(true);
    }
  });
});

// ============================================================================
// 3. EG-2026-V1 (2,700 / 16,700) & BH-2026-V1 (19% EMPLOYER SIO) WITHOUT
//    ALTERING DEFAULT EG-2024-V1 / BH-2024-V1
// ============================================================================

describe("Sprint 5 Track 2 — EG-2026-V1 & BH-2026-V1 Statutory Rule Versions", () => {
  it("applies EG-2026-V1 2,700 EGP floor and 16,700 EGP ceiling while keeping default EG-2024-V1 intact", () => {
    expect(EGYPT_NOSI_2026_LIMITS).toMatchObject({
      ruleVersion: "EG-2026-V1",
      minWageBasis: 2700,
      maxWageBasis: 16700,
      employeeRate: 0.11,
      employerRate: 0.1875,
      effectiveFrom: "2026-01-01",
    });
    expect(EGYPT_SOURCES.socialInsurance2026.ruleVersion).toBe("EG-2026-V1");

    // Floor clamping: 1,800 EGP => 2,700 EGP under EG-2026-V1 vs 2,000 EGP under default EG-2024-V1
    const eg2026Floor = calculateEgyptSocialInsurance(1800, { ruleVersion: "EG-2026-V1" });
    expect(eg2026Floor).toEqual({
      insurableWage: 2700,
      employeeContribution: 297,
      employerContribution: 506.25,
      martyrsFund: 1.35,
      emergencyFund: 27,
      totalEmployeeDeduction: 298.35,
      totalEmployerCost: 533.25,
      ruleVersion: "EG-2026-V1",
    });

    const egDefaultFloor = calculateEgyptSocialInsurance(1800);
    expect(egDefaultFloor).toEqual({
      insurableWage: 2000,
      employeeContribution: 220,
      employerContribution: 375,
      martyrsFund: 1,
      emergencyFund: 20,
      totalEmployeeDeduction: 221,
      totalEmployerCost: 395,
      ruleVersion: "EG-2024-V1",
    });

    // Mid-band wage (10,000 EGP) unclamped
    const eg2026Mid = calculateEgyptSocialInsurance(10000, { ruleVersion: "EG-2026-V1" });
    expect(eg2026Mid.insurableWage).toBe(10000);
    expect(eg2026Mid.employeeContribution).toBe(1100);
    expect(eg2026Mid.employerContribution).toBe(1875);
    expect(eg2026Mid.ruleVersion).toBe("EG-2026-V1");

    // Ceiling clamping: 25,000 EGP => 16,700 EGP under EG-2026-V1 vs 12,600 EGP under default EG-2024-V1
    const eg2026Cap = calculateEgyptSocialInsurance(25000, { ruleVersion: "EG-2026-V1" });
    expect(eg2026Cap).toEqual({
      insurableWage: 16700,
      employeeContribution: 1837,
      employerContribution: 3131.25,
      martyrsFund: 8.35,
      emergencyFund: 167,
      totalEmployeeDeduction: 1845.35,
      totalEmployerCost: 3298.25,
      ruleVersion: "EG-2026-V1",
    });

    const egDefaultCap = calculateEgyptSocialInsurance(25000);
    expect(egDefaultCap).toEqual({
      insurableWage: 12600,
      employeeContribution: 1386,
      employerContribution: 2362.5,
      martyrsFund: 6.3,
      emergencyFund: 126,
      totalEmployeeDeduction: 1392.3,
      totalEmployerCost: 2488.5,
      ruleVersion: "EG-2024-V1",
    });
  });

  it("applies BH-2026-V1 19% national employer SIO while keeping default BH-2024-V1 (16%) and expat rates intact", () => {
    expect(BAHRAIN_SIO_RULE_VERSIONS["BH-2024-V1"].nationalEmployerRate).toBe(0.16);
    expect(BAHRAIN_SIO_RULE_VERSIONS["BH-2026-V1"].nationalEmployerRate).toBe(0.19);
    expect(BAHRAIN_SOURCES.socialInsurance2026.ruleVersion).toBe("BH-2026-V1");

    // National at 2,000 BHD: BH-2026-V1 => 19% employer (380) vs default BH-2024-V1 => 16% employer (320)
    const bh2026Nat = calculateBahrainSocialInsurance(2000, true, { ruleVersion: "BH-2026-V1" });
    expect(bh2026Nat).toEqual({
      insurableWage: 2000,
      employeeContribution: 160,
      employerContribution: 380,
      totalEmployeeDeduction: 160,
      ruleVersion: "BH-2026-V1",
    });

    // String shorthand option also works
    const bh2026NatShorthand = calculateBahrainSocialInsurance(5000, true, "BH-2026-V1");
    expect(bh2026NatShorthand).toEqual({
      insurableWage: 4000, // 4,000 BHD ceiling
      employeeContribution: 320,
      employerContribution: 760, // 19% of 4,000
      totalEmployeeDeduction: 320,
      ruleVersion: "BH-2026-V1",
    });

    // Default BH-2024-V1 unchanged (16% employer, omits ruleVersion when no explicit option passed)
    const bhDefaultNat = calculateBahrainSocialInsurance(2000, true);
    expect(bhDefaultNat).toEqual({
      insurableWage: 2000,
      employeeContribution: 160,
      employerContribution: 320,
      totalEmployeeDeduction: 160,
    });
    expect("ruleVersion" in bhDefaultNat).toBe(false);

    const bhDefaultCap = calculateBahrainSocialInsurance(5000, true);
    expect(bhDefaultCap.employerContribution).toBe(640); // 16% of 4,000

    // Expat rates remain 1% employee / 3% employer under both versions
    const bh2026Expat = calculateBahrainSocialInsurance(2000, false, { ruleVersion: "BH-2026-V1" });
    expect(bh2026Expat).toEqual({
      insurableWage: 2000,
      employeeContribution: 20,
      employerContribution: 60,
      totalEmployeeDeduction: 20,
      ruleVersion: "BH-2026-V1",
    });
  });

  it("wires EG-2026-V1 and BH-2026-V1 through createImmutablePayrollStatutorySnapshot without altering active defaults", () => {
    // Registry entries exist as verified opt-in versions
    expect(VERSIONED_STATUTORY_RULE_REGISTRY["EG-2026-V1"]).toMatchObject({
      countryCode: "EG",
      status: "verified",
      socialInsurance: {
        minWageBasisNational: 2700,
        maxWageBasis: 16700,
      },
    });
    expect(VERSIONED_STATUTORY_RULE_REGISTRY["BH-2026-V1"]).toMatchObject({
      countryCode: "BH",
      status: "verified",
      socialInsurance: {
        nationalEmployeeRate: 0.08,
        nationalEmployerRate: 0.19,
        maxWageBasis: 4000,
      },
    });

    // Default effective-date resolution still selects active EG-2024-V1 / BH-2024-V1
    expect(resolveStatutoryRuleSet("EG", "2026-06-30").versionCode).toBe("EG-2024-V1");
    expect(resolveStatutoryRuleSet("BH", "2026-06-30").versionCode).toBe("BH-2024-V1");
    expect(resolveStatutoryRuleSet("EG", "2026-06-30", "EG-2026-V1").versionCode).toBe("EG-2026-V1");
    expect(resolveStatutoryRuleSet("BH", "2026-06-30", "BH-2026-V1").versionCode).toBe("BH-2026-V1");

    // Egypt default vs explicit EG-2026-V1 immutable snapshots
    const egDefaultSnap = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-eg-2024",
      payrollRunId: "run-eg-01",
      employeeId: "emp-eg-1",
      countryCode: "EG",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 20000,
      isNational: true,
    });
    const eg2026Snap = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-eg-2026",
      payrollRunId: "run-eg-02",
      employeeId: "emp-eg-1",
      countryCode: "EG",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 20000,
      isNational: true,
      explicitRuleVersion: "EG-2026-V1",
    });

    expect(Object.isFrozen(egDefaultSnap)).toBe(true);
    expect(Object.isFrozen(eg2026Snap)).toBe(true);
    expect(egDefaultSnap.countryPackVersion).toBe("EG-2024-V1");
    expect(egDefaultSnap.calculationTrace.wageBasis).toBe(12600);
    expect(egDefaultSnap.socialInsuranceEmployer).toBe(2488.5);

    expect(eg2026Snap.countryPackVersion).toBe("EG-2026-V1");
    expect(eg2026Snap.calculationTrace.appliedFloor).toBe(2700);
    expect(eg2026Snap.calculationTrace.appliedCeiling).toBe(16700);
    expect(eg2026Snap.calculationTrace.wageBasis).toBe(16700);
    expect(eg2026Snap.socialInsuranceEmployee).toBe(1845.35);
    expect(eg2026Snap.socialInsuranceEmployer).toBe(3298.25);

    // Bahrain default vs explicit BH-2026-V1 immutable snapshots
    const bhDefaultSnap = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-bh-2024",
      payrollRunId: "run-bh-01",
      employeeId: "emp-bh-1",
      countryCode: "BH",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 3000,
      isNational: true,
    });
    const bh2026Snap = createImmutablePayrollStatutorySnapshot({
      snapshotId: "snap-bh-2026",
      payrollRunId: "run-bh-02",
      employeeId: "emp-bh-1",
      countryCode: "BH",
      periodStart: "2026-06-01",
      periodEnd: "2026-06-30",
      grossWage: 3000,
      isNational: true,
      explicitRuleVersion: "BH-2026-V1",
    });

    expect(Object.isFrozen(bh2026Snap)).toBe(true);
    expect(bhDefaultSnap.countryPackVersion).toBe("BH-2024-V1");
    expect(bhDefaultSnap.socialInsuranceEmployer).toBe(480); // 16% of 3000
    expect(bhDefaultSnap.socialInsuranceEmployee).toBe(240); // 8% of 3000

    expect(bh2026Snap.countryPackVersion).toBe("BH-2026-V1");
    expect(bh2026Snap.socialInsuranceEmployer).toBe(570); // 19% of 3000
    expect(bh2026Snap.socialInsuranceEmployee).toBe(240); // 8% of 3000
    expect(bh2026Snap.netPay).toBe(2760);

    // Impact simulation reports exact delta without mutating live payroll
    const bhSim = simulateRuleVersionImpact("BH", "BH-2024-V1", "BH-2026-V1", [
      { employeeId: "emp-bh-1", grossWage: 3000, isNational: true },
      { employeeId: "emp-bh-2", grossWage: 1500, isNational: false },
    ]);
    expect(bhSim.employerCostDelta).toBe(90); // +3% on 3,000 national only; expat delta 0
    expect(bhSim.employeeDeductionDelta).toBe(0);
    expect(bhSim.mutatedLivePayroll).toBe(false);
  });
});

// ============================================================================
// 4. 7 SAUDI BANK WPS TEMPLATES & MUDAD SALARY PARITY GUARD
// ============================================================================

describe("Sprint 5 Track 2 — 7 Saudi Bank WPS Templates & Mudad Salary Parity", () => {
  it("exposes all 7 Saudi banks with canonical SARIE, SWIFT, file extension, and filename formatters", () => {
    const expectedBanks: Record<
      SaudiWpsBankKey,
      { bankCode: string; sarieCode: string; swiftBic: string; ext: "txt" | "csv" | "sif" }
    > = {
      alrajhi: { bankCode: "RJHI", sarieCode: "80", swiftBic: "RJHISARI", ext: "txt" },
      snb: { bankCode: "NCBK", sarieCode: "10", swiftBic: "NCBKSAJE", ext: "sif" },
      alinma: { bankCode: "INMA", sarieCode: "05", swiftBic: "INMASARI", ext: "csv" },
      riyad: { bankCode: "RIBL", sarieCode: "20", swiftBic: "RIBLSARI", ext: "txt" },
      sab: { bankCode: "SABB", sarieCode: "45", swiftBic: "SABBSARI", ext: "sif" },
      anb: { bankCode: "ARNB", sarieCode: "30", swiftBic: "ARNBSARI", ext: "txt" },
      bsf: { bankCode: "BSFR", sarieCode: "55", swiftBic: "BSFRSARI", ext: "csv" },
    };

    const keys = Object.keys(SAUDI_BANK_WPS_TEMPLATES) as SaudiWpsBankKey[];
    expect(keys.sort()).toEqual(Object.keys(expectedBanks).sort());
    expect(keys).toHaveLength(7);

    for (const key of keys) {
      const tpl = SAUDI_BANK_WPS_TEMPLATES[key];
      const expected = expectedBanks[key];
      expect(tpl.key).toBe(key);
      expect(tpl.bankCode).toBe(expected.bankCode);
      expect(tpl.sarieCode).toBe(expected.sarieCode);
      expect(tpl.swiftBic).toBe(expected.swiftBic);
      expect(tpl.fileExtension).toBe(expected.ext);
      expect(tpl.encoding).toBe("UTF-8");
      expect(tpl.headerPrefix).toBe("SCR");
      expect(tpl.recordPrefix).toBe("EDR");
      expect(tpl.requiresMolId).toBe(true);
      expect(tpl.maxBatchRecords).toBeGreaterThanOrEqual(15000);
      expect(tpl.columns).toHaveLength(10);
      expect(tpl.formatFileName("7001234567", "202606")).toBe(
        `WPS_${expected.bankCode}_7001234567_202606.${expected.ext}`,
      );

      // buildSaudiBankWPSContent builds valid SCR + EDR content with the bank's code
      const content = buildSaudiBankWPSContent(key, {
        establishmentId: "7001234567",
        fileCreationDate: "2026-06-28",
        fileCreationTime: "10:30:00",
        salaryYearMonth: "202606",
        records: [
          {
            employeeId: "emp-1",
            nationalIdOrIqama: "1098765432",
            employeeName: "خالد العتيبي",
            iban: VALID_SAUDI_IBAN,
            basicSalary: 8000,
            housingAllowance: 2000,
            otherEarnings: 500,
            deductions: 975,
            netSalary: 9525,
          },
        ],
      });
      const lines = content.trim().split("\n");
      expect(lines).toHaveLength(2);
      expect(lines[0]).toBe(`SCR,7001234567,${expected.bankCode},20260628,1030,9525.00,1,202606`);
      expect(lines[1]).toContain(`EDR,"1098765432","${VALID_SAUDI_IBAN}"`);
    }
  });

  it("validates Mudad salary parity (<=20% compliant, >20% requires valid MUDAD_JUSTIFICATION_CODES)", () => {
    // 0% drop -> compliant
    const exactMatch = validateMudadSalaryParity(10000, 10000);
    expect(exactMatch).toMatchObject({
      valid: true,
      requiresJustification: false,
      hasValidJustification: false,
      varianceAmount: 0,
      dropPercent: 0,
      justificationCode: null,
      status: "compliant",
    });

    // Net pay higher than contracted (overtime/bonus) -> compliant with 0% drop
    const higherNet = validateMudadSalaryParity(10000, 12500);
    expect(higherNet.valid).toBe(true);
    expect(higherNet.status).toBe("compliant");
    expect(higherNet.varianceAmount).toBe(2500);
    expect(higherNet.dropPercent).toBe(0);

    // Exact 20% boundary -> compliant without justification
    const exactTwentyPct = validateMudadSalaryParity(10000, 8000);
    expect(exactTwentyPct).toMatchObject({
      valid: true,
      requiresJustification: false,
      dropPercent: 20,
      varianceAmount: -2000,
      status: "compliant",
    });

    // Strictly > 20% drop (20.01%) without justification -> blocked
    const justOverTwenty = validateMudadSalaryParity(10000, 7999);
    expect(justOverTwenty).toMatchObject({
      valid: false,
      requiresJustification: true,
      hasValidJustification: false,
      dropPercent: 20.01,
      justificationCode: null,
      status: "blocked",
    });

    // > 20% drop with unrecognized justification code -> still blocked
    const invalidCode = validateMudadSalaryParity(10000, 6500, "RANDOM_UNAPPROVED_CODE");
    expect(invalidCode).toMatchObject({
      valid: false,
      requiresJustification: true,
      hasValidJustification: false,
      dropPercent: 35,
      justificationCode: null,
      status: "blocked",
    });

    // > 20% drop with every valid MUDAD_JUSTIFICATION_CODES entry -> justified (case/whitespace tolerant)
    const allCodes = Object.keys(MUDAD_JUSTIFICATION_CODES) as MudadJustificationCode[];
    expect(allCodes).toHaveLength(8);
    for (const code of allCodes) {
      const res = validateMudadSalaryParity(10000, 7000, `  ${code.toLowerCase()}  `);
      expect(res).toMatchObject({
        valid: true,
        requiresJustification: true,
        hasValidJustification: true,
        dropPercent: 30,
        varianceAmount: -3000,
        justificationCode: code,
        status: "justified",
      });
      expect(res.messageAr).toContain(code);
      expect(res.messageAr).toContain(MUDAD_JUSTIFICATION_CODES[code]);
    }

    // Invalid contracted salary <= 0 -> blocked
    const zeroContracted = validateMudadSalaryParity(0, 5000);
    expect(zeroContracted.valid).toBe(false);
    expect(zeroContracted.status).toBe("blocked");
  });
});

// ============================================================================
// 5. GCC REGIONAL STATUTORY CONNECTORS (AE & KW) WITH TRUTHFUL DEFAULTS
// ============================================================================

describe("Sprint 5 Track 2 — GCC_REGIONAL_CONNECTOR_CATALOG (AE & KW)", () => {
  it("lists all 5 regional connectors for AE and KW with truthful not_configured defaults", () => {
    expect(GCC_REGIONAL_CONNECTOR_CATALOG).toHaveLength(5);

    const aeConnectors = getRegionalStatutoryConnectorsByCountry("AE");
    expect(aeConnectors.map((c) => c.providerCode)).toEqual([
      "MOHRE_AE",
      "CBUAE_WPS",
      "GPSSA_AE",
    ]);
    expect(aeConnectors.map((c) => c.connectorType)).toEqual([
      "mohre_ae",
      "cbuae_wps",
      "gpssa_ae",
    ]);

    const kwConnectors = getRegionalStatutoryConnectorsByCountry("KW");
    expect(kwConnectors.map((c) => c.providerCode)).toEqual(["PAM_KW", "PIFSS_KW"]);
    expect(kwConnectors.map((c) => c.connectorType)).toEqual(["pam_kw", "pifss_kw"]);

    // Case-insensitive, whitespace-tolerant, 'all', undefined, and unmatched country behavior
    expect(getRegionalStatutoryConnectorsByCountry(" ae ").map((c) => c.providerCode)).toEqual([
      "MOHRE_AE",
      "CBUAE_WPS",
      "GPSSA_AE",
    ]);
    expect(getRegionalStatutoryConnectorsByCountry("all")).toHaveLength(5);
    expect(getRegionalStatutoryConnectorsByCountry()).toHaveLength(5);
    expect(getRegionalStatutoryConnectorsByCountry("XX")).toEqual([]);

    // Truthful defaultStatus & required credentials on every connector
    for (const connector of GCC_REGIONAL_CONNECTOR_CATALOG) {
      expect(connector.defaultStatus).toBe("not_configured");
      expect(connector.endpoint).toMatch(/^https:\/\//);
      expect(connector.supportedOperations.length).toBeGreaterThanOrEqual(2);
      expect(connector.requiredConfigFields).toEqual(["establishment_id", "api_key"]);

      // Empty credentials must fail truthful config validation
      const missingValidation = validateConnectorConfig(connector.connectorType, {});
      expect(missingValidation.isValid).toBe(false);
      expect(missingValidation.missingFields).toHaveLength(2);
      expect(missingValidation.message).toContain("BLOCKED — CREDENTIALS NOT CONFIGURED");

      // Providing establishment_id + api_key passes validation
      const validValidation = validateConnectorConfig(connector.connectorType, {
        establishment_id: "EST-9001",
        api_key: "live-secret-token",
      });
      expect(validValidation.isValid).toBe(true);
      expect(validValidation.missingFields).toEqual([]);
    }
  });
});

// ============================================================================
// 6. UI WIRING: Ksa2026ComplianceRadarPanel.tsx & CountryPacksView.tsx
// ============================================================================

describe("Sprint 5 Track 2 — Ksa2026ComplianceRadarPanel & CountryPacksView Wiring", () => {
  it("renders Ksa2026ComplianceRadarPanel live with risks, 5 SSOC sector rows, class switcher, and 7 Saudi banks", () => {
    mockUseApp.mockReturnValue({
      company: { crNumber: "1010456789" },
      employees: [
        {
          id: "emp-1",
          status: "active",
          nationality: "SA",
          nationalIdOrIqama: "1098765432",
          sector: "engineering",
          departmentName: "الهندسة",
          jobTitleAr: "مهندس برمجيات",
          basicSalary: 3200,
          housingAllowance: 500,
          totalSalary: 3700,
          iban: "",
          qiwaContractNo: "",
          isGosiEnrolled: false,
          probationDays: 90,
        },
        {
          id: "emp-2",
          status: "active",
          nationality: "EG",
          nationalIdOrIqama: "2098765432",
          sector: "admin_support",
          departmentName: "الموارد البشرية",
          jobTitleEn: "HR Coordinator",
          basicSalary: 5000,
          housingAllowance: 1000,
          totalSalary: 6000,
          iban: VALID_SAUDI_IBAN,
          qiwaContractNo: "QW-2026-001",
          isGosiEnrolled: true,
          probationDays: 60,
        },
      ],
      employeeDocs: [
        {
          id: "doc-1",
          employeeId: "emp-2",
          status: "expired",
          expiryDate: "2025-12-01",
        },
      ],
      payrollDetails: [
        {
          id: "pd-1",
          employeeId: "emp-2",
          grossSalary: 6000,
          totalDeductions: 3500, // 58.33% > 50% Article 93 breach
        },
      ],
    });

    const html = renderToStaticMarkup(
      React.createElement(Ksa2026ComplianceRadarPanel, {
        onOpenWpsModal: vi.fn(),
      }),
    );

    expect(html).toContain('data-testid="ksa-2026-compliance-radar"');
    expect(html).toContain('data-testid="ksa-compliance-score"');
    expect(html).toContain('data-testid="ksa-fine-exposure"');

    // Establishment class buttons A / B / C
    expect(html).toContain('data-testid="establishment-class-A"');
    expect(html).toContain('data-testid="establishment-class-B"');
    expect(html).toContain('data-testid="establishment-class-C"');

    // Active risk cards for expired docs, Article 93, SSOC admin_support, GOSI, WPS IBAN, Qiwa, low Saudi wage
    expect(html).toContain('data-testid="risk-card-MHRSD_EXPIRED_DOCS"');
    expect(html).toContain('data-testid="risk-card-MHRSD_ARTICLE_93_DEDUCTION_CAP"');
    expect(html).toContain('data-testid="risk-card-MHRSD_SSOC_QUOTA_ADMIN_SUPPORT"');
    expect(html).toContain('data-testid="risk-card-MHRSD_GOSI_UNREGISTERED"');
    expect(html).toContain('data-testid="risk-card-MHRSD_WPS_MISSING_IBAN"');
    expect(html).toContain('data-testid="risk-card-MHRSD_QIWA_UNAUTHENTICATED_CONTRACT"');
    expect(html).toContain('data-testid="risk-card-MHRSD_NITAQAT_LOW_SAUDI_WAGE"');

    // All 5 SSOC sector rows
    for (const sectorKey of Object.keys(SSOC_2026_SECTOR_QUOTAS)) {
      expect(html).toContain(`data-testid="ssoc-row-${sectorKey}"`);
    }

    // All 7 Saudi Bank WPS selector buttons
    for (const bankKey of Object.keys(SAUDI_BANK_WPS_TEMPLATES)) {
      expect(html).toContain(`data-testid="saudi-wps-bank-${bankKey}"`);
    }
    expect(html).toContain("WPS_RJHI_1010456789_");
  });

  it("renders clean 100% compliant state with 0 SAR exposure when workforce has no violations", () => {
    mockUseApp.mockReturnValue({
      company: { crNumber: "7009876543" },
      employees: [
        {
          id: "clean-1",
          status: "active",
          nationality: "SA",
          nationalIdOrIqama: "1098765432",
          sector: "admin_support",
          basicSalary: 8000,
          housingAllowance: 2000,
          totalSalary: 10000,
          iban: VALID_SAUDI_IBAN,
          qiwaContractNo: "QW-2026-999",
          isGosiEnrolled: true,
          probationDays: 60,
        },
      ],
      employeeDocs: [],
      payrollDetails: [
        {
          id: "pd-clean",
          employeeId: "clean-1",
          grossSalary: 10000,
          totalDeductions: 975,
        },
      ],
    });

    const html = renderToStaticMarkup(React.createElement(Ksa2026ComplianceRadarPanel));
    expect(html).toContain('data-testid="ksa-2026-compliance-radar"');
    expect(html).toContain("100%");
    expect(html).toContain("0 ر.س");
    expect(html).toContain("لا توجد مخالفات نظامية مرصودة حالياً");
  });

  it("wires Ksa2026ComplianceRadarPanel inside CountryPacksView.tsx overview tab for SA / all", () => {
    expect(ksaRadarPanelSource).toContain('data-testid="ksa-2026-compliance-radar"');
    expect(ksaRadarPanelSource).toContain("evaluateMhrsdViolationRisks");
    expect(ksaRadarPanelSource).toContain("evaluateSsocSectorQuotas");
    expect(ksaRadarPanelSource).toContain("resolveEstablishmentClass");
    expect(ksaRadarPanelSource).toContain("SAUDI_BANK_WPS_TEMPLATES");

    expect(countryPacksViewSource).toContain(
      'import { Ksa2026ComplianceRadarPanel } from "./Ksa2026ComplianceRadarPanel";',
    );
    expect(countryPacksViewSource).toContain(
      '(selectedCountry === "all" || selectedCountry === "SA")',
    );
    expect(countryPacksViewSource).toContain("<Ksa2026ComplianceRadarPanel");
    expect(countryPacksViewSource).toContain("onOpenWpsModal={() => setWpsModalOpen(true)}");
  });
});
