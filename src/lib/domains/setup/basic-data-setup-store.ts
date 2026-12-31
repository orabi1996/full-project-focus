import { useCallback, useEffect, useState } from "react";
import type { Employee, WorkLocation } from "../../../types";
import { supabase } from "../../../integrations/supabase/client";

const CLOUD_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cloudHydrateInFlight = new Map<string, Promise<BasicDataSetupState | null>>();
const cloudLastHydratedAt = new Map<string, number>();

function canSyncRegulationsToCloud(companyId: string): boolean {
  if (typeof window === "undefined") return false;
  if ((import.meta as unknown as { env?: Record<string, unknown> }).env?.VITEST) return false;
  if ((globalThis as unknown as { __vitest_worker__?: unknown }).__vitest_worker__) return false;
  return Boolean(companyId && CLOUD_UUID_RE.test(companyId.trim()));
}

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
  | "org_structure"
  | "company_branch_docs"
  | "fiscal_years_months"
  | "sponsors_setup"
  | "suspension_reasons"
  | "branch_headcount_limits";

export type RegulationScreenId =
  | "labor_law_auto_setup"
  | "earnings_regulation"
  | "deductions_regulation"
  | "bank_commissions_setup"
  | "leaves_setup"
  | "work_groups_setup"
  | "loans_setup"
  | "expenses_setup"
  | "assets_docs_setup"
  | "onboarding_probation_setup"
  | "approval_chains_setup";

export interface RegulationScreenMeta {
  id: RegulationScreenId;
  titleAr: string;
  subtitleAr: string;
}

export const REGULATIONS_SETUP_SCREENS: readonly RegulationScreenMeta[] = [
  {
    id: "labor_law_auto_setup",
    titleAr: "التهيئة التلقائية بقانون العمل",
    subtitleAr: "تهيئة النظام بالكامل بضغطة واحدة وفق نظام العمل السعودي (مكتب العمل) أو أي دولة معتمدة دون ازدواجية",
  },
  {
    id: "earnings_regulation",
    titleAr: "لائحة الاستحقاقات",
    subtitleAr: "تعريف البدلات والمزايا الثابتة والنسبية وخضوعها للتأمينات GOSI ونهاية الخدمة والإجازة",
  },
  {
    id: "deductions_regulation",
    titleAr: "لائحة الاستقطاعات",
    subtitleAr: "تعريف قواعد الخصم والاستقطاعات وسلسلة تدرّج التأمينات GOSI وسقف المادة 93 والربط المحاسبي",
  },
  {
    id: "bank_commissions_setup",
    titleAr: "تهيئة العمولات البنكية",
    subtitleAr: "رسوم التحويل الداخلي والمحلي والدولي وWPS لكل بنك وتحديد الجهة المتحملة للعمولة",
  },
  {
    id: "leaves_setup",
    titleAr: "لائحة الإجازات",
    subtitleAr: "المرجع الموحّد لأنواع الإجازات والاستحقاق والترحيل السنوي والضوابط النظامية لنظام العمل",
  },
  {
    id: "work_groups_setup",
    titleAr: "لائحة جداول الدوام",
    subtitleAr: "دمج الورديات وساعات العمل الثابتة والمرنة وسياسات الحضور والبصمة والإضافي في لائحة واحدة موحّدة",
  },
  {
    id: "loans_setup",
    titleAr: "تهيئة السلف",
    subtitleAr: "أنواع السلف وسقوفها وعدد الأقساط وسلاسل الاعتماد ومخصصات الفروع السنوية",
  },
  {
    id: "expenses_setup",
    titleAr: "لائحة المصروفات والانتداب",
    subtitleAr: "فئات النفقات والسقوف الائتمانية وحدود التحذير والمنع وقواعد ضريبة القيمة المضافة والربط المحاسبي",
  },
  {
    id: "assets_docs_setup",
    titleAr: "لائحة العهد والوثائق",
    subtitleAr: "تصنيفات العهد والأصول المؤسسية ولوائح التسليم وإخلاء الطرف وتنبيهات انتهاء الوثائق",
  },
  {
    id: "onboarding_probation_setup",
    titleAr: "لائحة التهيئة وفترة التجربة",
    subtitleAr: "قوالب مباشرة الموظفين الجدد، مكتبة المهام القياسية، ولوائح فترة التجربة (90 / 180 يوماً) والتثبيت",
  },
  {
    id: "approval_chains_setup",
    titleAr: "تهيئة سلاسل الموافقات",
    subtitleAr: "تصميم مسارات الاعتماد للإجازات والسلف والنفقات والرواتب وقواعد التفويض والتصعيد",
  },
] as const;

export const VALID_REGULATIONS_SCREENS: readonly RegulationScreenId[] =
  REGULATIONS_SETUP_SCREENS.map((s) => s.id);

export function isValidRegulationScreen(
  value: string | null | undefined,
): value is RegulationScreenId {
  if (!value) return false;
  return (VALID_REGULATIONS_SCREENS as readonly string[]).includes(value);
}

export function getRegulationScreenMeta(id: RegulationScreenId): RegulationScreenMeta {
  return REGULATIONS_SETUP_SCREENS.find((s) => s.id === id) ?? REGULATIONS_SETUP_SCREENS[0];
}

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
    subtitleAr: "ملف المنشأة والهيكل التنظيمي والفروع والوثائق الرسمية",
    screens: ["company_profile", "org_structure", "company_branch_docs"],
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
    id: "org_structure",
    groupId: "companies_branches",
    titleAr: "الهيكل التنظيمي والمقار والفروع",
    subtitleAr: "الإدارات والأقسام، الفروع والمقار الجغرافية GPS، مراكز التكلفة، والوظائف",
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

export type AccountLinkingTabId =
  | "regulations"
  | "cost_centers"
  | "gov_expenses"
  | "leaves"
  | "earnings"
  | "deductions"
  | "penalties"
  | "eosb"
  | "journal_ops";

export interface ChartOfAccountOption {
  code: string;
  nameAr: string;
  category: "asset" | "liability" | "expense" | "revenue";
}

export interface RegulationAccountLinks {
  overtimeDebitAccount: string;
  absenceCreditAccount: string;
  latenessCreditAccount: string;
  loansCreditAccount: string;
  earlyLeaveCreditAccount: string;
  netSalaryCreditAccount: string;
  biometricCreditAccount: string;
}

export interface CostCenterLinkRecord {
  id: string;
  branch: string;
  department: string;
  specialty: string;
  sector: string;
  mainDepartment: string;
  currentJob: string;
  track: string;
  adminUnit: string;
  costCenter: string;
}

export interface GovExpenseLinkRecord {
  id: string;
  expenseName: string;
  jobLevel: string;
  expenseDebitAccount: string;
  accrualCreditAccount: string;
}

export interface LeaveAccountLinkRecord {
  id: string;
  leaveName: string;
  jobLevel: string;
  expenseDebitAccount: string;
  provisionCreditAccount: string;
}

export interface EarningAccountLinkRecord {
  id: string;
  earningName: string;
  jobLevel: string;
  debitAccount: string;
}

export interface DeductionAccountLinkRecord {
  id: string;
  deductionName: string;
  jobLevel: string;
  creditAccount: string;
}

export interface PenaltyAccountLinkRecord {
  id: string;
  penaltyName: string;
  jobLevel: string;
  creditAccount: string;
}

export interface EosbAccountLinkRecord {
  id: string;
  jobLevel: string;
  expenseDebitAccount: string;
  provisionCreditAccount: string;
}

export interface JournalOperationLinks {
  loanInstallmentRepayment: string;
  payrollPosting: string;
  payrollSettlementPosting: string;
  payrollAdjustmentPosting: string;
  employeeAdminUnitTransfer: string;
  eosbPosting: string;
  visaFinePayment: string;
  annualLeaveAllowancePosting: string;
  loanInstallmentPosting: string;
  consolidatedLoanPosting: string;
  blockPostingIfUnmapped: boolean;
}

export interface AccountLinkingConfig {
  chartOfAccounts: ChartOfAccountOption[];
  regulations: RegulationAccountLinks;
  costCenters: CostCenterLinkRecord[];
  govExpenses: GovExpenseLinkRecord[];
  leaves: LeaveAccountLinkRecord[];
  earnings: EarningAccountLinkRecord[];
  deductions: DeductionAccountLinkRecord[];
  penalties: PenaltyAccountLinkRecord[];
  eosb: EosbAccountLinkRecord[];
  journalOperations: JournalOperationLinks;
}

export const ACCOUNT_LINKING_TABS: readonly { id: AccountLinkingTabId; titleAr: string }[] = [
  { id: "regulations", titleAr: "ربط لائحة" },
  { id: "cost_centers", titleAr: "ربط مراكز التكلفة" },
  { id: "gov_expenses", titleAr: "ربط المصروفات الحكومية" },
  { id: "leaves", titleAr: "ربط الإجازات" },
  { id: "earnings", titleAr: "ربط الاستحقاقات" },
  { id: "deductions", titleAr: "ربط الاستقطاعات" },
  { id: "penalties", titleAr: "ربط الجزاءات" },
  { id: "eosb", titleAr: "ربط نهاية الخدمة" },
  { id: "journal_ops", titleAr: "ربط نوع العمليات للحسابات العامة" },
] as const;

export const DEFAULT_CHART_OF_ACCOUNTS: ChartOfAccountOption[] = [
  { code: "5.1.1.1.1", nameAr: "مصروف الرواتب والأجور الأساسية", category: "expense" },
  { code: "5.1.1.1.2", nameAr: "مصروف بدل السكن", category: "expense" },
  { code: "5.1.1.1.3", nameAr: "مصروف بدل المواصلات والانتقال", category: "expense" },
  { code: "5.1.1.1.4", nameAr: "مصروف البدلات والمكافآت الأخرى", category: "expense" },
  { code: "5.1.1.1.7", nameAr: "بدل العمل الإضافي - م تشغيل", category: "expense" },
  { code: "5.1.1.2.1", nameAr: "مصروف التأمينات الاجتماعية (حصة المنشأة)", category: "expense" },
  { code: "5.1.1.2.2", nameAr: "مصروف التأمين الطبي للموظفين", category: "expense" },
  { code: "5.1.1.2.3", nameAr: "مصروف الإجازات السنوية والمدفوعة", category: "expense" },
  { code: "5.1.1.2.4", nameAr: "مصروف مكافأة نهاية الخدمة", category: "expense" },
  { code: "5.1.1.2.5", nameAr: "مصروف الرسوم الحكومية والإقامات والتأشيرات", category: "expense" },
  { code: "5.1.1.3.1", nameAr: "حسم الغياب", category: "revenue" },
  { code: "5.1.1.3.2", nameAr: "حسم التأخير الصباحي", category: "revenue" },
  { code: "5.1.1.3.3", nameAr: "حسم الانصراف المبكر", category: "revenue" },
  { code: "5.1.1.3.4", nameAr: "حسم عدم البصمة", category: "revenue" },
  { code: "5.1.1.3.5", nameAr: "حسومات الجزاءات والمخالفات", category: "revenue" },
  { code: "1.1.6.2.1", nameAr: "سلف وعهد العاملين", category: "asset" },
  { code: "2.1.1.1.1", nameAr: "م مستحقة - الرواتب والأجور الشهرية", category: "liability" },
  { code: "2.1.1.1.2", nameAr: "مستحقات التأمينات الاجتماعية (GOSI)", category: "liability" },
  { code: "2.1.1.1.3", nameAr: "مستحقات الرسوم الحكومية والتأشيرات", category: "liability" },
  { code: "2.1.1.1.4", nameAr: "مخصص الإجازات السنوية", category: "liability" },
  { code: "2.1.1.1.5", nameAr: "استقطاعات وحسومات مستحقة للغير", category: "liability" },
  { code: "2.2.1.1.1", nameAr: "مخصص مكافأة نهاية الخدمة", category: "liability" },
];

export function formatChartAccountLabel(opt: Pick<ChartOfAccountOption, "code" | "nameAr">): string {
  return `${opt.code} - ${opt.nameAr}`;
}

export const DEFAULT_COST_CENTER_OPTIONS = [
  "جميع المراحل",
  "الإدارة العامة",
  "إدارة التشغيل",
  "المبيعات والتسويق",
  "المشاريع والعمليات",
  "تقنية المعلومات",
  "المالية والمحاسبة",
  "الموارد البشرية",
] as const;

export const DEFAULT_GOV_EXPENSE_TYPES = [
  "رسوم إصدار وتجديد الإقامة",
  "رسوم رخصة العمل والمقابل المالي",
  "رسوم تأشيرة خروج وعودة",
  "رسوم تأشيرة استقدام عمل",
  "رسوم نقل كفالة / خدمات",
  "رسوم التأمين الطبي الإلزامي",
  "رسوم تجديد جوازات ووثائق رسمية",
] as const;

