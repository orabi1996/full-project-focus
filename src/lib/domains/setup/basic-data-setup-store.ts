import { useCallback, useEffect, useState } from "react";
import type { Employee, WorkLocation } from "../../../types";

// ============================================================================
// Focus HRMS — System Settings -> Basic Data Setup (تهيئة البيانات الأساسية)
// Covers the complete 3-group, 8-screen Enterprise HRMS Master Configuration:
//   1. التهيئة العامة للبرنامج: تهيئة البيانات الأساسية + تهيئة ربط الحسابات
//   2. تهيئة بيانات الشركات والأفرع: تهيئة بيانات الشركة + مستندات الشركة والأفرع
//   3. إعدادات أخرى: تهيئة السنوات والشهور + تهيئة الكفلاء + تهيئة أسباب الإيقاف
//      + تحديد أعداد الموظفين في الفروع
// ============================================================================

export type BasicDataGroupId =
  | "general_program"
  | "companies_branches"
  | "other_settings";

export type BasicDataScreenId =
  | "general_program_settings"
  | "basic_data_general"
  | "account_linking"
  | "company_profile"
  | "company_branch_docs"
  | "fiscal_years_months"
  | "sponsors_setup"
  | "suspension_reasons"
  | "branch_headcount_limits";

export interface BasicDataScreenMeta {
  id: BasicDataScreenId;
  groupId: BasicDataGroupId;
  titleAr: string;
  subtitleAr: string;
}

export interface BasicDataGroupMeta {
  id: BasicDataGroupId;
  titleAr: string;
  subtitleAr: string;
  screens: readonly BasicDataScreenId[];
}

export const BASIC_DATA_GROUPS: readonly BasicDataGroupMeta[] = [
  {
    id: "general_program",
    titleAr: "تهيئة البيانات الأساسية",
    subtitleAr: "التهيئة العامة للبرنامج، البيانات الأساسية، وربط الحسابات",
    screens: ["general_program_settings", "basic_data_general", "account_linking"],
  },
  {
    id: "companies_branches",
    titleAr: "تهيئة بيانات الشركات والأفرع",
    subtitleAr: "ملف المنشأة والأفرع والوثائق الرسمية",
    screens: ["company_profile", "company_branch_docs"],
  },
  {
    id: "other_settings",
    titleAr: "إعدادات أخرى",
    subtitleAr: "السنوات والشهور، الكفلاء، أسباب الإيقاف، وأعداد الفروع",
    screens: [
      "fiscal_years_months",
      "sponsors_setup",
      "suspension_reasons",
      "branch_headcount_limits",
    ],
  },
] as const;

export const BASIC_DATA_SCREENS: readonly BasicDataScreenMeta[] = [
  {
    id: "general_program_settings",
    groupId: "general_program",
    titleAr: "التهيئة العامة للبرنامج",
    subtitleAr: "البريد الإلكتروني، شاشة الموظف، المساءلات، الإشعارات، المسارات، البنك، والطلبات",
  },
  {
    id: "basic_data_general",
    groupId: "general_program",
    titleAr: "تهيئة البيانات الأساسية",
    subtitleAr: "التقويم، الترقيم الوظيفي، فترة التجربة، والبيانات المرجعية للنظام",
  },
  {
    id: "account_linking",
    groupId: "general_program",
    titleAr: "تهيئة ربط الحسابات",
    subtitleAr: "ربط بنود الرواتب والبدلات والتأمينات والسلف بدليل الحسابات (GL)",
  },
  {
    id: "company_profile",
    groupId: "companies_branches",
    titleAr: "تهيئة بيانات الشركة",
    subtitleAr: "الاسم القانوني، السجل التجاري، الضريبة، والحسابات البنكية WPS",
  },
  {
    id: "company_branch_docs",
    groupId: "companies_branches",
    titleAr: "مستندات الشركة والأفرع",
    subtitleAr: "السجلات، التراخيص البلدية، التأمينات، عقود الإيجار وتنبيهات الانتهاء",
  },
  {
    id: "fiscal_years_months",
    groupId: "other_settings",
    titleAr: "تهيئة السنوات والشهور",
    subtitleAr: "فتح وإغلاق السنوات المالية والفترات الشهرية للرواتب والحضور",
  },
  {
    id: "sponsors_setup",
    groupId: "other_settings",
    titleAr: "تهيئة الكفلاء",
    subtitleAr: "دليل الكفلاء والمنشآت الشقيقة وأرقام ملفات مكتب العمل",
  },
  {
    id: "suspension_reasons",
    groupId: "other_settings",
    titleAr: "تهيئة أسباب الإيقاف",
    subtitleAr: "أسباب إيقاف المسير والإيقاف المؤقت وإنهاء الخدمة وأثرها النظامي",
  },
  {
    id: "branch_headcount_limits",
    groupId: "other_settings",
    titleAr: "تحديد أعداد الموظفين في الفروع",
    subtitleAr: "السقف الاستيعابي ونسبة التوطين المستهدفة مقارنة بالعدد الفعلي لكل فرع",
  },
] as const;

export const VALID_BASIC_DATA_SCREENS: readonly BasicDataScreenId[] = BASIC_DATA_SCREENS.map(
  (s) => s.id,
);

export function isValidBasicDataScreen(value: string | null | undefined): value is BasicDataScreenId {
  if (!value) return false;
  return (VALID_BASIC_DATA_SCREENS as readonly string[]).includes(value);
}

export function getBasicDataScreenMeta(id: BasicDataScreenId): BasicDataScreenMeta {
  return BASIC_DATA_SCREENS.find((s) => s.id === id) ?? BASIC_DATA_SCREENS[0];
}

