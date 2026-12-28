/**
 * Multi-Country & Saudi Labor Law (MHRSD / مكتب العمل) 1-Click Full-System Auto-Setup Engine.
 *
 * Guarantees ZERO duplication:
 * - Reads authoritative statutory parameters directly from `COUNTRY_PACK_CATALOG` (7 countries).
 * - Updates existing `BasicDataSetupState` IN PLACE (preserving custom sponsors, branch budgets, fiscal years).
 * - Deduplicates `leave_types` by normalized Arabic name & code so already-configured leave types are NEVER duplicated.
 * - Creates a statutory default shift ONLY if no active shifts exist yet.
 */

import type { CompanyProfile, LeaveTypePolicy, ShiftDefinition } from "../../../types";
import { COUNTRY_PACK_CATALOG, type CountryCode } from "../country-packs";
import { normalizeLeaveTypeName, type CreateLeaveTypeInput } from "../../data/operational-repository";
import {
  DEFAULT_BANK_COMMISSION_PRESETS,
  DEFAULT_DEDUCTIONS_REGULATION_PRESETS,
  DEFAULT_EARNINGS_REGULATION_PRESETS,
  DEFAULT_LOAN_APPROVAL_STAGE_PRESETS,
  DEFAULT_LOAN_POLICY_PRESETS,
  DEFAULT_LOAN_TYPE_PRESETS,
  createDefaultGosiGradualScheduleConfig,
  createStandardSocpaAccountLinkingConfig,
  type BasicDataSetupState,
} from "./basic-data-setup-store";

export type LaborLawPillarId =
  | "company_locale"
  | "working_hours_shifts"
  | "statutory_leaves"
  | "social_insurance"
  | "earnings_deductions_cap"
  | "probation_contracts"
  | "wps_bank_commissions"
  | "loans_and_gl";

export interface LaborLawPillarDefinition {
  id: LaborLawPillarId;
  titleAr: string;
  articleRefAr: string;
  summaryAr: string;
  targetScreenId: string;
}

export interface CountryLaborLawBlueprint {
  countryCode: CountryCode;
  flag: string;
  authorityAr: string;
  lawTitleAr: string;
  countryNameAr: string;
  currency: string;
  timezone: string;
  standardDailyHours: number;
  standardWeeklyHours: number;
  ramadanWeeklyHours: number;
  overtimeMultiplierPct: number;
  maxProbationDays: number;
  defaultContractMonths: number;
  noticeDaysEmployee: number;
  noticeDaysEmployer: number;
  maxDeductionCapPct: number;
  weekendPattern: "fri_sat" | "sat_sun" | "fri_only";
  eosbSummaryAr: string;
  socialInsuranceSummaryAr: string;
  statutoryLeaves: readonly Omit<CreateLeaveTypeInput, "companyId">[];
  defaultShift: Omit<ShiftDefinition, "id" | "companyId">;
}

const SAUDI_STATUTORY_LEAVES: readonly Omit<CreateLeaveTypeInput, "companyId">[] = [
  {
    code: "SA_ANNUAL",
    nameAr: "إجازة سنوية",
    nameEn: "Annual Leave (21/30 Days)",
    color: "#0EA5E9",
    maxDaysPerYear: 21,
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: false,
    accrualMethod: "monthly_accrual",
    carryoverLimitDays: 30,
    carryoverExpiryMonths: 12,
    jurisdiction: "SA",
  },
  {
    code: "SA_SICK",
    nameAr: "إجازة مرضية",
    nameEn: "Sick Leave (Art. 117 — 30/60/30)",
    color: "#EF4444",
    maxDaysPerYear: 120,
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
    jurisdiction: "SA",
  },
  {
    code: "SA_MATERNITY",
    nameAr: "إجازة وضع",
    nameEn: "Maternity Leave (12 Weeks / 84 Days — Art. 151)",
    color: "#EC4899",
    maxDaysPerYear: 84,
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
    jurisdiction: "SA",
  },
  {
    code: "SA_PATERNITY",
    nameAr: "إجازة أبوة (مولود جديد)",
    nameEn: "Paternity Leave (3 Days — Art. 113)",
    color: "#3B82F6",
    maxDaysPerYear: 3,
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
    jurisdiction: "SA",
  },
  {
    code: "SA_MARRIAGE",
    nameAr: "إجازة زواج",
    nameEn: "Marriage Leave (5 Days — Art. 113)",
    color: "#8B5CF6",
    maxDaysPerYear: 5,
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
    jurisdiction: "SA",
  },
  {
    code: "SA_BEREAVEMENT",
    nameAr: "إجازة وفاة (أصول/فروع/زوج)",
    nameEn: "Bereavement Leave (5 Days — Art. 113)",
    color: "#475569",
    maxDaysPerYear: 5,
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
    jurisdiction: "SA",
  },
  {
    code: "SA_SIBLING_BEREAVEMENT",
    nameAr: "إجازة وفاة أخ أو أخت",
    nameEn: "Sibling Bereavement Leave (3 Days — 2025 Amendment)",
    color: "#64748B",
    maxDaysPerYear: 3,
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
    jurisdiction: "SA",
  },
  {
    code: "SA_HAJJ",
    nameAr: "إجازة حج",
    nameEn: "Hajj Leave (15 Days — Art. 114)",
    color: "#10B981",
    maxDaysPerYear: 15,
    isPaid: true,
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
    jurisdiction: "SA",
  },
  {
    code: "SA_UNPAID",
    nameAr: "إجازة بدون أجر",
    nameEn: "Unpaid Leave (Art. 116)",
    color: "#F59E0B",
    maxDaysPerYear: 30,
    isPaid: false,
    deductFromWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: false,
    accrualMethod: "yearly_frontloaded",
    carryoverLimitDays: 0,
    carryoverExpiryMonths: 0,
    jurisdiction: "SA",
  },
];