export const DEFAULT_EARNING_TYPES = [
  "الراتب الأساسي",
  "بدل السكن",
  "بدل المواصلات",
  "بدل طبيعة عمل",
  "بدل إشراف وإدارة",
  "بدل هاتف واتصالات",
  "بدل تذاكر سفر",
  "مكافأة أداء وحوافز",
  "عمولات مبيعات",
] as const;

export const DEFAULT_DEDUCTION_TYPES = [
  "التأمينات الاجتماعية (حصة الموظف)",
  "تأمين طبي إضافي / مرافقين",
  "استقطاع سلف وقروض",
  "استقطاع عهد وأصول",
  "حسم غياب بدون عذر",
  "حسم تأخير وانصراف مبكر",
  "استقطاعات أخرى",
] as const;

export const JOURNAL_OPERATION_TYPE_OPTIONS = [
  "قيود يومية",
  "سند صرف",
  "سند قبض",
  "قيد تسوية",
  "قيد مخصص",
  "قيد استحقاق رواتب",
] as const;

export function createDefaultAccountLinkingConfig(): AccountLinkingConfig {
  return {
    chartOfAccounts: DEFAULT_CHART_OF_ACCOUNTS.map((a) => ({ ...a })),
    regulations: {
      overtimeDebitAccount: "5.1.1.1.7 - بدل العمل الإضافي - م تشغيل",
      absenceCreditAccount: "5.1.1.3.1 - حسم الغياب",
      latenessCreditAccount: "5.1.1.3.2 - حسم التأخير الصباحي",
      loansCreditAccount: "1.1.6.2.1 - سلف وعهد العاملين",
      earlyLeaveCreditAccount: "5.1.1.3.3 - حسم الانصراف المبكر",
      netSalaryCreditAccount: "2.1.1.1.1 - م مستحقة - الرواتب والأجور الشهرية",
      biometricCreditAccount: "5.1.1.3.4 - حسم عدم البصمة",
    },
    costCenters: [],
    govExpenses: [],
    leaves: [],
    earnings: [],
    deductions: [],
    penalties: [],
    eosb: [],
    journalOperations: {
      loanInstallmentRepayment: "قيود يومية",
      payrollPosting: "قيود يومية",
      payrollSettlementPosting: "قيود يومية",
      payrollAdjustmentPosting: "قيود يومية",
      employeeAdminUnitTransfer: "قيود يومية",
      eosbPosting: "قيود يومية",
      visaFinePayment: "قيود يومية",
      annualLeaveAllowancePosting: "قيود يومية",
      loanInstallmentPosting: "قيود يومية",
      consolidatedLoanPosting: "قيود يومية",
      blockPostingIfUnmapped: true,
    },
  };
}

export function createStandardSocpaAccountLinkingConfig(
  companyBranchName = "المقر الرئيسي",
): AccountLinkingConfig {
  const base = createDefaultAccountLinkingConfig();
  return {
    ...base,
    costCenters: [
      {
        id: "cc_std_1",
        branch: companyBranchName,
        department: "الإدارة العامة",
        specialty: "",
        sector: "",
        mainDepartment: "الإدارة العليا",
        currentJob: "",
        track: "",
        adminUnit: companyBranchName,
        costCenter: "جميع المراحل",
      },
      {
        id: "cc_std_2",
        branch: companyBranchName,
        department: "إدارة التشغيل",
        specialty: "",
        sector: "",
        mainDepartment: "العمليات والتشغيل",
        currentJob: "",
        track: "",
        adminUnit: companyBranchName,
        costCenter: "إدارة التشغيل",
      },
    ],
    govExpenses: [
      {
        id: "gov_std_1",
        expenseName: "رسوم إصدار وتجديد الإقامة",
        jobLevel: "افتراضي",
        expenseDebitAccount: "5.1.1.2.5 - مصروف الرسوم الحكومية والإقامات والتأشيرات",
        accrualCreditAccount: "2.1.1.1.3 - مستحقات الرسوم الحكومية والتأشيرات",
      },
      {
        id: "gov_std_2",
        expenseName: "رسوم رخصة العمل والمقابل المالي",
        jobLevel: "افتراضي",
        expenseDebitAccount: "5.1.1.2.5 - مصروف الرسوم الحكومية والإقامات والتأشيرات",
        accrualCreditAccount: "2.1.1.1.3 - مستحقات الرسوم الحكومية والتأشيرات",
      },
    ],
    leaves: [
      {
        id: "lv_std_1",
        leaveName: "إجازة سنوية",
        jobLevel: "افتراضي",
        expenseDebitAccount: "5.1.1.2.3 - مصروف الإجازات السنوية والمدفوعة",
        provisionCreditAccount: "2.1.1.1.4 - مخصص الإجازات السنوية",
      },
    ],
    earnings: [
      {
        id: "earn_std_1",
        earningName: "الراتب الأساسي",
        jobLevel: "افتراضي",
        debitAccount: "5.1.1.1.1 - مصروف الرواتب والأجور الأساسية",
      },
      {
        id: "earn_std_2",
        earningName: "بدل السكن",
        jobLevel: "افتراضي",
        debitAccount: "5.1.1.1.2 - مصروف بدل السكن",
      },
      {
        id: "earn_std_3",
        earningName: "بدل المواصلات",
        jobLevel: "افتراضي",
        debitAccount: "5.1.1.1.3 - مصروف بدل المواصلات والانتقال",
      },
    ],
    deductions: [
      {
        id: "ded_std_1",
        deductionName: "التأمينات الاجتماعية (حصة الموظف)",
        jobLevel: "افتراضي",
        creditAccount: "2.1.1.1.2 - مستحقات التأمينات الاجتماعية (GOSI)",
      },
      {
        id: "ded_std_2",
        deductionName: "استقطاع سلف وقروض",
        jobLevel: "افتراضي",
        creditAccount: "1.1.6.2.1 - سلف وعهد العاملين",
      },
    ],
    penalties: [
      {
        id: "pen_std_1",
        penaltyName: "غياب آلي من البصمة",
        jobLevel: "افتراضي",
        creditAccount: "5.1.1.3.1 - حسم الغياب",
      },
      {
        id: "pen_std_2",
        penaltyName: "مساءلات إدارية",
        jobLevel: "افتراضي",
        creditAccount: "5.1.1.3.5 - حسومات الجزاءات والمخالفات",
      },
    ],
    eosb: [
      {
        id: "eosb_std_1",
        jobLevel: "افتراضي",
        expenseDebitAccount: "5.1.1.2.4 - مصروف مكافأة نهاية الخدمة",
        provisionCreditAccount: "2.2.1.1.1 - مخصص مكافأة نهاية الخدمة",
      },
    ],
  };
}

