export type EmployeeStatusFilterValue =
  | "all"
  | "active"
  | "suspended"
  | "payroll_hold"
  | "settled"
  | "probation"
  | "on_leave"
  | "terminated"
  | "draft"
  | "preboarding";

export interface EmployeeFilterDraft {
  search: string;
  status: EmployeeStatusFilterValue;
  subsidiaryId: string;
  departmentId: string;
  mainDepartment: string;
  locationId: string;
  jobCategory: string;
  jobGrade: string;
  specialization: string;
  sector: string;
  workType: string;
  contractType: string;
  gender: string;
  nationality: string;
  minSalary: number | "";
  maxSalary: number | "";
  quickPreset: string;
}

export const DEFAULT_EMPLOYEE_FILTER_DRAFT: EmployeeFilterDraft = {
  search: "",
  status: "all",
  subsidiaryId: "all",
  departmentId: "all",
  mainDepartment: "all",
  locationId: "all",
  jobCategory: "all",
  jobGrade: "all",
  specialization: "",
  sector: "",
  workType: "all",
  contractType: "all",
  gender: "all",
  nationality: "all",
  minSalary: "",
  maxSalary: "",
  quickPreset: "all",
};

export type PrimaryStatusCardTone = "emerald" | "amber" | "rose" | "slate";

export interface PrimaryStatusCardItem {
  value: Extract<EmployeeStatusFilterValue, "active" | "suspended" | "payroll_hold" | "settled">;
  label: string;
  shortLabel: string;
  description: string;
  tone: PrimaryStatusCardTone;
  countKey: "active" | "suspended" | "payrollHold" | "settled";
}

export const PRIMARY_STATUS_CARDS: readonly PrimaryStatusCardItem[] = [
  {
    value: "active",
    label: "المفعّلون (نشط)",
    shortLabel: "مفعّل",
    description: "الموظفون على رأس العمل والفاعلون حالياً",
    tone: "emerald",
    countKey: "active",
  },
  {
    value: "suspended",
    label: "الموقوفون عن العمل",
    shortLabel: "موقوف",
    description: "الموظفون الموقوفون إدارياً أو مؤقتاً",
    tone: "amber",
    countKey: "suspended",
  },
  {
    value: "payroll_hold",
    label: "موقوفو المسير",
    shortLabel: "موقوف مسير",
    description: "المستبعدون مؤقتاً من مسير الرواتب",
    tone: "rose",
    countKey: "payrollHold",
  },
  {
    value: "settled",
    label: "من تمت تصفيتهم",
    shortLabel: "تمت تصفيتهم",
    description: "المنتهية خدماتهم أو الصادرة لهم تصفية نهائية",
    tone: "slate",
    countKey: "settled",
  },
] as const;

export interface SecondaryStatusPillItem {
  value: EmployeeStatusFilterValue;
  label: string;
  countKey?: "total" | "probation" | "onLeave";
}

export const SECONDARY_STATUS_PILLS: readonly SecondaryStatusPillItem[] = [
  { value: "all", label: "الكل", countKey: "total" },
  { value: "probation", label: "تحت التجربة", countKey: "probation" },
  { value: "on_leave", label: "في إجازة", countKey: "onLeave" },
  { value: "draft", label: "مسودة" },
  { value: "preboarding", label: "تحت التهيئة" },
  { value: "terminated", label: "منتهي الخدمة" },
] as const;

export const CONTRACT_TYPE_FILTER_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "all", label: "كافة أنواع العقود" },
  { value: "full_time", label: "دوام كامل" },
  { value: "part_time", label: "دوام جزئي" },
  { value: "contractor", label: "متعاقد" },
  { value: "seasonal", label: "موسمي" },
  { value: "internship", label: "تدريب تعاوني" },
];

export const GENDER_FILTER_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "all", label: "الكل (ذكور وإناث)" },
  { value: "male", label: "ذكر" },
  { value: "female", label: "أنثى" },
];