// ============================================================================
// Data Models
// ============================================================================

export type GeneralProgramTabId =
  | "email_config"
  | "email_creation"
  | "employee_screen"
  | "attendance_inquiries"
  | "other_rules"
  | "notifications"
  | "program_paths"
  | "bank_setup"
  | "requests_settings";

export interface GeneralProgramTabMeta {
  id: GeneralProgramTabId;
  titleAr: string;
}

export const GENERAL_PROGRAM_TABS: readonly GeneralProgramTabMeta[] = [
  { id: "email_config", titleAr: "تهيئة البريد الالكتروني" },
  { id: "email_creation", titleAr: "اعدادات أنشاء الأيميلات" },
  { id: "employee_screen", titleAr: "اعدادات شاشة الموظف" },
  { id: "attendance_inquiries", titleAr: "اعدادات المسائلات للحضور والانصراف" },
  { id: "other_rules", titleAr: "اخرى" },
  { id: "notifications", titleAr: "الاشعارات" },
  { id: "program_paths", titleAr: "اعدادات مسارات البرامج" },
  { id: "bank_setup", titleAr: "تهيئة البنك" },
  { id: "requests_settings", titleAr: "إعدادات الطلبات" },
] as const;

export interface AttendanceInquiryRuleConfig {
  enabled: boolean;
  templateLabel: string;
  messageText: string;
}

export interface NotificationAudienceGroup {
  deptConcerned: string;
  deptRecipients: string;
  branchConcerned: string;
  branchRecipients: string;
}

export interface GeneralProgramSettings {
  emailConfig: {
    host: string;
    port: number;
    email: string;
    password: string;
  };
  emailCreation: {
    email: string;
    mailServer: string;
  };
  employeeScreen: {
    requireEnglishName: boolean;
    requireMainDepartment: boolean;
    requireSector: boolean;
    requireTrack: boolean;
    requireDirectManager: boolean;
    requireJobTitle: boolean;
    requireMobile: boolean;
    requireHomeCountryAddress: boolean;
    requireCurrentAddress: boolean;
    requireBuildingNumber: boolean;
    requirePostalCode: boolean;
    requireAdditionalNumber: boolean;
    requireDistrict: boolean;
  };
  attendanceInquiries: {
    systemAdminUser: string;
    autoCloseAfterHours: number;
    morningLate: AttendanceInquiryRuleConfig;
    morningEarlyLeave: AttendanceInquiryRuleConfig;
    autoAbsence: AttendanceInquiryRuleConfig;
    missingPunch: AttendanceInquiryRuleConfig;
    eveningLate: AttendanceInquiryRuleConfig;
    eveningEarlyLeave: AttendanceInquiryRuleConfig;
    emailSignature: string;
  };
  otherRules: {
    linkGeneralAccounts: boolean;
    defaultBranches: boolean;
    defaultMonthsAndYears: boolean;
    addInsuredSalaryToReports: boolean;
    addHousingAllowanceToBasic: boolean;
    calcUnpaidLeaveByFiscalCalendar: boolean;
    calcBiometricDeductionByMonthEnd: boolean;
    linkVisaRequestsWithLeave: boolean;
    calcEosbAnnual360Days: boolean;
    showPayrollReportWithAltBasicSalary: boolean;
    maxDeductionDays: number;
    minDaysForSalary: number;
    resourceEntitlementValue: number;
    bankCommissionDeductionType: string;
    citizenNationality: string;
    resourceEntitlementType: string;
    gosiDeductionType: string;
    visaAnnualLeaveDays: number;
    visaAnnualPenaltyDays: number;
    visaSubAccount: string;
    biometricLateCalcMethod: "daily" | "monthly" | "hourly";
    biometricEarlyLeaveCalcMethod: "daily" | "monthly" | "hourly";
    leaveCarryoverMode: "manual" | "auto";
  };
  notifications: {
    enableNotificationsSystem: boolean;
    mobileCheckIntervalSeconds: number;
    mobileMaxDelayMinutes: number;
    enableTaskDelayNotification: boolean;
    taskDelayNotificationTime: string;
    probationEnd: {
      enabled: boolean;
      notifyEmployee: boolean;
      maxNotificationExpiryDays: number;
      audience: NotificationAudienceGroup;
    };
    employeeDocuments: {
      enabled: boolean;
      notifyOwner: boolean;
      documentTypes: string;
      maxNotificationExpiryDays: number;
      audience: NotificationAudienceGroup;
    };
    employeeContracts: {
      enabled: boolean;
      notifyOwner: boolean;
      contractExpiryNoticePeriod: number;
      alertDaysBefore: number;
      maxNotificationExpiryDays: number;
      audience: NotificationAudienceGroup;
    };
    companyBranchDocuments: {
      enabled: boolean;
      alertDaysBefore: number;
      maxNotificationExpiryDays: number;
      audience: NotificationAudienceGroup;
    };
  };
  programPaths: {
    accountsPath: string;
    ssoPath: string;
    supportServicesPath: string;
    studentAccountsPath: string;
    warehousesPath: string;
    showBioTimeScreens: boolean;
  };
  bankSetup: {
    atmAccountLength: number;
    bankAccountLength: number;
    kafalaAccountLength: number;
    kafalaClientLength: number;
    bankCountryType: "saudi" | "egyptian" | "qatari";
  };
  requestsSettings: {
    requireIbanCertificateOnBankUpdate: boolean;
    requireManagerApprovalOnBankUpdate: boolean;
    requireNotesAndAttachmentsForPermissions: boolean;
    newBiometricDeviceApprovers: string;
    enableGoReturnPermissionFromBiometric: boolean;
    minMinutesBetweenTwoPunches: number;
    goReturnCalcMethod: "same_as_late_policy" | "exact_minutes" | "tiered_slices";
  };
  updatedAt: string;
}