export function computeAccountLinkingReadiness(config: AccountLinkingConfig): {
  completedTabs: number;
  totalTabs: number;
  percent: number;
  tabStatus: Record<AccountLinkingTabId, boolean>;
} {
  const regFilled = Object.values(config.regulations).every((v) => v.trim().length > 0);
  const opsFilled = Object.entries(config.journalOperations)
    .filter(([k]) => k !== "blockPostingIfUnmapped")
    .every(([, v]) => typeof v === "string" && v.trim().length > 0);

  const tabStatus: Record<AccountLinkingTabId, boolean> = {
    regulations: regFilled,
    cost_centers: config.costCenters.length > 0,
    gov_expenses: config.govExpenses.length > 0,
    leaves: config.leaves.length > 0,
    earnings: config.earnings.length > 0,
    deductions: config.deductions.length > 0,
    penalties: config.penalties.length > 0,
    eosb: config.eosb.length > 0,
    journal_ops: opsFilled,
  };
  const totalTabs = ACCOUNT_LINKING_TABS.length;
  const completedTabs = Object.values(tabStatus).filter(Boolean).length;
  return {
    completedTabs,
    totalTabs,
    percent: Math.round((completedTabs / totalTabs) * 100),
    tabStatus,
  };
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

export type BasicLookupTopTabId =
  | "work_data"
  | "core_data"
  | "contracts_docs_quals"
  | "insurance_company";

export type BasicLookupKey =
  // 1. اعدادات بيانات العمل (9 screens matching screenshots)
  | "tracks"
  | "mainDepartments"
  | "departments"
  | "jobLevels"
  | "jobCategories"
  | "specialties"
  | "sectors"
  | "currentJobs"
  | "jobTitles"
  // 2. اعدادات اساسية (7 exact screens matching screenshots)
  | "inquiryCategories"
  | "maritalStatuses"
  | "nationalities"
  | "religions"
  | "countries"
  | "banks"
  | "idTypes"
  // 3. اعدادات العقود والمستندات والمؤهلات (8 exact screens matching screenshots)
  | "contractTypes"
  | "universities"
  | "qualifications"
  | "contractClauses"
  | "documentTypes"
  | "evaluationCriteria"
  | "grades"
  | "trainingTypes"
  // 4. شركه التامين (3 exact screens matching screenshots)
  | "insuranceCompanies"
  | "insuranceClasses"
  | "insuranceAgeBrackets";

export type IdRuleCharType = "digits_only" | "alphanumeric_en" | "letters_only" | "any";

export interface BasicLookupItem {
  id: string;
  nameAr: string;
  nameEn?: string;
  linkedLeaves?: string[]; // Used by jobLevels & jobCategories
  levelType?: string; // Used by jobLevels
  // Inquiry Categories (التصنيف المسائلات)
  penaltyName?: string;
  isActive?: boolean;
  // Banks (بنك)
  bankCode?: string;
  sabbBankCode?: string;
  isPayrollDisbursementBank?: boolean;
  // ID Types (نوع الهوية)
  idCode?: string;
  idRuleCharType?: IdRuleCharType;
  idRuleStartsWith?: string; // comma separated e.g. "1" or "2,3"
  idRuleMinLength?: number;
  idRuleMaxLength?: number;
  displayOrder?: number;
  acceptedInBanks?: boolean;
  // Contracts, Clauses, Documents & Evaluation (Tab 3)
  isAjeer?: boolean;
  details?: string;
  docBandType?: string;
  docOrderNumber?: number;
  alertDaysBefore?: number;
  jobName?: string;
  scoreWeight?: number;
  // Insurance Companies, Classes & Age Brackets (Tab 4)
  policyDocumentNumber?: string;
  startDate?: string;
  endDate?: string;
  insuranceCompanyName?: string;
  insuranceClassName?: string;
  ageFrom?: number;
  ageTo?: number;
  gender?: string;
  kinshipRelation?: string;
  insuranceAmount?: number;
  isMarried?: boolean;
  isEmployee?: boolean;
  extraCode?: string;
}

export type BasicDataLookupsState = Record<BasicLookupKey, BasicLookupItem[]>;

export interface BasicLookupMenuMeta {
  key: BasicLookupKey;
  topTab: BasicLookupTopTabId;
  titleAr: string;
  hasLinkedLeaves?: boolean;
  hasLevelType?: boolean;
  hasPenaltyAndActive?: boolean;
  hasBankFields?: boolean;
  hasIdRuleFields?: boolean;
  hasAjeerFlag?: boolean;
  hasDetailsAndActive?: boolean;
  hasDocumentBandFields?: boolean;
  hasEvaluationFields?: boolean;
  hasInsuranceCompanyFields?: boolean;
  hasInsuranceClassFields?: boolean;
  hasInsuranceAgeBracketFields?: boolean;
}

export const BASIC_LOOKUP_TOP_TABS: readonly { id: BasicLookupTopTabId; titleAr: string }[] = [
  { id: "work_data", titleAr: "اعدادات بيانات العمل" },
  { id: "core_data", titleAr: "اعدادات اساسية" },
  { id: "contracts_docs_quals", titleAr: "اعدادات العقود والمستندات والمؤهلات" },
  { id: "insurance_company", titleAr: "شركه التامين" },
] as const;

export const BASIC_LOOKUP_MENU_ITEMS: readonly BasicLookupMenuMeta[] = [
  // Tab 1: اعدادات بيانات العمل (exact 9 items from screenshots)
  { key: "tracks", topTab: "work_data", titleAr: "المسار" },
  { key: "mainDepartments", topTab: "work_data", titleAr: "القسم الرئيسي" },
  { key: "departments", topTab: "work_data", titleAr: "الأقسام" },
  {
    key: "jobLevels",
    topTab: "work_data",
    titleAr: "المستويات الوظيفية",
    hasLinkedLeaves: true,
    hasLevelType: true,
  },
  {
    key: "jobCategories",
    topTab: "work_data",
    titleAr: "الفئة الوظيفية",
    hasLinkedLeaves: true,
  },
  { key: "specialties", topTab: "work_data", titleAr: "التخصص" },
  { key: "sectors", topTab: "work_data", titleAr: "القطاع" },
  { key: "currentJobs", topTab: "work_data", titleAr: "الوظيفه الحاليه" },
  { key: "jobTitles", topTab: "work_data", titleAr: "المسمي الوظيفي" },
  // Tab 2: اعدادات اساسية (exact 7 items from screenshots)
  {
    key: "inquiryCategories",
    topTab: "core_data",
    titleAr: "التصنيف المسائلات",
    hasPenaltyAndActive: true,
  },
  { key: "maritalStatuses", topTab: "core_data", titleAr: "الحاله الاجتماعيه" },
  { key: "nationalities", topTab: "core_data", titleAr: "الجنسيه" },
  { key: "religions", topTab: "core_data", titleAr: "الديانه" },
  { key: "countries", topTab: "core_data", titleAr: "الدولة" },
  { key: "banks", topTab: "core_data", titleAr: "بنك", hasBankFields: true },
  { key: "idTypes", topTab: "core_data", titleAr: "نوع الهوية", hasIdRuleFields: true },
  // Tab 3: اعدادات العقود والمستندات والمؤهلات (exact 8 items from screenshots)
  {
    key: "contractTypes",
    topTab: "contracts_docs_quals",
    titleAr: "نوع العقد",
    hasAjeerFlag: true,
  },
  { key: "universities", topTab: "contracts_docs_quals", titleAr: "الجامعة" },
  { key: "qualifications", topTab: "contracts_docs_quals", titleAr: "المؤهلات الدراسيه" },
  {
    key: "contractClauses",
    topTab: "contracts_docs_quals",
    titleAr: "بنود العقد",
    hasDetailsAndActive: true,
  },
  {
    key: "documentTypes",
    topTab: "contracts_docs_quals",
    titleAr: "المستندات",
    hasDocumentBandFields: true,
  },
  {
    key: "evaluationCriteria",
    topTab: "contracts_docs_quals",
    titleAr: "التقيم",
    hasEvaluationFields: true,
  },
  { key: "grades", topTab: "contracts_docs_quals", titleAr: "التقدير" },
  { key: "trainingTypes", topTab: "contracts_docs_quals", titleAr: "نوع التدريب" },
  // Tab 4: شركه التامين (exact 3 items from screenshots)
  {
    key: "insuranceCompanies",
    topTab: "insurance_company",
    titleAr: "شركه التامين",
    hasInsuranceCompanyFields: true,
  },
  {
    key: "insuranceClasses",
    topTab: "insurance_company",
    titleAr: "فئه التامين",
    hasInsuranceClassFields: true,
  },
  {
    key: "insuranceAgeBrackets",
    topTab: "insurance_company",
    titleAr: "اسم الفئة العمرية",
    hasInsuranceAgeBracketFields: true,
  },
] as const;

export const INSURANCE_GENDER_OPTIONS = ["الكل", "ذكر", "أنثى"] as const;
export const INSURANCE_KINSHIP_OPTIONS = [
  "الكل",
  "الموظف نفسه",
  "زوج / زوجة",
  "ابن / ابنة",
  "والد / والدة",
] as const;

export const DOCUMENT_BAND_TYPE_OPTIONS = [
  "الهوية",
  "العقد",
  "وثيقة جواز",
  "التأمين الطبي",
  "رخصة مهنية",
  "شهادة بنكية",
  "أخرى",
] as const;

export const INQUIRY_PENALTY_OPTIONS = [
  "غياب آلي من البصمة",
  "تأخير صباحي آلي من البصمة",
  "تأخير مسائي آلي من البصمة",
  "انصراف مبكر صباحي من البصمة",
  "عدم تسجيل أحد البصمات",
  "انصراف مبكر مسائي من البصمة",
  "مساءلات إدارية",
  "لفت نظر",
  "إنذار خطي",
  "خصم يوم",
] as const;

export const ID_RULE_CHAR_TYPE_LABELS_AR: Record<IdRuleCharType, string> = {
  digits_only: "أرقام فقط",
  alphanumeric_en: "حروف إنجليزية وأرقام",
  letters_only: "حروف فقط",
  any: "أي نص",
};

export function formatIdValidationRuleAr(rule: {
  idRuleCharType?: IdRuleCharType;
  idRuleStartsWith?: string;
  idRuleMinLength?: number;
  idRuleMaxLength?: number;
}): string {
  const parts: string[] = [];
  const charType = rule.idRuleCharType ?? "digits_only";
  parts.push(ID_RULE_CHAR_TYPE_LABELS_AR[charType]);

  const min = rule.idRuleMinLength && rule.idRuleMinLength > 0 ? rule.idRuleMinLength : undefined;
  const max = rule.idRuleMaxLength && rule.idRuleMaxLength > 0 ? rule.idRuleMaxLength : undefined;
  if (min && max && min === max) {
    parts.push(`عدد الخانات ${min}`);
  } else if (min && max) {
    parts.push(`عدد الخانات من ${min} إلى ${max}`);
  } else if (min) {
    parts.push(`لا يقل عن ${min} خانات`);
  } else if (max) {
    parts.push(`لا يزيد عن ${max} خانة`);
  }

  const prefixes = (rule.idRuleStartsWith ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (prefixes.length > 0) {
    parts.push(`يبدأ بـ ${prefixes.join(" أو ")}`);
  }

  return parts.join("، ");
}

export function testIdNumberAgainstRule(
  candidate: string,
  rule: {
    idRuleCharType?: IdRuleCharType;
    idRuleStartsWith?: string;
    idRuleMinLength?: number;
    idRuleMaxLength?: number;
  },
): { valid: boolean; reasonAr: string } {
  const value = candidate.trim();
  if (!value) return { valid: false, reasonAr: "أدخل رقماً للاختبار" };

  const charType = rule.idRuleCharType ?? "digits_only";
  if (charType === "digits_only" && !/^\d+$/.test(value)) {
    return { valid: false, reasonAr: "يجب أن يحتوي الرقم على أرقام فقط" };
  }
  if (charType === "alphanumeric_en" && !/^[A-Za-z0-9]+$/.test(value)) {
    return { valid: false, reasonAr: "يجب أن يتكون من حروف إنجليزية وأرقام فقط" };
  }
  if (charType === "letters_only" && !/^[A-Za-z\u0600-\u06FF]+$/.test(value)) {
    return { valid: false, reasonAr: "يجب أن يتكون من حروف فقط" };
  }

  if (rule.idRuleMinLength && value.length < rule.idRuleMinLength) {
    return { valid: false, reasonAr: `عدد الخانات أقل من الحد الأدنى (${rule.idRuleMinLength})` };
  }
  if (rule.idRuleMaxLength && value.length > rule.idRuleMaxLength) {
    return { valid: false, reasonAr: `عدد الخانات يتجاوز الحد الأقصى (${rule.idRuleMaxLength})` };
  }

  const prefixes = (rule.idRuleStartsWith ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (prefixes.length > 0 && !prefixes.some((p) => value.startsWith(p))) {
    return { valid: false, reasonAr: `يجب أن يبدأ الرقم بـ ${prefixes.join(" أو ")}` };
  }

  return { valid: true, reasonAr: "مطابق للقاعدة بنجاح" };
}

export const JOB_LEVEL_TYPE_OPTIONS = [
  "افتراضي",
  "معلم",
  "اشراف اكاديمي",
  "إداري",
  "تشغيلي",
  "أخرى",
] as const;

// ============================================================================
// Operational Policies & Regulations (الاستحقاقات، الاستقطاعات، العمولات البنكية، السلف)
// ============================================================================

export type EarningCalcType = "fixed" | "percent_of_basic" | "daily_rate";

export interface EarningRegulationItem {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  calcType: EarningCalcType;
  defaultValue: number;
  isTaxableGosi: boolean;
  includeInEosb: boolean;
  includeInLeavePay: boolean;
  includeInOvertimeBase: boolean;
  isRecurring: boolean;
  linkedGlAccountCode: string;
  isActive: boolean;
  notes?: string;
}

export type DeductionCalcType =
  | "fixed"
  | "percent_of_basic"
  | "percent_of_gross"
  | "per_day"
  | "per_hour";

export type DeductionCategory =
  | "statutory"
  | "attendance"
  | "penalty"
  | "loan"
  | "insurance"
  | "other";

export interface DeductionRegulationItem {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  category: DeductionCategory;
  calcType: DeductionCalcType;
  defaultValue: number;
  priority: number;
  subjectToArt93Cap: boolean;
  requiresApproval: boolean;
  linkedGlAccountCode: string;
  isActive: boolean;
  notes?: string;
}

export interface GosiGradualStepRule {
  id: string;
  stepOrder: number;
  labelAr: string;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo: string | null; // YYYY-MM-DD or null for open-ended final cap
  employeePensionPct: number;
  employeeSanedPct: number;
  employerPensionPct: number;
  employerSanedPct: number;
  employerHazardsPct: number;
  isActive: boolean;
  notes?: string;
}

export interface GosiGradualScheduleConfig {
  enabled: boolean;
  newEntrantCutoffDate: string; // 2024-07-03 (Royal Decree M/273)
  legacySaudiEmployeePct: number; // 9.75%
  legacySaudiEmployerPct: number; // 11.75%
  nonSaudiEmployeePct: number; // 0%
  nonSaudiEmployerPct: number; // 2.0%
  minContributoryWageSaudi: number; // 1,500 SAR
  minContributoryWageNonSaudi: number; // 400 SAR
  maxContributoryWage: number; // 45,000 SAR
  autoAdvanceEmployees: boolean;
  linkedEmployeeGlAccountCode: string;
  linkedEmployerGlAccountCode: string;
  steps: GosiGradualStepRule[];
}

export type BankFeeBearer = "company" | "employee" | "split_50_50";

export interface BankCommissionRule {
  id: string;
  bankCode: string;
  bankNameAr: string;
  sameBankFee: number;
  localBankFee: number;
  internationalFee: number;
  wpsFileFee: number;
  feeBearer: BankFeeBearer;
  vatIncluded: boolean;
  linkedGlAccountCode: string;
  isActive: boolean;
  notes?: string;
}

export type LoanCategory =
  | "salary_advance"
  | "personal_loan"
  | "housing_loan"
  | "emergency_loan"
  | "education_loan"
  | "custom";

export type LoanMaxAmountType = "fixed" | "months_of_basic" | "months_of_gross";

export interface LoanTypeDefinition {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  baseCategory: LoanCategory;
  linkedGlAccountCode: string;
  isActive: boolean;
  notes?: string;
}

export type LoanApprovalStageType =
  | "financial_approval"
  | "installment_scheduling"
  | "disbursement_gl_posting"
  | "hr_review"
  | "manager_approval"
  | "custom";

export interface LoanStageAssignedUser {
  userId: string;
  nameAr: string;
  employeeNo?: string;
  roleLabelAr?: string;
}

export interface LoanApprovalStageRule {
  id: string;
  order: number;
  nameAr: string;
  stageType: LoanApprovalStageType;
  assignedUsers: LoanStageAssignedUser[];
  minAmountThreshold: number;
  slaHours: number;
  isMandatory: boolean;
  autoPostToGl: boolean;
  isActive: boolean;
  notes?: string;
}

export type BranchLoanBudgetStatus = "open" | "frozen" | "closed";

export interface BranchLoanBudgetRule {
  id: string;
  fiscalYear: number;
  branchId: string;
  branchNameAr: string;
  allocatedBudget: number;
  alertThresholdPercent: number;
  enforceHardStop: boolean;
  status: BranchLoanBudgetStatus;
  notes?: string;
}

export interface LoanPolicyRule {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  loanCategory: LoanCategory;
  loanTypeId?: string;
  maxAmountType: LoanMaxAmountType;
  maxAmountValue: number;
  maxInstallments: number;
  maxSalaryDeductionPercent: number;
  minServiceMonths: number;
  allowMultipleActive: boolean;
  requireGuarantor: boolean;
  deductFromEosbOnExit: boolean;
  linkedGlAccountCode: string;
  isActive: boolean;
  notes?: string;
}

export const EARNING_CALC_TYPE_LABELS_AR: Record<EarningCalcType, string> = {
  fixed: "مبلغ شهري ثابت (ر.س)",
  percent_of_basic: "نسبة من الراتب الأساسي (%)",
  daily_rate: "أجر يومي (ر.س / يوم)",
};

export const DEDUCTION_CALC_TYPE_LABELS_AR: Record<DeductionCalcType, string> = {
  fixed: "مبلغ ثابت (ر.س)",
  percent_of_basic: "نسبة من الأساسي (%)",
  percent_of_gross: "نسبة من الإجمالي (%)",
  per_day: "باليوم (معامل يومي)",
  per_hour: "بالساعة (معامل ساعي)",
};

export const DEDUCTION_CATEGORY_LABELS_AR: Record<DeductionCategory, string> = {
  statutory: "نظامي / تأمينات",
  attendance: "حضور وتأخير وغياب",
  penalty: "جزاءات ومخالفات",
  loan: "سلف وأقساط",
  insurance: "تأمين طبي ومزايا",
  other: "استقطاعات أخرى",
};

export const BANK_FEE_BEARER_LABELS_AR: Record<BankFeeBearer, string> = {
  company: "تتحملها المنشأة بالكامل",
  employee: "تُستقطع من الموظف",
  split_50_50: "مناصفة (50% منشأة / 50% موظف)",
};

export const LOAN_CATEGORY_LABELS_AR: Record<LoanCategory, string> = {
  salary_advance: "سلفة راتب سريعة",
  personal_loan: "سلفة شخصية ميسّرة",
  housing_loan: "سلفة بدل سكن مقدم",
  emergency_loan: "سلفة طوارئ إنسانية / طبية",
  education_loan: "سلفة تعليم / رسوم طلاب",
  custom: "نوع سلفة مخصص",
};

export const LOAN_APPROVAL_STAGE_TYPE_LABELS_AR: Record<LoanApprovalStageType, string> = {
  financial_approval: "الاعتماد المالي",
  installment_scheduling: "جدولة ومراجعة الأقساط",
  disbursement_gl_posting: "الصرف والترحيل للحسابات",
  hr_review: "مراجعة الموارد البشرية",
  manager_approval: "موافقة المدير المباشر",
  custom: "مرحلة مخصصة",
};

export const BRANCH_LOAN_BUDGET_STATUS_LABELS_AR: Record<BranchLoanBudgetStatus, string> = {
  open: "مفتوح للصرف",
  frozen: "مجمّد مؤقتاً",
  closed: "مغلق نهائياً",
};

export const DEFAULT_LOAN_TYPE_PRESETS: readonly LoanTypeDefinition[] = [
  {
    id: "lt_personal",
    code: "LT-001",
    nameAr: "سلفة شخصية",
    nameEn: "Personal Loan",
    baseCategory: "personal_loan",
    linkedGlAccountCode: "110501",
    isActive: true,
    notes: "سلفة شخصية قياسية تُستقطع بأقساط شهرية",
  },
  {
    id: "lt_student_fees",
    code: "LT-002",
    nameAr: "سلفة حساب الطلاب / رسوم دراسية",
    nameEn: "Student Tuition / Education Loan",
    baseCategory: "education_loan",
    linkedGlAccountCode: "110501",
    isActive: true,
    notes: "مخصصة لسداد الرسوم الدراسية وحساب الطلاب للأبناء أو الموظفين",
  },
  {
    id: "lt_salary_advance",
    code: "LT-003",
    nameAr: "سلفة راتب سريعة",
    nameEn: "Quick Salary Advance",
    baseCategory: "salary_advance",
    linkedGlAccountCode: "110501",
    isActive: true,
  },
  {
    id: "lt_housing",
    code: "LT-004",
    nameAr: "سلفة بدل سكن",
    nameEn: "Housing Allowance Advance",
    baseCategory: "housing_loan",
    linkedGlAccountCode: "110501",
    isActive: true,
  },
  {
    id: "lt_emergency",
    code: "LT-005",
    nameAr: "سلفة طوارئ",
    nameEn: "Emergency Loan",
    baseCategory: "emergency_loan",
    linkedGlAccountCode: "110501",
    isActive: true,
  },
] as const;

export const DEFAULT_LOAN_APPROVAL_STAGE_PRESETS: readonly LoanApprovalStageRule[] = [
  {
    id: "lstg_financial",
    order: 1,
    nameAr: "مرحلة الاعتماد المالي",
    stageType: "financial_approval",
    assignedUsers: [
      { userId: "role_finance", nameAr: "المدير المالي", roleLabelAr: "اعتماد مالي" },
    ],
    minAmountThreshold: 0,
    slaHours: 24,
    isMandatory: true,
    autoPostToGl: false,
    isActive: true,
    notes: "التحقق من ملاءة الموظف وتوفر اعتماد السلف للفرع",
  },
  {
    id: "lstg_installments",
    order: 2,
    nameAr: "مرحلة الأقساط والجدولة",
    stageType: "installment_scheduling",
    assignedUsers: [
      { userId: "role_payroll", nameAr: "مسؤول الرواتب والأقساط", roleLabelAr: "جدولة أقساط" },
    ],
    minAmountThreshold: 0,
    slaHours: 24,
    isMandatory: true,
    autoPostToGl: false,
    isActive: true,
    notes: "مراجعة جدول الأقساط الشهرية وسقف الاستقطاع وفق المادة 93",
  },
  {
    id: "lstg_disbursement",
    order: 3,
    nameAr: "مرحلة الصرف والترحيل للحسابات",
    stageType: "disbursement_gl_posting",
    assignedUsers: [
      { userId: "role_treasury", nameAr: "مسؤول الخزينة والحسابات", roleLabelAr: "صرف وترحيل GL" },
    ],
    minAmountThreshold: 0,
    slaHours: 24,
    isMandatory: true,
    autoPostToGl: true,
    isActive: true,
    notes: "صرف السلفة من الحساب البنكي وترحيل قيد ذمم السلف تلقائياً لدليل الحسابات",
  },
] as const;

export const LOAN_MAX_AMOUNT_TYPE_LABELS_AR: Record<LoanMaxAmountType, string> = {
  fixed: "مبلغ مقطوع (ر.س)",
  months_of_basic: "مضاعف الراتب الأساسي (أشهر)",
  months_of_gross: "مضاعف إجمالي الراتب (أشهر)",
};

export const DEFAULT_EARNINGS_REGULATION_PRESETS: readonly EarningRegulationItem[] = [
  {
    id: "ern_housing",
    code: "ERN-001",
    nameAr: "بدل سكن",
    nameEn: "Housing Allowance",
    calcType: "percent_of_basic",
    defaultValue: 25,
    isTaxableGosi: true,
    includeInEosb: true,
    includeInLeavePay: true,
    includeInOvertimeBase: false,
    isRecurring: true,
    linkedGlAccountCode: "510201",
    isActive: true,
    notes: "يخضع للتأمينات الاجتماعية GOSI ومكافأة نهاية الخدمة وفق نظام العمل السعودي",
  },
  {
    id: "ern_transport",
    code: "ERN-002",
    nameAr: "بدل نقل ومواصلات",
    nameEn: "Transportation Allowance",
    calcType: "percent_of_basic",
    defaultValue: 10,
    isTaxableGosi: false,
    includeInEosb: true,
    includeInLeavePay: true,
    includeInOvertimeBase: false,
    isRecurring: true,
    linkedGlAccountCode: "510202",
    isActive: true,
    notes: "بدل مواصلات شهري معتاد يدخل ضمن الأجر الفعلي لنهاية الخدمة",
  },
  {
    id: "ern_work_nature",
    code: "ERN-003",
    nameAr: "بدل طبيعة عمل / خطر",
    nameEn: "Work Nature Allowance",
    calcType: "fixed",
    defaultValue: 500,
    isTaxableGosi: false,
    includeInEosb: true,
    includeInLeavePay: false,
    includeInOvertimeBase: false,
    isRecurring: true,
    linkedGlAccountCode: "510203",
    isActive: true,
  },
  {
    id: "ern_phone",
    code: "ERN-004",
    nameAr: "بدل اتصال وإنترنت",
    nameEn: "Communication Allowance",
    calcType: "fixed",
    defaultValue: 300,
    isTaxableGosi: false,
    includeInEosb: false,
    includeInLeavePay: true,
    includeInOvertimeBase: false,
    isRecurring: true,
    linkedGlAccountCode: "510203",
    isActive: true,
  },
  {
    id: "ern_supervision",
    code: "ERN-005",
    nameAr: "بدل إشراف وإدارة",
    nameEn: "Supervision Allowance",
    calcType: "fixed",
    defaultValue: 1000,
    isTaxableGosi: false,
    includeInEosb: true,
    includeInLeavePay: true,
    includeInOvertimeBase: false,
    isRecurring: true,
    linkedGlAccountCode: "510203",
    isActive: true,
  },
  {
    id: "ern_overtime",
    code: "ERN-006",
    nameAr: "أجر عمل إضافي (150%)",
    nameEn: "Overtime Pay",
    calcType: "daily_rate",
    defaultValue: 0,
    isTaxableGosi: false,
    includeInEosb: false,
    includeInLeavePay: false,
    includeInOvertimeBase: false,
    isRecurring: false,
    linkedGlAccountCode: "510301",
    isActive: true,
    notes: "المادة 107 — أجر الساعة الأساسي + 50% من الأجر الأساسي",
  },
  {
    id: "ern_bonus",
    code: "ERN-007",
    nameAr: "مكافأة أداء وحوافز",
    nameEn: "Performance Bonus",
    calcType: "fixed",
    defaultValue: 0,
    isTaxableGosi: false,
    includeInEosb: false,
    includeInLeavePay: false,
    includeInOvertimeBase: false,
    isRecurring: false,
    linkedGlAccountCode: "510302",
    isActive: true,
  },
] as const;

export const DEFAULT_DEDUCTIONS_REGULATION_PRESETS: readonly DeductionRegulationItem[] = [
  {
    id: "ded_gosi_emp",
    code: "DED-001",
    nameAr: "حصة الموظف في التأمينات (GOSI + ساند)",
    nameEn: "Employee GOSI & SANED",
    category: "statutory",
    calcType: "percent_of_basic",
    defaultValue: 9.75,
    priority: 1,
    subjectToArt93Cap: false,
    requiresApproval: false,
    linkedGlAccountCode: "210201",
    isActive: true,
    notes: "استقطاع نظامي إلزامي (9% معاشات + 0.75% ساند للسعوديين)",
  },
  {
    id: "ded_loan_inst",
    code: "DED-002",
    nameAr: "قسط السلف والقروض الشهرية",
    nameEn: "Monthly Loan Installment",
    category: "loan",
    calcType: "fixed",
    defaultValue: 0,
    priority: 2,
    subjectToArt93Cap: true,
    requiresApproval: false,
    linkedGlAccountCode: "110501",
    isActive: true,
    notes: "يُراعى سقف الاستقطاع الشهري طبقاً للمادة 93 من نظام العمل",
  },
  {
    id: "ded_absence",
    code: "DED-003",
    nameAr: "خصم غياب بدون عذر",
    nameEn: "Unexcused Absence Deduction",
    category: "attendance",
    calcType: "per_day",
    defaultValue: 1,
    priority: 3,
    subjectToArt93Cap: true,
    requiresApproval: false,
    linkedGlAccountCode: "510101",
    isActive: true,
  },
  {
    id: "ded_lateness",
    code: "DED-004",
    nameAr: "خصم تأخير وانصراف مبكر",
    nameEn: "Lateness & Early Leave Deduction",
    category: "attendance",
    calcType: "per_hour",
    defaultValue: 1,
    priority: 4,
    subjectToArt93Cap: true,
    requiresApproval: false,
    linkedGlAccountCode: "510101",
    isActive: true,
  },
  {
    id: "ded_disciplinary",
    code: "DED-005",
    nameAr: "جزاءات ومخالفات لائحة العمل",
    nameEn: "Disciplinary Penalty",
    category: "penalty",
    calcType: "per_day",
    defaultValue: 1,
    priority: 5,
    subjectToArt93Cap: true,
    requiresApproval: true,
    linkedGlAccountCode: "210301",
    isActive: true,
    notes: "المادة 66 — لا يجوز اقتطاع أكثر من أجر 5 أيام في الشهر الواحد للمخالفة",
  },
  {
    id: "ded_med_dependents",
    code: "DED-006",
    nameAr: "استقطاع ترقية تأمين طبي / مرافقين",
    nameEn: "Medical Insurance Upgrade / Dependents",
    category: "insurance",
    calcType: "fixed",
    defaultValue: 0,
    priority: 6,
    subjectToArt93Cap: true,
    requiresApproval: true,
    linkedGlAccountCode: "210205",
    isActive: true,
  },
] as const;

export const DEFAULT_BANK_COMMISSION_PRESETS: readonly BankCommissionRule[] = [
  {
    id: "bcom_alrajhi",
    bankCode: "RJHI",
    bankNameAr: "مصرف الراجحي",
    sameBankFee: 0,
    localBankFee: 1.15,
    internationalFee: 45,
    wpsFileFee: 0,
    feeBearer: "company",
    vatIncluded: true,
    linkedGlAccountCode: "520401",
    isActive: true,
    notes: "حماية الأجور WPS — تحويل داخلي مجاني",
  },
  {
    id: "bcom_snb",
    bankCode: "NCBK",
    bankNameAr: "البنك الأهلي السعودي (SNB)",
    sameBankFee: 0,
    localBankFee: 1.15,
    internationalFee: 50,
    wpsFileFee: 0,
    feeBearer: "company",
    vatIncluded: true,
    linkedGlAccountCode: "520401",
    isActive: true,
  },
  {
    id: "bcom_riyad",
    bankCode: "RIBL",
    bankNameAr: "بنك الرياض",
    sameBankFee: 0,
    localBankFee: 1.15,
    internationalFee: 45,
    wpsFileFee: 0,
    feeBearer: "company",
    vatIncluded: true,
    linkedGlAccountCode: "520401",
    isActive: true,
  },
  {
    id: "bcom_alinma",
    bankCode: "INMA",
    bankNameAr: "مصرف الإنماء",
    sameBankFee: 0,
    localBankFee: 1.15,
    internationalFee: 40,
    wpsFileFee: 0,
    feeBearer: "company",
    vatIncluded: true,
    linkedGlAccountCode: "520401",
    isActive: true,
  },
  {
    id: "bcom_sab",
    bankCode: "SABB",
    bankNameAr: "البنك السعودي الأول (SAB)",
    sameBankFee: 0,
    localBankFee: 1.15,
    internationalFee: 50,
    wpsFileFee: 0,
    feeBearer: "company",
    vatIncluded: true,
    linkedGlAccountCode: "520401",
    isActive: true,
  },
  {
    id: "bcom_anb",
    bankCode: "ARNB",
    bankNameAr: "البنك العربي الوطني (ANB)",
    sameBankFee: 0,
    localBankFee: 1.15,
    internationalFee: 45,
    wpsFileFee: 0,
    feeBearer: "company",
    vatIncluded: true,
    linkedGlAccountCode: "520401",
    isActive: true,
  },
] as const;

export const DEFAULT_LOAN_POLICY_PRESETS: readonly LoanPolicyRule[] = [
  {
    id: "ln_salary_advance",
    code: "LN-001",
    nameAr: "سلفة راتب سريعة",
    nameEn: "Quick Salary Advance",
    loanCategory: "salary_advance",
    maxAmountType: "months_of_basic",
    maxAmountValue: 0.5,
    maxInstallments: 1,
    maxSalaryDeductionPercent: 50,
    minServiceMonths: 1,
    allowMultipleActive: false,
    requireGuarantor: false,
    deductFromEosbOnExit: true,
    linkedGlAccountCode: "110501",
    isActive: true,
    notes: "تُستقطع بالكامل من مسير نفس الشهر",
  },
  {
    id: "ln_personal",
    code: "LN-002",
    nameAr: "سلفة شخصية ميسّرة",
    nameEn: "Personal Employee Loan",
    loanCategory: "personal_loan",
    maxAmountType: "months_of_basic",
    maxAmountValue: 3,
    maxInstallments: 12,
    maxSalaryDeductionPercent: 25,
    minServiceMonths: 6,
    allowMultipleActive: false,
    requireGuarantor: true,
    deductFromEosbOnExit: true,
    linkedGlAccountCode: "110501",
    isActive: true,
    notes: "بحد أقصى 25% من الراتب الشهري التزاماً بضوابط الاستقطاع",
  },
  {
    id: "ln_housing_advance",
    code: "LN-003",
    nameAr: "سلفة بدل سكن مقدم",
    nameEn: "Housing Allowance Advance",
    loanCategory: "housing_loan",
    maxAmountType: "months_of_basic",
    maxAmountValue: 3,
    maxInstallments: 12,
    maxSalaryDeductionPercent: 25,
    minServiceMonths: 3,
    allowMultipleActive: false,
    requireGuarantor: false,
    deductFromEosbOnExit: true,
    linkedGlAccountCode: "110501",
    isActive: true,
    notes: "تُعاد تلقائياً بخصم بدل السكن الشهري على 12 شهراً",
  },
  {
    id: "ln_emergency",
    code: "LN-004",
    nameAr: "سلفة طوارئ إنسانية / طبية",
    nameEn: "Emergency Loan",
    loanCategory: "emergency_loan",
    maxAmountType: "fixed",
    maxAmountValue: 10000,
    maxInstallments: 10,
    maxSalaryDeductionPercent: 20,
    minServiceMonths: 0,
    allowMultipleActive: true,
    requireGuarantor: false,
    deductFromEosbOnExit: true,
    linkedGlAccountCode: "110501",
    isActive: true,
    notes: "متاحة فور المباشرة للحالات الطارئة بموافقة الإدارة العليا",
  },
] as const;

export function computeEarningPreviewAmount(
  item: Pick<EarningRegulationItem, "calcType" | "defaultValue">,
  sampleBasicSalary = 10000,
): number {
  const val = Number(item.defaultValue) || 0;
  if (item.calcType === "percent_of_basic") {
    return Math.round((sampleBasicSalary * val) / 100);
  }
  if (item.calcType === "daily_rate") {
    return Math.round(val * 30);
  }
  return Math.round(val);
}

export function computeLoanMaxPreviewAmount(
  policy: Pick<LoanPolicyRule, "maxAmountType" | "maxAmountValue" | "maxInstallments">,
  sampleBasicSalary = 10000,
  sampleGrossSalary = 13500,
): { maxLoanAmount: number; monthlyInstallment: number } {
  const val = Number(policy.maxAmountValue) || 0;
  const maxLoanAmount =
    policy.maxAmountType === "months_of_basic"
      ? Math.round(sampleBasicSalary * val)
      : policy.maxAmountType === "months_of_gross"
        ? Math.round(sampleGrossSalary * val)
        : Math.round(val);
  const installments = Math.max(1, Math.floor(Number(policy.maxInstallments) || 1));
  return {
    maxLoanAmount,
    monthlyInstallment: Math.round(maxLoanAmount / installments),
  };
}

export function mapLoanCategoryToBackendType(category: LoanCategory): string {
  switch (category) {
    case "salary_advance":
      return "salary_advance";
    case "housing_loan":
      return "housing_advance";
    case "emergency_loan":
      return "emergency_loan";
    case "education_loan":
      return "education_loan";
    case "personal_loan":
    default:
      return "personal_advance";
  }
}

export function buildLoanInstallmentOptions(maxInstallments: number): number[] {
  const max = Math.max(1, Math.min(60, Math.floor(Number(maxInstallments) || 1)));
  if (max <= 6) {
    return Array.from({ length: max }, (_, idx) => idx + 1);
  }
  const presets = [1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 15, 18, 24, 30, 36, 48, 60];
  const filtered = presets.filter((n) => n <= max);
  if (!filtered.includes(max)) filtered.push(max);
  return filtered;
}

export interface LoanEligibilityEvaluation {
  isEligible: boolean;
  blockers: string[];
  warnings: string[];
  maxAllowedAmount: number;
  maxInstallments: number;
  installmentOptions: number[];
  monthlyInstallment: number;
  salaryDeductionPercent: number;
  serviceMonths: number;
  activeLoansCount: number;
  requiresGuarantor: boolean;
  backendLoanType: string;
}

export function evaluateEmployeeLoanAgainstPolicy(params: {
  policy: LoanPolicyRule;
  employeeBasicSalary: number;
  employeeGrossSalary: number;
  hireDate?: string | null;
  activeLoansCount: number;
  requestedAmount: number;
  requestedInstallments: number;
  employeeId?: string;
  guarantorEmployeeId?: string;
  referenceDate?: Date;
}): LoanEligibilityEvaluation {
  const {
    policy,
    employeeBasicSalary,
    employeeGrossSalary,
    hireDate,
    activeLoansCount,
    requestedAmount,
    requestedInstallments,
    employeeId,
    guarantorEmployeeId,
    referenceDate = new Date(),
  } = params;

  const blockers: string[] = [];
  const warnings: string[] = [];

  const basic = Math.max(0, Number(employeeBasicSalary) || 0);
  const gross = Math.max(basic, Number(employeeGrossSalary) || 0);
  const { maxLoanAmount } = computeLoanMaxPreviewAmount(policy, basic, gross);
  const maxInstallments = Math.max(1, Math.floor(Number(policy.maxInstallments) || 1));
  const installmentOptions = buildLoanInstallmentOptions(maxInstallments);

  const safeAmount = Math.max(0, Number(requestedAmount) || 0);
  const safeInst = Math.max(1, Math.floor(Number(requestedInstallments) || 1));
  const monthlyInstallment = safeAmount > 0 ? Math.round((safeAmount / safeInst) * 100) / 100 : 0;
  const salaryBase = gross > 0 ? gross : basic;
  const salaryDeductionPercent =
    salaryBase > 0 && monthlyInstallment > 0
      ? Math.round((monthlyInstallment / salaryBase) * 1000) / 10
      : 0;

  let serviceMonths = 0;
  if (hireDate && hireDate.trim()) {
    const parsed = new Date(`${hireDate.trim().slice(0, 10)}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      const diffDays = Math.max(
        0,
        Math.floor((referenceDate.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24)),
      );
      serviceMonths = Math.floor(diffDays / 30);
    }
  }

  if (!policy.isActive) {
    blockers.push(`سياسة «${policy.nameAr}» موقوفة حالياً في تهيئة اللوائح.`);
  }

  if (policy.minServiceMonths > 0 && hireDate && serviceMonths < policy.minServiceMonths) {
    blockers.push(
      `مدة خدمة الموظف الحالية (${serviceMonths} شهر) أقل من الحد الأدنى المطلوب في السياسة (${policy.minServiceMonths} أشهر).`,
    );
  }

  if (!policy.allowMultipleActive && activeLoansCount > 0) {
    blockers.push(
      `لدى الموظف ${activeLoansCount} سلفة نشطة/قيد الاعتماد حالياً، وهذه السياسة لا تسمح بتعدد السلف النشطة.`,
    );
  }

  if (safeAmount > 0 && maxLoanAmount > 0 && safeAmount > maxLoanAmount) {
    blockers.push(
      `المبلغ المطلوب (${safeAmount.toLocaleString("en-US")} ر.س) يتجاوز السقف الأعلى المسموح به للموظف (${maxLoanAmount.toLocaleString("en-US")} ر.س).`,
    );
  }

  if (safeInst > maxInstallments) {
    blockers.push(
      `عدد الأقساط المختار (${safeInst}) يتجاوز الحد الأقصى المسموح به في السياسة (${maxInstallments} شهراً).`,
    );
  }

  if (
    safeAmount > 0 &&
    salaryBase > 0 &&
    salaryDeductionPercent > policy.maxSalaryDeductionPercent
  ) {
    blockers.push(
      `القسط الشهري (${monthlyInstallment.toLocaleString("en-US")} ر.س = ${salaryDeductionPercent}% من الراتب) يتجاوز سقف الاستقطاع المسموح (${policy.maxSalaryDeductionPercent}%).`,
    );
  }

  if (policy.requireGuarantor) {
    if (!guarantorEmployeeId || !guarantorEmployeeId.trim()) {
      blockers.push("تتطلب هذه السياسة تحديد موظف كفيل / ضامن قبل إرسال الطلب.");
    } else if (employeeId && guarantorEmployeeId === employeeId) {
      blockers.push("لا يمكن أن يكون الموظف كفيلاً لنفسه؛ يرجى اختيار موظف آخر.");
    }
  }

  if (policy.deductFromEosbOnExit) {
    warnings.push("تُخصم الأقساط المتبقية تلقائياً من مستحقات نهاية الخدمة في حال الإخلاء.");
  }

  return {
    isEligible: blockers.length === 0,
    blockers,
    warnings,
    maxAllowedAmount: maxLoanAmount,
    maxInstallments,
    installmentOptions,
    monthlyInstallment,
    salaryDeductionPercent,
    serviceMonths,
    activeLoansCount,
    requiresGuarantor: policy.requireGuarantor,
    backendLoanType: mapLoanCategoryToBackendType(policy.loanCategory),
  };
}

export interface BranchLoanBudgetSummaryRow {
  budget: BranchLoanBudgetRule;
  usedAmount: number;
  remainingAmount: number;
  utilizationPercent: number;
  isOverBudget: boolean;
  isNearLimit: boolean;
}

export function computeBranchLoanBudgetSummary(
  budgets: BranchLoanBudgetRule[],
  loans: Array<{
    employeeId?: string;
    principalAmount?: number;
    status?: string;
    createdAt?: string;
    startDate?: string;
  }>,
  employees: Array<{ id: string; workLocationId?: string; workLocationName?: string }>,
): BranchLoanBudgetSummaryRow[] {
  const empMap = new Map<string, { workLocationId?: string; workLocationName?: string }>();
  for (const e of employees) {
    empMap.set(e.id, e);
  }

  return budgets.map((budget) => {
    const usedAmount = loans.reduce((sum, l) => {
      const status = String(l.status || "").toLowerCase();
      if (["rejected", "cancelled"].includes(status)) return sum;
      const dateStr = l.startDate || l.createdAt || "";
      const loanYear = dateStr ? Number(dateStr.slice(0, 4)) : budget.fiscalYear;
      if (Number.isFinite(loanYear) && loanYear !== budget.fiscalYear) return sum;

      if (budget.branchId !== "all_branches") {
        const emp = l.employeeId ? empMap.get(l.employeeId) : undefined;
        const empBranchId = emp?.workLocationId || "company_hq";
        const matchesId = empBranchId === budget.branchId;
        const matchesName =
          Boolean(emp?.workLocationName) &&
          emp!.workLocationName!.trim() === budget.branchNameAr.trim();
        if (!matchesId && !matchesName) return sum;
      }

      return sum + (Number(l.principalAmount) || 0);
    }, 0);

    const allocated = Math.max(0, Number(budget.allocatedBudget) || 0);
    const remainingAmount = Math.round((allocated - usedAmount) * 100) / 100;
    const utilizationPercent =
      allocated > 0 ? Math.min(999, Math.round((usedAmount / allocated) * 100)) : 0;

    return {
      budget,
      usedAmount: Math.round(usedAmount * 100) / 100,
      remainingAmount,
      utilizationPercent,
      isOverBudget: allocated > 0 && usedAmount > allocated,
      isNearLimit:
        allocated > 0 &&
        usedAmount <= allocated &&
        utilizationPercent >= (budget.alertThresholdPercent || 80),
    };
  });
}

export const DEFAULT_GOSI_GRADUAL_STEPS: readonly GosiGradualStepRule[] = [
  {
    id: "gosi_step_1_2024",
    stepOrder: 1,
    labelAr: "المرحلة 1 — السنة الأولى (يوليو 2024)",
    effectiveFrom: "2024-07-03",
    effectiveTo: "2025-06-30",
    employeePensionPct: 9.0,
    employeeSanedPct: 0.75,
    employerPensionPct: 9.0,
    employerSanedPct: 0.75,
    employerHazardsPct: 2.0,
    isActive: true,
    notes: "بداية سريان نظام التأمينات الجديد (المرسوم الملكي م/273)",
  },
  {
    id: "gosi_step_2_2025",
    stepOrder: 2,
    labelAr: "المرحلة 2 — السنة الثانية (يوليو 2025)",
    effectiveFrom: "2025-07-01",
    effectiveTo: "2026-06-30",
    employeePensionPct: 9.5,
    employeeSanedPct: 0.75,
    employerPensionPct: 9.5,
    employerSanedPct: 0.75,
    employerHazardsPct: 2.0,
    isActive: true,
    notes: "زيادة تدريجية +0.5% في فرع المعاشات لكل طرف",
  },
  {
    id: "gosi_step_3_2026",
    stepOrder: 3,
    labelAr: "المرحلة 3 — السنة الثالثة (يوليو 2026)",
    effectiveFrom: "2026-07-01",
    effectiveTo: "2027-06-30",
    employeePensionPct: 10.0,
    employeeSanedPct: 0.75,
    employerPensionPct: 10.0,
    employerSanedPct: 0.75,
    employerHazardsPct: 2.0,
    isActive: true,
    notes: "زيادة تدريجية +0.5% في فرع المعاشات لكل طرف",
  },
  {
    id: "gosi_step_4_2027",
    stepOrder: 4,
    labelAr: "المرحلة 4 — السنة الرابعة (يوليو 2027)",
    effectiveFrom: "2027-07-01",
    effectiveTo: "2028-06-30",
    employeePensionPct: 10.5,
    employeeSanedPct: 0.75,
    employerPensionPct: 10.5,
    employerSanedPct: 0.75,
    employerHazardsPct: 2.0,
    isActive: true,
    notes: "زيادة تدريجية +0.5% في فرع المعاشات لكل طرف",
  },
  {
    id: "gosi_step_5_2028",
    stepOrder: 5,
    labelAr: "المرحلة 5 — السقف النهائي (يوليو 2028 وما بعدها)",
    effectiveFrom: "2028-07-01",
    effectiveTo: null,
    employeePensionPct: 11.0,
    employeeSanedPct: 0.75,
    employerPensionPct: 11.0,
    employerSanedPct: 0.75,
    employerHazardsPct: 2.0,
    isActive: true,
    notes: "استقرار نسبة المعاشات عند 11% لكل طرف (إجمالي 25.5%)",
  },
] as const;

export function createDefaultGosiGradualScheduleConfig(): GosiGradualScheduleConfig {
  return {
    enabled: true,
    newEntrantCutoffDate: "2024-07-03",
    legacySaudiEmployeePct: 9.75,
    legacySaudiEmployerPct: 11.75,
    nonSaudiEmployeePct: 0,
    nonSaudiEmployerPct: 2.0,
    minContributoryWageSaudi: 1500,
    minContributoryWageNonSaudi: 400,
    maxContributoryWage: 45000,
    autoAdvanceEmployees: true,
    linkedEmployeeGlAccountCode: "210201",
    linkedEmployerGlAccountCode: "510401",
    steps: DEFAULT_GOSI_GRADUAL_STEPS.map((s) => ({ ...s })),
  };
}

export type GosiEmployeeCohort = "saudi_new_entrant" | "saudi_legacy" | "non_saudi";

export interface GosiContributionResolution {
  cohort: GosiEmployeeCohort;
  cohortLabelAr: string;
  contributoryWage: number;
  matchedStep: GosiGradualStepRule | null;
  nextScheduledStep: GosiGradualStepRule | null;
  employeePct: number;
  employerPct: number;
  totalPct: number;
  employeeAmount: number;
  employerAmount: number;
  totalAmount: number;
}

export function getGosiStepTotals(step: GosiGradualStepRule): {
  employeePct: number;
  employerPct: number;
  totalPct: number;
} {
  const employeePct =
    Math.round((Number(step.employeePensionPct || 0) + Number(step.employeeSanedPct || 0)) * 100) /
    100;
  const employerPct =
    Math.round(
      (Number(step.employerPensionPct || 0) +
        Number(step.employerSanedPct || 0) +
        Number(step.employerHazardsPct || 0)) *
        100,
    ) / 100;
  return {
    employeePct,
    employerPct,
    totalPct: Math.round((employeePct + employerPct) * 100) / 100,
  };
}

export function resolveEmployeeGosiContribution(params: {
  config: GosiGradualScheduleConfig;
  isSaudi: boolean;
  /** First GOSI registration date (or hire date if unknown); >= cutoffDate => new entrant */
  firstRegistrationDate?: string | null;
  /** Explicit override if HR already classified the employee as a new entrant or legacy */
  forceCohort?: GosiEmployeeCohort;
  /** Payroll calculation date YYYY-MM-DD (defaults to today) */
  payrollDate?: string;
  basicSalary: number;
  housingAllowance?: number;
}): GosiContributionResolution {
  const {
    config,
    isSaudi,
    firstRegistrationDate,
    forceCohort,
    payrollDate = new Date().toISOString().slice(0, 10),
    basicSalary,
    housingAllowance = 0,
  } = params;

  const rawWage = Math.max(0, Number(basicSalary || 0) + Number(housingAllowance || 0));
  const minWage = isSaudi
    ? Math.max(0, Number(config.minContributoryWageSaudi || 1500))
    : Math.max(0, Number(config.minContributoryWageNonSaudi || 400));
  const maxWage = Math.max(minWage, Number(config.maxContributoryWage || 45000));
  const contributoryWage = rawWage === 0 ? 0 : Math.min(maxWage, Math.max(minWage, rawWage));

  const cutoff = (config.newEntrantCutoffDate || "2024-07-03").slice(0, 10);
  const regDate = firstRegistrationDate ? firstRegistrationDate.slice(0, 10) : "";

  let cohort: GosiEmployeeCohort;
  if (forceCohort) {
    cohort = forceCohort;
  } else if (!isSaudi) {
    cohort = "non_saudi";
  } else if (config.enabled && regDate && regDate >= cutoff) {
    cohort = "saudi_new_entrant";
  } else {
    cohort = "saudi_legacy";
  }

  const cohortLabelAr =
    cohort === "saudi_new_entrant"
      ? "سعودي — ملتحق جديد (خاضع لسلسلة التدرّج)"
      : cohort === "saudi_legacy"
        ? "سعودي — مشترك قديم قبل 3 يوليو 2024 (نسبة ثابتة)"
        : "غير سعودي — أخطار مهنية فقط";

  const activeSteps = [...(config.steps ?? [])]
    .filter((s) => s.isActive)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));

  if (cohort === "non_saudi") {
    const employeePct = Number(config.nonSaudiEmployeePct || 0);
    const employerPct = Number(config.nonSaudiEmployerPct || 2);
    const employeeAmount = Math.round(((contributoryWage * employeePct) / 100) * 100) / 100;
    const employerAmount = Math.round(((contributoryWage * employerPct) / 100) * 100) / 100;
    return {
      cohort,
      cohortLabelAr,
      contributoryWage,
      matchedStep: null,
      nextScheduledStep: null,
      employeePct,
      employerPct,
      totalPct: Math.round((employeePct + employerPct) * 100) / 100,
      employeeAmount,
      employerAmount,
      totalAmount: Math.round((employeeAmount + employerAmount) * 100) / 100,
    };
  }

  if (cohort === "saudi_legacy" || !config.enabled || activeSteps.length === 0) {
    const employeePct = Number(config.legacySaudiEmployeePct || 9.75);
    const employerPct = Number(config.legacySaudiEmployerPct || 11.75);
    const employeeAmount = Math.round(((contributoryWage * employeePct) / 100) * 100) / 100;
    const employerAmount = Math.round(((contributoryWage * employerPct) / 100) * 100) / 100;
    return {
      cohort: cohort === "saudi_new_entrant" ? "saudi_new_entrant" : "saudi_legacy",
      cohortLabelAr,
      contributoryWage,
      matchedStep: null,
      nextScheduledStep: null,
      employeePct,
      employerPct,
      totalPct: Math.round((employeePct + employerPct) * 100) / 100,
      employeeAmount,
      employerAmount,
      totalAmount: Math.round((employeeAmount + employerAmount) * 100) / 100,
    };
  }

  const refDate = payrollDate.slice(0, 10);
  let matchedStep: GosiGradualStepRule | null = null;
  for (const step of activeSteps) {
    if (refDate >= step.effectiveFrom && (!step.effectiveTo || refDate <= step.effectiveTo)) {
      matchedStep = step;
      break;
    }
  }
  if (!matchedStep) {
    matchedStep =
      refDate < activeSteps[0].effectiveFrom
        ? activeSteps[0]
        : activeSteps[activeSteps.length - 1];
  }

  const nextScheduledStep =
    activeSteps.find((s) => s.effectiveFrom > (matchedStep?.effectiveFrom || refDate)) ?? null;

  const { employeePct, employerPct, totalPct } = getGosiStepTotals(matchedStep);
  const employeeAmount = Math.round(((contributoryWage * employeePct) / 100) * 100) / 100;
  const employerAmount = Math.round(((contributoryWage * employerPct) / 100) * 100) / 100;

  return {
    cohort,
    cohortLabelAr,
    contributoryWage,
    matchedStep,
    nextScheduledStep,
    employeePct,
    employerPct,
    totalPct,
    employeeAmount,
    employerAmount,
    totalAmount: Math.round((employeeAmount + employerAmount) * 100) / 100,
  };
}

export interface BasicDataSetupState {
  general: GeneralProgramBasicData;
  generalProgram: GeneralProgramSettings;
  basicLookups: BasicDataLookupsState;
  glMappings: GlAccountMappingRecord[];
  accountLinking: AccountLinkingConfig;
  earningsRegulations: EarningRegulationItem[];
  deductionsRegulations: DeductionRegulationItem[];
  gosiSchedule: GosiGradualScheduleConfig;
  bankCommissions: BankCommissionRule[];
  loanPolicies: LoanPolicyRule[];
  loanTypes: LoanTypeDefinition[];
  loanApprovalStages: LoanApprovalStageRule[];
  branchLoanBudgets: BranchLoanBudgetRule[];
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

export function createDefaultBasicDataLookups(): BasicDataLookupsState {
  const defaultLeaves = ["إجازة سنوية 30 يوم", "إجازة بدون راتب", "إجازة مرضية"];
  return {
    tracks: [
      { id: "trk_1", nameAr: "مسار سعودي تأمينات", nameEn: "Saudi Track" },
      { id: "trk_2", nameAr: "مسار مصري", nameEn: "Egyptian Path" },
      { id: "trk_3", nameAr: "أمريكي", nameEn: "American Track" },
    ],
    mainDepartments: [
      { id: "mdep_1", nameAr: "الإدارة", nameEn: "Administration" },
      { id: "mdep_2", nameAr: "البنين", nameEn: "Boys Section" },
      { id: "mdep_3", nameAr: "البنات", nameEn: "Girls Section" },
    ],
    departments: [
      { id: "dep_1", nameAr: "الإدارة العامة", nameEn: "General Administration" },
      { id: "dep_2", nameAr: "إدارة التشغيل", nameEn: "Operations" },
      { id: "dep_3", nameAr: "الحسابات", nameEn: "Accounting" },
      { id: "dep_4", nameAr: "العلاقات العامة", nameEn: "Public Relations" },
      { id: "dep_5", nameAr: "المشتريات", nameEn: "Procurement" },
      { id: "dep_6", nameAr: "الخدمات المساندة", nameEn: "Support Services" },
    ],
    jobLevels: [
      {
        id: "jl_1",
        nameAr: "المستوى الإداري",
        nameEn: "Administrative Level",
        levelType: "إداري",
        linkedLeaves: [...defaultLeaves],
      },
      {
        id: "jl_2",
        nameAr: "الكادر التعليمي",
        nameEn: "Educational Staff",
        levelType: "معلم",
        linkedLeaves: [...defaultLeaves],
      },
      {
        id: "jl_3",
        nameAr: "إشراف أكاديمي",
        nameEn: "Academic Supervision",
        levelType: "اشراف اكاديمي",
        linkedLeaves: [...defaultLeaves],
      },
      {
        id: "jl_4",
        nameAr: "افتراضي",
        nameEn: "Default",
        levelType: "افتراضي",
        linkedLeaves: [...defaultLeaves],
      },
    ],
    jobCategories: [
      {
        id: "jc_1",
        nameAr: "سعودي تأمينات",
        nameEn: "Saudi GOSI",
        linkedLeaves: [...defaultLeaves],
      },
      {
        id: "jc_2",
        nameAr: "مقيم تأمينات",
        nameEn: "Expat GOSI",
        linkedLeaves: [...defaultLeaves],
      },
      {
        id: "jc_3",
        nameAr: "مقيم خارج التأمينات",
        nameEn: "Expat Non-GOSI",
        linkedLeaves: [...defaultLeaves],
      },
      {
        id: "jc_4",
        nameAr: "سعودي خارج التأمينات",
        nameEn: "Saudi Non-GOSI",
        linkedLeaves: [...defaultLeaves],
      },
      {
        id: "jc_5",
        nameAr: "مقيم بعقد أجير",
        nameEn: "Ajeer Contract",
        linkedLeaves: [...defaultLeaves],
      },
      {
        id: "jc_6",
        nameAr: "إداري",
        nameEn: "Admin",
        linkedLeaves: [...defaultLeaves],
      },
    ],
    specialties: [
      { id: "spec_1", nameAr: "إدارة أعمال", nameEn: "Business Administration" },
      { id: "spec_2", nameAr: "موارد بشرية", nameEn: "Human Resources" },
      { id: "spec_3", nameAr: "محاسبة ومالية", nameEn: "Accounting & Finance" },
      { id: "spec_4", nameAr: "تقنية معلومات", nameEn: "Information Technology" },
    ],
    sectors: [
      { id: "sec_1", nameAr: "هيئة إدارية", nameEn: "Administrative Body" },
      { id: "sec_2", nameAr: "العمالة والتشغيل", nameEn: "Operations & Labor" },
    ],
    currentJobs: [
      { id: "cj_1", nameAr: "مدير عام", nameEn: "General Manager" },
      { id: "cj_2", nameAr: "موارد بشرية", nameEn: "HR Specialist" },
      { id: "cj_3", nameAr: "محاسبة", nameEn: "Accountant" },
      { id: "cj_4", nameAr: "مساعد إداري", nameEn: "Admin Assistant" },
    ],
    jobTitles: [
      { id: "jt_1", nameAr: "مدير موارد بشرية", nameEn: "HR Manager" },
      { id: "jt_2", nameAr: "أخصائي شؤون موظفين", nameEn: "Personnel Specialist" },
      { id: "jt_3", nameAr: "محاسب رواتب", nameEn: "Payroll Accountant" },
      { id: "jt_4", nameAr: "منسق علاقات عامة", nameEn: "PR Coordinator" },
      { id: "jt_5", nameAr: "مساعد إداري", nameEn: "Administrative Assistant" },
    ],
    inquiryCategories: [
      {
        id: "inq_1",
        nameAr: "غياب آلي من البصمة",
        nameEn: "Absence of fingerprint",
        penaltyName: "غياب آلي من البصمة",
        isActive: true,
      },
      {
        id: "inq_2",
        nameAr: "تأخير صباحي آلي من البصمة",
        nameEn: "Automatic Morning Delay Of Fingerprint",
        penaltyName: "تأخير صباحي آلي من البصمة",
        isActive: true,
      },
      {
        id: "inq_3",
        nameAr: "تأخير مسائي آلي من البصمة",
        nameEn: "Automatic Evening Delay Of Fingerprint",
        penaltyName: "تأخير مسائي آلي من البصمة",
        isActive: true,
      },
      {
        id: "inq_4",
        nameAr: "انصراف مبكر صباحي من البصمة",
        nameEn: "Early Morning Departure From The Fingerprint",
        penaltyName: "انصراف مبكر صباحي من البصمة",
        isActive: true,
      },
      {
        id: "inq_5",
        nameAr: "عدم تسجيل أحد البصمات",
        nameEn: "Failure to register one of the fingerprints",
        penaltyName: "عدم تسجيل أحد البصمات",
        isActive: true,
      },
      {
        id: "inq_6",
        nameAr: "انصراف مبكر مسائي من البصمة",
        nameEn: "Early Evening Departure From The Fingerprint",
        penaltyName: "انصراف مبكر مسائي من البصمة",
        isActive: true,
      },
      {
        id: "inq_7",
        nameAr: "مساءلات إدارية",
        nameEn: "Administrative Inquiries",
        penaltyName: "مساءلات إدارية",
        isActive: true,
      },
    ],
    maritalStatuses: [
      { id: "ms_1", nameAr: "أعزب", nameEn: "Single" },
      { id: "ms_2", nameAr: "متزوج", nameEn: "Married" },
      { id: "ms_3", nameAr: "أرمل", nameEn: "Widowed" },
      { id: "ms_4", nameAr: "مطلق / مطلقة", nameEn: "Divorced" },
      { id: "ms_5", nameAr: "غير متزوج", nameEn: "Unmarried (Male)" },
      { id: "ms_6", nameAr: "متزوجة", nameEn: "Married (Female)" },
      { id: "ms_7", nameAr: "غير متزوجة", nameEn: "Unmarried (Female)" },
    ],
    nationalities: [
      { id: "nat_1", nameAr: "سعودي", nameEn: "Saudi" },
      { id: "nat_2", nameAr: "مصري", nameEn: "Egyptian" },
      { id: "nat_3", nameAr: "سوري", nameEn: "Syrian" },
      { id: "nat_4", nameAr: "فلسطيني", nameEn: "Palestinian" },
      { id: "nat_5", nameAr: "هندي", nameEn: "Indian" },
      { id: "nat_6", nameAr: "يمني", nameEn: "Yemeni" },
      { id: "nat_7", nameAr: "أردني", nameEn: "Jordanian" },
      { id: "nat_8", nameAr: "أفغاني", nameEn: "Afghan" },
      { id: "nat_9", nameAr: "سوداني", nameEn: "Sudanese" },
      { id: "nat_10", nameAr: "مغربي", nameEn: "Moroccan" },
      { id: "nat_11", nameAr: "فلبيني", nameEn: "Filipino" },
    ],
    religions: [
      { id: "rel_1", nameAr: "مسلم", nameEn: "Muslim" },
      { id: "rel_2", nameAr: "غير مسلم", nameEn: "Non-Muslim" },
    ],
    countries: [
      { id: "cty_1", nameAr: "المملكة العربية السعودية", nameEn: "Saudi Arabia" },
      { id: "cty_2", nameAr: "مصر", nameEn: "Egypt" },
      { id: "cty_3", nameAr: "سوريا", nameEn: "Syria" },
      { id: "cty_4", nameAr: "السودان", nameEn: "Sudan" },
      { id: "cty_5", nameAr: "الأردن", nameEn: "Jordan" },
      { id: "cty_6", nameAr: "سريلانكا", nameEn: "Sri Lanka" },
      { id: "cty_7", nameAr: "الهند", nameEn: "India" },
      { id: "cty_8", nameAr: "لبنان", nameEn: "Lebanon" },
      { id: "cty_9", nameAr: "أفغانستان", nameEn: "Afghanistan" },
      { id: "cty_10", nameAr: "ألبانيا", nameEn: "Albania" },
      { id: "cty_11", nameAr: "الجزائر", nameEn: "Algeria" },
      { id: "cty_12", nameAr: "الإمارات", nameEn: "UAE" },
      { id: "cty_13", nameAr: "الكويت", nameEn: "Kuwait" },
      { id: "cty_14", nameAr: "قطر", nameEn: "Qatar" },
    ],
    banks: [
      {
        id: "bnk_1",
        nameAr: "شركة الراجحي المصرفية للاستثمار",
        nameEn: "Al Rajhi Bank",
        bankCode: "RJHI",
        sabbBankCode: "",
        isPayrollDisbursementBank: true,
      },
      {
        id: "bnk_2",
        nameAr: "بنك الرياض",
        nameEn: "Riyad Bank",
        bankCode: "RIBL",
        sabbBankCode: "",
        isPayrollDisbursementBank: false,
      },
      {
        id: "bnk_3",
        nameAr: "البنك الأهلي",
        nameEn: "Saudi National Bank",
        bankCode: "NCBK",
        sabbBankCode: "",
        isPayrollDisbursementBank: false,
      },
      {
        id: "bnk_4",
        nameAr: "بنك الإنماء",
        nameEn: "Alinma Bank",
        bankCode: "INMA",
        sabbBankCode: "",
        isPayrollDisbursementBank: true,
      },
      {
        id: "bnk_5",
        nameAr: "بنك البلاد",
        nameEn: "Bank Albilad",
        bankCode: "ALBI",
        sabbBankCode: "",
        isPayrollDisbursementBank: false,
      },
      {
        id: "bnk_6",
        nameAr: "بنك سامبا",
        nameEn: "Samba",
        bankCode: "SAMB",
        sabbBankCode: "",
        isPayrollDisbursementBank: false,
      },
      {
        id: "bnk_7",
        nameAr: "البنك الأول",
        nameEn: "SAB Bank",
        bankCode: "AAAL",
        sabbBankCode: "",
        isPayrollDisbursementBank: false,
      },
      {
        id: "bnk_8",
        nameAr: "البنك العربي الوطني",
        nameEn: "Arab National Bank",
        bankCode: "ARNB",
        sabbBankCode: "",
        isPayrollDisbursementBank: false,
      },
      {
        id: "bnk_9",
        nameAr: "البنك السعودي الفرنسي",
        nameEn: "Banque Saudi Fransi",
        bankCode: "BSFR",
        sabbBankCode: "",
        isPayrollDisbursementBank: false,
      },
      {
        id: "bnk_10",
        nameAr: "بنك الجزيرة",
        nameEn: "Bank AlJazira",
        bankCode: "BJAZ",
        sabbBankCode: "",
        isPayrollDisbursementBank: false,
      },
    ],
    idTypes: [
      {
        id: "idt_1",
        nameAr: "هوية وطنية",
        nameEn: "National ID",
        idCode: "NATIONAL_ID",
        idRuleCharType: "digits_only",
        idRuleStartsWith: "1",
        idRuleMinLength: 10,
        idRuleMaxLength: 10,
        displayOrder: 1,
        acceptedInBanks: true,
        isActive: true,
      },
      {
        id: "idt_2",
        nameAr: "إقامة",
        nameEn: "Iqama",
        idCode: "IQAMA",
        idRuleCharType: "digits_only",
        idRuleStartsWith: "2",
        idRuleMinLength: 10,
        idRuleMaxLength: 10,
        displayOrder: 2,
        acceptedInBanks: true,
        isActive: true,
      },
      {
        id: "idt_3",
        nameAr: "جواز سفر",
        nameEn: "Passport",
        idCode: "PASSPORT",
        idRuleCharType: "alphanumeric_en",
        idRuleStartsWith: "",
        idRuleMinLength: 5,
        idRuleMaxLength: 20,
        displayOrder: 3,
        acceptedInBanks: false,
        isActive: true,
      },
      {
        id: "idt_4",
        nameAr: "هوية خليجية",
        nameEn: "GCC ID",
        idCode: "GCC_ID",
        idRuleCharType: "digits_only",
        idRuleStartsWith: "",
        idRuleMinLength: 8,
        idRuleMaxLength: 15,
        displayOrder: 4,
        acceptedInBanks: false,
        isActive: true,
      },
      {
        id: "idt_5",
        nameAr: "رقم حدود",
        nameEn: "Border Number",
        idCode: "BORDER_NUMBER",
        idRuleCharType: "digits_only",
        idRuleStartsWith: "",
        idRuleMinLength: 9,
        idRuleMaxLength: 10,
        displayOrder: 5,
        acceptedInBanks: false,
        isActive: true,
      },
    ],
    contractTypes: [
      { id: "ct_1", nameAr: "عقد غير محدد المدة", nameEn: "Unlimited Term", isAjeer: false },
      { id: "ct_2", nameAr: "عقد محدد المدة", nameEn: "Fixed Term", isAjeer: false },
      { id: "ct_3", nameAr: "عقد أجير", nameEn: "Ajeer Contract", isAjeer: true },
    ],
    universities: [
      { id: "uni_1", nameAr: "جامعة الرياض", nameEn: "Riyadh University" },
      { id: "uni_2", nameAr: "جامعة الملك عبدالعزيز", nameEn: "King Abdulaziz University" },
      { id: "uni_3", nameAr: "جامعة الملك فيصل", nameEn: "King Faisal University" },
      { id: "uni_4", nameAr: "جامعة القاهرة", nameEn: "Cairo University" },
      { id: "uni_5", nameAr: "جامعة عين شمس", nameEn: "Ain Shams University" },
    ],
    qualifications: [
      { id: "ql_1", nameAr: "بكالوريوس", nameEn: "Bachelor" },
      { id: "ql_2", nameAr: "ماجستير", nameEn: "Master" },
      { id: "ql_3", nameAr: "دكتوراه", nameEn: "PhD" },
      { id: "ql_4", nameAr: "دبلوم", nameEn: "Diploma" },
      { id: "ql_5", nameAr: "ثانوية عامة", nameEn: "High School" },
    ],
    contractClauses: [
      {
        id: "cc_1",
        nameAr: "يجدد تلقائي لنفس المدة",
        nameEn: "Auto-renewed for same period",
        details: "يتجدد العقد تلقائياً لمدة مماثلة ما لم يُخطر أحد الطرفين الآخر قبل الانتهاء بـ 60 يوماً.",
        isActive: true,
      },
    ],
    documentTypes: [
      {
        id: "dt_1",
        nameAr: "الهوية",
        nameEn: "Identity",
        docOrderNumber: 5,
        alertDaysBefore: 90,
        docBandType: "الهوية",
      },
      {
        id: "dt_2",
        nameAr: "عقد العمل",
        nameEn: "Contract",
        docOrderNumber: 0,
        alertDaysBefore: 90,
        docBandType: "العقد",
      },
      {
        id: "dt_3",
        nameAr: "الجواز",
        nameEn: "Passport",
        docOrderNumber: 0,
        alertDaysBefore: 90,
        docBandType: "وثيقة جواز",
      },
    ],
    evaluationCriteria: [],
    grades: [
      { id: "gr_1", nameAr: "ممتاز", nameEn: "Excellent" },
      { id: "gr_2", nameAr: "جيد جداً", nameEn: "Very Good" },
      { id: "gr_3", nameAr: "جيد", nameEn: "Good" },
      { id: "gr_4", nameAr: "مقبول", nameEn: "Pass" },
    ],
    trainingTypes: [
      { id: "tr_1", nameAr: "تدريب حضوري", nameEn: "In-Person Training" },
      { id: "tr_2", nameAr: "تدريب عن بُعد", nameEn: "Online Training" },
      { id: "tr_3", nameAr: "ورشة عمل", nameEn: "Workshop" },
      { id: "tr_4", nameAr: "شهادة مهنية", nameEn: "Professional Certification" },
    ],
    insuranceCompanies: [
      {
        id: "ins_1",
        nameAr: "بوبا العربية",
        nameEn: "Bupa Arabia",
        policyDocumentNumber: "BUPA-2026-001",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      },
      {
        id: "ins_2",
        nameAr: "التعاونية للتأمين",
        nameEn: "Tawuniya",
        policyDocumentNumber: "TAW-2026-002",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      },
    ],
    insuranceClasses: [
      { id: "ic_1", nameAr: "VIP", nameEn: "VIP", insuranceCompanyName: "بوبا العربية" },
      { id: "ic_2", nameAr: "فئة A", nameEn: "Class A", insuranceCompanyName: "بوبا العربية" },
      { id: "ic_3", nameAr: "فئة B", nameEn: "Class B", insuranceCompanyName: "التعاونية للتأمين" },
    ],
    insuranceAgeBrackets: [],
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
    basicLookups: createDefaultBasicDataLookups(),
    glMappings: DEFAULT_GL_ACCOUNT_PRESETS.map((item) => ({ ...item })),
    accountLinking: createDefaultAccountLinkingConfig(),
    earningsRegulations: DEFAULT_EARNINGS_REGULATION_PRESETS.map((item) => ({ ...item })),
    deductionsRegulations: DEFAULT_DEDUCTIONS_REGULATION_PRESETS.map((item) => ({ ...item })),
    gosiSchedule: createDefaultGosiGradualScheduleConfig(),
    bankCommissions: DEFAULT_BANK_COMMISSION_PRESETS.map((item) => ({ ...item })),
    loanPolicies: DEFAULT_LOAN_POLICY_PRESETS.map((item) => ({ ...item })),
    loanTypes: DEFAULT_LOAN_TYPE_PRESETS.map((item) => ({ ...item })),
    loanApprovalStages: DEFAULT_LOAN_APPROVAL_STAGE_PRESETS.map((item) => ({
      ...item,
      assignedUsers: item.assignedUsers.map((u) => ({ ...u })),
    })),
    branchLoanBudgets: [
      {
        id: `blb_${currentYear}_hq`,
        fiscalYear: currentYear,
        branchId: "company_hq",
        branchNameAr: "المقر الرئيسي للشركة",
        allocatedBudget: 250000,
        alertThresholdPercent: 80,
        enforceHardStop: false,
        status: "open",
        notes: "اعتماد السلف السنوي الافتراضي للمقر الرئيسي",
      },
    ],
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
      basicLookups: {
        ...defaults.basicLookups,
        ...(parsed.basicLookups ?? {}),
      },
      glMappings: Array.isArray(parsed.glMappings) ? parsed.glMappings : defaults.glMappings,
      earningsRegulations: Array.isArray(parsed.earningsRegulations)
        ? parsed.earningsRegulations
        : defaults.earningsRegulations,
      deductionsRegulations: Array.isArray(parsed.deductionsRegulations)
        ? parsed.deductionsRegulations
        : defaults.deductionsRegulations,
      gosiSchedule: parsed.gosiSchedule
        ? {
            ...defaults.gosiSchedule,
            ...parsed.gosiSchedule,
            steps:
              Array.isArray(parsed.gosiSchedule.steps) && parsed.gosiSchedule.steps.length > 0
                ? parsed.gosiSchedule.steps
                : defaults.gosiSchedule.steps,
          }
        : defaults.gosiSchedule,
      bankCommissions: Array.isArray(parsed.bankCommissions)
        ? parsed.bankCommissions
        : defaults.bankCommissions,
      loanPolicies: Array.isArray(parsed.loanPolicies)
        ? parsed.loanPolicies
        : defaults.loanPolicies,
      loanTypes:
        Array.isArray(parsed.loanTypes) && parsed.loanTypes.length > 0
          ? parsed.loanTypes
          : defaults.loanTypes,
      loanApprovalStages:
        Array.isArray(parsed.loanApprovalStages) && parsed.loanApprovalStages.length > 0
          ? parsed.loanApprovalStages
          : defaults.loanApprovalStages,
      branchLoanBudgets: Array.isArray(parsed.branchLoanBudgets)
        ? parsed.branchLoanBudgets
        : defaults.branchLoanBudgets,
      accountLinking: {
        ...defaults.accountLinking,
        ...(parsed.accountLinking ?? {}),
        chartOfAccounts:
          Array.isArray(parsed.accountLinking?.chartOfAccounts) &&
          parsed.accountLinking.chartOfAccounts.length > 0
            ? parsed.accountLinking.chartOfAccounts
            : defaults.accountLinking.chartOfAccounts,
        regulations: {
          ...defaults.accountLinking.regulations,
          ...(parsed.accountLinking?.regulations ?? {}),
        },
        costCenters: Array.isArray(parsed.accountLinking?.costCenters)
          ? parsed.accountLinking.costCenters
          : defaults.accountLinking.costCenters,
        govExpenses: Array.isArray(parsed.accountLinking?.govExpenses)
          ? parsed.accountLinking.govExpenses
          : defaults.accountLinking.govExpenses,
        leaves: Array.isArray(parsed.accountLinking?.leaves)
          ? parsed.accountLinking.leaves
          : defaults.accountLinking.leaves,
        earnings: Array.isArray(parsed.accountLinking?.earnings)
          ? parsed.accountLinking.earnings
          : defaults.accountLinking.earnings,
        deductions: Array.isArray(parsed.accountLinking?.deductions)
          ? parsed.accountLinking.deductions
          : defaults.accountLinking.deductions,
        penalties: Array.isArray(parsed.accountLinking?.penalties)
          ? parsed.accountLinking.penalties
          : defaults.accountLinking.penalties,
        eosb: Array.isArray(parsed.accountLinking?.eosb)
          ? parsed.accountLinking.eosb
          : defaults.accountLinking.eosb,
        journalOperations: {
          ...defaults.accountLinking.journalOperations,
          ...(parsed.accountLinking?.journalOperations ?? {}),
        },
      },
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
  const stamped: BasicDataSetupState = {
    ...state,
    general: {
      ...state.general,
      updatedAt: new Date().toISOString(),
    },
  };
  try {
    window.localStorage.setItem(getBasicDataStorageKey(companyId), JSON.stringify(stamped));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { companyId } }));
  } catch {
    // Ignore storage quota errors cleanly
  }
  if (canSyncRegulationsToCloud(companyId)) {
    void persistBasicDataSetupToCloud(companyId, stamped);
  }
}

export async function persistBasicDataSetupToCloud(
  companyId: string,
  state: BasicDataSetupState,
): Promise<boolean> {
  if (!canSyncRegulationsToCloud(companyId)) return false;
  try {
    const db = supabase as any;
    const { data: authData } = await db.auth.getUser();
    const userId = authData?.user?.id ?? null;
    if (!userId) return false;
    const { error } = await db.from("company_regulations_state").upsert(
      {
        company_id: companyId,
        state,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "company_id" },
    );
    if (error) {
      // Non-HR viewers are read-only by RLS; silently keep local state without crashing UI
      return false;
    }
    cloudLastHydratedAt.set(companyId, Date.now());
    return true;
  } catch {
    return false;
  }
}

export async function hydrateBasicDataSetupFromCloud(
  companyId: string,
  companyNameAr?: string,
  crNumber?: string,
  force = false,
): Promise<BasicDataSetupState | null> {
  if (!canSyncRegulationsToCloud(companyId)) return null;
  const lastMs = cloudLastHydratedAt.get(companyId) ?? 0;
  if (!force && Date.now() - lastMs < 30_000) {
    return null;
  }
  const existing = cloudHydrateInFlight.get(companyId);
  if (existing) return existing;

  const task = (async (): Promise<BasicDataSetupState | null> => {
    try {
      const db = supabase as any;
      const { data: sessionData } = await db.auth.getSession();
      if (!sessionData?.session?.user) return null;

      const { data, error } = await db
        .from("company_regulations_state")
        .select("state, updated_at")
        .eq("company_id", companyId)
        .maybeSingle();

      cloudLastHydratedAt.set(companyId, Date.now());

      if (error || !data?.state || typeof data.state !== "object") {
        return null;
      }

      const localRaw = window.localStorage.getItem(getBasicDataStorageKey(companyId));
      const localParsed = localRaw ? (JSON.parse(localRaw) as Partial<BasicDataSetupState>) : null;
      const localUpdatedMs = localParsed?.general?.updatedAt
        ? Date.parse(localParsed.general.updatedAt)
        : 0;
      const cloudUpdatedMs = data.updated_at ? Date.parse(String(data.updated_at)) : 0;

      // Apply cloud state whenever cloud is newer OR local hasn't been persisted yet
      if (!localRaw || (Number.isFinite(cloudUpdatedMs) && cloudUpdatedMs >= localUpdatedMs)) {
        window.localStorage.setItem(getBasicDataStorageKey(companyId), JSON.stringify(data.state));
        const normalized = loadBasicDataSetupState(companyId, companyNameAr, crNumber);
        window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { companyId } }));
        return normalized;
      }
      return null;
    } catch {
      return null;
    } finally {
      cloudHydrateInFlight.delete(companyId);
    }
  })();

  cloudHydrateInFlight.set(companyId, task);
  return task;
}

export function useBasicDataSetup(
  companyId: string,
  companyNameAr?: string,
  crNumber?: string,
) {
  const [state, setState] = useState<BasicDataSetupState>(() =>
    loadBasicDataSetupState(companyId, companyNameAr, crNumber),
  );

  const refresh = useCallback(() => {
    setState(loadBasicDataSetupState(companyId, companyNameAr, crNumber));
  }, [companyId, companyNameAr, crNumber]);

  useEffect(() => {
    refresh();
    if (canSyncRegulationsToCloud(companyId)) {
      void hydrateBasicDataSetupFromCloud(companyId, companyNameAr, crNumber).then((cloudState) => {
        if (cloudState) setState(cloudState);
      });
    }
  }, [companyId, companyNameAr, crNumber, refresh]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const storageKey = getBasicDataStorageKey(companyId);

    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<{ companyId?: string }>).detail;
      if (!detail?.companyId || detail.companyId === companyId) {
        refresh();
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === storageKey) {
        refresh();
      }
    };

    const onFocusOrVisible = () => {
      if (document.visibilityState === "hidden") return;
      refresh();
    };

    window.addEventListener(SYNC_EVENT, onSync);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      window.removeEventListener(SYNC_EVENT, onSync);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [companyId, refresh]);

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

  return { state, updateState, refresh };
}
