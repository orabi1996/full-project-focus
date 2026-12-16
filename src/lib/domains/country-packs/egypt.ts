// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// PROMPT 34: PRODUCTION COUNTRY PACK — EGYPT (EG)
// src/lib/domains/country-packs/egypt.ts
// ============================================================================

import { roundHalfUp, sanitizeNonNegativeNumber } from "./numeric-guards";

export interface StatutoryRuleMetadata {
  ruleCode: string;
  sourceAuthority: string;
  sourceTitle: string;
  publicationRef: string;
  sourceUrl?: string;
  effectiveFrom: string;
  effectiveTo?: string;
  verifiedAt: string;
  ruleVersion: string;
  notes?: string;
}

export const EGYPT_SOURCES: Record<string, StatutoryRuleMetadata> = {
  socialInsurance: {
    ruleCode: "EG_NOSI_LAW_148",
    sourceAuthority: "الهيئة القومية للتأمين الاجتماعي (NOSI)",
    sourceTitle: "قانون التأمينات الاجتماعية والمعاشات رقم 148 لسنة 2019",
    publicationRef: "الجريدة الرسمية - العدد 33 مكرر (أ) بتاريخ 19 أغسطس 2019",
    sourceUrl: "https://www.nosi.gov.eg",
    effectiveFrom: "2020-01-01",
    verifiedAt: "2026-01-01T00:00:00Z",
    ruleVersion: "EG-NOSI-2024.1",
    notes: "الحد الأدنى لأجر الاشتراك 2,000 ج.م والحد الأقصى 12,600 ج.م لعام 2024 ومحدث وفق قرارات مجلس إدارة الهيئة.",
  },
  socialInsurance2026: {
    ruleCode: "EG_NOSI_LAW_148_2026",
    sourceAuthority: "الهيئة القومية للتأمين الاجتماعي (NOSI)",
    sourceTitle: "قرار الهيئة القومية للتأمين الاجتماعي برفع حدي أجر الاشتراك التأميني لعام 2026 (قانون 148 لسنة 2019)",
    publicationRef: "قرار مجلس إدارة الهيئة القومية للتأمين الاجتماعي الساري اعتباراً من 1 يناير 2026",
    sourceUrl: "https://www.nosi.gov.eg",
    effectiveFrom: "2026-01-01",
    verifiedAt: "2026-01-01T00:00:00Z",
    ruleVersion: "EG-2026-V1",
    notes: "الحد الأدنى لأجر الاشتراك 2,700 ج.م والحد الأقصى 16,700 ج.م لعام 2026 (نسب الاشتراك 11% موظف و18.75% صاحب عمل).",
  },
  incomeTax: {
    ruleCode: "EG_ETA_LAW_7",
    sourceAuthority: "مصلحة الضرائب المصرية (ETA)",
    sourceTitle: "قانون تعديل بعض أحكام قانون الضريبة على الدخل رقم 7 لسنة 2024",
    publicationRef: "الجريدة الرسمية - العدد 8 مكرر (ب) بتاريخ 25 فبراير 2024",
    sourceUrl: "https://www.eta.gov.eg",
    effectiveFrom: "2024-03-01",
    verifiedAt: "2026-01-01T00:00:00Z",
    ruleVersion: "EG-TAX-2024.1",
    notes: "حد الإعفاء الشخصي السنوي 20,000 ج.م والشرائح تصاعدية من 0% حتى 27.5%.",
  },
  laborLaw: {
    ruleCode: "EG_MOL_LAW_14_2025",
    sourceAuthority: "وزارة العمل المصرية (MOL)",
    sourceTitle: "قانون العمل المصري رقم 14 لسنة 2025 (المحدّث لقانون العمل الموحد رقم 12 لسنة 2003)",
    publicationRef: "الجريدة الرسمية - قانون 12 لسنة 2003 وتعديله بقانون العمل رقم 14 لسنة 2025",
    sourceUrl: "https://www.manpower.gov.eg",
    effectiveFrom: "2025-09-01",
    verifiedAt: "2026-01-01T00:00:00Z",
    ruleVersion: "EG-MOL-2026.1",
    notes: "ساعات العمل 8 يومياً و48 أسبوعياً، فترة التجربة بحد أقصى 3 أشهر، إجازة الوضع المدفوعة 120 يوماً (4 أشهر)، وإجازة سنوية 21/30 يوماً.",
  },
};

