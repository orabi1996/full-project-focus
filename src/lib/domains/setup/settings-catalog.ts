import type {
  CompanyProfile,
  CostCenter,
  JobPosition,
  LeaveTypePolicy,
  OrgUnit,
  ShiftDefinition,
  WorkLocation,
} from "../../../types";

// ============================================================================
// Focus HRMS — Enterprise System Settings Catalog & Categorization Engine
// Organizes all 19 setup/settings modules into 5 clear functional categories
// with live search, keyword matching, step-by-step navigation, and readiness.
// ============================================================================

export type SettingsCategoryId =
  | "foundation"
  | "time_attendance"
  | "payroll_finance"
  | "lifecycle_talent"
  | "governance_saas";

export type SetupTabId =
  | "overview"
  | "company"
  | "org"
  | "shifts"
  | "attendance_policy"
  | "leaves"
  | "payroll_statutory"
  | "compensation_setup"
  | "expenses_setup"
  | "recruitment_setup"
  | "onboarding_setup"
  | "assets_docs_setup"
  | "performance_talent_setup"
  | "learning_er_setup"
  | "engagement_setup"
  | "users"
  | "workflows"
  | "ai_governance"
  | "subscription_plan";

export interface SettingsCategoryMeta {
  id: SettingsCategoryId;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  accentClass: string;
}

export interface SettingsSectionMeta {
  id: SetupTabId;
  categoryId: SettingsCategoryId;
  titleAr: string;
  shortTitleAr: string;
  subtitleAr: string;
  descriptionAr: string;
  ctaLabelAr: string;
  keywords: string[];
  badgeLabelAr?: string;
}

export const SETTINGS_CATEGORIES: readonly SettingsCategoryMeta[] = [
  {
    id: "foundation",
    titleAr: "التأسيس والمنشأة والهيكلة",
    titleEn: "Foundation & Organization",
    descriptionAr: "لوحة الجاهزية العامة، بيانات المنشأة القانونية، الهيكل التنظيمي، المقار ومراكز التكلفة.",
    accentClass: "text-primary bg-primary/10 border-primary/25",
  },
  {
    id: "time_attendance",
    titleAr: "الدوام والحضور والإجازات",
    titleEn: "Time, Shifts & Leaves",
    descriptionAr: "الورديات وساعات العمل، سياسات الحضور والبصمة الجغرافية، ولوائح الإجازات السنوية والخاصة.",
    accentClass: "text-emerald-700 bg-emerald-500/10 border-emerald-500/25",
  },
  {
    id: "payroll_finance",
    titleAr: "الرواتب والمالية والتعويضات",
    titleEn: "Payroll, Compensation & Expenses",
    descriptionAr: "سياسات الرواتب وحزم الدول والتأمينات، سلالم الأجور والمزايا، وفئات المصروفات.",
    accentClass: "text-blue-700 bg-blue-500/10 border-blue-500/25",
  },
  {
    id: "lifecycle_talent",
    titleAr: "دورة حياة الموظف والمواهب",
    titleEn: "Employee Lifecycle & Talent",
    descriptionAr: "التوظيف، المباشرة والتجربة، العهد والوثائق، الأداء والمواهب، التدريب والارتباط المؤسسي.",
    accentClass: "text-violet-700 bg-violet-500/10 border-violet-500/25",
  },
  {
    id: "governance_saas",
    titleAr: "الحوكمة والأمان والاشتراك",
    titleEn: "Governance, Security & SaaS Plan",
    descriptionAr: "ربط المستخدمين والصلاحيات، مسارات الاعتماد، حوكمة الذكاء الاصطناعي، والباقة وفوترة ZATCA.",
    accentClass: "text-amber-700 bg-amber-500/10 border-amber-500/25",
  },
] as const;