function buildGenericCountryLeaves(
  code: CountryCode,
  annualDays: number,
  maternityDays: number,
): readonly Omit<CreateLeaveTypeInput, "companyId">[] {
  return [
    {
      code: `${code}_ANNUAL`,
      nameAr: "إجازة سنوية",
      nameEn: `Annual Leave (${annualDays} Days)`,
      color: "#0EA5E9",
      maxDaysPerYear: annualDays,
      isPaid: true,
      deductFromWorkingDaysOnly: false,
      allowHalfDay: false,
      allowNegativeBalance: false,
      requiresAttachment: false,
      accrualMethod: "monthly_accrual",
      carryoverLimitDays: 30,
      carryoverExpiryMonths: 12,
      jurisdiction: code,
    },
    {
      code: `${code}_SICK`,
      nameAr: "إجازة مرضية",
      nameEn: "Sick Leave",
      color: "#EF4444",
      maxDaysPerYear: 90,
      isPaid: true,
      deductFromWorkingDaysOnly: false,
      allowHalfDay: false,
      allowNegativeBalance: false,
      requiresAttachment: true,
      accrualMethod: "yearly_frontloaded",
      carryoverLimitDays: 0,
      carryoverExpiryMonths: 0,
      jurisdiction: code,
    },
    {
      code: `${code}_MATERNITY`,
      nameAr: "إجازة وضع",
      nameEn: `Maternity Leave (${maternityDays} Days)`,
      color: "#EC4899",
      maxDaysPerYear: maternityDays,
      isPaid: true,
      deductFromWorkingDaysOnly: false,
      allowHalfDay: false,
      allowNegativeBalance: false,
      requiresAttachment: true,
      accrualMethod: "yearly_frontloaded",
      carryoverLimitDays: 0,
      carryoverExpiryMonths: 0,
      jurisdiction: code,
    },
    {
      code: `${code}_UNPAID`,
      nameAr: "إجازة بدون أجر",
      nameEn: "Unpaid Leave",
      color: "#F59E0B",
      maxDaysPerYear: 30,
      isPaid: false,
      deductFromWorkingDaysOnly: false,
      allowHalfDay: false,
      allowNegativeBalance: false,
      requiresAttachment: false,
      accrualMethod: "yearly_frontloaded",
      carryoverLimitDays: 0,
      carryoverExpiryMonths: 0,
      jurisdiction: code,
    },
  ];
}

