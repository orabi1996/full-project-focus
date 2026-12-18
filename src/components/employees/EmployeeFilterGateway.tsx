import React, { useMemo } from "react";
import {
  ArrowLeft,
  Award,
  Ban,
  Briefcase,
  Building2,
  Check,
  FileCheck2,
  Filter,
  Globe,
  GraduationCap,
  Laptop,
  Layers,
  LayoutGrid,
  MapPin,
  Network,
  PauseCircle,
  RotateCcw,
  Search,
  SlidersHorizontal,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import {
  CONTRACT_TYPE_FILTER_OPTIONS,
  GENDER_FILTER_OPTIONS,
  JOB_CATEGORY_FILTER_OPTIONS,
  JOB_GRADE_FILTER_OPTIONS,
  PRIMARY_STATUS_CARDS,
  SECONDARY_STATUS_PILLS,
  WORK_TYPE_FILTER_OPTIONS,
  buildEmployeeDirectoryFilterSummary,
  countActiveEmployeeFilters,
  type EmployeeFilterDraft,
  type EmployeeFilterSummaryLookups,
  type EmployeeStatusFilterValue,
  type PrimaryStatusCardTone,
} from "./employee-directory-filters";

export interface EmployeeFilterGatewayCounts {
  total: number;
  active: number;
  suspended: number;
  payrollHold: number;
  settled: number;
  probation: number;
  onLeave: number;
}

export interface EmployeeFilterGatewayProps {
  draft: EmployeeFilterDraft;
  onChangeDraft: (patch: Partial<EmployeeFilterDraft>) => void;
  onApply: (override?: Partial<EmployeeFilterDraft>) => void;
  onShowAll: () => void;
  onReset: () => void;
  counts: EmployeeFilterGatewayCounts;
  subsidiaries: Array<{ id: string; nameAr: string }>;
  departments: Array<{ id: string; nameAr: string }>;
  workLocations: Array<{ id: string; nameAr: string }>;
  nationalities: string[];
  mainDepartments?: string[];
  jobCategories?: string[];
  jobGrades?: string[];
  specializations?: string[];
  sectors?: string[];
  isHrUser: boolean;
  canViewPayroll: boolean;
  companyName?: string;
}

const STATUS_CARD_ICONS = {
  active: UserCheck,
  suspended: PauseCircle,
  payroll_hold: Ban,
  settled: FileCheck2,
} as const;

const STATUS_CARD_TONE_STYLES: Record<
  PrimaryStatusCardTone,
  {
    selectedCard: string;
    idleCard: string;
    iconBox: string;
    countBadge: string;
    selectedCheck: string;
    quickBtn: string;
  }
> = {
  emerald: {
    selectedCard:
      "border-emerald-500/70 bg-emerald-500/[0.06] ring-2 ring-emerald-500/25 shadow-sm",
    idleCard:
      "border-border/80 bg-card hover:border-emerald-500/45 hover:bg-emerald-500/[0.03]",
    iconBox: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
    countBadge:
      "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    selectedCheck: "bg-emerald-600 text-white",
    quickBtn:
      "text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/12 border-emerald-500/25",
  },
  amber: {
    selectedCard:
      "border-amber-500/70 bg-amber-500/[0.06] ring-2 ring-amber-500/25 shadow-sm",
    idleCard:
      "border-border/80 bg-card hover:border-amber-500/45 hover:bg-amber-500/[0.03]",
    iconBox: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
    countBadge:
      "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
    selectedCheck: "bg-amber-600 text-white",
    quickBtn:
      "text-amber-700 dark:text-amber-300 hover:bg-amber-500/12 border-amber-500/25",
  },
  rose: {
    selectedCard:
      "border-rose-500/70 bg-rose-500/[0.06] ring-2 ring-rose-500/25 shadow-sm",
    idleCard:
      "border-border/80 bg-card hover:border-rose-500/45 hover:bg-rose-500/[0.03]",
    iconBox: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
    countBadge:
      "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25",
    selectedCheck: "bg-rose-600 text-white",
    quickBtn:
      "text-rose-700 dark:text-rose-300 hover:bg-rose-500/12 border-rose-500/25",
  },
  slate: {
    selectedCard:
      "border-slate-500/70 bg-slate-500/[0.07] ring-2 ring-slate-500/25 shadow-sm",
    idleCard:
      "border-border/80 bg-card hover:border-slate-500/45 hover:bg-slate-500/[0.03]",
    iconBox: "bg-slate-500/12 text-slate-600 dark:text-slate-300",
    countBadge:
      "bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/25",
    selectedCheck: "bg-slate-600 text-white",
    quickBtn:
      "text-slate-700 dark:text-slate-300 hover:bg-slate-500/12 border-slate-500/25",
  },
};

const QUICK_STATUS_SWITCHER: ReadonlyArray<{
  value: EmployeeStatusFilterValue;
  label: string;
  countKey?: "total" | "active" | "suspended" | "payrollHold" | "settled";
  activeClass: string;
}> = [
  {
    value: "all",
    label: "الكل",
    countKey: "total",
    activeClass: "bg-primary text-primary-foreground border-primary shadow-xs",
  },
  {
    value: "active",
    label: "مفعّل",
    countKey: "active",
    activeClass: "bg-emerald-600 text-white border-emerald-600 shadow-xs",
  },
  {
    value: "suspended",
    label: "موقوف",
    countKey: "suspended",
    activeClass: "bg-amber-600 text-white border-amber-600 shadow-xs",
  },
  {
    value: "payroll_hold",
    label: "موقوف مسير",
    countKey: "payrollHold",
    activeClass: "bg-rose-600 text-white border-rose-600 shadow-xs",
  },
  {
    value: "settled",
    label: "تمت تصفيتهم",
    countKey: "settled",
    activeClass: "bg-slate-700 text-white border-slate-700 shadow-xs",
  },
];

const BUILTIN_NATIONALITY_VALUES = new Set(["all", "saudi", "expat", "سعودي", "سعودية"]);

const selectClassName =
  "w-full h-9 rounded-xl border border-border/80 bg-muted/35 px-2.5 text-xs font-semibold text-foreground transition-colors focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/35 focus:border-primary/50 cursor-pointer";

const textInputClassName =
  "w-full h-9 rounded-xl border border-border/80 bg-muted/35 px-2.5 text-xs font-semibold text-foreground placeholder:text-muted-foreground/75 transition-colors focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/35 focus:border-primary/50";

const numberInputClassName =
  "w-full h-9 rounded-xl border border-border/80 bg-muted/35 px-2.5 text-xs font-semibold font-mono tabular-nums text-foreground transition-colors focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/35 focus:border-primary/50";

function dedupeTextOptions(
  ...groups: Array<ReadonlyArray<string | undefined> | undefined>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const group of groups) {
    if (!group) continue;
    for (const raw of group) {
      const cleaned = (raw ?? "").trim();
      if (!cleaned || cleaned === "all") continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(cleaned);
    }
  }
  return result;
}