export const SETTINGS_SECTIONS: readonly SettingsSectionMeta[] = [
  // 1. Foundation & Organization
  {
    id: "overview",
    categoryId: "foundation",
    titleAr: "لوحة المتابعة والجاهزية العامة",
    shortTitleAr: "ملخص الإعدادات",
    subtitleAr: "نظرة شاملة على جاهزية النظام",
    descriptionAr: "متابعة نسبة اكتمال تهيئة Focus HRMS والانتقال السريع إلى أي وحدة إعدادات مصنفة.",
    ctaLabelAr: "عرض الملخص",
    keywords: ["ملخص", "نظرة عامة", "جاهزية", "overview", "dashboard", "progress"],
  },
  {
    id: "company",
    categoryId: "foundation",
    titleAr: "بيانات المنشأة والسجل التجاري",
    shortTitleAr: "بيانات المنشأة",
    subtitleAr: "السجل، الضريبة، والحسابات البنكية",
    descriptionAr: "إعداد الاسم القانوني، السجل التجاري، الرقم الضريبي، رقم المنشأة، والحسابات البنكية لملفات WPS.",
    ctaLabelAr: "إدارة بيانات المنشأة",
    keywords: ["منشأة", "شركة", "سجل تجاري", "ضريبي", "بنك", "آيبان", "company", "cr", "vat", "bank"],
  },
  {
    id: "org",
    categoryId: "foundation",
    titleAr: "الهيكل التنظيمي والمقار",
    shortTitleAr: "الهيكل والمقار",
    subtitleAr: "الإدارات، الفروع، ومراكز التكلفة",
    descriptionAr: "بناء الإدارات والأقسام، الفروع، مقار العمل الجغرافية (GPS)، مراكز التكلفة، والوظائف الشاغرة.",
    ctaLabelAr: "إدارة الهيكل والمقار",
    keywords: ["هيكل", "إدارات", "أقسام", "فروع", "مقار", "مواقع", "مراكز تكلفة", "وظائف", "org", "department", "branch", "gps"],
  },

  // 2. Time, Shifts & Leaves
  {
    id: "shifts",
    categoryId: "time_attendance",
    titleAr: "الورديات وساعات العمل",
    shortTitleAr: "الورديات والدوام",
    subtitleAr: "فترات العمل والراحة والدوام المرن",
    descriptionAr: "تعريف الورديات الثابتة والمرنة والمجزأة وساعات الدوام الرسمية وفترات الراحة اليومية.",
    ctaLabelAr: "إعداد الورديات",
    keywords: ["ورديات", "دوام", "ساعات العمل", "مناوبات", "shifts", "schedule", "work hours"],
  },
  {
    id: "attendance_policy",
    categoryId: "time_attendance",
    titleAr: "سياسات الحضور والبصمة",
    shortTitleAr: "سياسات الحضور",
    subtitleAr: "السماح، التأخير، الإضافي، والنطاق الجغرافي",
    descriptionAr: "ضبط فترات السماح، معاملات العمل الإضافي، دقة GPS والنطاق الجغرافي، وقوالب أنظمة العمل.",
    ctaLabelAr: "ضبط سياسات الحضور",
    keywords: ["حضور", "انصراف", "بصمة", "تأخير", "إضافي", "جغرافي", "gps", "attendance", "overtime", "geofence"],
  },
  {
    id: "leaves",
    categoryId: "time_attendance",
    titleAr: "سياسات وأنواع الإجازات",
    shortTitleAr: "سياسات الإجازات",
    subtitleAr: "الاستحقاق، الترحيل، والبدلات",
    descriptionAr: "تحديد أنواع الإجازات السنوية والمرضية والوضع والأمومة والترحيل السنوي وسقوف الرصيد.",
    ctaLabelAr: "ضبط سياسات الإجازات",
    keywords: ["إجازات", "سنوية", "مرضية", "أمومة", "ترحيل", "رصيد", "leaves", "vacation", "accrual"],
  },

  // 3. Payroll, Compensation & Expenses
  {
    id: "payroll_statutory",
    categoryId: "payroll_finance",
    titleAr: "الرواتب والحزم النظامية",
    shortTitleAr: "الرواتب والتأمينات",
    subtitleAr: "GOSI، WPS، نهاية الخدمة، والدول",
    descriptionAr: "تهيئة محرك الرواتب، التأمينات الاجتماعية GOSI، حماية الأجور WPS، وحزم العمل الخليجية والعربية.",
    ctaLabelAr: "إعداد الرواتب والحزم",
    keywords: ["رواتب", "مسيرات", "تأمينات", "حماية الأجور", "نهاية الخدمة", "gosi", "wps", "sif", "mudad", "payroll", "eosb"],
  },
  {
    id: "compensation_setup",
    categoryId: "payroll_finance",
    titleAr: "سلالم الرواتب والمزايا",
    shortTitleAr: "السلالم والمزايا",
    subtitleAr: "الدرجات، النطاقات، والتأمين الطبي",
    descriptionAr: "بناء سلالم الدرجات الوظيفية، نطاقات الرواتب، هياكل البدلات، وخطط المزايا والتأمين الطبي.",
    ctaLabelAr: "إدارة السلالم والمزايا",
    keywords: ["سلالم", "درجات", "مزايا", "بدلات", "تأمين طبي", "تعويضات", "compensation", "grades", "benefits"],
  },
  {
    id: "expenses_setup",
    categoryId: "payroll_finance",
    titleAr: "فئات وسياسات النفقات",
    shortTitleAr: "سياسات النفقات",
    subtitleAr: "سقوف الصرف، الإيصالات، والانتداب",
    descriptionAr: "تعريف فئات المصروفات والانتدابات والسقوف المالية ومتطلبات الفواتير والمرفقات المعتمدة.",
    ctaLabelAr: "ضبط سياسات النفقات",
    keywords: ["نفقات", "مصروفات", "انتداب", "فواتير", "عهدة مالية", "expenses", "claims", "reimbursement"],
  },

  // 4. Employee Lifecycle & Talent
  {
    id: "recruitment_setup",
    categoryId: "lifecycle_talent",
    titleAr: "التوظيف وبنك المواهب (ATS)",
    shortTitleAr: "إعدادات التوظيف",
    subtitleAr: "مراحل الترشح، المقابلات، والعروض",
    descriptionAr: "ضبط مراحل قمع التوظيف، قوالب المقابلات والتقييم، وقواعد تحويل المرشحين إلى موظفين.",
    ctaLabelAr: "إعداد التوظيف ATS",
    keywords: ["توظيف", "مرشحين", "مقابلات", "عروض عمل", "استقطاب", "recruitment", "ats", "hiring"],
  },
  {
    id: "onboarding_setup",
    categoryId: "lifecycle_talent",
    titleAr: "قوالب المباشرة وفترة التجربة",
    shortTitleAr: "المباشرة والتجربة",
    subtitleAr: "قوائم التهيئة وتقييم 90 / 180 يوماً",
    descriptionAr: "تخصيص قوائم مهام التهيئة للموظفين الجدد، ومسارات تقييم وتثبيت فترة التجربة.",
    ctaLabelAr: "إعداد المباشرة والتجربة",
    keywords: ["مباشرة", "تهيئة", "تجربة", "تثبيت", "موظف جديد", "onboarding", "probation"],
  },
  {
    id: "assets_docs_setup",
    categoryId: "lifecycle_talent",
    titleAr: "اللوائح وتصنيفات العهد والوثائق",
    shortTitleAr: "العهد والوثائق",
    subtitleAr: "الأصول، إخلاء الطرف، واللوائح",
    descriptionAr: "إدارة تصنيفات العهد والأصول، متطلبات الخزينة الرقمية، وقواعد إخلاء الطرف عند انتهاء الخدمة.",
    ctaLabelAr: "إدارة العهد والوثائق",
    keywords: ["عهد", "أصول", "وثائق", "خزينة", "لوائح", "إخلاء طرف", "assets", "documents", "clearance"],
  },
  {
    id: "performance_talent_setup",
    categoryId: "lifecycle_talent",
    titleAr: "دورات الأداء ومسارات المواهب",
    shortTitleAr: "الأداء والمواهب",
    subtitleAr: "OKRs، مقاييس التقييم، والتعاقب",
    descriptionAr: "إعداد دورات تقييم الأداء 360°، مقاييس التقييم، شبكات المواهب 9-Box، وخطط التعاقب الوظيفي.",
    ctaLabelAr: "إعداد الأداء والمواهب",
    keywords: ["أداء", "تقييم", "أهداف", "مواهب", "تعاقب", "performance", "okr", "kpi", "talent", "succession"],
  },
  {
    id: "learning_er_setup",
    categoryId: "lifecycle_talent",
    titleAr: "التدريب الإلزامي ولائحة التحقيقات",
    shortTitleAr: "التدريب والعلاقات",
    subtitleAr: "الدورات، الشهادات، والجزاءات",
    descriptionAr: "تحديد الدورات الإلزامية ومواعيد تجديد الشهادات، ولائحة المخالفات والتحقيقات العمالية.",
    ctaLabelAr: "إعداد التدريب والعلاقات",
    keywords: ["تدريب", "دورات", "شهادات", "تحقيقات", "مخالفات", "جزاءات", "learning", "lms", "relations"],
  },
  {
    id: "engagement_setup",
    categoryId: "lifecycle_talent",
    titleAr: "سرية الاستبيانات والتقدير المؤسسي",
    shortTitleAr: "الاستبيانات والتقدير",
    subtitleAr: "حد الأمان للسرية وبرامج التحفيز",
    descriptionAr: "ضبط حد الاستجابات الأدنى لسرية استبيانات النبض، وفئات التقدير والمكافآت الفورية.",
    ctaLabelAr: "إعداد الاستبيانات والتقدير",
    keywords: ["استبيانات", "نبض", "تقدير", "سرية", "ارتباط", "engagement", "surveys", "recognition"],
  },

  // 5. Governance, Security & SaaS Plan
  {
    id: "users",
    categoryId: "governance_saas",
    titleAr: "حوكمة ربط المستخدمين والصلاحيات",
    shortTitleAr: "المستخدمون والصلاحيات",
    subtitleAr: "الحسابات، الأدوار، ونطاقات الوصول",
    descriptionAr: "ربط مستخدمي النظام بالموظفين، توزيع الأدوار (RBAC)، ومراقبة عزل البيانات بين الشركات.",
    ctaLabelAr: "إدارة المستخدمين والربط",
    keywords: ["مستخدمين", "صلاحيات", "أدوار", "حوكمة", "أمان", "rbac", "users", "roles", "access"],
  },
  {
    id: "workflows",
    categoryId: "governance_saas",
    titleAr: "مسارات الاعتماد والتفويض",
    shortTitleAr: "مسارات الاعتماد",
    subtitleAr: "سلاسل الموافقات والتصعيد التلقائي",
    descriptionAr: "تصميم سلاسل الموافقات للإجازات والسلف والنفقات والرواتب وقواعد التفويض عند الغياب.",
    ctaLabelAr: "تصميم مسارات الاعتماد",
    keywords: ["موافقات", "اعتماد", "تفويض", "تصعيد", "سير عمل", "workflows", "approvals", "delegation"],
  },
  {
    id: "ai_governance",
    categoryId: "governance_saas",
    titleAr: "حوكمة وسياسات الذكاء الاصطناعي",
    shortTitleAr: "حوكمة الذكاء الاصطناعي",
    subtitleAr: "سياسات Zero-PII والمراجعة البشرية",
    descriptionAr: "إدارة مزودي المساعد الذكي Focus HRMS AI، حجب البيانات الشخصية (PDPL Art. 29)، والمراجعة البشرية.",
    ctaLabelAr: "إدارة حوكمة AI",
    keywords: ["ذكاء اصطناعي", "مساعد", "خصوصية", "pdpl", "ai", "copilot", "governance", "llm"],
  },
  {
    id: "subscription_plan",
    categoryId: "governance_saas",
    titleAr: "الباقة والاشتراك (SaaS Plan)",
    shortTitleAr: "الباقة والاشتراك",
    subtitleAr: "المقاعد، الميزات، وفوترة ZATCA",
    descriptionAr: "متابعة الباقة الفعّالة ومقياس المقاعد النشطة (+10% تجاوز مرن)، ومقارنة الباقات وحاسبة ZATCA Phase 2.",
    ctaLabelAr: "إدارة الباقة والاشتراك",
    keywords: ["باقة", "اشتراك", "مقاعد", "فوترة", "ضريبة", "zatca", "saas", "plan", "billing", "subscription"],
    badgeLabelAr: "Sovereign AI",
  },
] as const;

