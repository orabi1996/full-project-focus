// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SPRINT 5: SAAS PLAN FEATURE FLAGS, SEAT METERING & ZATCA QUOTING ENGINE
// src/lib/domains/billing/plan-feature-flags.ts
// ============================================================================

export type SaasPlanTier = "growth" | "enterprise" | "sovereign_ai";

export type BillingCycle = "monthly" | "annual";

export type SeatUsageStatus = "ok" | "soft_overage" | "hard_limit";

export type PlanModuleId =
  | "dashboard"
  | "setup"
  | "basic_data_setup"
  | "regulations_setup"
  | "organization"
  | "employees"
  | "documents"
  | "onboarding"
  | "probation"
  | "movements"
  | "data_update"
  | "attendance"
  | "shifts"
  | "leaves"
  | "ess"
  | "workflow"
  | "payroll"
  | "loans"
  | "expenses"
  | "compensation"
  | "ats"
  | "workforce"
  | "performance"
  | "learning"
  | "talent"
  | "engagement"
  | "employee_relations"
  | "assets"
  | "reports"
  | "integrations"
  | "rbac"
  | "audit"
  | "country_packs"
  | "ai_copilot";

export interface PlanModuleGates {
  dashboard: "basic" | "executive_360" | "multi_country";
  setup: boolean;
  basic_data_setup: boolean;
  regulations_setup: boolean;
  organization: boolean;
  employees: boolean;
  documents: boolean;
  onboarding: "off" | "basic" | "full_atomic";
  probation: boolean;
  movements: boolean;
  data_update: "basic_import" | "full_bulk" | "api_bulk";
  attendance: boolean;
  shifts: boolean;
  leaves: boolean;
  ess: boolean;
  workflow: "standard" | "conditional_delegation" | "cross_entity";
  payroll: "single_country_wps" | "enterprise_settlements" | "multi_country_erp";
  loans: boolean;
  expenses: "off" | "basic" | "full_ocr";
  compensation: boolean;
  ats: "off" | "core_ats" | "ai_screening_hitl";
  workforce: "off" | "standard" | "nitaqat_simulator";
  performance: boolean;
  learning: boolean;
  talent: boolean;
  engagement: "off" | "recognition_only" | "full_surveys_enps";
  employee_relations: boolean;
  assets: boolean;
  reports: "standard" | "custom_builder" | "bi_warehouse";
  integrations: "wps_export_only" | "gov_and_erp" | "multi_country_api_dlq";
  rbac: "preset_roles" | "custom_roles" | "multi_entity_policies";
  audit: "basic_90d" | "detailed_2y" | "hash_chain_7y";
  country_packs: boolean;
  ai_copilot: "off" | "advisory_only" | "governed_operations_agent";
}

export interface PlanQuotas {
  storageQuotaGb: number;
  maxBiometricDevices: number | null; // null = unlimited
  maxCustomReports: number | null;
  aiMonthlyRequests: number;
  auditRetentionDays: number;
  webhookEndpoints: number;
}

export interface PlanGovernanceFlags {
  auditHashChainEnabled: boolean;
  dedicatedKsaHosting: boolean;
  ssoSamlEnabled: boolean;
  mfaMandatoryForAdmins: boolean;
  pdplAutoRetentionPurge: boolean;
  readonly aiZeroPiiProxyEnforced: true;
  readonly aiHitlApprovalRequired: true;
  readonly engagementMinGroupSuppression: 5;
}

export interface PlanSlaConfig {
  uptimePct: 99.5 | 99.9 | 99.95;
  supportChannel: "email_chat" | "priority_phone" | "dedicated_tam_24x7";
  supportChannelAr: string;
  p1ResponseMinutes: 240 | 60 | 15;
  hostingAr: string;
}

export interface PlanFeatureFlags {
  schemaVersion: "1.0.0";
  planTier: SaasPlanTier;
  maxCountries: number;
  maxLegalEntities: number | null;
  softOveragePct: number;
  multiCurrencyConsolidation: boolean;
  moduleGates: Readonly<PlanModuleGates>;
  quotas: Readonly<PlanQuotas>;
  governanceFlags: Readonly<PlanGovernanceFlags>;
  sla: Readonly<PlanSlaConfig>;
}