export const EmployeeFilterGateway: React.FC<EmployeeFilterGatewayProps> = ({
  draft,
  onChangeDraft,
  onApply,
  onShowAll,
  onReset,
  counts,
  subsidiaries,
  departments,
  workLocations,
  nationalities,
  mainDepartments,
  jobCategories,
  jobGrades,
  specializations,
  sectors,
  isHrUser,
  canViewPayroll,
  companyName,
}) => {
  const activeCount = useMemo(() => countActiveEmployeeFilters(draft), [draft]);

  const customNationalities = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const raw of nationalities) {
      const cleaned = raw.trim();
      if (!cleaned) continue;
      const lowered = cleaned.toLowerCase();
      if (BUILTIN_NATIONALITY_VALUES.has(lowered) || seen.has(lowered)) continue;
      seen.add(lowered);
      list.push(cleaned);
    }
    return list;
  }, [nationalities]);

  const mainDepartmentOptions = useMemo(
    () =>
      dedupeTextOptions(
        mainDepartments,
        departments.map((d) => d.nameAr),
      ),
    [mainDepartments, departments],
  );

  const jobCategoryOptions = useMemo(
    () =>
      dedupeTextOptions(
        JOB_CATEGORY_FILTER_OPTIONS,
        jobCategories,
        draft.jobCategory ? [draft.jobCategory] : undefined,
      ),
    [jobCategories, draft.jobCategory],
  );

  const jobGradeOptions = useMemo(
    () =>
      dedupeTextOptions(
        JOB_GRADE_FILTER_OPTIONS,
        jobGrades,
        draft.jobGrade ? [draft.jobGrade] : undefined,
      ),
    [jobGrades, draft.jobGrade],
  );

  const specializationOptions = useMemo(
    () => dedupeTextOptions(specializations),
    [specializations],
  );

  const sectorOptions = useMemo(() => dedupeTextOptions(sectors), [sectors]);

  const mainDepartmentInputValue =
    draft.mainDepartment === "all" ? "" : draft.mainDepartment;

  const handleKeyDownApply = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onApply();
    }
  };

  return (
    <section
      dir="rtl"
      data-testid="employee-filter-gateway"
      aria-label="بوابة تصفية واستعلام الموظفين"
      className="w-full rounded-2xl border border-border/80 bg-card shadow-xs overflow-hidden"
    >
      {/* Top Banner */}
      <div className="border-b border-border/70 bg-gradient-to-l from-primary/[0.06] via-card to-card px-4 py-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-sm sm:text-base font-black tracking-tight text-foreground">
                  بوابة تصفية واستعلام الموظفين
                </h2>
                <Badge
                  variant="outline"
                  className="rounded-full border-primary/30 bg-primary/10 px-2 py-0 text-[10px] font-bold text-primary"
                >
                  العرض بعد الفلترة
                </Badge>
                {companyName && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-muted/50 px-2 py-0 text-[10px] font-semibold text-muted-foreground">
                    <Building2 className="h-3 w-3" />
                    {companyName}
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-muted-foreground line-clamp-1">
                حدّد حالة الموظفين أو معايير البحث المطلوبة أولاً لعرض القائمة المطابقة بدقة وسرعة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
            <div className="flex items-center gap-1.5 rounded-xl border border-border/80 bg-muted/40 px-2.5 py-1.5 text-[11px]">
              <Users className="h-3.5 w-3.5 text-primary" />
              <span className="font-semibold text-muted-foreground">إجمالي السجلات</span>
              <span className="font-mono font-black tabular-nums text-foreground">
                {counts.total.toLocaleString("en-US")}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="p-4 space-y-4">
        {/* Step 1: Primary 4 Status Cards */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary/10 text-[10px] font-black text-primary">
                1
              </span>
              <h3 className="text-xs font-black text-foreground">
                اختر فئة الحالة الوظيفية الرئيسية
              </h3>
            </div>
            <span className="text-[10px] font-semibold text-muted-foreground">
              انقر لتحديد الفئة أو استخدم «عرض الآن» للانتقال المباشر
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {PRIMARY_STATUS_CARDS.map((card) => {
              const Icon = STATUS_CARD_ICONS[card.value];
              const tone = STATUS_CARD_TONE_STYLES[card.tone];
              const isSelected = draft.status === card.value;
              const countValue = counts[card.countKey];

              return (
                <div
                  key={card.value}
                  data-testid={`status-card-${card.value}`}
                  className={`group relative flex flex-col justify-between rounded-xl border p-2.5 transition-all ${
                    isSelected ? tone.selectedCard : tone.idleCard
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onChangeDraft({ status: card.value })}
                    className="w-full text-right focus:outline-none cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-[1.03] ${tone.iconBox}`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </div>
                        <h4 className="text-xs font-black text-foreground truncate">
                          {card.label}
                        </h4>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-black font-mono tabular-nums ${tone.countBadge}`}
                        >
                          {countValue.toLocaleString("en-US")}
                        </span>
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className={`flex h-4 w-4 items-center justify-center rounded-full ${tone.selectedCheck}`}
                          >
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-[10px] font-medium text-muted-foreground line-clamp-1">
                      {card.description}
                    </p>
                  </button>

                  <div className="mt-2 pt-2 border-t border-border/60 flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-bold text-muted-foreground truncate">
                      {isSelected ? "محددة للبحث" : "تحديد للفحص"}
                    </span>
                    <button
                      type="button"
                      data-testid={`quick-open-${card.value}`}
                      onClick={() => onApply({ status: card.value })}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition-colors cursor-pointer shrink-0 ${tone.quickBtn}`}
                    >
                      <span>عرض الآن</span>
                      <ArrowLeft className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Secondary Status Pills Row */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[11px] font-bold text-muted-foreground ml-1">
              حالات إضافية:
            </span>
            {SECONDARY_STATUS_PILLS.map((pill) => {
              const isSelected = draft.status === pill.value;
              const pillCount = pill.countKey ? counts[pill.countKey] : undefined;

              return (
                <button
                  key={pill.value}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onChangeDraft({ status: pill.value })}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer ${
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border/80 bg-muted/35 text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }`}
                >
                  <span>{pill.label}</span>
                  {pillCount !== undefined && (
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        isSelected ? "text-primary-foreground/90" : "text-muted-foreground"
                      }`}
                    >
                      ({pillCount.toLocaleString("en-US")})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Structured Filter Form Grid */}
        <div className="space-y-2.5 border-t border-border/70 pt-3.5">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary/10 text-[10px] font-black text-primary">
              2
            </span>
            <h3 className="text-xs font-black text-foreground">
              معايير التصفية والبحث التفصيلية
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {/* Search Input (Spans 2 columns on sm/lg) */}
            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="gateway-employee-search"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"
              >
                <Search className="h-3 w-3 text-primary" />
                البحث النصي السريع
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  id="gateway-employee-search"
                  type="text"
                  value={draft.search}
                  onChange={(e) => onChangeDraft({ search: e.target.value })}
                  onKeyDown={handleKeyDownApply}
                  placeholder={
                    isHrUser
                      ? "بحث بالاسم، الرقم الوظيفي، الهوية/الإقامة، المسمى، أو البريد..."
                      : "بحث بالاسم، الرقم الوظيفي، المسمى، أو البريد..."
                  }
                  className="w-full h-9 rounded-xl border border-border/80 bg-muted/35 pr-8 pl-8 text-xs font-semibold text-foreground placeholder:text-muted-foreground/75 transition-colors focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/35 focus:border-primary/50"
                />
                {draft.search && (
                  <button
                    type="button"
                    aria-label="مسح نص البحث"
                    onClick={() => onChangeDraft({ search: "" })}
                    className="absolute left-2.5 top-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Main Department (Input + Datalist) */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-main-department"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"
              >
                <Network className="h-3 w-3 text-primary" />
                القسم الرئيسي
              </label>
              <div className="relative">
                <input
                  id="gateway-main-department"
                  type="text"
                  list="gateway-main-departments-list"
                  value={mainDepartmentInputValue}
                  onChange={(e) =>
                    onChangeDraft({
                      mainDepartment:
                        e.target.value.trim() === "" ? "all" : e.target.value,
                    })
                  }
                  onKeyDown={handleKeyDownApply}
                  placeholder="اختر أو اكتب القسم الرئيسي..."
                  className={`${textInputClassName} ${mainDepartmentInputValue ? "pl-7" : ""}`}
                />
                {mainDepartmentInputValue && (
                  <button
                    type="button"
                    aria-label="مسح القسم الرئيسي"
                    onClick={() => onChangeDraft({ mainDepartment: "all" })}
                    className="absolute left-2 top-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <datalist id="gateway-main-departments-list">
                  {mainDepartmentOptions.map((dept) => (
                    <option key={dept} value={dept} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Sub-Department Select */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-department"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"
              >
                <Layers className="h-3 w-3 text-primary" />
                القسم / الإدارة الفرعية
              </label>
              <select
                id="gateway-department"
                value={draft.departmentId}
                onChange={(e) => onChangeDraft({ departmentId: e.target.value })}
                className={selectClassName}
              >
                <option value="all">كافة الأقسام والإدارات</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.nameAr}
                  </option>
                ))}
              </select>
            </div>

            {/* Job Category Select */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-job-category"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"
              >
                <Briefcase className="h-3 w-3 text-primary" />
                الفئة الوظيفية
              </label>
              <select
                id="gateway-job-category"
                value={draft.jobCategory}
                onChange={(e) => onChangeDraft({ jobCategory: e.target.value })}
                className={selectClassName}
              >
                <option value="all">كافة الفئات الوظيفية</option>
                {jobCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Job Grade Select */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-job-grade"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"
              >
                <Award className="h-3 w-3 text-primary" />
                المستوى الوظيفي / الدرجة
              </label>
              <select
                id="gateway-job-grade"
                value={draft.jobGrade}
                onChange={(e) => onChangeDraft({ jobGrade: e.target.value })}
                className={selectClassName}
              >
                <option value="all">كافة المستويات والدرجات</option>
                {jobGradeOptions.map((grade) => (
                  <option key={grade} value={grade}>
                    {grade}
                  </option>
                ))}
              </select>
            </div>

            {/* Specialization (Input + Datalist) */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-specialization"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"
              >
                <GraduationCap className="h-3 w-3 text-primary" />
                التخصص المهني
              </label>
              <div className="relative">
                <input
                  id="gateway-specialization"
                  type="text"
                  list="gateway-specializations-list"
                  value={draft.specialization}
                  onChange={(e) =>
                    onChangeDraft({ specialization: e.target.value })
                  }
                  onKeyDown={handleKeyDownApply}
                  placeholder="مثال: هندسة، محاسبة، موارد بشرية..."
                  className={`${textInputClassName} ${draft.specialization ? "pl-7" : ""}`}
                />
                {draft.specialization && (
                  <button
                    type="button"
                    aria-label="مسح التخصص المهني"
                    onClick={() => onChangeDraft({ specialization: "" })}
                    className="absolute left-2 top-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <datalist id="gateway-specializations-list">
                  {specializationOptions.map((spec) => (
                    <option key={spec} value={spec} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Sector (Input + Datalist) */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-sector"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"
              >
                <LayoutGrid className="h-3 w-3 text-primary" />
                القطاع
              </label>
              <div className="relative">
                <input
                  id="gateway-sector"
                  type="text"
                  list="gateway-sectors-list"
                  value={draft.sector}
                  onChange={(e) => onChangeDraft({ sector: e.target.value })}
                  onKeyDown={handleKeyDownApply}
                  placeholder="اختر أو اكتب القطاع..."
                  className={`${textInputClassName} ${draft.sector ? "pl-7" : ""}`}
                />
                {draft.sector && (
                  <button
                    type="button"
                    aria-label="مسح القطاع"
                    onClick={() => onChangeDraft({ sector: "" })}
                    className="absolute left-2 top-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <datalist id="gateway-sectors-list">
                  {sectorOptions.map((sec) => (
                    <option key={sec} value={sec} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Subsidiary Select */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-subsidiary"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"
              >
                <Building2 className="h-3 w-3 text-primary" />
                الشركة / الفرع
              </label>
              <select
                id="gateway-subsidiary"
                value={draft.subsidiaryId}
                onChange={(e) => onChangeDraft({ subsidiaryId: e.target.value })}
                className={selectClassName}
              >
                <option value="all">كافة الشركات والفروع</option>
                {subsidiaries.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.nameAr}
                  </option>
                ))}
              </select>
            </div>

            {/* Work Location Select */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-location"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"
              >
                <MapPin className="h-3 w-3 text-primary" />
                مقر العمل
              </label>
              <select
                id="gateway-location"
                value={draft.locationId}
                onChange={(e) => onChangeDraft({ locationId: e.target.value })}
                className={selectClassName}
              >
                <option value="all">كافة المقرات والمواقع</option>
                {workLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.nameAr}
                  </option>
                ))}
              </select>
            </div>

            {/* Nationality Select */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-nationality"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"
              >
                <Globe className="h-3 w-3 text-primary" />
                الجنسية
              </label>
              <select
                id="gateway-nationality"
                value={draft.nationality}
                onChange={(e) => onChangeDraft({ nationality: e.target.value })}
                className={selectClassName}
              >
                <option value="all">الكل</option>
                <option value="saudi">سعودي</option>
                <option value="expat">مقيم / غير سعودي</option>
                {customNationalities.map((nat) => (
                  <option key={nat} value={nat}>
                    {nat}
                  </option>
                ))}
              </select>
            </div>

            {/* Contract Type Select */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-contract-type"
                className="text-[11px] font-bold text-muted-foreground block"
              >
                نوع العقد
              </label>
              <select
                id="gateway-contract-type"
                value={draft.contractType}
                onChange={(e) => onChangeDraft({ contractType: e.target.value })}
                className={selectClassName}
              >
                {CONTRACT_TYPE_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Work Type Select */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-work-type"
                className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground"
              >
                <Laptop className="h-3 w-3 text-primary" />
                بيئة العمل
              </label>
              <select
                id="gateway-work-type"
                value={draft.workType}
                onChange={(e) => onChangeDraft({ workType: e.target.value })}
                className={selectClassName}
              >
                <option value="all">كافة بيئات العمل</option>
                {WORK_TYPE_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Gender Select */}
            <div className="space-y-1">
              <label
                htmlFor="gateway-gender"
                className="text-[11px] font-bold text-muted-foreground block"
              >
                الجنس
              </label>
              <select
                id="gateway-gender"
                value={draft.gender}
                onChange={(e) => onChangeDraft({ gender: e.target.value })}
                className={selectClassName}
              >
                {GENDER_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Salary Range — Payroll Authorized Only */}
            {canViewPayroll && (
              <div className="space-y-1 sm:col-span-2">
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
                  <Wallet className="h-3 w-3 text-primary" />
                  نطاق الراتب الأساسي (ر.س)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    aria-label="الحد الأدنى للراتب"
                    placeholder="من (الحد الأدنى)"
                    value={draft.minSalary}
                    onKeyDown={handleKeyDownApply}
                    onChange={(e) =>
                      onChangeDraft({
                        minSalary: e.target.value === "" ? "" : Number(e.target.value),
                      })
                    }
                    className={numberInputClassName}
                  />
                  <input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    aria-label="الحد الأقصى للراتب"
                    placeholder="إلى (الحد الأقصى)"
                    value={draft.maxSalary}
                    onKeyDown={handleKeyDownApply}
                    onChange={(e) =>
                      onChangeDraft({
                        maxSalary: e.target.value === "" ? "" : Number(e.target.value),
                      })
                    }
                    className={numberInputClassName}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sticky-Style Action Footer */}
      <div className="sticky bottom-0 z-10 border-t border-border/80 bg-muted/35 backdrop-blur-sm px-4 py-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5 text-xs">
            <Filter className="h-3.5 w-3.5 text-primary shrink-0" />
            {activeCount > 0 ? (
              <span className="font-bold text-foreground">
                تم تحديد{" "}
                <span className="font-mono text-primary tabular-nums">{activeCount}</span>{" "}
                {activeCount === 1 ? "معيار للتصفية" : "معايير للتصفية"}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-muted-foreground">
                لم يتم تحديد معايير إضافية بعد — يمكنك اختيار فئة أو عرض جميع الموظفين
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onReset}
              disabled={activeCount === 0}
              className="h-9 rounded-xl px-3 text-xs font-bold text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              مسح المعايير
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="show-all-employees-btn"
              onClick={onShowAll}
              className="h-9 rounded-xl border-border/80 bg-card px-3.5 text-xs font-bold"
            >
              <Users className="h-3.5 w-3.5" />
              عرض جميع الموظفين
            </Button>

            <Button
              type="button"
              size="sm"
              data-testid="apply-employee-filters-btn"
              onClick={() => onApply()}
              className="h-9 rounded-xl px-4 text-xs font-bold shadow-sm"
            >
              <Search className="h-3.5 w-3.5" />
              عرض النتائج المطابقة
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};

export interface EmployeeActiveQueryBannerProps {
  activeDraft: EmployeeFilterDraft;
  matchedCount: number;
  isLoading?: boolean;
  onQuickStatusChange: (status: EmployeeStatusFilterValue) => void;
  onBackToGateway: () => void;
  onResetFilters?: () => void;
  lookups?: EmployeeFilterSummaryLookups;
  counts?: Partial<Pick<EmployeeFilterGatewayCounts, "total" | "active" | "suspended" | "payrollHold" | "settled">>;
}

export const EmployeeActiveQueryBanner: React.FC<EmployeeActiveQueryBannerProps> = ({
  activeDraft,
  matchedCount,
  isLoading = false,
  onQuickStatusChange,
  onBackToGateway,
  onResetFilters,
  lookups,
  counts,
}) => {
  const summaryChips = useMemo(
    () => buildEmployeeDirectoryFilterSummary(activeDraft, lookups),
    [activeDraft, lookups],
  );

  return (
    <div
      dir="rtl"
      data-testid="employee-active-query-banner"
      className="rounded-2xl border border-border/80 bg-card p-3 shadow-xs space-y-2"
    >
      {/* Top Row: Quick Status Switcher + Matched Count + Return to Gateway */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-black text-muted-foreground ml-1">
            <Filter className="h-3 w-3 text-primary" />
            الحالة:
          </span>
          {QUICK_STATUS_SWITCHER.map((item) => {
            const isSelected = activeDraft.status === item.value;
            const itemCount = item.countKey && counts ? counts[item.countKey] : undefined;

            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={isSelected}
                data-testid={`quick-status-pill-${item.value}`}
                onClick={() => onQuickStatusChange(item.value)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all cursor-pointer ${
                  isSelected
                    ? item.activeClass
                    : "border-border/80 bg-muted/35 text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
              >
                <span>{item.label}</span>
                {itemCount !== undefined && (
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      isSelected ? "opacity-90" : "text-muted-foreground"
                    }`}
                  >
                    ({itemCount.toLocaleString("en-US")})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Badge
            variant="secondary"
            className="h-7 rounded-xl border border-border/70 bg-muted/50 px-2.5 text-[11px] font-bold text-foreground gap-1"
          >
            <Users className="h-3 w-3 text-primary" />
            <span>النتائج:</span>
            <span className="font-mono font-black tabular-nums text-primary">
              {isLoading ? "..." : matchedCount.toLocaleString("en-US")}
            </span>
          </Badge>

          {onResetFilters && summaryChips.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onResetFilters}
              className="h-7 rounded-xl px-2 text-[11px] font-bold text-destructive hover:bg-destructive/10"
            >
              <RotateCcw className="h-3 w-3" />
              مسح
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="back-to-filter-gateway-btn"
            onClick={onBackToGateway}
            className="h-7 rounded-xl border-primary/30 bg-primary/[0.05] px-2.5 text-[11px] font-bold text-primary hover:bg-primary/10 hover:text-primary"
          >
            <SlidersHorizontal className="h-3 w-3" />
            العودة لبوابة الفلاتر
          </Button>
        </div>
      </div>

      {/* Active Filter Summary Chips */}
      {summaryChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 border-t border-border/60 pt-2">
          <span className="text-[10px] font-bold text-muted-foreground ml-1">
            الفلاتر المطبّقة:
          </span>
          {summaryChips.map((chip) => (
            <span
              key={chip}
              className="inline-flex items-center rounded-full border border-primary/20 bg-primary/[0.06] px-2 py-0.5 text-[10px] font-bold text-foreground"
            >
              {chip}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