export type CalendarSystemType = "gregorian" | "hijri" | "both";
export type WeekendPatternType = "fri_sat" | "sat_sun" | "fri_only";

export interface GeneralProgramBasicData {
  defaultCountryCode: string;
  defaultCurrency: string;
  calendarSystem: CalendarSystemType;
  employeeCodePrefix: string;
  employeeCodeStartNumber: number;
  defaultProbationDays: number;
  defaultContractMonths: number;
  payrollCutoffDay: number;
  standardMonthlyWorkDays: number;
  standardDailyHours: number;
  weekendPattern: WeekendPatternType;
  docExpiryAlertDays: number;
  iqamaExpiryAlertDays: number;
  enforceBranchHeadcountCap: boolean;
  requireReasonOnPayrollHold: boolean;
  updatedAt: string;
}

export type GlEntrySide = "debit" | "credit";
export type GlCostCenterMode = "by_department" | "by_branch" | "company_wide";

export interface GlAccountMappingRecord {
  id: string;
  componentKey: string;
  componentNameAr: string;
  glAccountCode: string;
  glAccountNameAr: string;
  entrySide: GlEntrySide;
  costCenterMode: GlCostCenterMode;
  isActive: boolean;
  notes?: string;
}

export type CompanyBranchDocCategory =
  | "cr"
  | "zatca_vat"
  | "gosi"
  | "qiwa_nitaqat"
  | "baladiya"
  | "civil_defense"
  | "chamber"
  | "lease_contract"
  | "national_address"
  | "other";

export interface CompanyBranchDocumentRecord {
  id: string;
  category: CompanyBranchDocCategory;
  titleAr: string;
  documentNumber: string;
  issuerAuthority: string;
  branchId: string; // "company_hq" or WorkLocation.id
  branchNameAr: string;
  issueDate: string;
  expiryDate: string;
  alertDaysBefore: number;
  notes?: string;
}

export type FiscalMonthStatus = "open" | "locked" | "closed";

export interface FiscalMonthPeriod {
  monthNumber: number; // 1..12
  periodCode: string; // e.g. "2026-01"
  nameAr: string;
  startDate: string;
  endDate: string;
  workingDays: number;
  status: FiscalMonthStatus;
  isCurrent: boolean;
}

export interface FiscalYearRecord {
  id: string;
  year: number;
  nameAr: string;
  startDate: string;
  endDate: string;
  status: "open" | "closed";
  months: FiscalMonthPeriod[];
}

export type SponsorType = "main_company" | "branch_entity" | "sister_company" | "external_sponsor";

export interface SponsorRecord {
  id: string;
  code: string;
  nameAr: string;
  nameEn?: string;
  unifiedNumber: string; // 700xxxxxxx or ID
  laborOfficeNumber?: string;
  sponsorType: SponsorType;
  city?: string;
  contactPhone?: string;
  maxVisaQuota: number;
  isActive: boolean;
  notes?: string;
}

export type SuspensionCategory =
  | "payroll_hold"
  | "temporary_suspension"
  | "termination_art80"
  | "contract_end_art84"
  | "resignation_art85"
  | "unpaid_leave"
  | "absconding";

export type EosbImpactType = "full" | "prorated" | "none" | "not_applicable";

export interface SuspensionReasonRecord {
  id: string;
  code: string;
  nameAr: string;
  nameEn?: string;
  category: SuspensionCategory;
  stopsPayroll: boolean;
  eosbImpact: EosbImpactType;
  requiresApproval: boolean;
  isActive: boolean;
  legalReference?: string;
}

export interface BranchHeadcountLimitRecord {
  branchId: string;
  branchNameAr: string;
  city?: string;
  plannedHeadcount: number;
  targetSaudiPercent: number;
  monthlyBudgetCap: number;
  enforceHardStop: boolean;
  notes?: string;
}

export interface BasicDataSetupState {
  general: GeneralProgramBasicData;
  generalProgram: GeneralProgramSettings;
  glMappings: GlAccountMappingRecord[];
  branchDocuments: CompanyBranchDocumentRecord[];
  fiscalYears: FiscalYearRecord[];
  sponsors: SponsorRecord[];
  suspensionReasons: SuspensionReasonRecord[];
  branchLimits: BranchHeadcountLimitRecord[];
}

// ============================================================================
// Arabic Labels & Presets
// ============================================================================

export const DOC_CATEGORY_LABELS_AR: Record<CompanyBranchDocCategory, string> = {
  cr: "السجل التجاري (CR)",
  zatca_vat: "شهادة ضريبة القيمة المضافة (ZATCA)",
  gosi: "شهادة التأمينات الاجتماعية (GOSI)",
  qiwa_nitaqat: "شهادة نطاقات / قوى",
  baladiya: "رخصة البلدية (بلدي)",
  civil_defense: "شهادة الدفاع المدني",
  chamber: "اشتراك الغرفة التجارية",
  lease_contract: "عقد إيجار المقر / الفرع",
  national_address: "شهادة العنوان الوطني",
  other: "مستند رسمي آخر",
};

export const SPONSOR_TYPE_LABELS_AR: Record<SponsorType, string> = {
  main_company: "المنشأة الرئيسية",
  branch_entity: "فرع مستقل",
  sister_company: "شركة شقيقة",
  external_sponsor: "كفيل خارجي / متعاقد",
};