export const COUNTRY_LABOR_LAW_BLUEPRINTS: Record<CountryCode, CountryLaborLawBlueprint> = {
  SA: {
    countryCode: "SA",
    flag: "🇸🇦",
    authorityAr: "وزارة الموارد البشرية والتنمية الاجتماعية (مكتب العمل — MHRSD)",
    lawTitleAr: "نظام العمل السعودي وتعديلاته 2025/2026 + GOSI + مدد/WPS + قوى",
    countryNameAr: COUNTRY_PACK_CATALOG.SA.nameAr,
    currency: COUNTRY_PACK_CATALOG.SA.currencyCode,
    timezone: COUNTRY_PACK_CATALOG.SA.timezoneDefault,
    standardDailyHours: 8,
    standardWeeklyHours: 48,
    ramadanWeeklyHours: 36,
    overtimeMultiplierPct: 150,
    maxProbationDays: 180,
    defaultContractMonths: 12,
    noticeDaysEmployee: 30,
    noticeDaysEmployer: 60,
    maxDeductionCapPct: 50,
    weekendPattern: "fri_sat",
    eosbSummaryAr: "نصف شهر لأول 5 سنوات + شهر لكل سنة تالية (مادة 84) · استقالة 0% / 1/3 / 2/3 / 100% (مادة 85) · استثناء المادة 80",
    socialInsuranceSummaryAr: "GOSI المزدوج (م/273): قديم ثابت 9.75%/11.75% · جديد متدرّج 9.75%←11.75% حتى 2028 · مقيم 2% · سقف 45,000 ريال",
    statutoryLeaves: SAUDI_STATUTORY_LEAVES,
    defaultShift: {
      code: "SA-STD-01",
      nameAr: "الدوام الرسمي (نظام العمل السعودي — 8 ساعات)",
      nameEn: "Saudi Standard Shift (8h)",
      color: "#0EA5E9",
      type: "fixed",
      startTime: "07:30",
      endTime: "15:30",
      graceMinutesArrival: 15,
      graceMinutesDeparture: 10,
      allowSinglePunch: false,
      overtimeEligible: true,
      status: "active",
    },
  },
  EG: {
    countryCode: "EG",
    flag: "🇪🇬",
    authorityAr: "وزارة العمل المصرية والهيئة القومية للتأمين الاجتماعي (NOSI)",
    lawTitleAr: "قانون العمل المصري + التأمينات الاجتماعية NOSI + ضريبة الدخل",
    countryNameAr: COUNTRY_PACK_CATALOG.EG.nameAr,
    currency: COUNTRY_PACK_CATALOG.EG.currencyCode,
    timezone: COUNTRY_PACK_CATALOG.EG.timezoneDefault,
    standardDailyHours: 8,
    standardWeeklyHours: 48,
    ramadanWeeklyHours: 36,
    overtimeMultiplierPct: 135,
    maxProbationDays: 90,
    defaultContractMonths: 12,
    noticeDaysEmployee: 60,
    noticeDaysEmployer: 60,
    maxDeductionCapPct: 25,
    weekendPattern: "fri_sat",
    eosbSummaryAr: "مكافأة نهاية الخدمة والتأمين الاجتماعي وفق شرائح NOSI المصرية",
    socialInsuranceSummaryAr: "التأمينات الاجتماعية المصرية NOSI (11% موظف / 18.75% منشأة) + شرائح ضريبة الدخل",
    statutoryLeaves: buildGenericCountryLeaves("EG", 21, 90),
    defaultShift: {
      code: "EG-STD-01",
      nameAr: "الدوام الرسمي (قانون العمل المصري — 8 ساعات)",
      nameEn: "Egypt Standard Shift (8h)",
      color: "#0EA5E9",
      type: "fixed",
      startTime: "08:30",
      endTime: "16:30",
      graceMinutesArrival: 15,
      graceMinutesDeparture: 10,
      allowSinglePunch: false,
      overtimeEligible: true,
      status: "active",
    },
  },
  AE: {
    countryCode: "AE",
    flag: "🇦🇪",
    authorityAr: "وزارة الموارد البشرية والتوطين (MoHRE)",
    lawTitleAr: "مرسوم قانون العمل الإماراتي 33/2021 + حماية الأجور WPS",
    countryNameAr: COUNTRY_PACK_CATALOG.AE.nameAr,
    currency: COUNTRY_PACK_CATALOG.AE.currencyCode,
    timezone: COUNTRY_PACK_CATALOG.AE.timezoneDefault,
    standardDailyHours: 8,
    standardWeeklyHours: 48,
    ramadanWeeklyHours: 36,
    overtimeMultiplierPct: 125,
    maxProbationDays: 180,
    defaultContractMonths: 24,
    noticeDaysEmployee: 30,
    noticeDaysEmployer: 30,
    maxDeductionCapPct: 50,
    weekendPattern: "sat_sun",
    eosbSummaryAr: "21 يوماً عن أول 5 سنوات و30 يوماً لكل سنة تالية (حد أقصى أجر سنتين)",
    socialInsuranceSummaryAr: "الهيئة العامة للمعاشات GPSSA للمواطنين + نظام حماية الأجور WPS",
    statutoryLeaves: buildGenericCountryLeaves("AE", 30, 60),
    defaultShift: {
      code: "AE-STD-01",
      nameAr: "الدوام الرسمي (الإمارات — 8 ساعات)",
      nameEn: "UAE Standard Shift (8h)",
      color: "#0EA5E9",
      type: "fixed",
      startTime: "08:00",
      endTime: "16:00",
      graceMinutesArrival: 15,
      graceMinutesDeparture: 10,
      allowSinglePunch: false,
      overtimeEligible: true,
      status: "active",
    },
  },
  QA: {
    countryCode: "QA",
    flag: "🇶🇦",
    authorityAr: "وزارة العمل القطرية + نظام حماية الأجور WPS",
    lawTitleAr: "قانون العمل القطري رقم 14 لسنة 2004 وتعديلاته",
    countryNameAr: COUNTRY_PACK_CATALOG.QA.nameAr,
    currency: COUNTRY_PACK_CATALOG.QA.currencyCode,
    timezone: COUNTRY_PACK_CATALOG.QA.timezoneDefault,
    standardDailyHours: 8,
    standardWeeklyHours: 48,
    ramadanWeeklyHours: 36,
    overtimeMultiplierPct: 125,
    maxProbationDays: 180,
    defaultContractMonths: 12,
    noticeDaysEmployee: 30,
    noticeDaysEmployer: 30,
    maxDeductionCapPct: 50,
    weekendPattern: "fri_sat",
    eosbSummaryAr: "لا تقل عن أجر 3 أسابيع عن كل سنة خدمة متصلة",
    socialInsuranceSummaryAr: "الهيئة العامة للتقاعد GRSIA للقطريين + حماية الأجور WPS",
    statutoryLeaves: buildGenericCountryLeaves("QA", 21, 50),
    defaultShift: {
      code: "QA-STD-01",
      nameAr: "الدوام الرسمي (قطر — 8 ساعات)",
      nameEn: "Qatar Standard Shift (8h)",
      color: "#0EA5E9",
      type: "fixed",
      startTime: "07:30",
      endTime: "15:30",
      graceMinutesArrival: 15,
      graceMinutesDeparture: 10,
      allowSinglePunch: false,
      overtimeEligible: true,
      status: "active",
    },
  },
  OM: {
    countryCode: "OM",
    flag: "🇴🇲",
    authorityAr: "وزارة العمل العُمانية + صندوق الحماية الاجتماعية (SPF)",
    lawTitleAr: "قانون العمل العُماني الجديد 53/2023 + SPF",
    countryNameAr: COUNTRY_PACK_CATALOG.OM.nameAr,
    currency: COUNTRY_PACK_CATALOG.OM.currencyCode,
    timezone: COUNTRY_PACK_CATALOG.OM.timezoneDefault,
    standardDailyHours: 8,
    standardWeeklyHours: 40,
    ramadanWeeklyHours: 30,
    overtimeMultiplierPct: 125,
    maxProbationDays: 90,
    defaultContractMonths: 12,
    noticeDaysEmployee: 30,
    noticeDaysEmployer: 30,
    maxDeductionCapPct: 25,
    weekendPattern: "fri_sat",
    eosbSummaryAr: "أجر شهر كامل عن كل سنة خدمة وفق قانون العمل 53/2023",
    socialInsuranceSummaryAr: "صندوق الحماية الاجتماعية SPF + منفعة الأمان الوظيفي",
    statutoryLeaves: buildGenericCountryLeaves("OM", 30, 98),
    defaultShift: {
      code: "OM-STD-01",
      nameAr: "الدوام الرسمي (عُمان — 8 ساعات)",
      nameEn: "Oman Standard Shift (8h)",
      color: "#0EA5E9",
      type: "fixed",
      startTime: "07:30",
      endTime: "15:30",
      graceMinutesArrival: 15,
      graceMinutesDeparture: 10,
      allowSinglePunch: false,
      overtimeEligible: true,
      status: "active",
    },
  },
  BH: {
    countryCode: "BH",
    flag: "🇧🇭",
    authorityAr: "وزارة العمل البحرينية + الهيئة العامة للتأمين الاجتماعي (SIO)",
    lawTitleAr: "قانون العمل البحريني 36/2012 + SIO",
    countryNameAr: COUNTRY_PACK_CATALOG.BH.nameAr,
    currency: COUNTRY_PACK_CATALOG.BH.currencyCode,
    timezone: COUNTRY_PACK_CATALOG.BH.timezoneDefault,
    standardDailyHours: 8,
    standardWeeklyHours: 48,
    ramadanWeeklyHours: 36,
    overtimeMultiplierPct: 125,
    maxProbationDays: 90,
    defaultContractMonths: 12,
    noticeDaysEmployee: 30,
    noticeDaysEmployer: 30,
    maxDeductionCapPct: 25,
    weekendPattern: "fri_sat",
    eosbSummaryAr: "نصف شهر عن كل سنة من السنوات الثلاث الأولى وشهر عن كل سنة تالية",
    socialInsuranceSummaryAr: "التأمين الاجتماعي SIO للبحرينيين وغير البحرينيين + نظام حماية الأجور",
    statutoryLeaves: buildGenericCountryLeaves("BH", 30, 60),
    defaultShift: {
      code: "BH-STD-01",
      nameAr: "الدوام الرسمي (البحرين — 8 ساعات)",
      nameEn: "Bahrain Standard Shift (8h)",
      color: "#0EA5E9",
      type: "fixed",
      startTime: "08:00",
      endTime: "16:00",
      graceMinutesArrival: 15,
      graceMinutesDeparture: 10,
      allowSinglePunch: false,
      overtimeEligible: true,
      status: "active",
    },
  },
  KW: {
    countryCode: "KW",
    flag: "🇰🇼",
    authorityAr: "الهيئة العامة للقوى العاملة (PAM) + التأمينات الاجتماعية (PIFSS)",
    lawTitleAr: "قانون العمل الكويتي رقم 6 لسنة 2010 + PIFSS",
    countryNameAr: COUNTRY_PACK_CATALOG.KW.nameAr,
    currency: COUNTRY_PACK_CATALOG.KW.currencyCode,
    timezone: COUNTRY_PACK_CATALOG.KW.timezoneDefault,
    standardDailyHours: 8,
    standardWeeklyHours: 48,
    ramadanWeeklyHours: 36,
    overtimeMultiplierPct: 125,
    maxProbationDays: 100,
    defaultContractMonths: 12,
    noticeDaysEmployee: 90,
    noticeDaysEmployer: 90,
    maxDeductionCapPct: 25,
    weekendPattern: "fri_sat",
    eosbSummaryAr: "15 يوماً لأول 5 سنوات وشهر كامل لكل سنة تالية (حد أقصى 18 شهراً)",
    socialInsuranceSummaryAr: "المؤسسة العامة للتأمينات الاجتماعية PIFSS للكويتيين + WPS",
    statutoryLeaves: buildGenericCountryLeaves("KW", 30, 70),
    defaultShift: {
      code: "KW-STD-01",
      nameAr: "الدوام الرسمي (الكويت — 8 ساعات)",
      nameEn: "Kuwait Standard Shift (8h)",
      color: "#0EA5E9",
      type: "fixed",
      startTime: "08:00",
      endTime: "16:00",
      graceMinutesArrival: 15,
      graceMinutesDeparture: 10,
      allowSinglePunch: false,
      overtimeEligible: true,
      status: "active",
    },
  },
};

