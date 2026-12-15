// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// PROMPT 34: PRODUCTION COUNTRY PACK — SAUDI ARABIA (SA)
// src/lib/domains/country-packs/saudi-arabia.ts
// ============================================================================

import type { StatutoryRuleMetadata } from "./egypt";
import { roundHalfUp, sanitizeNonNegativeNumber } from "./numeric-guards";

export const SAUDI_SOURCES: Record<string, StatutoryRuleMetadata> = {
  socialInsurance: {
    ruleCode: "SA_GOSI_RD_M33",
    sourceAuthority: "المؤسسة العامة للتأمينات الاجتماعية (GOSI)",
    sourceTitle: "نظام التأمينات الاجتماعية بالمرسوم الملكي م/33 ولوائح ساند",
    publicationRef: "أم القرى العدد 3824 بتاريخ 29 نوفمبر 2000 وتعديلاته",
    sourceUrl: "https://www.gosi.gov.sa",
    effectiveFrom: "2000-11-29",
    verifiedAt: "2026-01-01T00:00:00Z",
    ruleVersion: "SA-GOSI-2024.1",
    notes: "نسبة السعوديين: 9.75% موظف (9% معاشات + 0.75% ساند)، 11.75% منشأة (9% معاشات + 0.75% ساند + 2% أخطار مهنية). سقف الأجر الخاضع 45,000 ريال والحد الأدنى 1,500 ريال. غير السعوديين: 2% أخطار مهنية منشأة فقط.",
  },
  laborLaw: {
    ruleCode: "SA_MHRSD_RD_M51",
    sourceAuthority: "وزارة الموارد البشرية والتنمية الاجتماعية (MHRSD)",
    sourceTitle: "نظام العمل السعودي الصادر بالمرسوم الملكي م/51 وتعديلات 2025-2026",
    publicationRef: "أم القرى العدد 4068 بتاريخ 23 أبريل 2006 وتعديلاته بالمرسوم م/46 والمرسوم م/44 (فبراير 2025)",
    sourceUrl: "https://hrsd.gov.sa",
    effectiveFrom: "2025-02-19",
    verifiedAt: "2026-01-01T00:00:00Z",
    ruleVersion: "SA-MHRSD-2026.1",
    notes: "ساعات العمل 8 يومياً و48 أسبوعياً (6 ساعات في رمضان للمسلمين)، فترة التجربة بحد أقصى 180 يوماً (90 يوماً قياسية وتمتد حتى 180 يوماً باتفاق مكتوب)، إجازة الوضع المدفوعة 84 يوماً (12 أسبوعاً)، وإجازة سنوية 21 يوماً ترتفع إلى 30 يوماً بعد 5 سنوات.",
  },
  nitaqat: {
    ruleCode: "SA_MHRSD_NITAQAT_2026",
    sourceAuthority: "وزارة الموارد البشرية والتنمية الاجتماعية (MHRSD) — نطاقات المطور",
    sourceTitle: "ضوابط احتساب وزن الموظف السعودي في برنامج نطاقات المطور 2026",
    publicationRef: "القرارات الوزارية المحدثة لبرنامج نطاقات المطور والأجر المحتسب للتوطين",
    sourceUrl: "https://hrsd.gov.sa",
    effectiveFrom: "2026-01-01",
    verifiedAt: "2026-01-01T00:00:00Z",
    ruleVersion: "SA-NITAQAT-2026.1",
    notes: "احتساب الموظف السعودي في نطاقات حسب الأجر المسجل في التأمينات: 4,000 ريال فأكثر = 1.0، من 3,000 إلى أقل من 4,000 ريال = 0.5، أقل من 3,000 ريال = 0.0، وغير السعودي = 0 في البسط و1 في المقام.",
  },
  wps: {
    ruleCode: "SA_MUDAD_WPS_2020",
    sourceAuthority: "وزارة الموارد البشرية والبنك المركزي السعودي ومنصة مدد",
    sourceTitle: "الضوابط التشغيلية لبرنامج حماية الأجور السعودي",
    publicationRef: "القرار الوزاري رقم 77488 وتعاميم البنك المركزي السعودي SAMA",
    sourceUrl: "https://mudad.com.sa",
    effectiveFrom: "2020-10-01",
    verifiedAt: "2026-01-01T00:00:00Z",
    ruleVersion: "SA-WPS-2024.1",
    notes: "تنسيق ملف صرف الرواتب يتضمن رقم المنشأة، رمز البنك، آيبان الموظف، رقم الهوية/الإقامة، الراتب الأساسي، بدل السكن، البدلات الأخرى، والاستقطاعات.",
  },
};

