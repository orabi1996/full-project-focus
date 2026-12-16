import type {
  LeaveAccrualMethod,
  ShiftBreakType,
  ShiftDefinition,
  ShiftType,
} from "../../../types";
import type { CreateLeaveTypeInput } from "../../data/operational-repository";

export type SupportedCountryCode = "SA" | "EG" | "AE" | "QA" | "KW" | "OM" | "BH";

export interface CountrySetupPreset {
  code: SupportedCountryCode;
  nameAr: string;
  nameEn: string;
  currency: string;
  timezone: string;
  flagLabel: string;
  fiscalYearStartMonth: number;
}

export interface QuickShiftPreset {
  id: "morning_standard" | "flexible_office" | "evening_ops";
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  startTime: string;
  endTime: string;
  graceMinutesArrival: number;
  graceMinutesDeparture: number;
  breakMinutes: number;
  breakType: ShiftBreakType;
  type: ShiftType;
  flexibleHours?: number;
  color: string;
  overtimeEligible: boolean;
  allowSinglePunch: boolean;
  minRestHoursAfter: number;
}

export interface QuickLeavePreset {
  id: "annual_21" | "annual_30" | "sick_30" | "maternity_84" | "emergency_5";
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  maxDaysPerYear: number;
  isPaid: boolean;
  deductWorkingDaysOnly: boolean;
  allowHalfDay: boolean;
  allowNegativeBalance: boolean;
  requiresAttachment: boolean;
  accrualMethod: LeaveAccrualMethod;
  carryoverLimit: number;
  carryoverExpiryMonths: number;
  color: string;
}

export interface WizardProgressInput {
  hasCompany: boolean;
  hasOrg: boolean;
  hasShifts: boolean;
  hasLeaves: boolean;
}

export type WizardStepNumber = 1 | 2 | 3 | 4 | 5;

export const COUNTRY_SETUP_PRESETS: readonly CountrySetupPreset[] = Object.freeze([
  {
    code: "SA",
    nameAr: "المملكة العربية السعودية",
    nameEn: "Saudi Arabia",
    currency: "SAR",
    timezone: "Asia/Riyadh",
    flagLabel: "🇸🇦",
    fiscalYearStartMonth: 1,
  },
  {
    code: "EG",
    nameAr: "جمهورية مصر العربية",
    nameEn: "Egypt",
    currency: "EGP",
    timezone: "Africa/Cairo",
    flagLabel: "🇪🇬",
    fiscalYearStartMonth: 1,
  },
  {
    code: "AE",
    nameAr: "الإمارات العربية المتحدة",
    nameEn: "United Arab Emirates",
    currency: "AED",
    timezone: "Asia/Dubai",
    flagLabel: "🇦🇪",
    fiscalYearStartMonth: 1,
  },
  {
    code: "QA",
    nameAr: "دولة قطر",
    nameEn: "Qatar",
    currency: "QAR",
    timezone: "Asia/Qatar",
    flagLabel: "🇶🇦",
    fiscalYearStartMonth: 1,
  },
  {
    code: "KW",
    nameAr: "دولة الكويت",
    nameEn: "Kuwait",
    currency: "KWD",
    timezone: "Asia/Kuwait",
    flagLabel: "🇰🇼",
    fiscalYearStartMonth: 1,
  },
  {
    code: "OM",
    nameAr: "سلطنة عُمان",
    nameEn: "Oman",
    currency: "OMR",
    timezone: "Asia/Muscat",
    flagLabel: "🇴🇲",
    fiscalYearStartMonth: 1,
  },
  {
    code: "BH",
    nameAr: "مملكة البحرين",
    nameEn: "Bahrain",
    currency: "BHD",
    timezone: "Asia/Bahrain",
    flagLabel: "🇧🇭",
    fiscalYearStartMonth: 1,
  },
]);