export const LABOR_LAW_PILLARS: readonly LaborLawPillarDefinition[] = [
  {
    id: "company_locale",
    titleAr: "هوية الدولة والعملة والمنطقة الزمنية",
    articleRefAr: "الإعداد المرجعي",
    summaryAr: "ضبط الدولة الرسمية للمنشأة والعملة والمنطقة الزمنية والتقويم المزدوج (ميلادي/هجري).",
    targetScreenId: "basic_data_general",
  },
  {
    id: "working_hours_shifts",
    titleAr: "ساعات العمل والورديات والعمل الإضافي",
    articleRefAr: "المواد 98، 104، 107",
    summaryAr: "8 ساعات يومياً / 48 أسبوعياً (36 في رمضان)، عطلة أسبوعية نظامية، وإضافي 150% مع وردية قياسية دون تكرار.",
    targetScreenId: "work_groups_setup",
  },
  {
    id: "statutory_leaves",
    titleAr: "لائحة الإجازات النظامية الكاملة",
    articleRefAr: "المواد 109، 113، 114، 117، 151",
    summaryAr: "إضافة أنواع الإجازات النظامية الناقصة فقط (سنوية 21/30، مرضية 30/60/30، وضع 84 يوماً، زواج 5، وفاة 5/3، أبوة 3، حج 15) بدون أي تكرار.",
    targetScreenId: "leaves_setup",
  },
  {
    id: "social_insurance",
    titleAr: "سلسلة تدرّج التأمينات الاجتماعية (GOSI 2024–2028)",
    articleRefAr: "المرسوم الملكي م/273",
    summaryAr: "تفعيل التدرّج التلقائي السنوي في 1 يوليو للملتحقين بعد 2024/07/03 وتثبيت القدامى (9.75%) والأخطار المهنية (2%) وسقف 45,000 ريال.",
    targetScreenId: "deductions_regulation",
  },
  {
    id: "earnings_deductions_cap",
    titleAr: "الاستحقاقات والاستقطاعات وسقف المادة 93",
    articleRefAr: "المادة 93 (سقف 50%)",
    summaryAr: "اعتماد البدلات الأساسية الخاضعة لـ GOSI ونهاية الخدمة وفرض سقف الاستقطاع الشهري النظامي (50%).",
    targetScreenId: "earnings_regulation",
  },
  {
    id: "probation_contracts",
    titleAr: "فترة التجربة والعقود الموحّدة (قوى) ونهاية الخدمة",
    articleRefAr: "المواد 53، 75، 80، 84، 85",
    summaryAr: "ضبط فترة التجربة القصوى (180 يوماً في السعودية)، مدد الإشعار (30/60 يوماً)، وقواعد نهاية الخدمة واستثناء المادة 80.",
    targetScreenId: "onboarding_probation_setup",
  },
  {
    id: "wps_bank_commissions",
    titleAr: "حماية الأجور (WPS — مدد) والعمولات البنكية",
    articleRefAr: "نظام حماية الأجور WPS",
    summaryAr: "تفعيل البنوك المعتمدة للتحويل بتحمّل المنشأة لرسوم التحويل والـ WPS بالكامل (دون خصم أي عمولة على الموظف).",
    targetScreenId: "bank_commissions_setup",
  },
  {
    id: "loans_and_gl",
    titleAr: "سياسات السلف ومراحل الاعتماد والربط المحاسبي (SOCPA)",
    articleRefAr: "المادة 93 + معيار SOCPA",
    summaryAr: "تفعيل سقوف السلف المتوافقة مع المادة 93، مسار الاعتماد الثلاثي (مالي ← أقساط ← صرف وترحيل)، والربط المحاسبي القياسي.",
    targetScreenId: "loans_setup",
  },
];