export const JOB_CATEGORY_FILTER_OPTIONS: readonly string[] = [
  "قيادي / إداري",
  "إشرافي",
  "تخصصي / فني",
  "تشغيلي / ميداني",
  "إداري مساند",
];

export const JOB_GRADE_FILTER_OPTIONS: readonly string[] = [
  "المستوى الأول",
  "المستوى الثاني",
  "المستوى الثالث",
  "المستوى الرابع",
  "المستوى الخامس",
  "إدارة تنفيذية",
];

export const WORK_TYPE_FILTER_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "on_site", label: "حضوري (في المقر)" },
  { value: "hybrid", label: "هجين (مختلط)" },
  { value: "remote", label: "عن بُعد" },
];

const WORK_TYPE_SUMMARY_LABELS: Record<string, string> = {
  on_site: "حضوري",
  hybrid: "هجين",
  remote: "عن بُعد",
};

const STATUS_LABELS: Record<string, string> = {
  all: "جميع الحالات",
  active: "مفعّل (نشط)",
  suspended: "موقوف",
  payroll_hold: "موقوف مسير",
  settled: "تمت تصفيته",
  probation: "تحت التجربة",
  on_leave: "في إجازة",
  terminated: "منتهي الخدمة",
  draft: "مسودة",
  preboarding: "تحت التهيئة",
  resigned: "مستقيل",
  offboarding: "إخلاء طرف",
};

const CONTRACT_TYPE_LABELS: Record<string, string> = {
  full_time: "دوام كامل",
  part_time: "دوام جزئي",
  contractor: "متعاقد",
  seasonal: "موسمي",
  internship: "تدريب تعاوني",
  flexible: "عمل مرن",
  remote: "عمل عن بُعد",
};

const QUICK_PRESET_LABELS: Record<string, string> = {
  saudi: "السعوديون",
  expat: "المقيمون",
  probation: "تحت التجربة",
  on_leave: "في إجازة",
  remote_hybrid: "عمل عن بُعد وهجين",
  complete_profile: "ملفات مكتملة (+95%)",
  expiring_docs: "وثائق قاربت الانتهاء",
};

export function getEmployeeStatusFilterLabel(status: string): string {
  const normalized = (status ?? "").trim().toLowerCase();
  if (!normalized) return STATUS_LABELS.all;
  return STATUS_LABELS[normalized] ?? status;
}

function isNonDefaultValue(value: string | undefined): boolean {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 && trimmed !== "all";
}

export function countActiveEmployeeFilters(draft: EmployeeFilterDraft): number {
  let count = 0;
  if (draft.search.trim().length > 0) count += 1;
  if (draft.status !== "all") count += 1;
  if (isNonDefaultValue(draft.subsidiaryId)) count += 1;
  if (isNonDefaultValue(draft.departmentId)) count += 1;
  if (isNonDefaultValue(draft.mainDepartment)) count += 1;
  if (isNonDefaultValue(draft.locationId)) count += 1;
  if (isNonDefaultValue(draft.jobCategory)) count += 1;
  if (isNonDefaultValue(draft.jobGrade)) count += 1;
  if (isNonDefaultValue(draft.specialization)) count += 1;
  if (isNonDefaultValue(draft.sector)) count += 1;
  if (isNonDefaultValue(draft.workType)) count += 1;
  if (isNonDefaultValue(draft.contractType)) count += 1;
  if (isNonDefaultValue(draft.gender)) count += 1;
  if (isNonDefaultValue(draft.nationality)) count += 1;
  if (draft.minSalary !== "") count += 1;
  if (draft.maxSalary !== "") count += 1;
  if (isNonDefaultValue(draft.quickPreset)) count += 1;
  return count;
}

export interface EmployeeFilterSummaryLookups {
  departments?: Array<{ id: string; nameAr: string }>;
  subsidiaries?: Array<{ id: string; nameAr: string }>;
  locations?: Array<{ id: string; nameAr: string }>;
}