export const QUICK_SHIFT_PRESETS: readonly QuickShiftPreset[] = Object.freeze([
  {
    id: "morning_standard",
    code: "SH-MORN",
    nameAr: "الدوام الصباحي القياسي",
    nameEn: "Standard Morning Shift",
    descriptionAr: "وردية صباحية ثابتة للعمل الإداري والتشغيلي (8 ساعات)",
    startTime: "08:00",
    endTime: "16:00",
    graceMinutesArrival: 15,
    graceMinutesDeparture: 0,
    breakMinutes: 60,
    breakType: "paid",
    type: "fixed",
    color: "#0284c7",
    overtimeEligible: true,
    allowSinglePunch: false,
    minRestHoursAfter: 11,
  },
  {
    id: "flexible_office",
    code: "SH-FLEX",
    nameAr: "الدوام المكتبي المرن",
    nameEn: "Flexible Office Shift",
    descriptionAr: "وردية مرنة بساعات حضور مرنة مع استيفاء 8 ساعات عمل يومياً",
    startTime: "09:00",
    endTime: "17:00",
    graceMinutesArrival: 30,
    graceMinutesDeparture: 15,
    breakMinutes: 60,
    breakType: "paid",
    type: "flexible",
    flexibleHours: 8,
    color: "#0d9488",
    overtimeEligible: true,
    allowSinglePunch: false,
    minRestHoursAfter: 11,
  },
  {
    id: "evening_ops",
    code: "SH-EVE",
    nameAr: "الوردية المسائية التشغيلية",
    nameEn: "Evening Operations Shift",
    descriptionAr: "وردية مسائية ثابتة لفرق التشغيل وخدمة العملاء والفروع",
    startTime: "14:00",
    endTime: "22:00",
    graceMinutesArrival: 15,
    graceMinutesDeparture: 0,
    breakMinutes: 45,
    breakType: "paid",
    type: "fixed",
    color: "#7c3aed",
    overtimeEligible: true,
    allowSinglePunch: false,
    minRestHoursAfter: 11,
  },
]);

export const QUICK_LEAVE_PRESETS: readonly QuickLeavePreset[] = Object.freeze([
  {
    id: "annual_21",
    code: "LV-ANN21",
    nameAr: "إجازة سنوية (21 يوماً)",
    nameEn: "Annual Leave (21 Days)",
    descriptionAr: "الاستحقاق النظامي الأساسي لسنوات الخدمة الأولى مع ترحيل منضبط",
    maxDaysPerYear: 21,
    isPaid: true,
    deductWorkingDaysOnly: true,
    allowHalfDay: true,
    allowNegativeBalance: false,
    requiresAttachment: false,
    accrualMethod: "monthly_accrual",
    carryoverLimit: 10,
    carryoverExpiryMonths: 12,
    color: "#0284c7",
  },
  {
    id: "annual_30",
    code: "LV-ANN30",
    nameAr: "إجازة سنوية (30 يوماً)",
    nameEn: "Annual Leave (30 Days)",
    descriptionAr: "الاستحقاق السنوي بعد 5 سنوات خدمة أو للفئات الإشرافية والقيادية",
    maxDaysPerYear: 30,
    isPaid: true,
    deductWorkingDaysOnly: true,
    allowHalfDay: true,
    allowNegativeBalance: false,
    requiresAttachment: false,
    accrualMethod: "monthly_accrual",
    carryoverLimit: 15,
    carryoverExpiryMonths: 12,
    color: "#004BCE",
  },
  {
    id: "sick_30",
    code: "LV-SICK",
    nameAr: "إجازة مرضية",
    nameEn: "Sick Leave",
    descriptionAr: "إجازة مرضية بأجر كامل مع إلزامية إرفاق التقرير الطبي المعتمد",
    maxDaysPerYear: 30,
    isPaid: true,
    deductWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimit: 0,
    carryoverExpiryMonths: 0,
    color: "#dc2626",
  },
  {
    id: "maternity_84",
    code: "LV-MAT",
    nameAr: "إجازة وضع وأمومة",
    nameEn: "Maternity Leave",
    descriptionAr: "إجازة أمومة نظامية لمدة 12 أسبوعاً (84 يوماً) مدفوعة الأجر",
    maxDaysPerYear: 84,
    isPaid: true,
    deductWorkingDaysOnly: false,
    allowHalfDay: false,
    allowNegativeBalance: false,
    requiresAttachment: true,
    accrualMethod: "yearly_frontloaded",
    carryoverLimit: 0,
    carryoverExpiryMonths: 0,
    color: "#db2777",
  },
  {
    id: "emergency_5",
    code: "LV-EMG",
    nameAr: "إجازة طارئة",
    nameEn: "Emergency Leave",
    descriptionAr: "إجازة مدفوعة للظروف العائلية والطارئة حتى 5 أيام سنوياً",
    maxDaysPerYear: 5,
    isPaid: true,
    deductWorkingDaysOnly: true,
    allowHalfDay: true,
    allowNegativeBalance: false,
    requiresAttachment: false,
    accrualMethod: "yearly_frontloaded",
    carryoverLimit: 0,
    carryoverExpiryMonths: 0,
    color: "#d97706",
  },
]);