export const SUSPENSION_CATEGORY_LABELS_AR: Record<SuspensionCategory, string> = {
  payroll_hold: "إيقاف مسير مالي",
  temporary_suspension: "إيقاف مؤقت عن العمل",
  termination_art80: "فصل بدون مكافأة (مادة 80)",
  contract_end_art84: "انتهاء عقد / تصفية (مادة 84)",
  resignation_art85: "استقالة (مادة 85)",
  unpaid_leave: "إجازة بدون راتب",
  absconding: "انقطاع عن العمل",
};

export const EOSB_IMPACT_LABELS_AR: Record<EosbImpactType, string> = {
  full: "مكافأة كاملة",
  prorated: "مكافأة نسبية",
  none: "بدون مكافأة",
  not_applicable: "لا ينطبق (إيقاف فقط)",
};

export const GL_COST_CENTER_MODE_LABELS_AR: Record<GlCostCenterMode, string> = {
  by_department: "حسب مركز تكلفة الإدارة",
  by_branch: "حسب مركز تكلفة الفرع",
  company_wide: "على مستوى المنشأة",
};

const ARABIC_MONTHS = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
] as const;

export function buildFiscalYear(year: number, activeMonthNumber?: number): FiscalYearRecord {
  const safeYear = Math.max(2020, Math.min(2099, Math.floor(year)));
  const months: FiscalMonthPeriod[] = ARABIC_MONTHS.map((nameAr, idx) => {
    const monthNumber = idx + 1;
    const mm = String(monthNumber).padStart(2, "0");
    const lastDay = new Date(Date.UTC(safeYear, monthNumber, 0)).getUTCDate();
    return {
      monthNumber,
      periodCode: `${safeYear}-${mm}`,
      nameAr: `${nameAr} ${safeYear}`,
      startDate: `${safeYear}-${mm}-01`,
      endDate: `${safeYear}-${mm}-${String(lastDay).padStart(2, "0")}`,
      workingDays: 22,
      status: "open",
      isCurrent: activeMonthNumber === monthNumber,
    };
  });

  return {
    id: `fy_${safeYear}`,
    year: safeYear,
    nameAr: `السنة المالية ${safeYear}`,
    startDate: `${safeYear}-01-01`,
    endDate: `${safeYear}-12-31`,
    status: "open",
    months,
  };
}

export const DEFAULT_GL_ACCOUNT_PRESETS: readonly GlAccountMappingRecord[] = [
  {
    id: "gl_basic_salary",
    componentKey: "basic_salary",
    componentNameAr: "مصروف الرواتب الأساسية",
    glAccountCode: "510101",
    glAccountNameAr: "رواتب وأجور الموظفين الأساسية",
    entrySide: "debit",
    costCenterMode: "by_department",
    isActive: true,
  },
  {
    id: "gl_housing_allowance",
    componentKey: "housing_allowance",
    componentNameAr: "مصروف بدل السكن",
    glAccountCode: "510102",
    glAccountNameAr: "بدلات السكن للموظفين",
    entrySide: "debit",
    costCenterMode: "by_department",
    isActive: true,
  },
  {
    id: "gl_transport_allowance",
    componentKey: "transport_allowance",
    componentNameAr: "مصروف بدل النقل والانتقال",
    glAccountCode: "510103",
    glAccountNameAr: "بدلات النقل والمواصلات",
    entrySide: "debit",
    costCenterMode: "by_department",
    isActive: true,
  },
  {
    id: "gl_overtime",
    componentKey: "overtime",
    componentNameAr: "مصروف العمل الإضافي",
    glAccountCode: "510104",
    glAccountNameAr: "أجور ساعات العمل الإضافي",
    entrySide: "debit",
    costCenterMode: "by_branch",
    isActive: true,
  },
  {
    id: "gl_gosi_employer",
    componentKey: "gosi_employer",
    componentNameAr: "مصروف التأمينات الاجتماعية (حصة المنشأة)",
    glAccountCode: "510201",
    glAccountNameAr: "مساهمة المنشأة في التأمينات الاجتماعية GOSI",
    entrySide: "debit",
    costCenterMode: "by_department",
    isActive: true,
  },
  {
    id: "gl_eosb_expense",
    componentKey: "eosb_provision",
    componentNameAr: "مخصص مكافأة نهاية الخدمة (EOSB)",
    glAccountCode: "220101",
    glAccountNameAr: "مخصص نهاية خدمة الموظفين",
    entrySide: "credit",
    costCenterMode: "company_wide",
    isActive: true,
  },
  {
    id: "gl_gosi_payable",
    componentKey: "gosi_payable",
    componentNameAr: "مستحقات التأمينات الاجتماعية الدائنة",
    glAccountCode: "210301",
    glAccountNameAr: "هيئة التأمينات الاجتماعية — مستحق الدفع",
    entrySide: "credit",
    costCenterMode: "company_wide",
    isActive: true,
  },
  {
    id: "gl_loans_receivable",
    componentKey: "employee_loans",
    componentNameAr: "ذمم السلف والقروض على الموظفين",
    glAccountCode: "120401",
    glAccountNameAr: "سلف وعهد الموظفين",
    entrySide: "credit",
    costCenterMode: "company_wide",
    isActive: true,
  },
  {
    id: "gl_net_payroll_payable",
    componentKey: "net_salaries_payable",
    componentNameAr: "صافي الرواتب المستحقة للموظفين",
    glAccountCode: "210201",
    glAccountNameAr: "رواتب وأجور مستحقة الصرف",
    entrySide: "credit",
    costCenterMode: "company_wide",
    isActive: true,
  },
  {
    id: "gl_bank_wps",
    componentKey: "wps_bank_clearing",
    componentNameAr: "حساب البنك الرئيسي — حماية الأجور (WPS)",
    glAccountCode: "110201",
    glAccountNameAr: "النقدية بالبنوك — حساب صرف الرواتب",
    entrySide: "credit",
    costCenterMode: "company_wide",
    isActive: true,
  },
];