export interface LaborLawPillarAuditStatus {
  pillarId: LaborLawPillarId;
  compliant: boolean;
  detailAr: string;
}

export interface LaborLawComplianceAudit {
  countryCode: CountryCode;
  compliantCount: number;
  totalPillars: number;
  scorePercent: number;
  missingLeaveTypes: Omit<CreateLeaveTypeInput, "companyId">[];
  needsDefaultShift: boolean;
  pillars: Record<LaborLawPillarId, LaborLawPillarAuditStatus>;
}

/**
 * Returns ONLY the statutory leave types that do NOT already exist in `existingLeaveTypes`
 * (checked by both code and normalized Arabic name — guaranteeing ZERO duplication).
 */
export function computeMissingStatutoryLeaves(
  countryCode: CountryCode,
  existingLeaveTypes: readonly LeaveTypePolicy[],
): Omit<CreateLeaveTypeInput, "companyId">[] {
  const blueprint = COUNTRY_LABOR_LAW_BLUEPRINTS[countryCode];
  const existingCodes = new Set(
    existingLeaveTypes.map((lt) => String(lt.code || "").trim().toUpperCase()).filter(Boolean),
  );
  const existingNormNames = new Set(
    existingLeaveTypes.map((lt) => normalizeLeaveTypeName(lt.nameAr || "")).filter(Boolean),
  );

  return blueprint.statutoryLeaves.filter((preset) => {
    const codeMatch = preset.code ? existingCodes.has(preset.code.toUpperCase()) : false;
    const normName = normalizeLeaveTypeName(preset.nameAr);
    const nameMatch =
      existingNormNames.has(normName) ||
      Array.from(existingNormNames).some(
        (existing) =>
          existing.length >= 6 &&
          normName.length >= 6 &&
          (existing.includes(normName) || normName.includes(existing)),
      );
    return !codeMatch && !nameMatch;
  });
}

