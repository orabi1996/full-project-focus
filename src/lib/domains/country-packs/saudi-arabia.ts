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
    sourceTitle: "نظام العمل السعودي الصادر بالمرسوم الملكي م/51",
    publicationRef: "أم القرى العدد 4068 بتاريخ 23 أبريل 2006 وتعديلاته بالمرسوم م/46",
    sourceUrl: "https://hrsd.gov.sa",
    effectiveFrom: "2006-04-23",
    verifiedAt: "2026-01-01T00:00:00Z",
    ruleVersion: "SA-MHRSD-2024.1",
    notes: "ساعات العمل 8 يومياً و48 أسبوعياً (6 ساعات في رمضان للمسلمين)، فترة التجربة 90 يوماً وتمدد إلى 180 يوماً باتفاق كتابي، إجازة سنوية 21 يوماً ترتفع إلى 30 يوماً بعد 5 سنوات.",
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