function resolveLookupName(
  id: string,
  items?: Array<{ id: string; nameAr: string }>,
): string {
  const found = items?.find((item) => item.id === id);
  return found?.nameAr || id;
}

export function buildEmployeeDirectoryFilterSummary(
  draft: EmployeeFilterDraft,
  lookups?: EmployeeFilterSummaryLookups,
): string[] {
  const chips: string[] = [];

  if (draft.status !== "all") {
    chips.push(`الحالة: ${getEmployeeStatusFilterLabel(draft.status)}`);
  }

  const trimmedSearch = draft.search.trim();
  if (trimmedSearch.length > 0) {
    chips.push(`بحث: «${trimmedSearch}»`);
  }

  if (isNonDefaultValue(draft.subsidiaryId)) {
    chips.push(`الكيان: ${resolveLookupName(draft.subsidiaryId, lookups?.subsidiaries)}`);
  }

  if (isNonDefaultValue(draft.mainDepartment)) {
    chips.push(`القسم الرئيسي: ${draft.mainDepartment.trim()}`);
  }

  if (isNonDefaultValue(draft.departmentId)) {
    chips.push(`الإدارة: ${resolveLookupName(draft.departmentId, lookups?.departments)}`);
  }

  if (isNonDefaultValue(draft.jobCategory)) {
    chips.push(`الفئة الوظيفية: ${draft.jobCategory.trim()}`);
  }

  if (isNonDefaultValue(draft.jobGrade)) {
    chips.push(`المستوى الوظيفي: ${draft.jobGrade.trim()}`);
  }

  if (isNonDefaultValue(draft.specialization)) {
    chips.push(`التخصص: ${draft.specialization.trim()}`);
  }

  if (isNonDefaultValue(draft.sector)) {
    chips.push(`القطاع: ${draft.sector.trim()}`);
  }

  if (isNonDefaultValue(draft.locationId)) {
    chips.push(`المقر: ${resolveLookupName(draft.locationId, lookups?.locations)}`);
  }

  if (isNonDefaultValue(draft.nationality)) {
    const natLabel =
      draft.nationality === "saudi"
        ? "سعودي"
        : draft.nationality === "expat"
          ? "مقيم / غير سعودي"
          : draft.nationality;
    chips.push(`الجنسية: ${natLabel}`);
  }

  if (isNonDefaultValue(draft.contractType)) {
    chips.push(`العقد: ${CONTRACT_TYPE_LABELS[draft.contractType] ?? draft.contractType}`);
  }

  if (isNonDefaultValue(draft.workType)) {
    chips.push(
      `بيئة العمل: ${WORK_TYPE_SUMMARY_LABELS[draft.workType] ?? draft.workType.trim()}`,
    );
  }

  if (isNonDefaultValue(draft.gender)) {
    const genderLabel =
      draft.gender === "male"
        ? "ذكر"
        : draft.gender === "female"
          ? "أنثى"
          : draft.gender;
    chips.push(`الجنس: ${genderLabel}`);
  }

  if (draft.minSalary !== "" && draft.maxSalary !== "") {
    chips.push(`الراتب: ${draft.minSalary.toLocaleString("en-US")} – ${draft.maxSalary.toLocaleString("en-US")} ر.س`);
  } else if (draft.minSalary !== "") {
    chips.push(`الراتب من: ${draft.minSalary.toLocaleString("en-US")} ر.س`);
  } else if (draft.maxSalary !== "") {
    chips.push(`الراتب حتى: ${draft.maxSalary.toLocaleString("en-US")} ر.س`);
  }

  if (isNonDefaultValue(draft.quickPreset)) {
    chips.push(`التصنيف: ${QUICK_PRESET_LABELS[draft.quickPreset] ?? draft.quickPreset}`);
  }

  return chips;
}