/**
 * Audits current system state against the selected country's official Labor Law blueprint.
 */
export function auditSystemAgainstLaborLaw(params: {
  countryCode: CountryCode;
  company: CompanyProfile;
  leaveTypes: readonly LeaveTypePolicy[];
  shifts: readonly ShiftDefinition[];
  basicDataSetupState: BasicDataSetupState;
}): LaborLawComplianceAudit {
  const { countryCode, company, leaveTypes, shifts, basicDataSetupState } = params;
  const bp = COUNTRY_LABOR_LAW_BLUEPRINTS[countryCode];

  const missingLeaveTypes = computeMissingStatutoryLeaves(countryCode, leaveTypes);
  const needsDefaultShift = shifts.length === 0;

  const localeOk =
    basicDataSetupState.general.defaultCountryCode === countryCode &&
    (company.currency || "").toUpperCase() === bp.currency &&
    basicDataSetupState.general.defaultCurrency === bp.currency;

  const hoursOk =
    basicDataSetupState.general.standardDailyHours === bp.standardDailyHours &&
    !needsDefaultShift;

  const leavesOk = missingLeaveTypes.length === 0;

  const gosiOk =
    countryCode !== "SA" ||
    (basicDataSetupState.gosiSchedule.enabled &&
      basicDataSetupState.gosiSchedule.steps.length >= 5 &&
      basicDataSetupState.gosiSchedule.maxContributoryWage === 45000);

  const earningsDeductionsOk =
    basicDataSetupState.earningsRegulations.filter((e) => e.isActive).length >= 5 &&
    basicDataSetupState.deductionsRegulations.some((d) => d.isActive && d.subjectToArt93Cap);

  const probationOk =
    basicDataSetupState.general.defaultProbationDays <= bp.maxProbationDays &&
    basicDataSetupState.general.defaultProbationDays >= 90;

  const wpsOk =
    basicDataSetupState.bankCommissions.some((b) => b.isActive) &&
    basicDataSetupState.bankCommissions
      .filter((b) => b.isActive)
      .every((b) => b.feeBearer === "company");

  const loansAndGlOk =
    basicDataSetupState.loanPolicies.some((l) => l.isActive && l.maxSalaryDeductionPercent <= bp.maxDeductionCapPct) &&
    basicDataSetupState.loanApprovalStages.filter((s) => s.isActive).length >= 3 &&
    basicDataSetupState.glMappings.length >= 6;

  const pillars: Record<LaborLawPillarId, LaborLawPillarAuditStatus> = {
    company_locale: {
      pillarId: "company_locale",
      compliant: localeOk,
      detailAr: localeOk
        ? `مضبوطة على ${bp.countryNameAr} (${bp.currency} · ${bp.timezone})`
        : `تحتاج مطابقة الدولة (${bp.countryCode}) والعملة (${bp.currency})`,
    },
    working_hours_shifts: {
      pillarId: "working_hours_shifts",
      compliant: hoursOk,
      detailAr: hoursOk
        ? `${bp.standardDailyHours} ساعات/يوم · ${shifts.length} وردية نشطة`
        : needsDefaultShift
          ? "لا توجد وردية دوام مسجلة بعد — سيتم إنشاء الوردية النظامية"
          : `ساعات العمل الحالية (${basicDataSetupState.general.standardDailyHours}) تختلف عن النظامي (${bp.standardDailyHours})`,
    },
    statutory_leaves: {
      pillarId: "statutory_leaves",
      compliant: leavesOk,
      detailAr: leavesOk
        ? `جميع الإجازات النظامية (${bp.statutoryLeaves.length}) مهيّأة دون تكرار`
        : `ينقص ${missingLeaveTypes.length} نوع إجازة نظامية (ستُضاف دون المساس بالموجود)`,
    },
    social_insurance: {
      pillarId: "social_insurance",
      compliant: gosiOk,
      detailAr: gosiOk
        ? bp.socialInsuranceSummaryAr
        : "تحتاج تفعيل سلسلة تدرّج التأمينات الرسمية (2024–2028) وسقف 45,000 ريال",
    },
    earnings_deductions_cap: {
      pillarId: "earnings_deductions_cap",
      compliant: earningsDeductionsOk,
      detailAr: earningsDeductionsOk
        ? `البدلات مفعّلة وسقف الاستقطاع (${bp.maxDeductionCapPct}%) محمي`
        : `تحتاج تفعيل لوائح الاستحقاق والاستقطاع بسقف ${bp.maxDeductionCapPct}%`,
    },
    probation_contracts: {
      pillarId: "probation_contracts",
      compliant: probationOk,
      detailAr: probationOk
        ? `فترة التجربة (${basicDataSetupState.general.defaultProbationDays} يوماً) ضمن الحد النظامي (${bp.maxProbationDays} يوماً)`
        : `تحتاج ضبط فترة التجربة ضمن الحد النظامي (90–${bp.maxProbationDays} يوماً)`,
    },
    wps_bank_commissions: {
      pillarId: "wps_bank_commissions",
      compliant: wpsOk,
      detailAr: wpsOk
        ? "رسوم التحويل وWPS محمّلة على المنشأة بالكامل وفق النظام"
        : "بعض البنوك تحمّل الموظف رسوم التحويل أو غير مفعّلة",
    },
    loans_and_gl: {
      pillarId: "loans_and_gl",
      compliant: loansAndGlOk,
      detailAr: loansAndGlOk
        ? "سقوف السلف ومسار الاعتماد الثلاثي وربط الحسابات SOCPA مكتملة"
        : "تحتاج ضبط سقف استقطاع السلف ومسار الاعتماد والربط المحاسبي القياسي",
    },
  };

  const compliantCount = Object.values(pillars).filter((p) => p.compliant).length;
  const totalPillars = LABOR_LAW_PILLARS.length;

  return {
    countryCode,
    compliantCount,
    totalPillars,
    scorePercent: Math.round((compliantCount / totalPillars) * 100),
    missingLeaveTypes,
    needsDefaultShift,
    pillars,
  };
}