export function calculateSaudiSocialInsurance(wage: number, isSaudi: boolean): {
  insurableWage: number;
  employeeContribution: number;
  employerContribution: number;
  pensionEmployee: number;
  pensionEmployer: number;
  sanedEmployee: number;
  sanedEmployer: number;
  hazardsEmployer: number;
  totalEmployeeDeduction: number;
} {
  const safeWage = sanitizeNonNegativeNumber(wage);
  if (safeWage <= 0) {
    return {
      insurableWage: 0,
      employeeContribution: 0,
      employerContribution: 0,
      pensionEmployee: 0,
      pensionEmployer: 0,
      sanedEmployee: 0,
      sanedEmployer: 0,
      hazardsEmployer: 0,
      totalEmployeeDeduction: 0,
    };
  }

  const minBasis = isSaudi ? 1500 : 400;
  const maxBasis = 45000;
  const insurableWage = roundHalfUp(Math.min(maxBasis, Math.max(minBasis, safeWage)), 2);

  if (!isSaudi) {
    const hazardsEmployer = roundHalfUp(insurableWage * 0.02, 2);
    return {
      insurableWage,
      employeeContribution: 0,
      employerContribution: hazardsEmployer,
      pensionEmployee: 0,
      pensionEmployer: 0,
      sanedEmployee: 0,
      sanedEmployer: 0,
      hazardsEmployer,
      totalEmployeeDeduction: 0,
    };
  }

  const pensionEmployee = roundHalfUp(insurableWage * 0.09, 2);
  const pensionEmployer = roundHalfUp(insurableWage * 0.09, 2);
  const sanedEmployee = roundHalfUp(insurableWage * 0.0075, 2);
  const sanedEmployer = roundHalfUp(insurableWage * 0.0075, 2);
  const hazardsEmployer = roundHalfUp(insurableWage * 0.02, 2);

  const employeeContribution = roundHalfUp(pensionEmployee + sanedEmployee, 2);
  const employerContribution = roundHalfUp(pensionEmployer + sanedEmployer + hazardsEmployer, 2);

  return {
    insurableWage,
    employeeContribution,
    employerContribution,
    pensionEmployee,
    pensionEmployer,
    sanedEmployee,
    sanedEmployer,
    hazardsEmployer,
    totalEmployeeDeduction: employeeContribution,
  };
}

// ============================================================================
// 2026 MHRSD NITAQAT WEIGHTED SAUDIZATION CALCULATOR
// ============================================================================

export const SAUDI_NITAQAT_2026_THRESHOLDS = {
  FULL_WEIGHT_MIN_WAGE: 4000,
  HALF_WEIGHT_MIN_WAGE: 3000,
} as const;

export interface NitaqatEmployeeInput {
  isSaudi?: boolean;
  nationality?: string | null;
  gosiWage?: number;
  monthlyWage?: number;
  wage?: number;
  basicSalary?: number;
  housingAllowance?: number;
  totalSalary?: number;
}

export interface WeightedNitaqatResult {
  weightedRate: number;
  weightedSaudiCount: number;
  totalEmployees: number;
  fullWeightSaudiCount: number;
  halfWeightSaudiCount: number;
  zeroWeightSaudiCount: number;
  nonSaudiCount: number;
  ruleVersion: string;
}

const SAUDI_NATIONALITY_MARKERS = new Set([
  "sa",
  "ksa",
  "saudi",
  "saudi arabia",
  "سعودي",
  "سعودية",
  "المملكة العربية السعودية",
]);