function normalizeKey(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

export function filterMissingShiftPresets(
  existingShifts: ReadonlyArray<{ nameAr?: string | null; code?: string | null }>,
  presets: readonly QuickShiftPreset[] = QUICK_SHIFT_PRESETS,
): QuickShiftPreset[] {
  const existingNames = new Set(
    existingShifts.map((s) => normalizeKey(s.nameAr)).filter(Boolean),
  );
  const existingCodes = new Set(
    existingShifts.map((s) => normalizeKey(s.code)).filter(Boolean),
  );

  return presets.filter((preset) => {
    const nameKey = normalizeKey(preset.nameAr);
    const codeKey = normalizeKey(preset.code);
    return !existingNames.has(nameKey) && !existingCodes.has(codeKey);
  });
}

export function filterMissingLeavePresets(
  existingLeaveTypes: ReadonlyArray<{ nameAr?: string | null }>,
  presets: readonly QuickLeavePreset[] = QUICK_LEAVE_PRESETS,
): QuickLeavePreset[] {
  const existingNames = new Set(
    existingLeaveTypes.map((lt) => normalizeKey(lt.nameAr)).filter(Boolean),
  );

  return presets.filter((preset) => !existingNames.has(normalizeKey(preset.nameAr)));
}

export function resolveWizardInitialStep(progress: WizardProgressInput): WizardStepNumber {
  if (!progress.hasCompany) return 1;
  if (!progress.hasOrg) return 2;
  if (!progress.hasShifts) return 3;
  if (!progress.hasLeaves) return 4;
  return 5;
}

export function buildShiftPayloadFromPreset(
  preset: QuickShiftPreset,
  options?: { companyId?: string; effectiveFrom?: string },
): Partial<ShiftDefinition> {
  return {
    companyId: options?.companyId,
    code: preset.code,
    nameAr: preset.nameAr,
    nameEn: preset.nameEn,
    color: preset.color,
    type: preset.type,
    startTime: preset.startTime,
    endTime: preset.endTime,
    flexibleHours: preset.type === "flexible" ? preset.flexibleHours ?? 8 : undefined,
    graceMinutesArrival: preset.graceMinutesArrival,
    graceMinutesDeparture: preset.graceMinutesDeparture,
    allowSinglePunch: preset.allowSinglePunch,
    overtimeEligible: preset.overtimeEligible,
    breakType: preset.breakType,
    autoDeductBreaks: preset.breakType === "unpaid",
    minRestHoursAfter: preset.minRestHoursAfter,
    effectiveFrom: options?.effectiveFrom ?? new Date().toISOString().slice(0, 10),
  };
}

export function buildLeaveTypeInputFromPreset(
  preset: QuickLeavePreset,
  options?: { companyId?: string; jurisdiction?: string },
): CreateLeaveTypeInput {
  return {
    code: preset.code,
    nameAr: preset.nameAr,
    nameEn: preset.nameEn,
    color: preset.color,
    maxDaysPerYear: preset.maxDaysPerYear,
    isPaid: preset.isPaid,
    deductFromWorkingDaysOnly: preset.deductWorkingDaysOnly,
    allowHalfDay: preset.allowHalfDay,
    allowNegativeBalance: preset.allowNegativeBalance,
    requiresAttachment: preset.requiresAttachment,
    accrualMethod: preset.accrualMethod,
    carryoverLimitDays: preset.carryoverLimit,
    carryoverExpiryMonths: preset.carryoverExpiryMonths,
    companyId: options?.companyId,
    jurisdiction: options?.jurisdiction,
  };
}