export interface EgyptTaxBracket {
  order: number;
  lowerBound: number;
  upperBound: number | null;
  rate: number;
}

export interface EgyptTaxBracketSlice {
  order: number;
  lowerBound: number;
  upperBound: number | null;
  rate: number;
  taxableSliceAmount: number;
  annualSliceTax: number;
}

export const EGYPT_TAX_BRACKETS: EgyptTaxBracket[] = [
  { order: 1, lowerBound: 0, upperBound: 40000, rate: 0.00 },
  { order: 2, lowerBound: 40000, upperBound: 55000, rate: 0.10 },
  { order: 3, lowerBound: 55000, upperBound: 70000, rate: 0.15 },
  { order: 4, lowerBound: 70000, upperBound: 200000, rate: 0.20 },
  { order: 5, lowerBound: 200000, upperBound: 400000, rate: 0.225 },
  { order: 6, lowerBound: 400000, upperBound: 1200000, rate: 0.25 },
  { order: 7, lowerBound: 1200000, upperBound: null, rate: 0.275 },
];

export const EGYPT_TAX_BRACKETS_2027: EgyptTaxBracket[] = [
  { order: 1, lowerBound: 0, upperBound: 50000, rate: 0.00 },
  { order: 2, lowerBound: 50000, upperBound: 65000, rate: 0.10 },
  { order: 3, lowerBound: 65000, upperBound: 80000, rate: 0.15 },
  { order: 4, lowerBound: 80000, upperBound: 200000, rate: 0.20 },
  { order: 5, lowerBound: 200000, upperBound: 400000, rate: 0.225 },
  { order: 6, lowerBound: 400000, upperBound: 1200000, rate: 0.25 },
  { order: 7, lowerBound: 1200000, upperBound: null, rate: 0.275 },
];

export function calculateEgyptPayrollTax(
  monthlyGrossTaxable: number,
  options?: {
    ruleVersion?: string;
    effectiveDate?: string;
    personalExemptionOverride?: number;
    socialInsuranceDeductionMonthly?: number;
  }
): {
  monthlyTax: number;
  annualTax: number;
  taxableNetAnnual: number;
  personalExemption: number;
  effectiveRate: number;
  ruleVersion: string;
  bracketBreakdown: EgyptTaxBracketSlice[];
} {
  const is2027 =
    options?.ruleVersion === "EG-2027-V1" ||
    (options?.effectiveDate && options.effectiveDate >= "2027-01-01" && !options?.ruleVersion);
  const ruleVersion = options?.ruleVersion ?? (is2027 ? "EG-2027-V1" : "EG-2024-V1");
  const brackets = is2027 ? EGYPT_TAX_BRACKETS_2027 : EGYPT_TAX_BRACKETS;
  const defaultExemption = is2027 ? 24000 : 20000;
  const personalExemption =
    options?.personalExemptionOverride !== undefined
      ? sanitizeNonNegativeNumber(options.personalExemptionOverride)
      : defaultExemption;
  const safeGrossTaxable = sanitizeNonNegativeNumber(monthlyGrossTaxable);
  const safeSiDeduction = sanitizeNonNegativeNumber(options?.socialInsuranceDeductionMonthly ?? 0);
  const netMonthlyAfterPreTax = Math.max(0, safeGrossTaxable - safeSiDeduction);
  const annualGross = netMonthlyAfterPreTax * 12;
  const taxableNetAnnual = Math.max(0, annualGross - personalExemption);

  if (taxableNetAnnual <= 0) {
    return {
      monthlyTax: 0,
      annualTax: 0,
      taxableNetAnnual: 0,
      personalExemption,
      effectiveRate: 0,
      ruleVersion,
      bracketBreakdown: [],
    };
  }

  let totalAnnualTax = 0;
  const bracketBreakdown: EgyptTaxBracketSlice[] = [];
  for (const b of brackets) {
    if (taxableNetAnnual > b.lowerBound) {
      const taxableSlice = b.upperBound
        ? Math.min(taxableNetAnnual, b.upperBound) - b.lowerBound
        : taxableNetAnnual - b.lowerBound;
      const annualSliceTax = roundHalfUp(taxableSlice * b.rate, 2);
      totalAnnualTax += annualSliceTax;
      bracketBreakdown.push({
        order: b.order,
        lowerBound: b.lowerBound,
        upperBound: b.upperBound,
        rate: b.rate,
        taxableSliceAmount: roundHalfUp(taxableSlice, 2),
        annualSliceTax,
      });
    }
  }

  const roundedAnnualTax = roundHalfUp(totalAnnualTax, 2);
  const monthlyTax = roundHalfUp(roundedAnnualTax / 12, 2);
  const effectiveRate = annualGross > 0 ? roundHalfUp((roundedAnnualTax / annualGross) * 100, 2) : 0;

  return {
    monthlyTax,
    annualTax: roundedAnnualTax,
    taxableNetAnnual: roundHalfUp(taxableNetAnnual, 2),
    personalExemption,
    effectiveRate,
    ruleVersion,
    bracketBreakdown,
  };
}

