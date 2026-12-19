import {
  getHubForTab,
  getSettingsSection,
  isValidSetupTab,
  type SetupTabId,
} from "../domains/setup/settings-catalog";

// ============================================================================
// Focus HRMS — Centralized Setup & Configuration Unification Registry
// Single source of truth mapping every operational module to its authoritative
// configuration section inside the unified System Setup Center (/setup).
// ============================================================================

export interface OperationalModuleSetupLink {
  moduleId: string;
  moduleNameAr: string;
  setupTab: string;
  setupHubLabelAr: string;
  setupTitleAr: string;
  descriptionAr: string;
}

function buildModuleSetupLink(
  moduleId: string,
  moduleNameAr: string,
  setupTab: SetupTabId,
  descriptionOverrideAr?: string,
): OperationalModuleSetupLink {
  const section = getSettingsSection(setupTab);
  const hub = getHubForTab(setupTab);

  return {
    moduleId,
    moduleNameAr,
    setupTab,
    setupHubLabelAr: hub.titleAr,
    setupTitleAr: section.titleAr,
    descriptionAr: descriptionOverrideAr ?? section.descriptionAr,
  };
}

export const CENTRALIZED_SETUP_LINKS: Record<string, OperationalModuleSetupLink> = {
  // Core Workforce & Organization
  employees: buildModuleSetupLink(
    "employees",
    "ملفات الموظفين",
    "org",
    "تهيئة الإدارات والأقسام والفروع والمسميات الوظيفية ومقار العمل المرتبطة بملفات الموظفين.",
  ),
  organization: buildModuleSetupLink(
    "organization",
    "الهيكل التنظيمي",
    "org",
    "إدارة الإدارات والأقسام والفروع ومقار العمل الجغرافية (GPS) ومراكز التكلفة.",
  ),
  company: buildModuleSetupLink(
    "company",
    "ملف المنشأة",
    "company",
    "ضبط الاسم القانوني والسجل التجاري والرقم الضريبي والحسابات البنكية لملفات WPS.",
  ),
  workforce: buildModuleSetupLink(
    "workforce",
    "تخطيط القوى العاملة",
    "org",
    "تهيئة الهيكل التنظيمي ومراكز التكلفة والوظائف المعتمدة لتخطيط القوى العاملة.",
  ),

  // Time, Attendance & Leaves
  shifts: buildModuleSetupLink(
    "shifts",
    "الورديات وجداول الدوام",
    "shifts",
    "تعريف الورديات الثابتة والمرنة والمجزأة وساعات الدوام الرسمية وفترات الراحة اليومية.",
  ),
  attendance: buildModuleSetupLink(
    "attendance",
    "الحضور والانصراف",
    "attendance_policy",
    "ضبط فترات السماح ومعاملات العمل الإضافي وقواعد البصمة والنطاق الجغرافي (GPS).",
  ),
  leaves: buildModuleSetupLink(
    "leaves",
    "الإجازات والأرصدة",
    "leaves",
    "تحديد أنواع الإجازات السنوية والمرضية والخاصة وقواعد الاستحقاق والترحيل وسقوف الأرصدة.",
  ),

  // Payroll, Compensation & Expenses
  payroll: buildModuleSetupLink(
    "payroll",
    "الرواتب والمسيرات",
    "payroll_statutory",
    "تهيئة محرك الرواتب والتأمينات الاجتماعية (GOSI) وحماية الأجور (WPS) وحزم العمل النظامية.",
  ),
  compensation: buildModuleSetupLink(
    "compensation",
    "التعويضات والمزايا",
    "compensation_setup",
    "بناء سلالم الدرجات الوظيفية ونطاقات الرواتب وهياكل البدلات وخطط التأمين الطبي والمزايا.",
  ),
  loans: buildModuleSetupLink(
    "loans",
    "السلف والقروض",
    "payroll_statutory",
    "ضبط قواعد الاستقطاع الشهري وحدود السلف المرتبطة بمحرك الرواتب والحزم النظامية.",
  ),
  country_packs: buildModuleSetupLink(
    "country_packs",
    "حزم العمل النظامية للدول",
    "payroll_statutory",
    "تهيئة حزم الأنظمة العمالية الخليجية والعربية ونسب التأمينات ومكافأة نهاية الخدمة.",
  ),
  expenses: buildModuleSetupLink(
    "expenses",
    "المصروفات والانتدابات",
    "expenses_setup",
    "تعريف فئات النفقات والانتدابات والسقوف المالية ومتطلبات الفواتير والإيصالات المعتمدة.",
  ),

  // Employee Lifecycle, Talent & Learning
  recruitment: buildModuleSetupLink(
    "recruitment",
    "التوظيف واستقطاب المواهب",
    "recruitment_setup",
    "ضبط مراحل قمع التوظيف (ATS) وقوالب المقابلات والتقييم وقواعد تحويل المرشحين لموظفين.",
  ),
  ats: buildModuleSetupLink(
    "ats",
    "التوظيف (ATS)",
    "recruitment_setup",
    "إدارة مراحل الترشح والمقابلات وعروض العمل وقوالب تقييم المرشحين.",
  ),
  onboarding: buildModuleSetupLink(
    "onboarding",
    "المباشرة والتهيئة",
    "onboarding_setup",
    "تخصيص قوائم مهام التهيئة للموظفين الجدد ومسارات متابعة فترة التجربة.",
  ),
  probation: buildModuleSetupLink(
    "probation",
    "فترة التجربة والتثبيت",
    "onboarding_setup",
    "ضبط نماذج ومعايير تقييم وتثبيت الموظفين خلال فترة التجربة (90 / 180 يوماً).",
  ),
  assets: buildModuleSetupLink(
    "assets",
    "العهد والأصول",
    "assets_docs_setup",
    "إدارة تصنيفات العهد والأصول المؤسسية وقواعد التسليم وإخلاء الطرف عند انتهاء الخدمة.",
  ),
  documents: buildModuleSetupLink(
    "documents",
    "الوثائق والخزينة الرقمية",
    "assets_docs_setup",
    "ضبط تصنيفات الوثائق الرسمية وتنبيهات انتهاء الصلاحية ولوائح الخزينة الرقمية.",
  ),
  performance: buildModuleSetupLink(
    "performance",
    "إدارة الأداء والأهداف",
    "performance_talent_setup",
    "إعداد دورات تقييم الأداء 360° ومقاييس التقييم وأهداف OKRs ومسارات المواهب.",
  ),
  talent: buildModuleSetupLink(
    "talent",
    "المواهب والتعاقب الوظيفي",
    "performance_talent_setup",
    "ضبط مصفوفة المواهب (9-Box) ومعايير خطط التعاقب الوظيفي وتطوير القيادات.",
  ),
  learning: buildModuleSetupLink(
    "learning",
    "التدريب والتطوير (LMS)",
    "learning_er_setup",
    "تحديد الدورات الإلزامية ومواعيد تجديد الشهادات وسياسات التدريب والتطوير.",
  ),
  employee_relations: buildModuleSetupLink(
    "employee_relations",
    "علاقات الموظفين والتحقيقات",
    "learning_er_setup",
    "تهيئة لائحة المخالفات والجزاءات وإجراءات التحقيقات العمالية المعتمدة.",
  ),
  engagement: buildModuleSetupLink(
    "engagement",
    "الارتباط المؤسسي والاستبيانات",
    "engagement_setup",
    "ضبط حد السرية الأدنى لاستبيانات النبض وفئات التقدير والمكافآت الفورية.",
  ),

  // Governance, Workflows, Integrations & Access Control
  workflow: buildModuleSetupLink(
    "workflow",
    "مسارات الموافقات وسير العمل",
    "workflows",
    "تصميم سلاسل الاعتماد للإجازات والسلف والنفقات والرواتب وقواعد التفويض والتصعيد التلقائي.",
  ),
  movements: buildModuleSetupLink(
    "movements",
    "التنقلات والترقيات الوظيفية",
    "workflows",
    "ضبط مسارات الاعتماد والتفويض المرتبطة بقرارات النقل والترقية وتعديل العقود.",
  ),
  rbac: buildModuleSetupLink(
    "rbac",
    "الأدوار والصلاحيات (RBAC)",
    "users",
    "ربط مستخدمي النظام بالموظفين وتوزيع الأدوار ونطاقات الوصول وعزل بيانات المنشآت.",
  ),
  integrations: buildModuleSetupLink(
    "integrations",
    "التكامل والربط المؤسسي",
    "company",
    "تهيئة بيانات المنشأة المرجعية والسجل التجاري والرقم الضريبي والحسابات البنكية اللازمة للربط والتكامل.",
  ),
  ai_copilot: buildModuleSetupLink(
    "ai_copilot",
    "المساعد الذكي Focus AI",
    "ai_governance",
    "إدارة مزودي الذكاء الاصطناعي وسياسات حجب البيانات الشخصية (Zero-PII / PDPL) والمراجعة البشرية.",
  ),
  subscription: buildModuleSetupLink(
    "subscription",
    "الباقة والاشتراك",
    "subscription_plan",
    "متابعة الباقة الفعّالة وحدود المقاعد النشطة وفوترة ZATCA Phase 2.",
  ),
};

/**
 * Returns the authoritative setup mapping entry for an operational module, if registered.
 */
export function getCentralizedSetupLink(moduleId: string): OperationalModuleSetupLink | null {
  const normalized = moduleId.trim();
  if (!normalized) return null;
  return CENTRALIZED_SETUP_LINKS[normalized] ?? null;
}

/**
 * Returns the canonical unified setup route (`/setup?tab=...`) for an operational module,
 * defaulting to `/setup` when the module is unregistered or its tab is unrecognized.
 */
export function getCentralizedSetupPath(moduleId: string): string {
  const entry = getCentralizedSetupLink(moduleId);
  if (!entry || !isValidSetupTab(entry.setupTab)) {
    return "/setup";
  }
  return `/setup?tab=${entry.setupTab}`;
}