export interface SaasPlanDefinition {
  tier: SaasPlanTier;
  nameAr: string;
  nameEn: string;
  taglineAr: string;
  recommendedSizeAr: string;
  monthlyPepmSar: number;
  annualPepmSar: number;
  minContractedSeats: number;
  onboardingFeeSar: number;
  maxCountries: number;
  maxLegalEntities: number | null;
  highlightsAr: readonly string[];
  flags: Readonly<PlanFeatureFlags>;
}

/**
 * Default active SaaS tier for Demo & Pilot environments so zero screens are blocked.
 */
export const DEFAULT_ACTIVE_PLAN_TIER: SaasPlanTier = "sovereign_ai";

/**
 * Non-overridable PDPL / SDAIA / Privacy compliance invariants across ALL SaaS tiers.
 * These flags cannot be disabled on any plan.
 */
export const IMMUTABLE_COMPLIANCE_INVARIANTS = Object.freeze({
  aiZeroPiiProxyEnforced: true as const,
  aiHitlApprovalRequired: true as const,
  engagementMinGroupSuppression: 5 as const,
});

export const SAAS_PRICING_CONSTANTS = Object.freeze({
  ANNUAL_DISCOUNT_RATE: 0.2,
  PILOT_YEAR1_PROMO_RATE: 0.35,
  KSA_VAT_RATE: 0.15,
  EXPORT_VAT_RATE: 0,
  EXPORT_VAT_EXEMPTION_CODE: "VATEX-SA-32",
  DEFAULT_SOFT_OVERAGE_PCT: 10,
} as const);

const GROWTH_MODULE_GATES: Readonly<PlanModuleGates> = Object.freeze({
  dashboard: "basic",
  setup: true,
  basic_data_setup: true,
  regulations_setup: true,
  organization: true,
  employees: true,
  documents: true,
  onboarding: "basic",
  probation: true,
  movements: false,
  data_update: "basic_import",
  attendance: true,
  shifts: true,
  leaves: true,
  ess: true,
  workflow: "standard",
  payroll: "single_country_wps",
  loans: true,
  expenses: "basic",
  compensation: false,
  ats: "off",
  workforce: "off",
  performance: false,
  learning: false,
  talent: false,
  engagement: "recognition_only",
  employee_relations: false,
  assets: false,
  reports: "standard",
  integrations: "wps_export_only",
  rbac: "preset_roles",
  audit: "basic_90d",
  country_packs: true,
  ai_copilot: "off",
});

const ENTERPRISE_MODULE_GATES: Readonly<PlanModuleGates> = Object.freeze({
  dashboard: "executive_360",
  setup: true,
  basic_data_setup: true,
  regulations_setup: true,
  organization: true,
  employees: true,
  documents: true,
  onboarding: "full_atomic",
  probation: true,
  movements: true,
  data_update: "full_bulk",
  attendance: true,
  shifts: true,
  leaves: true,
  ess: true,
  workflow: "conditional_delegation",
  payroll: "enterprise_settlements",
  loans: true,
  expenses: "full_ocr",
  compensation: true,
  ats: "core_ats",
  workforce: "standard",
  performance: true,
  learning: true,
  talent: true,
  engagement: "full_surveys_enps",
  employee_relations: true,
  assets: true,
  reports: "custom_builder",
  integrations: "gov_and_erp",
  rbac: "custom_roles",
  audit: "detailed_2y",
  country_packs: true,
  ai_copilot: "advisory_only",
});

const SOVEREIGN_AI_MODULE_GATES: Readonly<PlanModuleGates> = Object.freeze({
  dashboard: "multi_country",
  setup: true,
  basic_data_setup: true,
  regulations_setup: true,
  organization: true,
  employees: true,
  documents: true,
  onboarding: "full_atomic",
  probation: true,
  movements: true,
  data_update: "api_bulk",
  attendance: true,
  shifts: true,
  leaves: true,
  ess: true,
  workflow: "cross_entity",
  payroll: "multi_country_erp",
  loans: true,
  expenses: "full_ocr",
  compensation: true,
  ats: "ai_screening_hitl",
  workforce: "nitaqat_simulator",
  performance: true,
  learning: true,
  talent: true,
  engagement: "full_surveys_enps",
  employee_relations: true,
  assets: true,
  reports: "bi_warehouse",
  integrations: "multi_country_api_dlq",
  rbac: "multi_entity_policies",
  audit: "hash_chain_7y",
  country_packs: true,
  ai_copilot: "governed_operations_agent",
});