export const EGYPT_NOSI_2026_LIMITS = {
  ruleVersion: "EG-2026-V1",
  minWageBasis: 2700,
  maxWageBasis: 16700,
  employeeRate: 0.11,
  employerRate: 0.1875,
  martyrsFundRate: 0.0005,
  emergencyFundRate: 0.01,
  effectiveFrom: "2026-01-01",
} as const;

export function calculateEgyptSocialInsurance(
  grossWage: number,
  options?: {
    ruleVersion?: string;
    effectiveDate?: string;
    isExempt?: boolean;
  }
): {
  insurableWage: number;
  employeeContribution: number;
  employerContribution: number;
  martyrsFund: number;
  emergencyFund: number;
  totalEmployeeDeduction: number;
  totalEmployerCost: number;
  ruleVersion: string;
} {
  const is2026 = options?.ruleVersion === "EG-2026-V1";
  const is2027 =
    options?.ruleVersion === "EG-2027-V1" ||
    (options?.effectiveDate && options.effectiveDate >= "2027-01-01" && !options?.ruleVersion);
  const ruleVersion = options?.ruleVersion ?? (is2027 ? "EG-2027-V1" : "EG-2024-V1");

  const safeGrossWage = sanitizeNonNegativeNumber(grossWage);
  if (options?.isExempt || safeGrossWage <= 0) {
    return {
      insurableWage: 0,
      employeeContribution: 0,
      employerContribution: 0,
      martyrsFund: 0,
      emergencyFund: 0,
      totalEmployeeDeduction: 0,
      totalEmployerCost: 0,
      ruleVersion,
    };
  }

  const minBasis = is2026 ? EGYPT_NOSI_2026_LIMITS.minWageBasis : is2027 ? 2300 : 2000;
  const maxBasis = is2026 ? EGYPT_NOSI_2026_LIMITS.maxWageBasis : is2027 ? 14500 : 12600;
  const insurableWage = roundHalfUp(Math.min(maxBasis, Math.max(minBasis, safeGrossWage)), 2);

  const employeeRate = 0.11; // 11%
  const employerRate = 0.1875; // 18.75%
  const martyrsFundRate = 0.0005; // 0.05% (Law 4 of 2021)
  const emergencyFundRate = 0.01; // 1% of basic/insurable wage (Law 156 of 2002)

  const employeeContribution = roundHalfUp(insurableWage * employeeRate, 2);
  const employerContribution = roundHalfUp(insurableWage * employerRate, 2);
  const martyrsFund = roundHalfUp(insurableWage * martyrsFundRate, 2);
  const emergencyFund = roundHalfUp(insurableWage * emergencyFundRate, 2);

  return {
    insurableWage,
    employeeContribution,
    employerContribution,
    martyrsFund,
    emergencyFund,
    totalEmployeeDeduction: roundHalfUp(employeeContribution + martyrsFund, 2),
    totalEmployerCost: roundHalfUp(employerContribution + emergencyFund, 2),
    ruleVersion,
  };
}