/**
 * Produces a clean, non-destructive `BasicDataSetupState` fully aligned with the chosen country's
 * Labor Law — preserving custom sponsors, branch limits, fiscal years, and branch loan budgets.
 */
export function buildLaborLawCompliantSetupState(
  currentState: BasicDataSetupState,
  countryCode: CountryCode,
  selectedPillars: readonly LaborLawPillarId[],
): BasicDataSetupState {
  const bp = COUNTRY_LABOR_LAW_BLUEPRINTS[countryCode];
  const selected = new Set(selectedPillars);
  const next: BasicDataSetupState = {
    ...currentState,
    general: { ...currentState.general, updatedAt: new Date().toISOString() },
  };

  if (selected.has("company_locale")) {
    next.general.defaultCountryCode = bp.countryCode;
    next.general.defaultCurrency = bp.currency;
    next.general.calendarSystem = countryCode === "SA" ? "both" : "gregorian";
    next.general.docExpiryAlertDays = 60;
    next.general.iqamaExpiryAlertDays = 90;
  }

  if (selected.has("working_hours_shifts")) {
    next.general.standardDailyHours = bp.standardDailyHours;
    next.general.standardMonthlyWorkDays = 30;
    next.general.weekendPattern = bp.weekendPattern;
  }

  if (selected.has("probation_contracts")) {
    next.general.defaultProbationDays = Math.min(bp.maxProbationDays, countryCode === "SA" ? 90 : bp.maxProbationDays);
    next.general.defaultContractMonths = bp.defaultContractMonths;
  }

  if (selected.has("social_insurance")) {
    const officialGosi = createDefaultGosiGradualScheduleConfig();
    next.gosiSchedule = {
      ...officialGosi,
      enabled: countryCode === "SA",
      autoAdvanceEmployees: countryCode === "SA",
    };
  }

  if (selected.has("earnings_deductions_cap")) {
    // Merge presets without duplicating existing codes
    const existingEarnCodes = new Set(next.earningsRegulations.map((e) => e.code));
    const mergedEarnings = [
      ...next.earningsRegulations,
      ...DEFAULT_EARNINGS_REGULATION_PRESETS.filter((e) => !existingEarnCodes.has(e.code)),
    ];
    const existingDedCodes = new Set(next.deductionsRegulations.map((d) => d.code));
    const mergedDeductions = [
      ...next.deductionsRegulations.map((d) => ({ ...d, subjectToArt93Cap: true })),
      ...DEFAULT_DEDUCTIONS_REGULATION_PRESETS.filter((d) => !existingDedCodes.has(d.code)),
    ];
    next.earningsRegulations = mergedEarnings;
    next.deductionsRegulations = mergedDeductions;
  }

  if (selected.has("wps_bank_commissions")) {
    const baseBanks =
      next.bankCommissions.length > 0
        ? next.bankCommissions
        : DEFAULT_BANK_COMMISSION_PRESETS.map((b) => ({ ...b }));
    next.bankCommissions = baseBanks.map((b) => ({
      ...b,
      feeBearer: "company",
      isActive: true,
    }));
  }

  if (selected.has("loans_and_gl")) {
    const baseLoans =
      next.loanPolicies.length > 0
        ? next.loanPolicies
        : DEFAULT_LOAN_POLICY_PRESETS.map((l) => ({ ...l }));
    next.loanPolicies = baseLoans.map((l) => ({
      ...l,
      maxSalaryDeductionPercent: Math.min(
        l.maxSalaryDeductionPercent,
        bp.maxDeductionCapPct,
      ),
    }));
    if (next.loanTypes.length === 0) {
      next.loanTypes = DEFAULT_LOAN_TYPE_PRESETS.map((t) => ({ ...t }));
    }
    if (next.loanApprovalStages.filter((s) => s.isActive).length < 3) {
      next.loanApprovalStages = DEFAULT_LOAN_APPROVAL_STAGE_PRESETS.map((s) => ({
        ...s,
        assignedUsers: s.assignedUsers.map((u) => ({ ...u })),
      }));
    }
    next.accountLinking = createStandardSocpaAccountLinkingConfig();
  }

  return next;
}