function buildPlanFlags(
  planTier: SaasPlanTier,
  config: Omit<PlanFeatureFlags, "schemaVersion" | "planTier" | "governanceFlags"> & {
    governanceFlags: Omit<
      PlanGovernanceFlags,
      "aiZeroPiiProxyEnforced" | "aiHitlApprovalRequired" | "engagementMinGroupSuppression"
    >;
  },
): Readonly<PlanFeatureFlags> {
  return Object.freeze({
    schemaVersion: "1.0.0" as const,
    planTier,
    maxCountries: config.maxCountries,
    maxLegalEntities: config.maxLegalEntities,
    softOveragePct: config.softOveragePct,
    multiCurrencyConsolidation: config.multiCurrencyConsolidation,
    moduleGates: config.moduleGates,
    quotas: Object.freeze({ ...config.quotas }),
    governanceFlags: Object.freeze({
      ...config.governanceFlags,
      ...IMMUTABLE_COMPLIANCE_INVARIANTS,
    }),
    sla: Object.freeze({ ...config.sla }),
  });
}

export const SAAS_PLAN_CATALOG: Readonly<Record<SaasPlanTier, SaasPlanDefinition>> = Object.freeze({
  growth: Object.freeze({
    tier: "growth" as const,
    nameAr: "باقة النمو التشغيلي",
    nameEn: "MadarX Growth",
    taglineAr: "تشغيل متكامل للموارد البشرية والرواتب والحضور في دولة واحدة",
    recommendedSizeAr: "25 – 250 موظفاً",
    monthlyPepmSar: 29,
    annualPepmSar: 23,
    minContractedSeats: 25,
    onboardingFeeSar: 2500,
    maxCountries: 1,
    maxLegalEntities: 1,
    highlightsAr: Object.freeze([
      "النواة التأسيسية للموظفين والوثائق (10 GB)",
      "الحضور والانصراف GPS + الورديات + الإجازات",
      "مسير الرواتب وحماية الأجور WPS + التأمينات + السلف",
      "الخدمة الذاتية ESS + مسارات الاعتماد القياسية",
      "دولة واحدة وكيان قانوني واحد — SLA 99.5%",
    ]),
    flags: buildPlanFlags("growth", {
      maxCountries: 1,
      maxLegalEntities: 1,
      softOveragePct: SAAS_PRICING_CONSTANTS.DEFAULT_SOFT_OVERAGE_PCT,
      multiCurrencyConsolidation: false,
      moduleGates: GROWTH_MODULE_GATES,
      quotas: {
        storageQuotaGb: 10,
        maxBiometricDevices: 3,
        maxCustomReports: 0,
        aiMonthlyRequests: 0,
        auditRetentionDays: 90,
        webhookEndpoints: 0,
      },
      governanceFlags: {
        auditHashChainEnabled: false,
        dedicatedKsaHosting: false,
        ssoSamlEnabled: false,
        mfaMandatoryForAdmins: false,
        pdplAutoRetentionPurge: false,
      },
      sla: {
        uptimePct: 99.5,
        supportChannel: "email_chat",
        supportChannelAr: "بريد إلكتروني ومحادثة مباشرة",
        p1ResponseMinutes: 240,
        hostingAr: "سحابة مشتركة معزولة",
      },
    }),
  }),

  enterprise: Object.freeze({
    tier: "enterprise" as const,
    nameAr: "الباقة المؤسسية الشاملة",
    nameEn: "MadarX Enterprise",
    taglineAr: "جميع الوحدات الـ 34 لدورة حياة الموهبة والأداء والتكاملات حتى 3 دول",
    recommendedSizeAr: "150 – 2,500+ موظف",
    monthlyPepmSar: 59,
    annualPepmSar: 47,
    minContractedSeats: 100,
    onboardingFeeSar: 12000,
    maxCountries: 3,
    maxLegalEntities: 5,
    highlightsAr: Object.freeze([
      "جميع الوحدات الـ 34 (ATS + الأداء 360° + المواهب 9-Box + التعلم)",
      "علاقات الموظفين + الأصول والعهد + تخطيط القوى العاملة + التعويضات",
      "منشئ التقارير المخصصة + التكاملات الحكومية والربط المحاسبي ERP",
      "حتى 3 دول و5 كيانات قانونية — سجل تدقيق لمدة سنتين",
      "مساعد ذكي إرشادي (500 طلب/شهر) — SLA 99.9%",
    ]),
    flags: buildPlanFlags("enterprise", {
      maxCountries: 3,
      maxLegalEntities: 5,
      softOveragePct: SAAS_PRICING_CONSTANTS.DEFAULT_SOFT_OVERAGE_PCT,
      multiCurrencyConsolidation: false,
      moduleGates: ENTERPRISE_MODULE_GATES,
      quotas: {
        storageQuotaGb: 100,
        maxBiometricDevices: null,
        maxCustomReports: 50,
        aiMonthlyRequests: 500,
        auditRetentionDays: 730,
        webhookEndpoints: 10,
      },
      governanceFlags: {
        auditHashChainEnabled: false,
        dedicatedKsaHosting: false,
        ssoSamlEnabled: false,
        mfaMandatoryForAdmins: true,
        pdplAutoRetentionPurge: true,
      },
      sla: {
        uptimePct: 99.9,
        supportChannel: "priority_phone",
        supportChannelAr: "دعم ذو أولوية وهاتف مباشر",
        p1ResponseMinutes: 60,
        hostingAr: "سحابة إقليمية عالية التوافر",
      },
    }),
  }),

  sovereign_ai: Object.freeze({
    tier: "sovereign_ai" as const,
    nameAr: "باقة المجموعات الإقليمية والذكاء السيادي",
    nameEn: "MadarX Sovereign AI",
    taglineAr: "جميع الدول الـ 7 + وكيل الذكاء المحكوم + سلسلة التدقيق + استضافة سيادية بالسعودية",
    recommendedSizeAr: "500 – 10,000+ موظف",
    monthlyPepmSar: 95,
    annualPepmSar: 76,
    minContractedSeats: 250,
    onboardingFeeSar: 35000,
    maxCountries: 7,
    maxLegalEntities: null,
    highlightsAr: Object.freeze([
      "حزم الدول الـ 7 الكاملة (SA, AE, EG, KW, QA, BH, OM) وتوحيد العملات",
      "وكيل عمليات الذكاء المحكوم (Governed Sovereign AI Agent) بـ 5,000+ طلب/شهر",
      "سلسلة التدقيق المشفرة (Audit Hash Chain) وحفظ 7 سنوات + SAML SSO",
      "استضافة سحابية مخصصة داخل المملكة (Dedicated KSA Hosting — الرياض/جدة)",
      "اتفاقية مستوى خدمة 99.95% + مدير حساب تقني مخصص 24/7",
    ]),
    flags: buildPlanFlags("sovereign_ai", {
      maxCountries: 7,
      maxLegalEntities: null,
      softOveragePct: SAAS_PRICING_CONSTANTS.DEFAULT_SOFT_OVERAGE_PCT,
      multiCurrencyConsolidation: true,
      moduleGates: SOVEREIGN_AI_MODULE_GATES,
      quotas: {
        storageQuotaGb: 1024,
        maxBiometricDevices: null,
        maxCustomReports: null,
        aiMonthlyRequests: 5000,
        auditRetentionDays: 2555,
        webhookEndpoints: 100,
      },
      governanceFlags: {
        auditHashChainEnabled: true,
        dedicatedKsaHosting: true,
        ssoSamlEnabled: true,
        mfaMandatoryForAdmins: true,
        pdplAutoRetentionPurge: true,
      },
      sla: {
        uptimePct: 99.95,
        supportChannel: "dedicated_tam_24x7",
        supportChannelAr: "مدير حساب تقني مخصص (TAM) على مدار الساعة 24/7",
        p1ResponseMinutes: 15,
        hostingAr: "استضافة سحابية مخصصة داخل المملكة (Dedicated KSA Hosting)",
      },
    }),
  }),
});