function resolveIsSaudiNationality(employee: NitaqatEmployeeInput): boolean {
  if (typeof employee.isSaudi === "boolean") {
    return employee.isSaudi;
  }
  const normalized = typeof employee.nationality === "string"
    ? employee.nationality.trim().toLowerCase()
    : "";
  return SAUDI_NATIONALITY_MARKERS.has(normalized);
}

function resolveNitaqatMonthlyWage(employee: NitaqatEmployeeInput): number {
  if (employee.gosiWage !== undefined) {
    return sanitizeNonNegativeNumber(employee.gosiWage);
  }
  if (employee.monthlyWage !== undefined) {
    return sanitizeNonNegativeNumber(employee.monthlyWage);
  }
  if (employee.wage !== undefined) {
    return sanitizeNonNegativeNumber(employee.wage);
  }
  if (employee.basicSalary !== undefined) {
    return roundHalfUp(
      sanitizeNonNegativeNumber(employee.basicSalary) +
        sanitizeNonNegativeNumber(employee.housingAllowance ?? 0),
      2,
    );
  }
  if (employee.totalSalary !== undefined) {
    return sanitizeNonNegativeNumber(employee.totalSalary);
  }
  return 0;
}

export function getSaudiNitaqatWageWeight(wage: number, isSaudi: boolean): 0 | 0.5 | 1 {
  if (!isSaudi) return 0;
  const safeWage = sanitizeNonNegativeNumber(wage);
  if (safeWage >= SAUDI_NITAQAT_2026_THRESHOLDS.FULL_WEIGHT_MIN_WAGE) {
    return 1;
  }
  if (safeWage >= SAUDI_NITAQAT_2026_THRESHOLDS.HALF_WEIGHT_MIN_WAGE) {
    return 0.5;
  }
  return 0;
}

/**
 * Pure, deterministic 2026 MHRSD Nitaqat weighted Saudization calculator.
 * - Saudi with monthly wage >= 4,000 SAR => weight 1.0
 * - Saudi with monthly wage 3,000..3,999.99 SAR => weight 0.5
 * - Saudi with monthly wage < 3,000 SAR => weight 0.0
 * - Non-Saudi => weight 0.0 numerator / 1.0 denominator
 */
export function calculateWeightedNitaqatRate(
  employees: readonly NitaqatEmployeeInput[],
): WeightedNitaqatResult {
  if (!Array.isArray(employees) || employees.length === 0) {
    return {
      weightedRate: 0,
      weightedSaudiCount: 0,
      totalEmployees: 0,
      fullWeightSaudiCount: 0,
      halfWeightSaudiCount: 0,
      zeroWeightSaudiCount: 0,
      nonSaudiCount: 0,
      ruleVersion: "SA-NITAQAT-2026.1",
    };
  }

  let weightedSaudiCount = 0;
  let fullWeightSaudiCount = 0;
  let halfWeightSaudiCount = 0;
  let zeroWeightSaudiCount = 0;
  let nonSaudiCount = 0;

  for (const emp of employees) {
    const isSaudi = resolveIsSaudiNationality(emp);
    if (!isSaudi) {
      nonSaudiCount += 1;
      continue;
    }

    const weight = getSaudiNitaqatWageWeight(resolveNitaqatMonthlyWage(emp), true);
    weightedSaudiCount += weight;
    if (weight === 1) {
      fullWeightSaudiCount += 1;
    } else if (weight === 0.5) {
      halfWeightSaudiCount += 1;
    } else {
      zeroWeightSaudiCount += 1;
    }
  }

  const totalEmployees = employees.length;
  const roundedWeightedSaudiCount = roundHalfUp(weightedSaudiCount, 2);
  const weightedRate = roundHalfUp((roundedWeightedSaudiCount / totalEmployees) * 100, 2);

  return {
    weightedRate,
    weightedSaudiCount: roundedWeightedSaudiCount,
    totalEmployees,
    fullWeightSaudiCount,
    halfWeightSaudiCount,
    zeroWeightSaudiCount,
    nonSaudiCount,
    ruleVersion: "SA-NITAQAT-2026.1",
  };
}
