import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  SAUDI_GOSI_WAGE_CEILING,
  calculateEmployeePayroll,
  computePayrollVariance,
  evaluateArticle93DeductionCap,
  resolveSaudiGosiRates,
} from "../lib/utils/payroll-calculator";
import { calculateEOSB } from "../lib/utils/eosb-calculator";
import { employeePeriodSalary, payrollPeriod } from "../lib/business/payroll-period";
import {
  calculateBahrainSocialInsurance,
  calculateEOSByCountry,
  calculateEgyptPayrollTax,
  calculateEgyptSocialInsurance,
  calculateKuwaitSocialInsurance,
  calculateOmanSocialInsurance,
  calculateQatarSocialInsurance,
  calculateUaeSocialInsurance,
  generateCountryWpsPackage,
} from "../lib/domains/country-packs";
import {
  parseValidDate,
  roundHalfUp,
  sanitizeNonNegativeNumber,
} from "../lib/domains/country-packs/numeric-guards";

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

describe("Sprint 4 Golden Payroll Suite (GTC-01..GTC-10 — 7 Countries)", () => {
  it("GTC-01: SA Legacy GOSI (9.75%/11.75%) + Article 107 overtime", () => {
    const schedule = resolveSaudiGosiRates("legacy", "2026-06-30");
    expect(schedule).toEqual({
      track: "legacy",
      pensionRate: 0.09,
      sanedRate: 0.0075,
      hazardsRate: 0.02,
      employeeRate: 0.0975,
      employerRate: 0.1175,
      wageCeiling: SAUDI_GOSI_WAGE_CEILING,
    });

    const result = calculateEmployeePayroll({
      basicSalary: 12000,
      housingAllowance: 3000,
      transportAllowance: 1000,
      otherAllowances: 0,
      calculationBasis: "fixed_30_days",
      daysInMonth: 30,
      overtimeHours: 12,
      isSaudiNational: true,
      gosiScheme: "legacy",
      payrollDate: "2026-06-30",
    });

    expect(result.grossSalary).toBe(16000);
    expect(result.dailyRate).toBe(533.33);
    expect(result.hourlyRate).toBe(66.67);
    expect(result.overtimeAmount).toBe(1100.04);
    expect(result.gosiEmployee).toBe(1462.5);
    expect(result.gosiEmployer).toBe(1762.5);
    expect(result.totalEarnings).toBe(17100.04);
    expect(result.totalDeductions).toBe(1462.5);
    expect(result.netSalary).toBe(15637.54);
  });

  it("GTC-02: SA new_1445 Dual-Track GOSI progressive step-ups (2025..2028+) & 45,000 SAR ceiling", () => {
    expect(SAUDI_GOSI_WAGE_CEILING).toBe(45000);

    // Rate step-up schedule across all effective boundaries
    expect(resolveSaudiGosiRates("new_1445", "2025-06-30")).toMatchObject({
      pensionRate: 0.09,
      employeeRate: 0.0975,
      employerRate: 0.1175,
      wageCeiling: 45000,
    });
    expect(resolveSaudiGosiRates("new_1445", "2025-07-01")).toMatchObject({
      pensionRate: 0.095,
      employeeRate: 0.1025,
      employerRate: 0.1225,
      wageCeiling: 45000,
    });
    expect(resolveSaudiGosiRates("new_1445", "2026-07-01")).toMatchObject({
      pensionRate: 0.1,
      employeeRate: 0.1075,
      employerRate: 0.1275,
      wageCeiling: 45000,
    });
    expect(resolveSaudiGosiRates("new_1445", "2027-07-01")).toMatchObject({
      pensionRate: 0.105,
      employeeRate: 0.1125,
      employerRate: 0.1325,
      wageCeiling: 45000,
    });
    expect(resolveSaudiGosiRates("new_1445", "2028-07-01")).toMatchObject({
      pensionRate: 0.11,
      employeeRate: 0.1175,
      employerRate: 0.1375,
      wageCeiling: 45000,
    });

    const baseInput = {
      basicSalary: 40000,
      housingAllowance: 10000, // basic + housing = 50,000 -> capped at 45,000
      transportAllowance: 2000,
      otherAllowances: 0,
      calculationBasis: "fixed_30_days" as const,
      daysInMonth: 31,
      isSaudiNational: true,
      gosiTrack: "new_1445" as const,
    };

    // Main GTC-02 case: July 2026 (10.75% / 12.75% on 45,000 ceiling)
    const july2026 = calculateEmployeePayroll({ ...baseInput, asOfDate: "2026-07-31" });
    expect(july2026.grossSalary).toBe(52000);
    expect(july2026.gosiEmployee).toBe(4837.5);
    expect(july2026.gosiEmployer).toBe(5737.5);
    expect(july2026.totalDeductions).toBe(4837.5);
    expect(july2026.netSalary).toBe(47162.5);

    // Pre-step-up boundary: June 2026 (10.25% / 12.25%)
    const june2026 = calculateEmployeePayroll({ ...baseInput, asOfDate: "2026-06-30" });
    expect(june2026.gosiEmployee).toBe(4612.5);
    expect(june2026.gosiEmployer).toBe(5512.5);
    expect(june2026.netSalary).toBe(47387.5);

    // July 2027 step-up (11.25% / 13.25%)
    const july2027 = calculateEmployeePayroll({ ...baseInput, asOfDate: "2027-07-31" });
    expect(july2027.gosiEmployee).toBe(5062.5);
    expect(july2027.gosiEmployer).toBe(5962.5);
    expect(july2027.netSalary).toBe(46937.5);

    // Final statutory step-up: July 2028+ (11.75% / 13.75%)
    const july2028 = calculateEmployeePayroll({ ...baseInput, asOfDate: "2028-07-31" });
    expect(july2028.gosiEmployee).toBe(5287.5);
    expect(july2028.gosiEmployer).toBe(6187.5);
    expect(july2028.netSalary).toBe(46712.5);
  });

  it("GTC-03: SA Expat (0% employee GOSI, 2% employer hazards) + mid-month hire proration", () => {
    const period = payrollPeriod({ year: 2026, month: 6, periodCalculationMode: "full_month" });
    const prorated = employeePeriodSalary(
      period,
      { hire_date: "2026-06-16", exit_date: null, basic_salary: 9000 },
      [
        {
          effective_from: "2026-06-16",
          basic_salary: 9000,
          housing_allowance: 2250,
          transport_allowance: 750,
          other_allowances: 0,
        },
      ],
      "fixed_30_days",
      2,
    );

    expect(prorated).not.toBeNull();
    expect(prorated!.eligibleDays).toBe(15);
    expect(prorated!.weight).toBeCloseTo(0.5, 10);
    expect(prorated!.earned).toEqual([4500, 1125, 375, 0]);
    expect(prorated!.nominal).toEqual([9000, 2250, 750, 0]);

    // Prorated earnings calculation
    const earnedCalc = calculateEmployeePayroll({
      basicSalary: prorated!.earned[0],
      housingAllowance: prorated!.earned[1],
      transportAllowance: prorated!.earned[2],
      otherAllowances: prorated!.earned[3],
      calculationBasis: "fixed_30_days",
      daysInMonth: 30,
      isSaudiNational: false,
      payrollDate: "2026-06-30",
    });
    expect(earnedCalc.grossSalary).toBe(6000);
    expect(earnedCalc.gosiEmployee).toBe(0);
    expect(earnedCalc.gosiEmployer).toBe(112.5);
    expect(earnedCalc.totalDeductions).toBe(0);
    expect(earnedCalc.netSalary).toBe(6000);

    // Nominal full-month GOSI hazard basis (used by computePayrollRun for hire-month GOSI rule)
    const nominalCalc = calculateEmployeePayroll({
      basicSalary: prorated!.nominal[0],
      housingAllowance: prorated!.nominal[1],
      transportAllowance: prorated!.nominal[2],
      otherAllowances: prorated!.nominal[3],
      calculationBasis: "fixed_30_days",
      daysInMonth: 30,
      isSaudiNational: false,
      payrollDate: "2026-06-30",
    });
    expect(nominalCalc.gosiEmployee).toBe(0);
    expect(nominalCalc.gosiEmployer).toBe(225);
  });

  it("GTC-04: SA Article 93 50% deduction cap blocker (OK <=50%, BLOCK >50%) & zero net floor", () => {
    // GTC-04a: >50% deductions (61.42%)
    const overCapPayroll = calculateEmployeePayroll({
      basicSalary: 8000,
      housingAllowance: 2000,
      transportAllowance: 0,
      otherAllowances: 0,
      calculationBasis: "fixed_30_days",
      daysInMonth: 30,
      absenceDays: 8,
      loanInstallment: 2000,
      penaltiesAmount: 500,
      isSaudiNational: true,
      gosiScheme: "legacy",
      payrollDate: "2026-06-30",
    });

    expect(overCapPayroll.grossSalary).toBe(10000);
    expect(overCapPayroll.dailyRate).toBe(333.33);
    expect(overCapPayroll.absenceDeduction).toBe(2666.64);
    expect(overCapPayroll.gosiEmployee).toBe(975);
    expect(overCapPayroll.gosiEmployer).toBe(1175);
    expect(overCapPayroll.loanDeduction).toBe(2000);
    expect(overCapPayroll.penaltiesDeduction).toBe(500);
    expect(overCapPayroll.totalDeductions).toBe(6141.64);
    expect(overCapPayroll.netSalary).toBe(3858.36);

    const blockedCheck = evaluateArticle93DeductionCap(
      overCapPayroll.grossSalary,
      overCapPayroll.totalDeductions,
    );
    expect(blockedCheck.maxAllowedDeduction).toBe(5000);
    expect(blockedCheck.deductionRatioPercent).toBe(61.42);
    expect(blockedCheck.exceedsStatutoryCap).toBe(true);
    expect(blockedCheck.severity).toBe("BLOCK");
    expect(blockedCheck.ruleCode).toBe("SA_LABOR_LAW_ARTICLE_93");

    // Exact 50% boundary -> OK
    const exactCapCheck = evaluateArticle93DeductionCap(10000, 5000);
    expect(exactCapCheck.maxAllowedDeduction).toBe(5000);
    expect(exactCapCheck.deductionRatioPercent).toBe(50);
    expect(exactCapCheck.exceedsStatutoryCap).toBe(false);
    expect(exactCapCheck.severity).toBe("OK");

    // Just above 50% -> BLOCK
    const slightlyOverCheck = evaluateArticle93DeductionCap(10000, 5000.01);
    expect(slightlyOverCheck.exceedsStatutoryCap).toBe(true);
    expect(slightlyOverCheck.severity).toBe("BLOCK");

    // GTC-04b: Deductions exceeding 100% clamp netSalary to 0.00
    const over100Payroll = calculateEmployeePayroll({
      basicSalary: 8000,
      housingAllowance: 2000,
      transportAllowance: 0,
      otherAllowances: 0,
      calculationBasis: "fixed_30_days",
      daysInMonth: 30,
      absenceDays: 25,
      loanInstallment: 2000,
      isSaudiNational: true,
      gosiScheme: "legacy",
      payrollDate: "2026-06-30",
    });
    expect(over100Payroll.totalDeductions).toBe(11308.25);
    expect(over100Payroll.netSalary).toBe(0);
    expect(
      evaluateArticle93DeductionCap(over100Payroll.grossSalary, over100Payroll.totalDeductions)
        .severity,
    ).toBe("BLOCK");
  });

  it("GTC-05: SA EOSB Resignation (6 yrs -> 2/3) vs Employer Termination (100%) and Art. 85 tiers", () => {
    // GTC-05a: Resignation at 6 years -> 2/3 of 42,000 = 28,000
    const res6 = calculateEOSB({
      totalMonthlyWage: 12000,
      startDate: "2020-08-01",
      endDate: "2026-08-01",
      separationType: "resignation",
      unpaidLeaveDays: 0,
    });
    expect(res6.totalServiceYearsDecimal).toBe(6);
    expect(res6.baseEOSB).toBe(42000);
    expect(res6.resignationMultiplier).toBe(66.7);
    expect(res6.finalEOSBAmount).toBe(28000);

    // GTC-05b: Employer termination at 6 years -> 100% = 42,000
    const term6 = calculateEOSB({
      totalMonthlyWage: 12000,
      startDate: "2020-08-01",
      endDate: "2026-08-01",
      separationType: "termination_by_employer",
      unpaidLeaveDays: 0,
    });
    expect(term6.baseEOSB).toBe(42000);
    expect(term6.resignationMultiplier).toBe(100);
    expect(term6.finalEOSBAmount).toBe(42000);

    // GTC-05c: Resignation < 2 years -> 0%
    const res15 = calculateEOSB({
      totalMonthlyWage: 12000,
      startDate: "2025-02-01",
      endDate: "2026-08-01",
      separationType: "resignation",
    });
    expect(res15.baseEOSB).toBe(9000);
    expect(res15.resignationMultiplier).toBe(0);
    expect(res15.finalEOSBAmount).toBe(0);

    // GTC-05d: Resignation 2..5 years (3 yrs) -> 1/3 = 6,000
    const res3 = calculateEOSB({
      totalMonthlyWage: 12000,
      startDate: "2023-08-01",
      endDate: "2026-08-01",
      separationType: "resignation",
    });
    expect(res3.baseEOSB).toBe(18000);
    expect(res3.resignationMultiplier).toBe(33.3);
    expect(res3.finalEOSBAmount).toBe(6000);

    // GTC-05e: Resignation >= 10 years (10 yrs) -> 100% = 90,000
    const res10 = calculateEOSB({
      totalMonthlyWage: 12000,
      startDate: "2016-08-01",
      endDate: "2026-08-01",
      separationType: "resignation",
    });
    expect(res10.baseEOSB).toBe(90000);
    expect(res10.resignationMultiplier).toBe(100);
    expect(res10.finalEOSBAmount).toBe(90000);

    // Cross-check country-packs EOS engine for SA employer termination & >=10y resignation
    const countryTerm6 = calculateEOSByCountry(
      "SA",
      "2020-08-01",
      "2026-08-01",
      12000,
      "termination_by_employer",
    );
    expect(countryTerm6.currencyCode).toBe("SAR");
    expect(countryTerm6.finalEOSAmount).toBe(42000);
  });

  it("GTC-06: Egypt (EG) NOSI social insurance + martyrs/emergency funds + progressive income tax", () => {
    const grossWage = 20000;
    const si = calculateEgyptSocialInsurance(grossWage);
    expect(si.ruleVersion).toBe("EG-2024-V1");
    expect(si.insurableWage).toBe(12600);
    expect(si.employeeContribution).toBe(1386);
    expect(si.martyrsFund).toBe(6.3);
    expect(si.totalEmployeeDeduction).toBe(1392.3);
    expect(si.employerContribution).toBe(2362.5);
    expect(si.emergencyFund).toBe(126);
    expect(si.totalEmployerCost).toBe(2488.5);

    const tax = calculateEgyptPayrollTax(grossWage, {
      socialInsuranceDeductionMonthly: si.employeeContribution,
    });
    expect(tax.personalExemption).toBe(20000);
    expect(tax.taxableNetAnnual).toBe(203368);
    expect(tax.annualTax).toBe(30507.8);
    expect(tax.monthlyTax).toBe(2542.32);
    expect(tax.effectiveRate).toBe(13.66);

    const netPay = roundHalfUp(grossWage - si.totalEmployeeDeduction - tax.monthlyTax, 2);
    expect(netPay).toBe(16065.38);
  });

  it("GTC-07: UAE (AE) GPSSA (11%/15%, 70k cap) & expat EOSB 24-month cap", () => {
    // GTC-07a: Emirati within cap
    const emiratiInCap = calculateUaeSocialInsurance(25000, true);
    expect(emiratiInCap).toEqual({
      insurableWage: 25000,
      employeeContribution: 2750,
      employerContribution: 3750,
      totalEmployeeDeduction: 2750,
    });
    expect(roundHalfUp(25000 - emiratiInCap.totalEmployeeDeduction, 2)).toBe(22250);

    // GTC-07b: Emirati above 70,000 AED cap
    const emiratiAboveCap = calculateUaeSocialInsurance(85000, true);
    expect(emiratiAboveCap).toEqual({
      insurableWage: 70000,
      employeeContribution: 7700,
      employerContribution: 10500,
      totalEmployeeDeduction: 7700,
    });
    expect(roundHalfUp(85000 - emiratiAboveCap.totalEmployeeDeduction, 2)).toBe(77300);

    // GTC-07c: UAE Expat (0% GPSSA)
    const expat = calculateUaeSocialInsurance(25000, false);
    expect(expat).toEqual({
      insurableWage: 0,
      employeeContribution: 0,
      employerContribution: 0,
      totalEmployeeDeduction: 0,
    });

    // GTC-07d: UAE Expat EOSB 6 years (uncapped)
    const eos6 = calculateEOSByCountry(
      "AE",
      "2020-01-01",
      "2026-01-01",
      15000,
      "termination_by_employer",
    );
    expect(eos6.currencyCode).toBe("AED");
    expect(eos6.decimalPrecision).toBe(2);
    expect(eos6.finalEOSAmount).toBe(67500);

    // GTC-07e: UAE Expat EOSB 30 years -> capped at 24 months (360,000 AED)
    const eos30 = calculateEOSByCountry(
      "AE",
      "1996-01-01",
      "2026-01-01",
      15000,
      "termination_by_employer",
    );
    expect(eos30.finalEOSAmount).toBe(360000);
  });

  it("GTC-08: Kuwait (KW) PIFSS (10.5%/11.5%, 3-decimal KWD) & EOSB resignation tiers + 18-month cap", () => {
    // GTC-08a: HALF_UP .xxx5 rounding check in 3-decimal KWD
    const kuwaitiHalfUp = calculateKuwaitSocialInsurance(1850.5, true);
    expect(kuwaitiHalfUp).toEqual({
      insurableWage: 1850.5,
      employeeContribution: 194.303,
      employerContribution: 212.808,
      totalEmployeeDeduction: 194.303,
    });
    expect(roundHalfUp(1850.5 - kuwaitiHalfUp.totalEmployeeDeduction, 3)).toBe(1656.197);

    // GTC-08b: Above 2,750.000 KWD cap
    const kuwaitiCapped = calculateKuwaitSocialInsurance(3500, true);
    expect(kuwaitiCapped).toEqual({
      insurableWage: 2750,
      employeeContribution: 288.75,
      employerContribution: 316.25,
      totalEmployeeDeduction: 288.75,
    });
    expect(roundHalfUp(3500 - kuwaitiCapped.totalEmployeeDeduction, 3)).toBe(3211.25);

    // GTC-08c: Expat (0% PIFSS)
    expect(calculateKuwaitSocialInsurance(1850.5, false)).toEqual({
      insurableWage: 0,
      employeeContribution: 0,
      employerContribution: 0,
      totalEmployeeDeduction: 0,
    });

    // GTC-08d..08g: EOSB resignation tiers (lastWageBasis = 1,200.000 KWD)
    const eos2 = calculateEOSByCountry("KW", "2024-01-01", "2026-01-01", 1200, "resignation");
    expect(eos2.currencyCode).toBe("KWD");
    expect(eos2.decimalPrecision).toBe(3);
    expect(eos2.baseEOS).toBe(1200);
    expect(eos2.resignationMultiplier).toBe(0);
    expect(eos2.finalEOSAmount).toBe(0);

    const eos4 = calculateEOSByCountry("KW", "2022-01-01", "2026-01-01", 1200, "resignation");
    expect(eos4.baseEOS).toBe(2400);
    expect(eos4.resignationMultiplier).toBe(0.5);
    expect(eos4.finalEOSAmount).toBe(1200);

    const eos7 = calculateEOSByCountry("KW", "2019-01-01", "2026-01-01", 1200, "resignation");
    expect(eos7.baseEOS).toBe(5400);
    expect(eos7.resignationMultiplier).toBe(0.6667);
    expect(eos7.finalEOSAmount).toBe(3600.18);

    const eos12 = calculateEOSByCountry("KW", "2014-01-01", "2026-01-01", 1200, "resignation");
    expect(eos12.baseEOS).toBe(11400);
    expect(eos12.resignationMultiplier).toBe(1);
    expect(eos12.finalEOSAmount).toBe(11400);

    // GTC-08h: 18-month cap (18 * 1,200 = 21,600.000 KWD)
    const eos25 = calculateEOSByCountry(
      "KW",
      "2001-01-01",
      "2026-01-01",
      1200,
      "termination_by_employer",
    );
    expect(eos25.baseEOS).toBe(21600);
    expect(eos25.finalEOSAmount).toBe(21600);
  });

  it("GTC-09: Qatar (QA, 2-decimal QAR) & Bahrain (BH, 3-decimal BHD) social insurance & EOSB", () => {
    // GTC-09a & 09b: Qatar GRSIA (7%/14% national, 0% expat)
    const qatari = calculateQatarSocialInsurance(25000, true);
    expect(qatari).toEqual({
      insurableWage: 25000,
      employeeContribution: 1750,
      employerContribution: 3500,
      totalEmployeeDeduction: 1750,
    });
    expect(roundHalfUp(25000 - qatari.totalEmployeeDeduction, 2)).toBe(23250);

    const qatarExpat = calculateQatarSocialInsurance(18000, false);
    expect(qatarExpat).toEqual({
      insurableWage: 0,
      employeeContribution: 0,
      employerContribution: 0,
      totalEmployeeDeduction: 0,
    });

    // GTC-09c: Qatar EOSB (3 weeks / year = 21/30) + resignation <2 yrs = 0
    const qaEos5 = calculateEOSByCountry(
      "QA",
      "2021-01-01",
      "2026-01-01",
      15000,
      "termination_by_employer",
    );
    expect(qaEos5.currencyCode).toBe("QAR");
    expect(qaEos5.decimalPrecision).toBe(2);
    expect(qaEos5.finalEOSAmount).toBe(52500);

    const qaEosResign1 = calculateEOSByCountry("QA", "2025-01-01", "2026-01-01", 15000, "resignation");
    expect(qaEosResign1.finalEOSAmount).toBe(0);

    // GTC-09d: Bahraini within cap (8%/16%, 3 decimals)
    const bahraini = calculateBahrainSocialInsurance(1750.25, true);
    expect(bahraini).toEqual({
      insurableWage: 1750.25,
      employeeContribution: 140.02,
      employerContribution: 280.04,
      totalEmployeeDeduction: 140.02,
    });
    expect(roundHalfUp(1750.25 - bahraini.totalEmployeeDeduction, 3)).toBe(1610.23);

    // GTC-09e: Bahraini above 4,000.000 BHD cap
    const bahrainiCapped = calculateBahrainSocialInsurance(5000, true);
    expect(bahrainiCapped).toEqual({
      insurableWage: 4000,
      employeeContribution: 320,
      employerContribution: 640,
      totalEmployeeDeduction: 320,
    });
    expect(roundHalfUp(5000 - bahrainiCapped.totalEmployeeDeduction, 3)).toBe(4680);

    // GTC-09f: Bahrain expat (1%/3%, HALF_UP .xxx5 rounding)
    const bahrainExpat = calculateBahrainSocialInsurance(1250.55, false);
    expect(bahrainExpat).toEqual({
      insurableWage: 1250.55,
      employeeContribution: 12.506,
      employerContribution: 37.517,
      totalEmployeeDeduction: 12.506,
    });
    expect(roundHalfUp(1250.55 - bahrainExpat.totalEmployeeDeduction, 3)).toBe(1238.044);

    // GTC-09g: Bahrain EOSB Art. 116 (0.5m first 3 yrs + 1m thereafter)
    const bhEos5 = calculateEOSByCountry(
      "BH",
      "2021-01-01",
      "2026-01-01",
      1200,
      "termination_by_employer",
    );
    expect(bhEos5.currencyCode).toBe("BHD");
    expect(bhEos5.decimalPrecision).toBe(3);
    expect(bhEos5.finalEOSAmount).toBe(4200);
  });

  it("GTC-10: Oman (OM, 3-decimal OMR) & defensive 0 / NaN / Infinity / invalid date / WPS guards", () => {
    // GTC-10a: Omani within 3,000 OMR cap (8%/14%)
    const omani = calculateOmanSocialInsurance(1875.5, true);
    expect(omani).toEqual({
      insurableWage: 1875.5,
      employeeContribution: 150.04,
      employerContribution: 262.57,
      totalEmployeeDeduction: 150.04,
    });
    expect(roundHalfUp(1875.5 - omani.totalEmployeeDeduction, 3)).toBe(1725.46);

    // GTC-10b: Omani above 3,000.000 OMR cap
    const omaniCapped = calculateOmanSocialInsurance(4200, true);
    expect(omaniCapped).toEqual({
      insurableWage: 3000,
      employeeContribution: 240,
      employerContribution: 420,
      totalEmployeeDeduction: 240,
    });
    expect(roundHalfUp(4200 - omaniCapped.totalEmployeeDeduction, 3)).toBe(3960);

    // GTC-10c: Oman expat (0% employee / 1% employer work injury, HALF_UP .xxx5)
    const omanExpat = calculateOmanSocialInsurance(1455.55, false);
    expect(omanExpat).toEqual({
      insurableWage: 1455.55,
      employeeContribution: 0,
      employerContribution: 14.556,
      totalEmployeeDeduction: 0,
    });
    expect(roundHalfUp(1455.55 - omanExpat.totalEmployeeDeduction, 3)).toBe(1455.55);

    // GTC-10d: Oman EOSB Art. 61 (1 full month per year)
    const omEos4 = calculateEOSByCountry(
      "OM",
      "2022-01-01",
      "2026-01-01",
      1200,
      "termination_by_employer",
    );
    expect(omEos4.currencyCode).toBe("OMR");
    expect(omEos4.decimalPrecision).toBe(3);
    expect(omEos4.finalEOSAmount).toBe(4800);

    // GTC-10e & 10f: Zero, NaN, negative, and Infinity never inflate to minBasis or leak NaN
    const zeroResult = {
      insurableWage: 0,
      employeeContribution: 0,
      employerContribution: 0,
      totalEmployeeDeduction: 0,
    };
    expect(calculateOmanSocialInsurance(0, true)).toEqual(zeroResult);
    expect(calculateOmanSocialInsurance(Number.NaN, true)).toEqual(zeroResult);
    expect(calculateOmanSocialInsurance(-500, true)).toEqual(zeroResult);
    expect(calculateOmanSocialInsurance(Number.POSITIVE_INFINITY, true)).toEqual(zeroResult);
    expect(sanitizeNonNegativeNumber(Number.NaN)).toBe(0);
    expect(sanitizeNonNegativeNumber(Number.NEGATIVE_INFINITY)).toBe(0);

    // GTC-10g: Negative zero normalization & non-finite safety
    expect(Object.is(roundHalfUp(-0, 3), 0)).toBe(true);
    expect(roundHalfUp(Number.NaN, 3)).toBe(0);
    expect(roundHalfUp(Number.POSITIVE_INFINITY, 3)).toBe(0);

    // GTC-10h: Invalid calendar rollover date rejected cleanly
    expect(parseValidDate("2026-02-31")).toBeNull();
    const invalidDateEos = calculateEOSByCountry("OM", "2026-02-31", "2026-06-30", 1200);
    expect(invalidDateEos.serviceYearsDecimal).toBe(0);
    expect(invalidDateEos.finalEOSAmount).toBe(0);

    // GTC-10i: Negative payroll values and out-of-range daysInMonth throw explicit errors
    expect(() =>
      calculateEmployeePayroll({
        basicSalary: -1,
        housingAllowance: 0,
        transportAllowance: 0,
        calculationBasis: "fixed_30_days",
        daysInMonth: 30,
      }),
    ).toThrow("Payroll values cannot be negative");
    expect(() =>
      calculateEmployeePayroll({
        basicSalary: 5000,
        housingAllowance: 0,
        transportAllowance: 0,
        calculationBasis: "fixed_30_days",
        daysInMonth: 32,
      }),
    ).toThrow("daysInMonth must be between 28 and 31");

    // GTC-10j: NaN salary components blocked in WPS package generation
    const wps = generateCountryWpsPackage(
      "OM",
      {
        employerId: "emp-co-om",
        employerName: "Al Andalus Oman LLC",
        establishmentNumber: "OM-CR-1001",
        payerIban: "OM120001000000000001234",
        payerBankCode: "BMUSOMRX",
        periodStart: "2026-06-01",
        periodEnd: "2026-06-30",
        valueDate: "2026-06-30",
      },
      [
        {
          employeeId: "e-nan-1",
          employeeNo: "OM-009",
          employeeName: "سالم الحارثي",
          nationalOrResidentId: "12345678",
          iban: "OM980001000000000005678",
          bankCode: "BMUSOMRX",
          basicSalary: Number.NaN,
          housingAllowance: 200,
          otherAllowances: 0,
          deductions: 0,
          netSalary: Number.NaN,
        },
      ],
    );
    expect(wps.validationPassed).toBe(false);
    expect(wps.blockedRecordCount).toBe(1);
    expect(wps.recordValidations[0]?.status).toBe("blocked");
    expect(wps.recordValidations[0]?.messages).toContain(
      "Invalid or negative salary component value in WPS record",
    );
  });
});