export const VALID_SETUP_TABS: readonly SetupTabId[] = SETTINGS_SECTIONS.map((s) => s.id);

export function isValidSetupTab(tab: string | null | undefined): tab is SetupTabId {
  if (!tab) return false;
  return (VALID_SETUP_TABS as readonly string[]).includes(tab);
}

export function getSettingsSection(tabId: SetupTabId): SettingsSectionMeta {
  return SETTINGS_SECTIONS.find((s) => s.id === tabId) ?? SETTINGS_SECTIONS[0];
}

export function getSettingsCategory(categoryId: SettingsCategoryId): SettingsCategoryMeta {
  return SETTINGS_CATEGORIES.find((c) => c.id === categoryId) ?? SETTINGS_CATEGORIES[0];
}

export interface FilteredSettingsGroup {
  category: SettingsCategoryMeta;
  sections: SettingsSectionMeta[];
}

/**
 * Filters settings categories & sections by live search query (Arabic/English)
 * and optional category filter.
 */
export function filterSettingsCatalog(
  query: string,
  categoryFilter: SettingsCategoryId | "all" = "all",
): FilteredSettingsGroup[] {
  const normalized = query.trim().toLowerCase();

  return SETTINGS_CATEGORIES.filter(
    (cat) => categoryFilter === "all" || cat.id === categoryFilter,
  )
    .map((category) => {
      const sections = SETTINGS_SECTIONS.filter((sec) => {
        if (sec.categoryId !== category.id) return false;
        if (!normalized) return true;
        const haystack = [
          sec.titleAr,
          sec.shortTitleAr,
          sec.subtitleAr,
          sec.descriptionAr,
          category.titleAr,
          category.titleEn,
          ...sec.keywords,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(normalized);
      });
      return { category, sections };
    })
    .filter((group) => group.sections.length > 0);
}

/**
 * Returns previous & next navigable settings sections (excluding overview) for smooth stepping.
 */
export function getAdjacentSettingsSection(currentTabId: SetupTabId): {
  current: SettingsSectionMeta;
  category: SettingsCategoryMeta;
  prev: SettingsSectionMeta | null;
  next: SettingsSectionMeta | null;
  stepNumber: number | null;
  totalSteps: number;
} {
  const current = getSettingsSection(currentTabId);
  const category = getSettingsCategory(current.categoryId);
  const configurableSections = SETTINGS_SECTIONS.filter((s) => s.id !== "overview");
  const idx = configurableSections.findIndex((s) => s.id === currentTabId);

  if (idx === -1) {
    return {
      current,
      category,
      prev: null,
      next: configurableSections[0] ?? null,
      stepNumber: null,
      totalSteps: configurableSections.length,
    };
  }

  return {
    current,
    category,
    prev: idx > 0 ? configurableSections[idx - 1] : null,
    next: idx < configurableSections.length - 1 ? configurableSections[idx + 1] : null,
    stepNumber: idx + 1,
    totalSteps: configurableSections.length,
  };
}

export type SetupSectionStatusKind = "configured" | "needs_setup" | "ready";

export interface SetupSectionStatusInfo {
  status: SetupSectionStatusKind;
  badgeText: string;
}

export interface SetupReadinessContext {
  company: CompanyProfile | null | undefined;
  orgUnits: OrgUnit[];
  workLocations: WorkLocation[];
  costCenters: CostCenter[];
  jobPositions: JobPosition[];
  shifts: ShiftDefinition[];
  leaveTypes: LeaveTypePolicy[];
}

/**
 * Computes truthful live status badges for every setup section and returns
 * the highest-priority recommended next section to configure.
 */
export function evaluateSetupSectionStatuses(ctx: SetupReadinessContext): {
  statusMap: Record<SetupTabId, SetupSectionStatusInfo>;
  nextRecommendedTab: SetupTabId | null;
  coreCompletedCount: number;
  coreTotalCount: number;
} {
  const hasCompany = Boolean(ctx.company?.legalNameAr && ctx.company?.crNumber);
  const hasOrg = ctx.orgUnits.length > 0 && ctx.workLocations.length > 0;
  const hasShifts = ctx.shifts.length > 0;
  const hasLeaves = ctx.leaveTypes.length > 0;

  const statusMap: Record<SetupTabId, SetupSectionStatusInfo> = {
    overview: { status: "ready", badgeText: "مركز المتابعة" },
    company: hasCompany
      ? { status: "configured", badgeText: "مكتمل" }
      : { status: "needs_setup", badgeText: "يتطلب استكمال" },
    org: hasOrg
      ? { status: "configured", badgeText: `${ctx.orgUnits.length} إدارة • ${ctx.workLocations.length} مقر` }
      : { status: "needs_setup", badgeText: "يتطلب استكمال" },
    shifts: hasShifts
      ? { status: "configured", badgeText: `${ctx.shifts.length} وردية` }
      : { status: "needs_setup", badgeText: "غير مهيأ" },
    leaves: hasLeaves
      ? { status: "configured", badgeText: `${ctx.leaveTypes.length} نوع إجازة` }
      : { status: "needs_setup", badgeText: "غير مهيأ" },
    attendance_policy: { status: "ready", badgeText: "قواعد التشغيل" },
    payroll_statutory: { status: "ready", badgeText: "حزم الدول" },
    compensation_setup: { status: "ready", badgeText: "السلالم والمزايا" },
    expenses_setup: { status: "ready", badgeText: "سياسات الصرف" },
    recruitment_setup: { status: "ready", badgeText: "ATS" },
    onboarding_setup: { status: "ready", badgeText: "التهيئة" },
    assets_docs_setup: { status: "ready", badgeText: "العهد والوثائق" },
    performance_talent_setup: { status: "ready", badgeText: "360° & 9-Box" },
    learning_er_setup: { status: "ready", badgeText: "التدريب والعلاقات" },
    engagement_setup: { status: "ready", badgeText: "سرية الاستبيانات" },
    users: { status: "ready", badgeText: "RBAC" },
    workflows: { status: "ready", badgeText: "الاعتمادات" },
    ai_governance: { status: "ready", badgeText: "PDPL Zero-PII" },
    subscription_plan: { status: "ready", badgeText: "Sovereign AI" },
  };

  const coreChecks: Array<{ tab: SetupTabId; done: boolean }> = [
    { tab: "company", done: hasCompany },
    { tab: "org", done: hasOrg },
    { tab: "shifts", done: hasShifts },
    { tab: "leaves", done: hasLeaves },
  ];

  const coreCompletedCount = coreChecks.filter((c) => c.done).length;
  const firstIncomplete = coreChecks.find((c) => !c.done);

  return {
    statusMap,
    nextRecommendedTab: firstIncomplete ? firstIncomplete.tab : null,
    coreCompletedCount,
    coreTotalCount: coreChecks.length,
  };
}


// ============================================================================
// Sprint 11: Unified 6-Hub Setup Restructuring Architecture
// Collapses the 19-item flat sidebar into 6 clean, non-scrolling Hubs with
// internal sub-tabs and a dedicated 4-step Mandatory Launch Track.
// ============================================================================

export type SetupHubId =
  | "launch_hub"
  | "org_hub"
  | "time_hub"
  | "finance_hub"
  | "talent_hub"
  | "governance_hub";

export type SetupHubTier = "mandatory" | "operations" | "advanced";

export interface SetupHubMeta {
  id: SetupHubId;
  titleAr: string;
  shortTitleAr: string;
  subtitleAr: string;
  descriptionAr: string;
  tier: SetupHubTier;
  tierLabelAr: string;
  accentClass: string;
  defaultTab: SetupTabId;
  tabs: readonly SetupTabId[];
}

export const MANDATORY_LAUNCH_STEPS: readonly SetupTabId[] = [
  "company",
  "org",
  "shifts",
  "leaves",
] as const;

export const SETUP_HUBS: readonly SetupHubMeta[] = [
  {
    id: "launch_hub",
    titleAr: "مركز التأسيس والانطلاق",
    shortTitleAr: "التأسيس والانطلاق",
    subtitleAr: "4 خطوات إلزامية للبدء",
    descriptionAr: "خارطة التأسيس الإلزامي للانطلاق التشغيلي ونظرة موحدة على مراكز إعدادات Focus HRMS.",
    tier: "mandatory",
    tierLabelAr: "البداية والجاهزية",
    accentClass: "text-primary bg-primary/10 border-primary/25",
    defaultTab: "overview",
    tabs: ["overview"],
  },
  {
    id: "org_hub",
    titleAr: "المنشأة والهيكل التنظيمي",
    shortTitleAr: "المنشأة والهيكل",
    subtitleAr: "السجل، البنك، الإدارات والمقار",
    descriptionAr: "بيانات المنشأة القانونية والحسابات البنكية، الإدارات والأقسام، الفروع، ومقار العمل الجغرافية.",
    tier: "mandatory",
    tierLabelAr: "إلزامي للانطلاق",
    accentClass: "text-primary bg-primary/10 border-primary/25",
    defaultTab: "company",
    tabs: ["company", "org"],
  },
  {
    id: "time_hub",
    titleAr: "الإجازات وجداول الدوام",
    shortTitleAr: "الدوام والإجازات",
    subtitleAr: "سياسات الإجازات (وجداول الدوام في تهيئة اللوائح)",
    descriptionAr: "لائحة الإجازات السنوية والخاصة، مع نقل الورديات وسياسات الحضور ودمجها في «لائحة جداول الدوام» داخل تهيئة اللوائح.",
    tier: "mandatory",
    tierLabelAr: "إلزامي للانطلاق",
    accentClass: "text-emerald-700 bg-emerald-500/10 border-emerald-500/25",
    defaultTab: "leaves",
    tabs: ["shifts", "attendance_policy", "leaves"],
  },
  {
    id: "finance_hub",
    titleAr: "الرواتب والتعويضات والنفقات",
    shortTitleAr: "الرواتب والمالية",
    subtitleAr: "GOSI، WPS، السلالم، النفقات",
    descriptionAr: "إعداد حزم الدول والتأمينات وحماية الأجور، سلالم الرواتب والمزايا، وفئات وسياسات النفقات.",
    tier: "operations",
    tierLabelAr: "التشغيل المالي",
    accentClass: "text-blue-700 bg-blue-500/10 border-blue-500/25",
    defaultTab: "payroll_statutory",
    tabs: ["payroll_statutory", "compensation_setup", "expenses_setup"],
  },
  {
    id: "talent_hub",
    titleAr: "دورة الموظف والمواهب",
    shortTitleAr: "الموظف والمواهب",
    subtitleAr: "التوظيف، التجربة، الأداء، التدريب",
    descriptionAr: "سياسات التوظيف ATS، المباشرة والتجربة، العهد والوثائق، الأداء والمواهب، التدريب والاستبيانات.",
    tier: "advanced",
    tierLabelAr: "إعدادات متقدمة",
    accentClass: "text-violet-700 bg-violet-500/10 border-violet-500/25",
    defaultTab: "recruitment_setup",
    tabs: [
      "recruitment_setup",
      "onboarding_setup",
      "assets_docs_setup",
      "performance_talent_setup",
      "learning_er_setup",
      "engagement_setup",
    ],
  },
  {
    id: "governance_hub",
    titleAr: "الحوكمة والأمان والباقة",
    shortTitleAr: "الحوكمة والباقة",
    subtitleAr: "المستخدمون، الموافقات، AI، ZATCA",
    descriptionAr: "ربط المستخدمين والصلاحيات، مسارات الاعتماد والتفويض، حوكمة الذكاء الاصطناعي، والباقة والاشتراك.",
    tier: "operations",
    tierLabelAr: "الحوكمة والاشتراك",
    accentClass: "text-amber-700 bg-amber-500/10 border-amber-500/25",
    defaultTab: "users",
    tabs: ["users", "workflows", "ai_governance", "subscription_plan"],
  },
] as const;

export function getSetupHub(hubId: SetupHubId): SetupHubMeta {
  return SETUP_HUBS.find((h) => h.id === hubId) ?? SETUP_HUBS[0];
}

export function getHubForTab(tabId: SetupTabId): SetupHubMeta {
  return SETUP_HUBS.find((h) => h.tabs.includes(tabId)) ?? SETUP_HUBS[0];
}

export function getAdjacentSetupHub(currentHubId: SetupHubId): {
  current: SetupHubMeta;
  prev: SetupHubMeta | null;
  next: SetupHubMeta | null;
  hubIndex: number;
  totalHubs: number;
} {
  const idx = SETUP_HUBS.findIndex((h) => h.id === currentHubId);
  const safeIdx = idx === -1 ? 0 : idx;
  return {
    current: SETUP_HUBS[safeIdx],
    prev: safeIdx > 0 ? SETUP_HUBS[safeIdx - 1] : null,
    next: safeIdx < SETUP_HUBS.length - 1 ? SETUP_HUBS[safeIdx + 1] : null,
    hubIndex: safeIdx + 1,
    totalHubs: SETUP_HUBS.length,
  };
}

export function getHubStatusSummary(
  hubId: SetupHubId,
  statusMap: Record<SetupTabId, SetupSectionStatusInfo>,
): {
  needsSetupCount: number;
  configuredCount: number;
  totalTabs: number;
} {
  const hub = getSetupHub(hubId);
  let needsSetupCount = 0;
  let configuredCount = 0;
  for (const tab of hub.tabs) {
    const info = statusMap[tab];
    if (info?.status === "needs_setup") needsSetupCount += 1;
    if (info?.status === "configured") configuredCount += 1;
  }
  return {
    needsSetupCount,
    configuredCount,
    totalTabs: hub.tabs.length,
  };
}
