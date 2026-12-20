import type { OperationalTask } from "../data/tasks-repository";

// ============================================================================
// 1. NORMALIZATION HELPER
// ============================================================================

/**
 * Normalizes Arabic and English performance labels (cycle names, competency
 * titles, KPI titles) for deterministic duplicate detection and comparison.
 *
 * - Trims leading/trailing whitespace and collapses internal runs to a single space
 * - Removes Arabic diacritics (tashkeel) and tatweel
 * - Normalizes Arabic hamza variants (أ/إ/آ/ٱ -> ا), ta-marbuta (ة -> ه),
 *   and alef-maqsura (ى -> ي)
 * - Lowercases Latin characters
 */
export function normalizePerformanceLabel(name: string): string {
  return String(name ?? "")
    .trim()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

// ============================================================================
// 2. ARABIC LABEL DICTIONARIES & SAFE RESOLVERS
// ============================================================================

export type CycleStatusKey =
  | "draft"
  | "planned"
  | "open"
  | "review_in_progress"
  | "calibration"
  | "finalized"
  | "archived";

export const CYCLE_STATUS_LABELS_AR: Record<CycleStatusKey, string> = {
  draft: "مسودة",
  planned: "مخططة",
  open: "مفتوحة",
  review_in_progress: "قيد التقييم",
  calibration: "قيد المعايرة",
  finalized: "معتمدة ومقفلة",
  archived: "مؤرشفة",
};

export function getCycleStatusLabelAr(status: string | null | undefined): string {
  const key = String(status ?? "").trim().toLowerCase() as CycleStatusKey;
  return CYCLE_STATUS_LABELS_AR[key] ?? (status ? String(status) : "غير محدد");
}

export type ParticipantStatusKey =
  | "not_started"
  | "self_in_progress"
  | "self_submitted"
  | "manager_in_progress"
  | "manager_submitted"
  | "calibrated"
  | "finalized";

export const PARTICIPANT_STATUS_LABELS_AR: Record<ParticipantStatusKey, string> = {
  not_started: "لم يبدأ",
  self_in_progress: "التقييم الذاتي قيد الإعداد",
  self_submitted: "تم تسليم التقييم الذاتي",
  manager_in_progress: "تقييم المدير قيد الإعداد",
  manager_submitted: "تم تسليم تقييم المدير",
  calibrated: "تمت المعايرة",
  finalized: "معتمد نهائياً",
};

const PARTICIPANT_STATUS_FALLBACKS_AR: Record<string, string> = {
  eligible: "مؤهل للدورة",
  in_progress: "قيد التقييم",
  completed: "مكتمل",
  exempted: "معفى من التقييم",
};

export function getParticipantStatusLabelAr(status: string | null | undefined): string {
  const key = String(status ?? "").trim().toLowerCase();
  if (key in PARTICIPANT_STATUS_LABELS_AR) {
    return PARTICIPANT_STATUS_LABELS_AR[key as ParticipantStatusKey];
  }
  if (key in PARTICIPANT_STATUS_FALLBACKS_AR) {
    return PARTICIPANT_STATUS_FALLBACKS_AR[key];
  }
  return status ? String(status) : "غير محدد";
}

export type ReviewStatusKey =
  | "draft"
  | "in_progress"
  | "submitted"
  | "acknowledged"
  | "calibrated"
  | "finalized";

export const REVIEW_STATUS_LABELS_AR: Record<ReviewStatusKey, string> = {
  draft: "مسودة",
  in_progress: "قيد التقييم",
  submitted: "مُسلَّم",
  acknowledged: "تم الإقرار",
  calibrated: "تمت المعايرة",
  finalized: "معتمد نهائياً",
};

const REVIEW_STATUS_FALLBACKS_AR: Record<string, string> = {
  assigned: "مُسنَد",
  not_started: "لم يبدأ",
  pending: "قيد الانتظار",
  returned: "مُعاد للمراجعة",
  locked: "مقفل",
};

export function getReviewStatusLabelAr(status: string | null | undefined): string {
  const key = String(status ?? "").trim().toLowerCase();
  if (key in REVIEW_STATUS_LABELS_AR) {
    return REVIEW_STATUS_LABELS_AR[key as ReviewStatusKey];
  }
  if (key in REVIEW_STATUS_FALLBACKS_AR) {
    return REVIEW_STATUS_FALLBACKS_AR[key];
  }
  return status ? String(status) : "غير محدد";
}

export type GoalStatusKey =
  | "draft"
  | "pending_approval"
  | "active"
  | "completed"
  | "cancelled";

export const GOAL_STATUS_LABELS_AR: Record<GoalStatusKey, string> = {
  draft: "مسودة",
  pending_approval: "بانتظار الاعتماد",
  active: "نشط",
  completed: "مكتمل",
  cancelled: "ملغى",
};

const GOAL_STATUS_FALLBACKS_AR: Record<string, string> = {
  submitted_for_approval: "بانتظار الاعتماد",
  approved: "معتمد",
  in_progress: "قيد التنفيذ",
};

export function getGoalStatusLabelAr(status: string | null | undefined): string {
  const key = String(status ?? "").trim().toLowerCase();
  if (key in GOAL_STATUS_LABELS_AR) {
    return GOAL_STATUS_LABELS_AR[key as GoalStatusKey];
  }
  if (key in GOAL_STATUS_FALLBACKS_AR) {
    return GOAL_STATUS_FALLBACKS_AR[key];
  }
  return status ? String(status) : "غير محدد";
}

export type DevelopmentStatusKey =
  | "draft"
  | "active"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "on_hold";

export const DEVELOPMENT_STATUS_LABELS_AR: Record<DevelopmentStatusKey, string> = {
  draft: "مسودة",
  active: "نشطة",
  in_progress: "قيد التنفيذ",
  completed: "مكتملة",
  cancelled: "ملغاة",
  on_hold: "معلقة مؤقتاً",
};

const DEVELOPMENT_STATUS_FALLBACKS_AR: Record<string, string> = {
  planned: "مخططة",
  delayed: "متأخرة",
  archived: "مؤرشفة",
};

export function getDevelopmentStatusLabelAr(status: string | null | undefined): string {
  const key = String(status ?? "").trim().toLowerCase();
  if (key in DEVELOPMENT_STATUS_LABELS_AR) {
    return DEVELOPMENT_STATUS_LABELS_AR[key as DevelopmentStatusKey];
  }
  if (key in DEVELOPMENT_STATUS_FALLBACKS_AR) {
    return DEVELOPMENT_STATUS_FALLBACKS_AR[key];
  }
  return status ? String(status) : "غير محدد";
}

export type PipStatusKey =
  | "draft"
  | "active"
  | "in_progress"
  | "extended"
  | "completed_success"
  | "completed_failed"
  | "closed"
  | "cancelled";

export const PIP_STATUS_LABELS_AR: Record<PipStatusKey, string> = {
  draft: "مسودة",
  active: "نشطة",
  in_progress: "قيد المتابعة",
  extended: "ممددة",
  completed_success: "مكتملة بنجاح",
  completed_failed: "لم تتحقق الأهداف",
  closed: "مغلقة",
  cancelled: "ملغاة",
};

const PIP_STATUS_FALLBACKS_AR: Record<string, string> = {
  successful: "مكتملة بنجاح",
  unsuccessful: "لم تتحقق الأهداف",
};

export function getPipStatusLabelAr(status: string | null | undefined): string {
  const key = String(status ?? "").trim().toLowerCase();
  if (key in PIP_STATUS_LABELS_AR) {
    return PIP_STATUS_LABELS_AR[key as PipStatusKey];
  }
  if (key in PIP_STATUS_FALLBACKS_AR) {
    return PIP_STATUS_FALLBACKS_AR[key];
  }
  return status ? String(status) : "غير محدد";
}

export type CompetencyCategoryKey =
  | "core"
  | "leadership"
  | "technical"
  | "functional"
  | "behavioral";

export const COMPETENCY_CATEGORY_LABELS_AR: Record<CompetencyCategoryKey, string> = {
  core: "جدارة أساسية",
  leadership: "جدارة قيادية",
  technical: "جدارة تقنية",
  functional: "جدارة وظيفية",
  behavioral: "جدارة سلوكية",
};

export function getCompetencyCategoryLabelAr(category: string | null | undefined): string {
  const key = String(category ?? "").trim().toLowerCase() as CompetencyCategoryKey;
  return COMPETENCY_CATEGORY_LABELS_AR[key] ?? (category ? String(category) : "غير محدد");
}

export const PERIOD_TYPE_LABELS_AR: Record<string, string> = {
  annual: "سنوية",
  semi_annual: "نصف سنوية",
  quarterly: "ربع سنوية",
  probation: "فترة تجربة",
  project: "مرتبطة بمشروع",
};

export function getPeriodTypeLabelAr(periodType: string | null | undefined): string {
  const key = String(periodType ?? "").trim().toLowerCase();
  return PERIOD_TYPE_LABELS_AR[key] ?? (periodType ? String(periodType) : "غير محدد");
}

export const GOAL_CATEGORY_LABELS_AR: Record<string, string> = {
  individual: "فردي",
  departmental: "إداري / قسمي",
  department: "إداري / قسمي",
  strategic: "استراتيجي",
  operational: "تشغيلي",
  financial: "مالي",
  customer: "تجربة العملاء",
  internal_process: "العمليات الداخلية",
  learning_growth: "التعلم والنمو",
  company: "على مستوى المنشأة",
  technical: "تقني",
  behavioral: "سلوكي",
};

export function getGoalCategoryLabelAr(category: string | null | undefined): string {
  const key = String(category ?? "").trim().toLowerCase();
  return GOAL_CATEGORY_LABELS_AR[key] ?? (category ? String(category) : "غير محدد");
}

export const NINE_BOX_CELL_LABELS_AR: Record<string, string> = {
  "1A": "قادة المستقبل",
  "1B": "نجوم الأداء العالي",
  "1C": "خبراء التخصص",
  "2A": "كفاءات واعدة",
  "2B": "العمود الفقري الأساسي",
  "2C": "أداء مستقر وفعال",
  "3A": "مواهب تحتاج توجيهاً",
  "3B": "يحتاج تدريباً وتطويراً",
  "3C": "خطة تصحيح الأداء",
};

export function getNineBoxCellLabelAr(cellCode: string | null | undefined): string {
  const key = String(cellCode ?? "").trim().toUpperCase();
  return NINE_BOX_CELL_LABELS_AR[key] ?? (cellCode ? String(cellCode) : "غير مصنف");
}

export const NINE_BOX_LEVEL_LABELS_AR: Record<string, string> = {
  high: "مرتفع",
  medium: "متوسط",
  low: "منخفض",
};

export function getNineBoxLevelLabelAr(level: string | null | undefined): string {
  const key = String(level ?? "").trim().toLowerCase();
  return NINE_BOX_LEVEL_LABELS_AR[key] ?? (level ? String(level) : "غير محدد");
}

export function getPerformanceRatingLabelAr(
  ratingLabel?: string | null,
  numericScore?: number | null,
): string {
  const normalized = String(ratingLabel ?? "").trim().toLowerCase();
  if (normalized) {
    if (normalized.includes("outstanding") || normalized.includes("exceptional")) {
      return "استثنائي";
    }
    if (normalized.includes("exceeds")) {
      return "يفوق التوقعات";
    }
    if (normalized.includes("meets") || normalized.includes("solid")) {
      return "يلبي التوقعات";
    }
    if (normalized.includes("developing") || normalized.includes("partial") || normalized.includes("needs")) {
      return "يحتاج إلى تطوير";
    }
    if (normalized.includes("unsatisfactory") || normalized.includes("below")) {
      return "دون التوقعات";
    }
    return String(ratingLabel).trim();
  }

  if (typeof numericScore === "number" && Number.isFinite(numericScore)) {
    if (numericScore >= 4.5) return "استثنائي";
    if (numericScore >= 3.8) return "يفوق التوقعات";
    if (numericScore >= 3.0) return "يلبي التوقعات";
    if (numericScore >= 2.0) return "يحتاج إلى تطوير";
    return "دون التوقعات";
  }

  return "قيد التقييم";
}

// ============================================================================
// 3. DEPARTMENT COMPETENCY & KPI PRESET LIBRARY (5 DEPARTMENTS)
// ============================================================================

export type PerformanceDepartmentKey =
  | "sales"
  | "engineering"
  | "hr"
  | "finance"
  | "leadership";

export interface PerformancePresetDepartmentMeta {
  key: PerformanceDepartmentKey;
  nameAr: string;
  nameEn: string;
}

export const PERFORMANCE_PRESET_DEPARTMENTS: readonly PerformancePresetDepartmentMeta[] = [
  { key: "sales", nameAr: "المبيعات وتطوير الأعمال", nameEn: "Sales & Business Development" },
  { key: "engineering", nameAr: "الهندسة والتقنية", nameEn: "Engineering & Technology" },
  { key: "hr", nameAr: "الموارد البشرية", nameEn: "Human Resources" },
  { key: "finance", nameAr: "المالية والمحاسبة", nameEn: "Finance & Accounting" },
  { key: "leadership", nameAr: "القيادة التنفيذية", nameEn: "Executive Leadership" },
] as const;

export interface PerformancePresetItem {
  key: string;
  departmentKey: PerformanceDepartmentKey;
  departmentNameAr: string;
  code: string;
  nameAr: string;
  nameEn: string;
  category: CompetencyCategoryKey;
  descriptionAr: string;
  targetMetricAr: string;
  defaultWeight: number;
}

export const PERFORMANCE_COMPETENCY_PRESETS: readonly PerformancePresetItem[] = [
  // ---- Sales ----
  {
    key: "comp-sales-negotiation",
    departmentKey: "sales",
    departmentNameAr: "المبيعات وتطوير الأعمال",
    code: "COMP-SLS-01",
    nameAr: "التفاوض الاستشاري وإغلاق الصفقات",
    nameEn: "Consultative Negotiation & Closing",
    category: "functional",
    descriptionAr: "القدرة على اكتشاف احتياجات العملاء وبناء عروض قيمة مقنعة وإغلاق العقود بهوامش ربح مستهدفة.",
    targetMetricAr: "تحقيق نسبة إغلاق ≥ 28% للفرص المؤهلة دون خصومات غير معتمدة",
    defaultWeight: 30,
  },
  {
    key: "comp-sales-account-retention",
    departmentKey: "sales",
    departmentNameAr: "المبيعات وتطوير الأعمال",
    code: "COMP-SLS-02",
    nameAr: "إدارة الحسابات الاستراتيجية والاحتفاظ بالعملاء",
    nameEn: "Key Account Management & Retention",
    category: "behavioral",
    descriptionAr: "بناء علاقات طويلة الأمد مع كبار العملاء وتطوير فرص التوسع والبيع العابر.",
    targetMetricAr: "معدل احتفاظ سنوي بالعملاء ≥ 90% ورضا عملاء CSAT ≥ 4.5/5",
    defaultWeight: 25,
  },
  {
    key: "comp-sales-pipeline-discipline",
    departmentKey: "sales",
    departmentNameAr: "المبيعات وتطوير الأعمال",
    code: "COMP-SLS-03",
    nameAr: "انضباط خط المبيعات ودقة التنبؤ بالإيرادات",
    nameEn: "Pipeline Hygiene & Forecast Accuracy",
    category: "core",
    descriptionAr: "تحديث فرص CRM بانتظام وتقديم توقعات مبيعات شهرية وربع سنوية دقيقة.",
    targetMetricAr: "دقة التنبؤ الربع سنوي ضمن هامش ±10% وتحديث CRM بنسبة 100%",
    defaultWeight: 25,
  },
  {
    key: "comp-sales-market-insight",
    departmentKey: "sales",
    departmentNameAr: "المبيعات وتطوير الأعمال",
    code: "COMP-SLS-04",
    nameAr: "فهم السوق والمنافسة والمنتج",
    nameEn: "Market & Competitive Intelligence",
    category: "technical",
    descriptionAr: "إتقان مزايا المنتجات والخدمات ومقارنتها ببدائل السوق لتقديم توصيات دقيقة للعميل.",
    targetMetricAr: "اجتياز تقييم المعرفة بالمنتج بنسبة ≥ 90% وتقارير سوق شهرية",
    defaultWeight: 20,
  },

  // ---- Engineering ----
  {
    key: "comp-eng-architecture",
    departmentKey: "engineering",
    departmentNameAr: "الهندسة والتقنية",
    code: "COMP-ENG-01",
    nameAr: "التصميم المعماري وجودة الشيفرة البرمجية",
    nameEn: "System Architecture & Code Quality",
    category: "technical",
    descriptionAr: "بناء أنظمة قابلة للتوسع والصيانة مع الالتزام بمراجعات الكود والاختبارات الآلية.",
    targetMetricAr: "تغطية اختبارات ≥ 80% وانخفاض العيوب الحرجة في الإنتاج بنسبة ≥ 40%",
    defaultWeight: 30,
  },
  {
    key: "comp-eng-reliability",
    departmentKey: "engineering",
    departmentNameAr: "الهندسة والتقنية",
    code: "COMP-ENG-02",
    nameAr: "الاعتمادية وأمن المعلومات والأداء",
    nameEn: "Reliability, Security & Performance",
    category: "technical",
    descriptionAr: "حماية بيانات المنشأة وضمان جاهزية الخدمات وسرعة الاستجابة ومعالجة الثغرات مبكراً.",
    targetMetricAr: "جاهزية أنظمة ≥ 99.9% وصفر ثغرات أمنية حرجة غير معالجة",
    defaultWeight: 25,
  },
  {
    key: "comp-eng-delivery",
    departmentKey: "engineering",
    departmentNameAr: "الهندسة والتقنية",
    code: "COMP-ENG-03",
    nameAr: "التنفيذ المرن والالتزام بمواعيد الإطلاق",
    nameEn: "Agile Delivery & Execution Ownership",
    category: "functional",
    descriptionAr: "تقدير المهام بدقة وتسليم المخرجات التقنية في الوقت المحدد بالتنسيق مع فرق المنتج.",
    targetMetricAr: "نسبة إنجاز التزامات السبرنت ≥ 85% ضمن معايير القبول",
    defaultWeight: 25,
  },
  {
    key: "comp-eng-collaboration",
    departmentKey: "engineering",
    departmentNameAr: "الهندسة والتقنية",
    code: "COMP-ENG-04",
    nameAr: "التوثيق التقني ونقل المعرفة والتعاون",
    nameEn: "Technical Documentation & Mentoring",
    category: "behavioral",
    descriptionAr: "توثيق القرارات المعمارية ومشاركة الخبرات ودعم الزملاء عبر مراجعات بناءة.",
    targetMetricAr: "تحديث الوثائق التقنية لكل إطلاق ومراجعة PRs خلال 24 ساعة عمل",
    defaultWeight: 20,
  },

  // ---- HR ----
  {
    key: "comp-hr-labor-compliance",
    departmentKey: "hr",
    departmentNameAr: "الموارد البشرية",
    code: "COMP-HR-01",
    nameAr: "الامتثال لنظام العمل السعودي والمنصات الحكومية",
    nameEn: "Saudi Labor Law & Statutory Compliance",
    category: "technical",
    descriptionAr: "تطبيق أحكام نظام العمل السعودي ومتطلبات قوى ومدد والتأمينات الاجتماعية ونطاقات بدقة.",
    targetMetricAr: "امتثال 100% في فحوصات التدقيق وصفر مخالفات نظامية",
    defaultWeight: 30,
  },
  {
    key: "comp-hr-talent-partnering",
    departmentKey: "hr",
    departmentNameAr: "الموارد البشرية",
    code: "COMP-HR-02",
    nameAr: "شراكة الأعمال واستقطاب وتطوير المواهب",
    nameEn: "HR Business Partnering & Talent Development",
    category: "functional",
    descriptionAr: "مواءمة خطط التوظيف والتدريب والأداء مع الأولويات الاستراتيجية للإدارات.",
    targetMetricAr: "تقليص زمن شغل الوظائف الحرجة إلى ≤ 35 يوماً وتحقيق خطط التطوير ≥ 85%",
    defaultWeight: 25,
  },
  {
    key: "comp-hr-employee-experience",
    departmentKey: "hr",
    departmentNameAr: "الموارد البشرية",
    code: "COMP-HR-03",
    nameAr: "تجربة الموظف والتواصل المؤسسي والسرية",
    nameEn: "Employee Experience & Confidentiality",
    category: "behavioral",
    descriptionAr: "معالجة طلبات واستفسارات الموظفين باحترافية وسرية تامة ضمن اتفاقيات مستوى الخدمة.",
    targetMetricAr: "التزام بـ SLA طلبات الموظفين ≥ 92% ورضا داخلي ≥ 4.3/5",
    defaultWeight: 25,
  },
  {
    key: "comp-hr-people-analytics",
    departmentKey: "hr",
    departmentNameAr: "الموارد البشرية",
    code: "COMP-HR-04",
    nameAr: "تحليل بيانات القوى العاملة ودقة العمليات",
    nameEn: "People Analytics & Operational Accuracy",
    category: "core",
    descriptionAr: "تحليل مؤشرات الدوران الوظيفي والحضور والرواتب لدعم قرارات الإدارة العليا.",
    targetMetricAr: "دقة بيانات الرواتب والعقود ≥ 99.5% وتقارير شهرية منتظمة",
    defaultWeight: 20,
  },

  // ---- Finance ----
  {
    key: "comp-fin-reporting-accuracy",
    departmentKey: "finance",
    departmentNameAr: "المالية والمحاسبة",
    code: "COMP-FIN-01",
    nameAr: "دقة التقارير المالية ومعايير المحاسبة (IFRS / SOCPA)",
    nameEn: "Financial Reporting & IFRS/SOCPA Compliance",
    category: "technical",
    descriptionAr: "إعداد القوائم المالية والقيود والتسويات بدقة ووفق المعايير المحاسبية المعتمدة في المملكة.",
    targetMetricAr: "إقفال شهري خلال 5 أيام عمل وصفر ملاحظات تدقيق جوهرية",
    defaultWeight: 30,
  },
  {
    key: "comp-fin-controls-zakat",
    departmentKey: "finance",
    departmentNameAr: "المالية والمحاسبة",
    code: "COMP-FIN-02",
    nameAr: "الرقابة الداخلية والالتزام الزكوي والضريبي (ZATCA)",
    nameEn: "Internal Controls & ZATCA Tax Compliance",
    category: "functional",
    descriptionAr: "ضمان مطابقة الفوترة الإلكترونية والإقرارات الضريبية والزكوية والالتزام بسقوف الصلاحيات.",
    targetMetricAr: "تقديم 100% من الإقرارات في موعدها دون غرامات أو فروقات",
    defaultWeight: 25,
  },
  {
    key: "comp-fin-budgeting-cashflow",
    departmentKey: "finance",
    departmentNameAr: "المالية والمحاسبة",
    code: "COMP-FIN-03",
    nameAr: "التخطيط المالي وإدارة الميزانيات والتدفقات النقدية",
    nameEn: "FP&A, Budgeting & Cash Flow Stewardship",
    category: "core",
    descriptionAr: "متابعة الانحرافات عن الميزانية وتحسين دورة التحصيل والسيولة التشغيلية.",
    targetMetricAr: "تقارير انحرافات شهرية دقيقة وتحسين أيام التحصيل DSO بنسبة ≥ 10%",
    defaultWeight: 25,
  },
  {
    key: "comp-fin-integrity",
    departmentKey: "finance",
    departmentNameAr: "المالية والمحاسبة",
    code: "COMP-FIN-04",
    nameAr: "النزاهة المهنية والحوكمة المالية",
    nameEn: "Financial Integrity & Governance",
    category: "behavioral",
    descriptionAr: "الالتزام التام بسياسات الشفافية وفصل المهام ومراجعة مستندات الصرف قبل الاعتماد.",
    targetMetricAr: "امتثال 100% لمصفوفة الصلاحيات المالية وسجل تدقيق مكتمل",
    defaultWeight: 20,
  },

  // ---- Leadership ----
  {
    key: "comp-ldr-strategic-vision",
    departmentKey: "leadership",
    departmentNameAr: "القيادة التنفيذية",
    code: "COMP-LDR-01",
    nameAr: "الرؤية الاستراتيجية وصناعة القرار المبني على البيانات",
    nameEn: "Strategic Vision & Data-Driven Decision Making",
    category: "leadership",
    descriptionAr: "تحويل أهداف المنشأة إلى خطط تنفيذية واضحة واتخاذ قرارات متوازنة تدير المخاطر والفرص.",
    targetMetricAr: "تحقيق ≥ 90% من المبادرات الاستراتيجية المعتمدة في الخطة السنوية",
    defaultWeight: 30,
  },
  {
    key: "comp-ldr-people-development",
    departmentKey: "leadership",
    departmentNameAr: "القيادة التنفيذية",
    code: "COMP-LDR-02",
    nameAr: "تمكين الفرق وبناء الصف القيادي الثاني",
    nameEn: "Team Empowerment & Succession Building",
    category: "leadership",
    descriptionAr: "توجيه القيادات الوسطى، تفويض الصلاحيات بفاعلية، وتجهيز بدلاء للوظائف الحرجة.",
    targetMetricAr: "تغطية خطط التعاقب الوظيفي ≥ 80% للوظائف القيادية ورفع ارتباط الموظفين",
    defaultWeight: 25,
  },
  {
    key: "comp-ldr-execution-accountability",
    departmentKey: "leadership",
    departmentNameAr: "القيادة التنفيذية",
    code: "COMP-LDR-03",
    nameAr: "قيادة التغيير والمساءلة عن النتائج",
    nameEn: "Change Leadership & Results Accountability",
    category: "core",
    descriptionAr: "ترسيخ ثقافة الأداء العالي والمتابعة الدورية للمؤشرات وإزالة العقبات بين الإدارات.",
    targetMetricAr: "التزام الإدارات التابعة بـ SLA ≥ 90% وإتمام مراجعات الأداء بنسبة 100%",
    defaultWeight: 25,
  },
  {
    key: "comp-ldr-stakeholder-governance",
    departmentKey: "leadership",
    departmentNameAr: "القيادة التنفيذية",
    code: "COMP-LDR-04",
    nameAr: "إدارة أصحاب المصلحة والحوكمة المؤسسية",
    nameEn: "Stakeholder Alignment & Corporate Governance",
    category: "behavioral",
    descriptionAr: "بناء الثقة مع مجلس الإدارة والشركاء والعملاء والالتزام بأعلى معايير الحوكمة والامتثال.",
    targetMetricAr: "تقارير حوكمة ربع سنوية مكتملة وامتثال تنظيمي 100%",
    defaultWeight: 20,
  },
] as const;

export const PERFORMANCE_KPI_PRESETS: readonly PerformancePresetItem[] = [
  // ---- Sales KPIs ----
  {
    key: "kpi-sales-revenue-quota",
    departmentKey: "sales",
    departmentNameAr: "المبيعات وتطوير الأعمال",
    code: "KPI-SLS-01",
    nameAr: "تحقيق المستهدف الإيرادي للمبيعات الجديدة",
    nameEn: "New Business Revenue Quota Attainment",
    category: "functional",
    descriptionAr: "نسبة الإيرادات الفعلية المحققة من العقود الجديدة مقارنة بالمستهدف المعتمد للفترة.",
    targetMetricAr: "تحقيق ≥ 100% من مستهدف المبيعات المعتمد",
    defaultWeight: 35,
  },
  {
    key: "kpi-sales-conversion-rate",
    departmentKey: "sales",
    departmentNameAr: "المبيعات وتطوير الأعمال",
    code: "KPI-SLS-02",
    nameAr: "معدل تحويل الفرص المؤهلة إلى عقود مغلقة",
    nameEn: "Qualified Opportunity Win Rate",
    category: "functional",
    descriptionAr: "قياس كفاءة إغلاق الصفقات وتحويل العروض السعرية إلى إيرادات فعلية.",
    targetMetricAr: "نسبة تحويل ≥ 25% من الفرص المؤهلة",
    defaultWeight: 25,
  },
  {
    key: "kpi-sales-renewal-rate",
    departmentKey: "sales",
    departmentNameAr: "المبيعات وتطوير الأعمال",
    code: "KPI-SLS-03",
    nameAr: "نسبة تجديد العقود والاحتفاظ بالإيراد الصافي (NRR)",
    nameEn: "Contract Renewal & Net Revenue Retention",
    category: "core",
    descriptionAr: "الحفاظ على قاعدة العملاء الحاليين وتنمية قيمة عقودهم السنوية.",
    targetMetricAr: "معدل احتفاظ صافي بالإيراد ≥ 105%",
    defaultWeight: 20,
  },
  {
    key: "kpi-sales-cycle-length",
    departmentKey: "sales",
    departmentNameAr: "المبيعات وتطوير الأعمال",
    code: "KPI-SLS-04",
    nameAr: "تقليص متوسط دورة إغلاق الصفقة",
    nameEn: "Average Sales Cycle Reduction",
    category: "behavioral",
    descriptionAr: "تسريع انتقال الفرص من مرحلة التأهيل إلى التوقيع عبر المتابعة المنضبطة.",
    targetMetricAr: "متوسط دورة بيع ≤ 30 يوماً",
    defaultWeight: 20,
  },

  // ---- Engineering KPIs ----
  {
    key: "kpi-eng-sprint-delivery",
    departmentKey: "engineering",
    departmentNameAr: "الهندسة والتقنية",
    code: "KPI-ENG-01",
    nameAr: "الالتزام بتسليم الميزات والإطلاقات المخططة",
    nameEn: "On-Time Release & Sprint Commitment Rate",
    category: "functional",
    descriptionAr: "نسبة الإطلاقات والمهام التقنية المسلمة ضمن الجدول الزمني المعتمد وبمعايير الجودة.",
    targetMetricAr: "نسبة تسليم في الموعد ≥ 90%",
    defaultWeight: 30,
  },
  {
    key: "kpi-eng-defect-escape",
    departmentKey: "engineering",
    departmentNameAr: "الهندسة والتقنية",
    code: "KPI-ENG-02",
    nameAr: "خفض نسبة العيوب الحرجة المتسربة للإنتاج",
    nameEn: "Production Escaped Defect Rate",
    category: "technical",
    descriptionAr: "مراقبة جودة الإصدارات وتقليل الأعطال الحرجة بعد النشر في بيئة الإنتاج.",
    targetMetricAr: "أقل من 2 عيوب حرجة لكل ربع سنة ومعدل فشل نشر ≤ 5%",
    defaultWeight: 25,
  },
  {
    key: "kpi-eng-uptime-sla",
    departmentKey: "engineering",
    departmentNameAr: "الهندسة والتقنية",
    code: "KPI-ENG-03",
    nameAr: "جاهزية المنصة وسرعة معالجة الأعطال (MTTR)",
    nameEn: "System Uptime & Incident MTTR",
    category: "technical",
    descriptionAr: "ضمان استقرار الخدمات التشغيلية وسرعة استعادة الخدمة عند حدوث أي طارئ.",
    targetMetricAr: "جاهزية ≥ 99.9% ومتوسط استعادة ≤ 60 دقيقة",
    defaultWeight: 25,
  },
  {
    key: "kpi-eng-test-automation",
    departmentKey: "engineering",
    departmentNameAr: "الهندسة والتقنية",
    code: "KPI-ENG-04",
    nameAr: "رفع تغطية الاختبارات الآلية وجودة المراجعة",
    nameEn: "Automated Test Coverage & Review SLA",
    category: "core",
    descriptionAr: "تغطية المسارات الحرجة باختبارات آلية والالتزام بزمن مراجعة طلبات الدمج.",
    targetMetricAr: "تغطية اختبارات ≥ 80% للوحدات الحرجة",
    defaultWeight: 20,
  },

  // ---- HR KPIs ----
  {
    key: "kpi-hr-time-to-fill",
    departmentKey: "hr",
    departmentNameAr: "الموارد البشرية",
    code: "KPI-HR-01",
    nameAr: "متوسط زمن شغل الشواغر الوظيفية (Time to Fill)",
    nameEn: "Average Time to Fill Vacancies",
    category: "functional",
    descriptionAr: "كفاءة استقطاب المرشحين وإغلاق طلبات التوظيف المعتمدة ضمن المدة المستهدفة.",
    targetMetricAr: "≤ 30 يوماً للوظائف التخصصية و≤ 45 يوماً للوظائف القيادية",
    defaultWeight: 25,
  },
  {
    key: "kpi-hr-payroll-accuracy",
    departmentKey: "hr",
    departmentNameAr: "الموارد البشرية",
    code: "KPI-HR-02",
    nameAr: "دقة مسيرات الرواتب والالتزام بحماية الأجور (WPS)",
    nameEn: "Payroll Accuracy & WPS On-Time Rate",
    category: "technical",
    descriptionAr: "صرف الرواتب بدقة تامة دون تسويات تصحيحية ورفع ملفات مدد في الوقت المحدد.",
    targetMetricAr: "دقة مسير الرواتب ≥ 99.8% والالتزام بمدد 100%",
    defaultWeight: 30,
  },
  {
    key: "kpi-hr-saudization-compliance",
    departmentKey: "hr",
    departmentNameAr: "الموارد البشرية",
    code: "KPI-HR-03",
    nameAr: "الامتثال لنطاقات وتوثيق العقود في منصة قوى",
    nameEn: "Nitaqat & Qiwa Contract Documentation Rate",
    category: "core",
    descriptionAr: "المحافظة على النطاق المستهدف وتوثيق كافة العقود وتحديث الوثائق قبل انتهائها.",
    targetMetricAr: "توثيق 100% من العقود في قوى والحفاظ على النطاق الأخضر المرتفع/البلاتيني",
    defaultWeight: 25,
  },
  {
    key: "kpi-hr-retention-review-completion",
    departmentKey: "hr",
    departmentNameAr: "الموارد البشرية",
    code: "KPI-HR-04",
    nameAr: "نسبة إكمال دورات تقييم الأداء والحد من الدوران الطوعي",
    nameEn: "Performance Cycle Completion & Retention",
    category: "behavioral",
    descriptionAr: "ضمان اكتمال التقييمات وخطط التطوير الفردية وخفض معدل التسرب الطوعي.",
    targetMetricAr: "اكتمال التقييمات ≥ 95% ودوران طوعي سنوي ≤ 10%",
    defaultWeight: 20,
  },

  // ---- Finance KPIs ----
  {
    key: "kpi-fin-monthly-close",
    departmentKey: "finance",
    departmentNameAr: "المالية والمحاسبة",
    code: "KPI-FIN-01",
    nameAr: "زمن الإقفال المالي الشهري وإصدار التقارير",
    nameEn: "Monthly Financial Close Cycle Time",
    category: "functional",
    descriptionAr: "إتمام القيود والتسويات البنكية وإصدار تقارير الأداء المالي ضمن الإطار الزمني المعتمد.",
    targetMetricAr: "إقفال شهري خلال ≤ 5 أيام عمل",
    defaultWeight: 30,
  },
  {
    key: "kpi-fin-zatca-compliance",
    departmentKey: "finance",
    departmentNameAr: "المالية والمحاسبة",
    code: "KPI-FIN-02",
    nameAr: "الالتزام بتقديم إقرارات الزكاة والضريبة والفوترة الإلكترونية",
    nameEn: "ZATCA Filing & E-Invoicing Compliance",
    category: "technical",
    descriptionAr: "الامتثال الكامل لمواعيد هيئة الزكاة والضريبة والجمارك ومطابقة فواتير المرحلة الثانية.",
    targetMetricAr: "التزام 100% دون غرامات تأخير أو ملاحظات ربط",
    defaultWeight: 25,
  },
  {
    key: "kpi-fin-budget-variance",
    departmentKey: "finance",
    departmentNameAr: "المالية والمحاسبة",
    code: "KPI-FIN-03",
    nameAr: "ضبط الانحراف عن الميزانية التشغيلية المعتمدة",
    nameEn: "Operating Budget Variance Control",
    category: "core",
    descriptionAr: "متابعة المصروفات الفعلية مقابل الموازنة ورفع الإنذارات المبكرة لأي تجاوز.",
    targetMetricAr: "إبقاء الانحراف التشغيلي ضمن ±5%",
    defaultWeight: 25,
  },
  {
    key: "kpi-fin-dso-collection",
    departmentKey: "finance",
    departmentNameAr: "المالية والمحاسبة",
    code: "KPI-FIN-04",
    nameAr: "كفاءة التحصيل وتقليص متوسط أيام الذمم المدينة (DSO)",
    nameEn: "Accounts Receivable Collection Efficiency (DSO)",
    category: "functional",
    descriptionAr: "تحسين دورة التحصيل النقدي وتقليص الذمم المتأخرة فوق 60 يوماً.",
    targetMetricAr: "متوسط DSO ≤ 45 يوماً ونسبة تحصيل في الموعد ≥ 90%",
    defaultWeight: 20,
  },

  // ---- Leadership KPIs ----
  {
    key: "kpi-ldr-strategic-okrs",
    departmentKey: "leadership",
    departmentNameAr: "القيادة التنفيذية",
    code: "KPI-LDR-01",
    nameAr: "نسبة إنجاز الأهداف الاستراتيجية للقطاع / المنشأة",
    nameEn: "Strategic OKR Achievement Rate",
    category: "leadership",
    descriptionAr: "قياس التقدم الفعلي في تنفيذ المبادرات الاستراتيجية والأهداف السنوية المعتمدة.",
    targetMetricAr: "إنجاز ≥ 90% من مستهدفات الخطة الاستراتيجية",
    defaultWeight: 35,
  },
  {
    key: "kpi-ldr-ebitda-efficiency",
    departmentKey: "leadership",
    departmentNameAr: "القيادة التنفيذية",
    code: "KPI-LDR-02",
    nameAr: "كفاءة الإنفاق وتحقيق هامش الربحية المستهدف",
    nameEn: "Operating Margin & Cost Efficiency",
    category: "core",
    descriptionAr: "تحقيق التوازن بين نمو الإيرادات وكفاءة التكاليف التشغيلية للإدارة أو المنشأة.",
    targetMetricAr: "تحقيق ≥ 100% من هامش الربح التشغيلي المعتمد",
    defaultWeight: 25,
  },
  {
    key: "kpi-ldr-team-engagement",
    departmentKey: "leadership",
    departmentNameAr: "القيادة التنفيذية",
    code: "KPI-LDR-03",
    nameAr: "مؤشر ارتباط الموظفين والاحتفاظ بالكفاءات الحرجة",
    nameEn: "Team Engagement & Key Talent Retention",
    category: "leadership",
    descriptionAr: "قياس صحة بيئة العمل والاحتفاظ بأصحاب الأداء العالي في الإدارات التابعة.",
    targetMetricAr: "مؤشر ارتباط ≥ 80% واحتفاظ بالكفاءات الحرجة ≥ 92%",
    defaultWeight: 20,
  },
  {
    key: "kpi-ldr-sla-governance",
    departmentKey: "leadership",
    departmentNameAr: "القيادة التنفيذية",
    code: "KPI-LDR-04",
    nameAr: "انضباط الحوكمة والالتزام باتفاقيات مستوى الخدمة (SLA)",
    nameEn: "Operational SLA & Governance Discipline",
    category: "behavioral",
    descriptionAr: "الالتزام بمواعيد الاعتمادات التشغيلية ومراجعات الأداء وخلو القطاع من الاختناقات.",
    targetMetricAr: "امتثال SLA تشغيلي ≥ 92% وإتمام مراجعات الفريق بنسبة 100%",
    defaultWeight: 20,
  },
] as const;

// ============================================================================
// 4. OPERATIONAL TASKS / SLA -> PERFORMANCE 360° BRIDGE
// ============================================================================

export type TaskPerformanceRecommendedSignal =
  | "exceeds"
  | "meets"
  | "needs_support"
  | "no_data";

export interface EmployeeTaskPerformanceSummary {
  employeeId: string;
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  overdueTasks: number;
  slaBreachedTasks: number;
  completionRatePct: number;
  slaCompliancePct: number;
  objectiveSupportScore: number | null;
  recommendedSignal: TaskPerformanceRecommendedSignal;
}

export interface CompanyTaskPerformanceRollup {
  totalTasks: number;
  completedTasks: number;
  activeTasks: number;
  overdueTasks: number;
  slaBreachedTasks: number;
  completionRatePct: number;
  slaCompliancePct: number;
  averageObjectiveScore: number | null;
}

export type OperationalTaskForPerformance = OperationalTask & {
  assignedToEmployeeId?: string | null;
};

export interface PerformanceBridgeEmployeeRef {
  id: string;
  userId?: string | null;
  user_id?: string | null;
}

export const TASK_SIGNAL_LABELS_AR: Record<TaskPerformanceRecommendedSignal, string> = {
  exceeds: "يتجاوز التوقعات التشغيلية",
  meets: "يلبي التوقعات التشغيلية",
  needs_support: "يحتاج دعماً ومتابعة تشغيلية",
  no_data: "لا توجد مهام مسندة",
};

export function getTaskSignalLabelAr(
  signal: TaskPerformanceRecommendedSignal | string | null | undefined,
): string {
  const key = String(signal ?? "").trim().toLowerCase() as TaskPerformanceRecommendedSignal;
  return TASK_SIGNAL_LABELS_AR[key] ?? "لا توجد بيانات";
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function isTaskOverdue(task: OperationalTaskForPerformance, nowMs: number): boolean {
  if (task.status === "completed" || task.status === "cancelled") return false;
  if (task.status === "overdue") return true;
  if (!task.dueDate) return false;
  const dueMs = Date.parse(task.dueDate);
  return Number.isFinite(dueMs) && dueMs < nowMs;
}

function isTaskSlaBreached(task: OperationalTaskForPerformance, nowMs: number): boolean {
  if (task.status === "cancelled") return false;
  if (task.isSlaBreached || Boolean(task.breachedAt)) return true;
  if (!task.slaBreachAt) return false;
  const breachMs = Date.parse(task.slaBreachAt);
  if (!Number.isFinite(breachMs)) return false;
  if (task.status === "completed") {
    if (!task.completedAt) return false;
    const completedMs = Date.parse(task.completedAt);
    return Number.isFinite(completedMs) && completedMs > breachMs;
  }
  return breachMs < nowMs;
}

function computeObjectiveScoreAndSignal(params: {
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  slaBreachedTasks: number;
}): {
  completionRatePct: number;
  slaCompliancePct: number;
  objectiveSupportScore: number | null;
  recommendedSignal: TaskPerformanceRecommendedSignal;
} {
  const { totalTasks, completedTasks, overdueTasks, slaBreachedTasks } = params;

  if (totalTasks <= 0) {
    return {
      completionRatePct: 0,
      slaCompliancePct: 0,
      objectiveSupportScore: null,
      recommendedSignal: "no_data",
    };
  }

  const completionRatio = Math.max(0, Math.min(1, completedTasks / totalTasks));
  const slaComplianceRatio = Math.max(0, Math.min(1, (totalTasks - slaBreachedTasks) / totalTasks));
  const overdueRatio = Math.max(0, Math.min(1, overdueTasks / totalTasks));

  const completionRatePct = round1(completionRatio * 100);
  const slaCompliancePct = round1(slaComplianceRatio * 100);

  // Transparent 1.00..5.00 objective support score derived strictly from real operational records
  const compositeRatio = Math.max(
    0,
    Math.min(1, completionRatio * 0.55 + slaComplianceRatio * 0.45 - overdueRatio * 0.1),
  );
  const objectiveSupportScore = round2(1 + compositeRatio * 4);

  let recommendedSignal: TaskPerformanceRecommendedSignal;
  if (objectiveSupportScore >= 4.2 && slaCompliancePct >= 85) {
    recommendedSignal = "exceeds";
  } else if (objectiveSupportScore >= 3.0 && slaCompliancePct >= 65) {
    recommendedSignal = "meets";
  } else {
    recommendedSignal = "needs_support";
  }

  return {
    completionRatePct,
    slaCompliancePct,
    objectiveSupportScore,
    recommendedSignal,
  };
}

function buildEmptyEmployeeSummary(employeeId: string): EmployeeTaskPerformanceSummary {
  return {
    employeeId,
    totalTasks: 0,
    completedTasks: 0,
    inProgressTasks: 0,
    overdueTasks: 0,
    slaBreachedTasks: 0,
    completionRatePct: 0,
    slaCompliancePct: 0,
    objectiveSupportScore: null,
    recommendedSignal: "no_data",
  };
}

/**
 * Groups operational tasks by employee (via `assignedToEmployeeId` or `assignedToUserId`
 * resolved through `employees` `id`/`userId`) and computes objective task completion,
 * SLA compliance, and a 1..5 support score for Performance 360° evaluations.
 *
 * Never fabricates scores when an employee has zero non-cancelled tasks:
 * returns `objectiveSupportScore: null` and `recommendedSignal: "no_data"`.
 */
export function computeEmployeeTaskPerformanceMap(
  tasks: readonly OperationalTaskForPerformance[],
  employees?: readonly PerformanceBridgeEmployeeRef[],
  referenceDate: Date = new Date(),
): Record<string, EmployeeTaskPerformanceSummary> {
  const nowMs = referenceDate.getTime();
  const userIdToEmployeeId = new Map<string, string>();
  const knownEmployeeIds = new Set<string>();
  const grouped = new Map<string, OperationalTaskForPerformance[]>();

  if (Array.isArray(employees)) {
    for (const emp of employees) {
      if (!emp?.id) continue;
      knownEmployeeIds.add(emp.id);
      if (!grouped.has(emp.id)) {
        grouped.set(emp.id, []);
      }
      const linkedUserId = emp.userId ?? emp.user_id;
      if (typeof linkedUserId === "string" && linkedUserId.trim()) {
        userIdToEmployeeId.set(linkedUserId.trim(), emp.id);
      }
    }
  }

  for (const task of tasks || []) {
    if (!task || task.status === "cancelled") continue;

    let resolvedEmployeeId: string | null = null;
    const directEmpId =
      typeof task.assignedToEmployeeId === "string" ? task.assignedToEmployeeId.trim() : "";
    const assignedUserId =
      typeof task.assignedToUserId === "string" ? task.assignedToUserId.trim() : "";

    if (directEmpId) {
      resolvedEmployeeId = directEmpId;
    } else if (assignedUserId) {
      if (userIdToEmployeeId.has(assignedUserId)) {
        resolvedEmployeeId = userIdToEmployeeId.get(assignedUserId)!;
      } else if (knownEmployeeIds.has(assignedUserId)) {
        resolvedEmployeeId = assignedUserId;
      } else {
        resolvedEmployeeId = assignedUserId;
      }
    }

    if (!resolvedEmployeeId) continue;

    const bucket = grouped.get(resolvedEmployeeId);
    if (bucket) {
      bucket.push(task);
    } else {
      grouped.set(resolvedEmployeeId, [task]);
    }
  }

  const result: Record<string, EmployeeTaskPerformanceSummary> = {};

  for (const [employeeId, empTasks] of grouped.entries()) {
    if (empTasks.length === 0) {
      result[employeeId] = buildEmptyEmployeeSummary(employeeId);
      continue;
    }

    let completedTasks = 0;
    let inProgressTasks = 0;
    let overdueTasks = 0;
    let slaBreachedTasks = 0;

    for (const task of empTasks) {
      if (task.status === "completed") {
        completedTasks += 1;
      } else if (task.status === "in_progress") {
        inProgressTasks += 1;
      }
      if (isTaskOverdue(task, nowMs)) {
        overdueTasks += 1;
      }
      if (isTaskSlaBreached(task, nowMs)) {
        slaBreachedTasks += 1;
      }
    }

    const metrics = computeObjectiveScoreAndSignal({
      totalTasks: empTasks.length,
      completedTasks,
      overdueTasks,
      slaBreachedTasks,
    });

    result[employeeId] = {
      employeeId,
      totalTasks: empTasks.length,
      completedTasks,
      inProgressTasks,
      overdueTasks,
      slaBreachedTasks,
      ...metrics,
    };
  }

  return result;
}

/**
 * Computes company-wide operational task & SLA rollup metrics for the
 * Performance 360° executive summary banner.
 */
export function computeCompanyTaskPerformanceRollup(
  tasks: readonly OperationalTaskForPerformance[],
  referenceDate: Date = new Date(),
): CompanyTaskPerformanceRollup {
  const nowMs = referenceDate.getTime();
  const validTasks = (tasks || []).filter((t) => Boolean(t) && t.status !== "cancelled");

  if (validTasks.length === 0) {
    return {
      totalTasks: 0,
      completedTasks: 0,
      activeTasks: 0,
      overdueTasks: 0,
      slaBreachedTasks: 0,
      completionRatePct: 0,
      slaCompliancePct: 0,
      averageObjectiveScore: null,
    };
  }

  let completedTasks = 0;
  let activeTasks = 0;
  let overdueTasks = 0;
  let slaBreachedTasks = 0;

  for (const task of validTasks) {
    if (task.status === "completed") {
      completedTasks += 1;
    } else {
      activeTasks += 1;
    }
    if (isTaskOverdue(task, nowMs)) {
      overdueTasks += 1;
    }
    if (isTaskSlaBreached(task, nowMs)) {
      slaBreachedTasks += 1;
    }
  }

  const metrics = computeObjectiveScoreAndSignal({
    totalTasks: validTasks.length,
    completedTasks,
    overdueTasks,
    slaBreachedTasks,
  });

  return {
    totalTasks: validTasks.length,
    completedTasks,
    activeTasks,
    overdueTasks,
    slaBreachedTasks,
    completionRatePct: metrics.completionRatePct,
    slaCompliancePct: metrics.slaCompliancePct,
    averageObjectiveScore: metrics.objectiveSupportScore,
  };
}