export const SAAS_PLAN_ORDER: readonly SaasPlanTier[] = Object.freeze([
  "growth",
  "enterprise",
  "sovereign_ai",
]);

function roundSar(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Returns immutable PlanFeatureFlags for the requested SaaS tier,
 * always enforcing non-overridable compliance invariants.
 */
export function getPlanFeatureFlags(tier: SaasPlanTier): Readonly<PlanFeatureFlags> {
  const definition = SAAS_PLAN_CATALOG[tier] ?? SAAS_PLAN_CATALOG[DEFAULT_ACTIVE_PLAN_TIER];
  return definition.flags;
}

/**
 * Checks whether a given moduleId (aligned with src/lib/auth/permissions.ts) is enabled on a plan tier.
 */
export function isModuleEnabledForPlan(tier: SaasPlanTier, moduleId: string): boolean {
  if (moduleId === "auth") return true;
  const flags = getPlanFeatureFlags(tier);
  const gates = flags.moduleGates as Record<string, boolean | string>;
  if (!(moduleId in gates)) return false;
  const gate = gates[moduleId];
  if (typeof gate === "boolean") return gate;
  return gate !== "off";
}

/**
 * Counts how many registered modules are enabled on a given plan tier.
 */
export function countEnabledModulesForPlan(tier: SaasPlanTier): number {
  const gates = getPlanFeatureFlags(tier).moduleGates;
  return Object.keys(gates).filter((moduleId) => isModuleEnabledForPlan(tier, moduleId)).length;
}

export interface SeatUsageEvaluation {
  status: SeatUsageStatus;
  activeEmployees: number;
  contractedSeats: number;
  softOveragePct: number;
  softLimitSeats: number;
  overageSeats: number;
  utilizationPct: number;
  allowsEmployeeCreation: boolean;
  trueUpRequired: boolean;
}

/**
 * Evaluates active employee headcount against contracted seats with a 10% soft-overage window.
 * - activeEmployees <= contractedSeats => "ok"
 * - contractedSeats < activeEmployees <= contractedSeats * 1.10 => "soft_overage" (allows ops continuity + True-Up)
 * - activeEmployees > contractedSeats * 1.10 => "hard_limit"
 */
export function evaluateSeatUsage(
  activeEmployees: number,
  contractedSeats: number,
  softOveragePct: number = SAAS_PRICING_CONSTANTS.DEFAULT_SOFT_OVERAGE_PCT,
): SeatUsageEvaluation {
  const safeActive =
    Number.isFinite(activeEmployees) && activeEmployees > 0 ? Math.floor(activeEmployees) : 0;
  const safeContracted =
    Number.isFinite(contractedSeats) && contractedSeats >= 1 ? Math.floor(contractedSeats) : 1;
  const safeSoftPct =
    Number.isFinite(softOveragePct) && softOveragePct >= 0 ? Math.min(50, softOveragePct) : 10;

  const softLimitSeats = Math.floor(safeContracted * (1 + safeSoftPct / 100) + 1e-9);
  const overageSeats = Math.max(0, safeActive - safeContracted);
  const utilizationPct = roundSar((safeActive / safeContracted) * 100);

  let status: SeatUsageStatus = "ok";
  if (safeActive > softLimitSeats) {
    status = "hard_limit";
  } else if (safeActive > safeContracted) {
    status = "soft_overage";
  }

  return {
    status,
    activeEmployees: safeActive,
    contractedSeats: safeContracted,
    softOveragePct: safeSoftPct,
    softLimitSeats,
    overageSeats,
    utilizationPct,
    allowsEmployeeCreation: status !== "hard_limit",
    trueUpRequired: status !== "ok",
  };
}

export interface SubscriptionQuoteInput {
  tier: SaasPlanTier;
  employeesCount: number;
  billingCycle: BillingCycle;
  isPilotPromo?: boolean;
  /** True for Saudi domestic customers (15% ZATCA VAT); false for zero-rated GCC/export services (0% VATEX-SA-32). */
  isKsaCustomer?: boolean;
}

export interface SubscriptionQuoteResult {
  tier: SaasPlanTier;
  billingCycle: BillingCycle;
  employeesCount: number;
  billedSeats: number;
  monthsInCycle: 1 | 12;
  baseMonthlyUnitSar: number;
  effectiveMonthlyUnitSar: number;
  grossCycleSubtotalSar: number;
  annualDiscountSar: number;
  pilotPromoDiscountSar: number;
  netMonthlySar: number;
  netCycleSubtotalSar: number;
  vatRate: number;
  vatExemptionCode: string | null;
  vatAmountSar: number;
  grandTotalSar: number;
  currency: "SAR";
}

/**
 * Calculates a deterministic SaaS subscription quote in SAR:
 * - Applies 20% annual billing discount when billingCycle === "annual"
 * - Applies 35% Founding Partner Pilot Year-1 promo when isPilotPromo === true
 * - Applies 15% ZATCA VAT for KSA domestic entities vs 0% Zero-Rated Export (VATEX-SA-32)
 */
export function calculateSubscriptionQuote(
  input: SubscriptionQuoteInput,
): SubscriptionQuoteResult {
  const plan = SAAS_PLAN_CATALOG[input.tier] ?? SAAS_PLAN_CATALOG[DEFAULT_ACTIVE_PLAN_TIER];
  const safeEmployees =
    Number.isFinite(input.employeesCount) && input.employeesCount > 0
      ? Math.floor(input.employeesCount)
      : 0;
  const billedSeats = safeEmployees > 0 ? Math.max(safeEmployees, plan.minContractedSeats) : 0;
  const monthsInCycle: 1 | 12 = input.billingCycle === "annual" ? 12 : 1;
  const baseMonthlyUnitSar = plan.monthlyPepmSar;
  const postAnnualUnitSar =
    input.billingCycle === "annual" ? plan.annualPepmSar : plan.monthlyPepmSar;

  const grossCycleSubtotalSar = roundSar(billedSeats * baseMonthlyUnitSar * monthsInCycle);
  const subtotalAfterAnnualSar = roundSar(billedSeats * postAnnualUnitSar * monthsInCycle);
  const annualDiscountSar = roundSar(Math.max(0, grossCycleSubtotalSar - subtotalAfterAnnualSar));

  const pilotPromoDiscountSar = input.isPilotPromo
    ? roundSar(subtotalAfterAnnualSar * SAAS_PRICING_CONSTANTS.PILOT_YEAR1_PROMO_RATE)
    : 0;
  const netCycleSubtotalSar = roundSar(Math.max(0, subtotalAfterAnnualSar - pilotPromoDiscountSar));
  const netMonthlySar = roundSar(netCycleSubtotalSar / monthsInCycle);
  const effectiveMonthlyUnitSar = billedSeats > 0 ? roundSar(netMonthlySar / billedSeats) : 0;

  const isKsa = input.isKsaCustomer !== false;
  const vatRate = isKsa
    ? SAAS_PRICING_CONSTANTS.KSA_VAT_RATE
    : SAAS_PRICING_CONSTANTS.EXPORT_VAT_RATE;
  const vatAmountSar = roundSar(netCycleSubtotalSar * vatRate);
  const grandTotalSar = roundSar(netCycleSubtotalSar + vatAmountSar);

  return {
    tier: plan.tier,
    billingCycle: input.billingCycle,
    employeesCount: safeEmployees,
    billedSeats,
    monthsInCycle,
    baseMonthlyUnitSar,
    effectiveMonthlyUnitSar,
    grossCycleSubtotalSar,
    annualDiscountSar,
    pilotPromoDiscountSar,
    netMonthlySar,
    netCycleSubtotalSar,
    vatRate,
    vatExemptionCode: isKsa ? null : SAAS_PRICING_CONSTANTS.EXPORT_VAT_EXEMPTION_CODE,
    vatAmountSar,
    grandTotalSar,
    currency: "SAR",
  };
}