export const DEFAULT_SUSPENSION_REASON_PRESETS: readonly SuspensionReasonRecord[] = [
  {
    id: "sr_payroll_hold_audit",
    code: "HOLD-01",
    nameAr: "إيقاف صرف الراتب مؤقتاً لحين استكمال الوثائق البنكية أو العهد",
    nameEn: "Temporary Payroll Hold - Pending Bank/Asset Clearance",
    category: "payroll_hold",
    stopsPayroll: true,
    eosbImpact: "not_applicable",
    requiresApproval: true,
    isActive: true,
    legalReference: "اللائحة الداخلية للرواتب",
  },
  {
    id: "sr_investigation_hold",
    code: "SUSP-02",
    nameAr: "إيقاف مؤقت عن العمل لحين انتهاء التحقيق الإداري",
    nameEn: "Temporary Administrative Suspension Pending Investigation",
    category: "temporary_suspension",
    stopsPayroll: false,
    eosbImpact: "not_applicable",
    requiresApproval: true,
    isActive: true,
    legalReference: "نظام العمل السعودي — لائحة الجزاءات",
  },
  {
    id: "sr_unpaid_leave",
    code: "UNPD-03",
    nameAr: "إجازة طويلة بدون راتب بموافقة الإدارة",
    nameEn: "Approved Extended Unpaid Leave",
    category: "unpaid_leave",
    stopsPayroll: true,
    eosbImpact: "not_applicable",
    requiresApproval: true,
    isActive: true,
    legalReference: "المادة 116 — نظام العمل السعودي",
  },
  {
    id: "sr_absconding",
    code: "ABSC-04",
    nameAr: "انقطاع عن العمل بدون عذر مشروع",
    nameEn: "Unexcused Absence / Job Abandonment",
    category: "absconding",
    stopsPayroll: true,
    eosbImpact: "none",
    requiresApproval: true,
    isActive: true,
    legalReference: "المادة 80 (فقرة 7) — نظام العمل السعودي",
  },
  {
    id: "sr_contract_end",
    code: "END-84",
    nameAr: "انتهاء مدة العقد أو عدم التجديد بالتراضي",
    nameEn: "Contract Expiration / Non-Renewal",
    category: "contract_end_art84",
    stopsPayroll: true,
    eosbImpact: "full",
    requiresApproval: true,
    isActive: true,
    legalReference: "المادة 84 — نظام العمل السعودي",
  },
  {
    id: "sr_resignation",
    code: "RES-85",
    nameAr: "استقالة الموظف",
    nameEn: "Employee Resignation",
    category: "resignation_art85",
    stopsPayroll: true,
    eosbImpact: "prorated",
    requiresApproval: true,
    isActive: true,
    legalReference: "المادة 85 — نظام العمل السعودي",
  },
  {
    id: "sr_art80_termination",
    code: "TERM-80",
    nameAr: "فسخ العقد لمخالفة جسيمة (بدون مكافأة)",
    nameEn: "Termination for Cause (Article 80)",
    category: "termination_art80",
    stopsPayroll: true,
    eosbImpact: "none",
    requiresApproval: true,
    isActive: true,
    legalReference: "المادة 80 — نظام العمل السعودي",
  },
];