describe("Sprint 4: Monthly Payroll Variance Engine & PayrollView UI Contracts", () => {
  it("computes net delta, delta %, headcount delta, and flags >=10% swings, new hires, and exits", () => {
    const previousDetails = [
      { employeeId: "e1", employeeNo: "EMP-01", employeeName: "أحمد", netSalary: 10000 },
      { employeeId: "e2", employeeNo: "EMP-02", employeeName: "سارة", netSalary: 10000 },
      { employeeId: "e3", employeeNo: "EMP-03", employeeName: "خالد", netSalary: 10000 },
      { employeeId: "e4", employeeNo: "EMP-04", employeeName: "ليلى", netSalary: 8000 },
    ]; // previousTotalNet = 38,000, headcount = 4

    const currentDetails = [
      // +5% (below 10% threshold -> NOT flagged)
      { employeeId: "e1", employeeNo: "EMP-01", employeeName: "أحمد", netSalary: 10500 },
      // +15% -> flagged increase
      { employeeId: "e2", employeeNo: "EMP-02", employeeName: "سارة", netSalary: 11500 },
      // -20% -> flagged decrease
      { employeeId: "e3", employeeNo: "EMP-03", employeeName: "خالد", netSalary: 8000 },
      // e4 exited (-100%), e5 & e6 new hires (+100%)
      { employeeId: "e5", employeeNo: "EMP-05", employeeName: "عمر", netSalary: 9000 },
      { employeeId: "e6", employeeNo: "EMP-06", employeeName: "نورة", netSalary: 12000 },
    ]; // currentTotalNet = 51,000, headcount = 5

    const report = computePayrollVariance(currentDetails, previousDetails, 10);

    expect(report.previousTotalNet).toBe(38000);
    expect(report.currentTotalNet).toBe(51000);
    expect(report.totalNetDelta).toBe(13000);
    expect(report.totalNetDeltaPercent).toBe(34.21);
    expect(report.previousHeadcount).toBe(4);
    expect(report.currentHeadcount).toBe(5);
    expect(report.headcountDelta).toBe(1);
    expect(report.swingThresholdPercent).toBe(10);

    // e1 (+5%) must NOT be flagged
    expect(report.flaggedEmployees.find((e) => e.employeeId === "e1")).toBeUndefined();

    // Flagged employees: e4 (exited -100%), e5 (new_hire +100%), e6 (new_hire +100%), e3 (-20%), e2 (+15%)
    expect(report.flaggedEmployees).toHaveLength(5);
    expect(report.flaggedEmployees.find((e) => e.employeeId === "e2")).toMatchObject({
      deltaAmount: 1500,
      deltaPercent: 15,
      changeType: "increase",
    });
    expect(report.flaggedEmployees.find((e) => e.employeeId === "e3")).toMatchObject({
      deltaAmount: -2000,
      deltaPercent: -20,
      changeType: "decrease",
    });
    expect(report.flaggedEmployees.find((e) => e.employeeId === "e4")).toMatchObject({
      previousNet: 8000,
      currentNet: 0,
      deltaAmount: -8000,
      deltaPercent: -100,
      changeType: "exited",
    });
    expect(report.flaggedEmployees.find((e) => e.employeeId === "e5")).toMatchObject({
      previousNet: 0,
      currentNet: 9000,
      deltaAmount: 9000,
      deltaPercent: 100,
      changeType: "new_hire",
    });

    // Sorted descending by |deltaPercent|
    for (let i = 1; i < report.flaggedEmployees.length; i++) {
      expect(Math.abs(report.flaggedEmployees[i - 1].deltaPercent)).toBeGreaterThanOrEqual(
        Math.abs(report.flaggedEmployees[i].deltaPercent),
      );
    }
  });

  it("handles zero previous payroll cleanly without NaN or Infinity delta percent", () => {
    const report = computePayrollVariance(
      [{ employeeId: "e1", employeeName: "موظف جديد", netSalary: 10000 }],
      [],
    );
    expect(report.previousTotalNet).toBe(0);
    expect(report.currentTotalNet).toBe(10000);
    expect(report.totalNetDelta).toBe(10000);
    expect(report.totalNetDeltaPercent).toBeNull();
    expect(report.headcountDelta).toBe(1);
    expect(report.flaggedEmployees).toHaveLength(1);
    expect(report.flaggedEmployees[0].changeType).toBe("new_hire");
  });

  it("wires PayrollView.tsx to computePayrollVariance card and Article 93 pre-approval banner", () => {
    const payrollView = readSource("src/components/payroll/PayrollView.tsx");

    // Imports
    expect(payrollView).toContain("computePayrollVariance");
    expect(payrollView).toContain("evaluateArticle93DeductionCap");

    // Article 93 pre-approval compliance check & banner
    expect(payrollView).toContain(
      "check: evaluateArticle93DeductionCap(detail.grossSalary, detail.totalDeductions)",
    );
    expect(payrollView).toContain(
      "فحص الامتثال قبل الاعتماد — مخالفة المادة 93 (تجاوز سقف الاستقطاع 50%)",
    );

    // Collapsible Monthly Payroll Variance card
    expect(payrollView).toContain(
      "computePayrollVariance(selectedRunDetails, previousRunDetails, 10)",
    );
    expect(payrollView).toContain("تحليل التباين الشهري مقارنة بالمسير السابق (Payroll Variance)");
    expect(payrollView).toContain("صافي الفارق:");
    expect(payrollView).toContain("تغير العدد:");
    expect(payrollView).toContain("تذبذب ≥ 10%:");
  });
});