export function createDefaultGeneralProgramSettings(): GeneralProgramSettings {
  const emptyAudience = (): NotificationAudienceGroup => ({
    deptConcerned: "",
    deptRecipients: "",
    branchConcerned: "",
    branchRecipients: "",
  });

  return {
    emailConfig: {
      host: "smtp.gmail.com",
      port: 587,
      email: "",
      password: "",
    },
    emailCreation: {
      email: "",
      mailServer: "",
    },
    employeeScreen: {
      requireEnglishName: false,
      requireMainDepartment: false,
      requireSector: false,
      requireTrack: false,
      requireDirectManager: false,
      requireJobTitle: false,
      requireMobile: false,
      requireHomeCountryAddress: false,
      requireCurrentAddress: false,
      requireBuildingNumber: false,
      requirePostalCode: false,
      requireAdditionalNumber: false,
      requireDistrict: false,
    },
    attendanceInquiries: {
      systemAdminUser: "System Admin",
      autoCloseAfterHours: 72,
      morningLate: {
        enabled: true,
        templateLabel: "تأخير صباحي آلي من البصمة",
        messageText: "تم رصد تأخير صباحي وفقاً لسجلات الحضور والانصراف، يرجى التوضيح.",
      },
      morningEarlyLeave: {
        enabled: true,
        templateLabel: "انصراف مبكر صباحي من البصمة",
        messageText: "تم رصد انصراف مبكر صباحي وفقاً لسجلات الحضور والانصراف، يرجى التوضيح.",
      },
      autoAbsence: {
        enabled: true,
        templateLabel: "غياب آلي من البصمة",
        messageText: "تم رصد غيابكم عن العمل وفقاً لسجلات الحضور والانصراف الآلية، يرجى تقديم المبرر.",
      },
      missingPunch: {
        enabled: true,
        templateLabel: "عدم تسجيل أحد البصمات",
        messageText: "تم رصد عدم تسجيل إحدى بصمات الدوام، يرجى توضيح السبب.",
      },
      eveningLate: {
        enabled: false,
        templateLabel: "تأخير مسائي آلي من البصمة",
        messageText: "",
      },
      eveningEarlyLeave: {
        enabled: false,
        templateLabel: "انصراف مبكر مسائي من البصمة",
        messageText: "",
      },
      emailSignature: "",
    },
    otherRules: {
      linkGeneralAccounts: true,
      defaultBranches: false,
      defaultMonthsAndYears: false,
      addInsuredSalaryToReports: false,
      addHousingAllowanceToBasic: false,
      calcUnpaidLeaveByFiscalCalendar: false,
      calcBiometricDeductionByMonthEnd: false,
      linkVisaRequestsWithLeave: false,
      calcEosbAnnual360Days: false,
      showPayrollReportWithAltBasicSalary: false,
      maxDeductionDays: 30,
      minDaysForSalary: 0,
      resourceEntitlementValue: 3,
      bankCommissionDeductionType: "العمولات البنكية",
      citizenNationality: "سعودي",
      resourceEntitlementType: "راتب أساسي",
      gosiDeductionType: "تأمينات اجتماعية",
      visaAnnualLeaveDays: 60,
      visaAnnualPenaltyDays: 30,
      visaSubAccount: "",
      biometricLateCalcMethod: "daily",
      biometricEarlyLeaveCalcMethod: "daily",
      leaveCarryoverMode: "manual",
    },
    notifications: {
      enableNotificationsSystem: true,
      mobileCheckIntervalSeconds: 15,
      mobileMaxDelayMinutes: 10,
      enableTaskDelayNotification: false,
      taskDelayNotificationTime: "09:00",
      probationEnd: {
        enabled: false,
        notifyEmployee: false,
        maxNotificationExpiryDays: 0,
        audience: emptyAudience(),
      },
      employeeDocuments: {
        enabled: false,
        notifyOwner: false,
        documentTypes: "",
        maxNotificationExpiryDays: 0,
        audience: emptyAudience(),
      },
      employeeContracts: {
        enabled: false,
        notifyOwner: false,
        contractExpiryNoticePeriod: 0,
        alertDaysBefore: 0,
        maxNotificationExpiryDays: 0,
        audience: emptyAudience(),
      },
      companyBranchDocuments: {
        enabled: false,
        alertDaysBefore: 0,
        maxNotificationExpiryDays: 0,
        audience: emptyAudience(),
      },
    },
    programPaths: {
      accountsPath: "",
      ssoPath: "",
      supportServicesPath: "",
      studentAccountsPath: "",
      warehousesPath: "",
      showBioTimeScreens: true,
    },
    bankSetup: {
      atmAccountLength: 10,
      bankAccountLength: 24,
      kafalaAccountLength: 10,
      kafalaClientLength: 10,
      bankCountryType: "saudi",
    },
    requestsSettings: {
      requireIbanCertificateOnBankUpdate: false,
      requireManagerApprovalOnBankUpdate: false,
      requireNotesAndAttachmentsForPermissions: false,
      newBiometricDeviceApprovers: "",
      enableGoReturnPermissionFromBiometric: true,
      minMinutesBetweenTwoPunches: 5,
      goReturnCalcMethod: "same_as_late_policy",
    },
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultBasicDataSetupState(
  companyNameAr?: string,
  crNumber?: string,
): BasicDataSetupState {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  return {
    general: {
      defaultCountryCode: "SA",
      defaultCurrency: "SAR",
      calendarSystem: "both",
      employeeCodePrefix: "EMP-",
      employeeCodeStartNumber: 1001,
      defaultProbationDays: 90,
      defaultContractMonths: 12,
      payrollCutoffDay: 25,
      standardMonthlyWorkDays: 30,
      standardDailyHours: 8,
      weekendPattern: "fri_sat",
      docExpiryAlertDays: 30,
      iqamaExpiryAlertDays: 60,
      enforceBranchHeadcountCap: false,
      requireReasonOnPayrollHold: true,
      updatedAt: now.toISOString(),
    },
    generalProgram: createDefaultGeneralProgramSettings(),
    glMappings: DEFAULT_GL_ACCOUNT_PRESETS.map((item) => ({ ...item })),
    branchDocuments: [],
    fiscalYears: [buildFiscalYear(currentYear, currentMonth)],
    sponsors: companyNameAr
      ? [
          {
            id: "sp_main_company",
            code: "KAF-001",
            nameAr: companyNameAr,
            unifiedNumber: crNumber || "7000000000",
            sponsorType: "main_company",
            maxVisaQuota: 100,
            isActive: true,
            notes: "الكفيل الرئيسي الافتراضي للمنشأة",
          },
        ]
      : [],
    suspensionReasons: DEFAULT_SUSPENSION_REASON_PRESETS.map((item) => ({ ...item })),
    branchLimits: [],
  };
}

// ============================================================================
// Pure Domain Helpers (Expiry Status & Branch Headcount Analytics)
// ============================================================================

export type DocumentExpiryStatus = "valid" | "expiring_soon" | "expired" | "no_expiry";

export function evaluateDocumentExpiryStatus(
  expiryDate: string | undefined | null,
  alertDaysBefore = 30,
  referenceDate: Date = new Date(),
): { status: DocumentExpiryStatus; daysRemaining: number | null } {
  if (!expiryDate || !expiryDate.trim()) {
    return { status: "no_expiry", daysRemaining: null };
  }
  const parsed = new Date(`${expiryDate.trim()}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return { status: "no_expiry", daysRemaining: null };
  }
  const refStart = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const diffDays = Math.ceil((parsed.getTime() - refStart.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return { status: "expired", daysRemaining: diffDays };
  if (diffDays <= Math.max(1, alertDaysBefore)) {
    return { status: "expiring_soon", daysRemaining: diffDays };
  }
  return { status: "valid", daysRemaining: diffDays };
}

export interface BranchHeadcountSummaryRow {
  branchId: string;
  branchNameAr: string;
  city: string;
  plannedHeadcount: number;
  actualHeadcount: number;
  saudiActualCount: number;
  actualSaudiPercent: number;
  targetSaudiPercent: number;
  remainingVacancies: number;
  occupancyPercent: number;
  monthlyBudgetCap: number;
  enforceHardStop: boolean;
  isOverQuota: boolean;
  meetsSaudiTarget: boolean;
  notes: string;
}

const isSaudiNationality = (nat?: string | null): boolean => {
  if (!nat) return false;
  const n = nat.trim().toLowerCase();
  return n.includes("سعود") || n === "sa" || n === "saudi" || n === "saudi arabia";
};

export function computeBranchHeadcountRows(
  workLocations: WorkLocation[],
  employees: Employee[],
  limits: BranchHeadcountLimitRecord[],
): BranchHeadcountSummaryRow[] {
  const limitByBranch = new Map<string, BranchHeadcountLimitRecord>();
  for (const l of limits) {
    limitByBranch.set(l.branchId, l);
  }

  const activeEmployees = employees.filter((e) => e.status !== "terminated");

  const seenIds = new Set<string>();
  const rows: BranchHeadcountSummaryRow[] = [];

  for (const loc of workLocations) {
    seenIds.add(loc.id);
    const saved = limitByBranch.get(loc.id);
    const branchEmps = activeEmployees.filter(
      (e) =>
        e.workLocationId === loc.id ||
        (loc.nameAr && e.workLocationName && e.workLocationName.trim() === loc.nameAr.trim()),
    );
    const actualHeadcount = branchEmps.length;
    const saudiActualCount = branchEmps.filter((e) => isSaudiNationality(e.nationality)).length;
    const actualSaudiPercent =
      actualHeadcount > 0 ? Math.round((saudiActualCount / actualHeadcount) * 100) : 0;
    const plannedHeadcount = saved?.plannedHeadcount ?? Math.max(actualHeadcount, 10);
    const targetSaudiPercent = saved?.targetSaudiPercent ?? 30;
    const remainingVacancies = plannedHeadcount - actualHeadcount;
    const occupancyPercent =
      plannedHeadcount > 0 ? Math.round((actualHeadcount / plannedHeadcount) * 100) : 0;

    rows.push({
      branchId: loc.id,
      branchNameAr: loc.nameAr || loc.nameEn || loc.code || "فرع غير مسمى",
      city: loc.city || saved?.city || "—",
      plannedHeadcount,
      actualHeadcount,
      saudiActualCount,
      actualSaudiPercent,
      targetSaudiPercent,
      remainingVacancies,
      occupancyPercent,
      monthlyBudgetCap: saved?.monthlyBudgetCap ?? 0,
      enforceHardStop: saved?.enforceHardStop ?? false,
      isOverQuota: plannedHeadcount > 0 && actualHeadcount > plannedHeadcount,
      meetsSaudiTarget: actualHeadcount === 0 || actualSaudiPercent >= targetSaudiPercent,
      notes: saved?.notes ?? "",
    });
  }

  // Also include any custom branch limits not matching a workLocation id
  for (const saved of limits) {
    if (seenIds.has(saved.branchId)) continue;
    const branchEmps = activeEmployees.filter((e) => e.workLocationId === saved.branchId);
    const actualHeadcount = branchEmps.length;
    const saudiActualCount = branchEmps.filter((e) => isSaudiNationality(e.nationality)).length;
    const actualSaudiPercent =
      actualHeadcount > 0 ? Math.round((saudiActualCount / actualHeadcount) * 100) : 0;
    const remainingVacancies = saved.plannedHeadcount - actualHeadcount;
    const occupancyPercent =
      saved.plannedHeadcount > 0
        ? Math.round((actualHeadcount / saved.plannedHeadcount) * 100)
        : 0;

    rows.push({
      branchId: saved.branchId,
      branchNameAr: saved.branchNameAr,
      city: saved.city || "—",
      plannedHeadcount: saved.plannedHeadcount,
      actualHeadcount,
      saudiActualCount,
      actualSaudiPercent,
      targetSaudiPercent: saved.targetSaudiPercent,
      remainingVacancies,
      occupancyPercent,
      monthlyBudgetCap: saved.monthlyBudgetCap,
      enforceHardStop: saved.enforceHardStop,
      isOverQuota: saved.plannedHeadcount > 0 && actualHeadcount > saved.plannedHeadcount,
      meetsSaudiTarget: actualHeadcount === 0 || actualSaudiPercent >= saved.targetSaudiPercent,
      notes: saved.notes ?? "",
    });
  }

  return rows;
}

// ============================================================================
// Tenant-Scoped Persistence (localStorage keyed strictly by companyId)
// ============================================================================

const STORAGE_PREFIX = "focus_hrms_basic_data_setup_v1:";
const SYNC_EVENT = "focus-hrms-basic-data-setup-updated";

export function getBasicDataStorageKey(companyId: string): string {
  const safeId = (companyId || "default").trim() || "default";
  return `${STORAGE_PREFIX}${safeId}`;
}

export function loadBasicDataSetupState(
  companyId: string,
  companyNameAr?: string,
  crNumber?: string,
): BasicDataSetupState {
  const defaults = createDefaultBasicDataSetupState(companyNameAr, crNumber);
  if (typeof window === "undefined") return defaults;

  try {
    const raw = window.localStorage.getItem(getBasicDataStorageKey(companyId));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<BasicDataSetupState>;
    const gp = parsed.generalProgram;
    return {
      general: { ...defaults.general, ...(parsed.general ?? {}) },
      generalProgram: {
        ...defaults.generalProgram,
        ...(gp ?? {}),
        emailConfig: { ...defaults.generalProgram.emailConfig, ...(gp?.emailConfig ?? {}) },
        emailCreation: { ...defaults.generalProgram.emailCreation, ...(gp?.emailCreation ?? {}) },
        employeeScreen: {
          ...defaults.generalProgram.employeeScreen,
          ...(gp?.employeeScreen ?? {}),
        },
        attendanceInquiries: {
          ...defaults.generalProgram.attendanceInquiries,
          ...(gp?.attendanceInquiries ?? {}),
          morningLate: {
            ...defaults.generalProgram.attendanceInquiries.morningLate,
            ...(gp?.attendanceInquiries?.morningLate ?? {}),
          },
          morningEarlyLeave: {
            ...defaults.generalProgram.attendanceInquiries.morningEarlyLeave,
            ...(gp?.attendanceInquiries?.morningEarlyLeave ?? {}),
          },
          autoAbsence: {
            ...defaults.generalProgram.attendanceInquiries.autoAbsence,
            ...(gp?.attendanceInquiries?.autoAbsence ?? {}),
          },
          missingPunch: {
            ...defaults.generalProgram.attendanceInquiries.missingPunch,
            ...(gp?.attendanceInquiries?.missingPunch ?? {}),
          },
          eveningLate: {
            ...defaults.generalProgram.attendanceInquiries.eveningLate,
            ...(gp?.attendanceInquiries?.eveningLate ?? {}),
          },
          eveningEarlyLeave: {
            ...defaults.generalProgram.attendanceInquiries.eveningEarlyLeave,
            ...(gp?.attendanceInquiries?.eveningEarlyLeave ?? {}),
          },
        },
        otherRules: { ...defaults.generalProgram.otherRules, ...(gp?.otherRules ?? {}) },
        notifications: {
          ...defaults.generalProgram.notifications,
          ...(gp?.notifications ?? {}),
          probationEnd: {
            ...defaults.generalProgram.notifications.probationEnd,
            ...(gp?.notifications?.probationEnd ?? {}),
            audience: {
              ...defaults.generalProgram.notifications.probationEnd.audience,
              ...(gp?.notifications?.probationEnd?.audience ?? {}),
            },
          },
          employeeDocuments: {
            ...defaults.generalProgram.notifications.employeeDocuments,
            ...(gp?.notifications?.employeeDocuments ?? {}),
            audience: {
              ...defaults.generalProgram.notifications.employeeDocuments.audience,
              ...(gp?.notifications?.employeeDocuments?.audience ?? {}),
            },
          },
          employeeContracts: {
            ...defaults.generalProgram.notifications.employeeContracts,
            ...(gp?.notifications?.employeeContracts ?? {}),
            audience: {
              ...defaults.generalProgram.notifications.employeeContracts.audience,
              ...(gp?.notifications?.employeeContracts?.audience ?? {}),
            },
          },
          companyBranchDocuments: {
            ...defaults.generalProgram.notifications.companyBranchDocuments,
            ...(gp?.notifications?.companyBranchDocuments ?? {}),
            audience: {
              ...defaults.generalProgram.notifications.companyBranchDocuments.audience,
              ...(gp?.notifications?.companyBranchDocuments?.audience ?? {}),
            },
          },
        },
        programPaths: { ...defaults.generalProgram.programPaths, ...(gp?.programPaths ?? {}) },
        bankSetup: { ...defaults.generalProgram.bankSetup, ...(gp?.bankSetup ?? {}) },
        requestsSettings: {
          ...defaults.generalProgram.requestsSettings,
          ...(gp?.requestsSettings ?? {}),
        },
      },
      glMappings: Array.isArray(parsed.glMappings) ? parsed.glMappings : defaults.glMappings,
      branchDocuments: Array.isArray(parsed.branchDocuments)
        ? parsed.branchDocuments
        : defaults.branchDocuments,
      fiscalYears:
        Array.isArray(parsed.fiscalYears) && parsed.fiscalYears.length > 0
          ? parsed.fiscalYears
          : defaults.fiscalYears,
      sponsors: Array.isArray(parsed.sponsors) ? parsed.sponsors : defaults.sponsors,
      suspensionReasons: Array.isArray(parsed.suspensionReasons)
        ? parsed.suspensionReasons
        : defaults.suspensionReasons,
      branchLimits: Array.isArray(parsed.branchLimits)
        ? parsed.branchLimits
        : defaults.branchLimits,
    };
  } catch {
    return defaults;
  }
}

export function saveBasicDataSetupState(companyId: string, state: BasicDataSetupState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getBasicDataStorageKey(companyId), JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { companyId } }));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function useBasicDataSetup(
  companyId: string,
  companyNameAr?: string,
  crNumber?: string,
) {
  const [state, setState] = useState<BasicDataSetupState>(() =>
    loadBasicDataSetupState(companyId, companyNameAr, crNumber),
  );

  useEffect(() => {
    setState(loadBasicDataSetupState(companyId, companyNameAr, crNumber));
  }, [companyId, companyNameAr, crNumber]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<{ companyId?: string }>).detail;
      if (!detail?.companyId || detail.companyId === companyId) {
        setState(loadBasicDataSetupState(companyId, companyNameAr, crNumber));
      }
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, [companyId, companyNameAr, crNumber]);

  const updateState = useCallback(
    (updater: (prev: BasicDataSetupState) => BasicDataSetupState) => {
      setState((prev) => {
        const next = updater(prev);
        saveBasicDataSetupState(companyId, next);
        return next;
      });
    },
    [companyId],
  );

  return { state, updateState };
}
