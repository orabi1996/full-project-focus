import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../../integrations/supabase/client";
import { queryKeys, reportQueryKeys } from "../query/query-keys";
import { useAuth, type AuthRole } from "../auth/AuthContext";
import { useBootstrapData } from "../domains/bootstrap/use-bootstrap";


// ============================================================================
// 1. REPORT CATALOG & CORE INTERFACES
// ============================================================================

export type ReportCategory =
  | "employees"
  | "attendance"
  | "leaves"
  | "payroll"
  | "performance"
  | "recruitment"
  | "workforce"
  | "expenses"
  | "assets"
  | "documents"
  | "workflow";

export interface ReportCatalogItem {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  module: ReportCategory;
  categoryNameAr: string;
  categoryNameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  requiredRoles: AuthRole[];
  availableFilters: ("department" | "status" | "date_range" | "search")[];
  availableColumns: string[];
  defaultColumns: string[];
  exportFormats: ("csv" | "excel" | "pdf")[];
  isSensitive: boolean;
  drillDownCapability?: string;
  isActive: boolean;
  iconName: string;
}

export interface MetricCatalogItem {
  metricCode: string;
  nameAr: string;
  nameEn: string;
  businessDefinitionAr: string;
  businessDefinitionEn: string;
  sourceDomain: ReportCategory;
  sourceTables: string[];
  aggregationGrain: string;
  numerator?: string;
  denominator?: string;
  formula: string;
  timeDimension: string;
  applicableFilters: string[];
  owner: string;
  securityClassification: "Public" | "Internal" | "Confidential" | "Restricted";
  refreshBehavior: "realtime" | "hourly" | "daily_batch";
}

export interface ReportFilterState {
  departmentId?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  datePreset?: "today" | "last_7_days" | "current_month" | "prev_month" | "quarter" | "year" | "custom";
  [key: string]: unknown;
}

export interface ReportPaginationState {
  page: number;
  pageSize: number;
  [key: string]: unknown;
}

export interface ReportSortState {
  column: string;
  direction: "asc" | "desc";
  [key: string]: unknown;
}

export interface ExecutiveKpis {
  companyId: string;
  startDate: string;
  endDate: string;
  totalHeadcount: number;
  activeEmployees: number;
  saudiCount: number;
  expatCount: number;
  saudizationRate: number;
  nitaqatBand: "platinum" | "high_green" | "mid_green" | "low_green" | "red";
  newHires: number;
  turnoverCount: number;
  turnoverRate: number;
  attendanceRate: number;
  absenceCount: number;
  absenceRate: number;
  latenessCount: number;
  overtimeHours: number;
  leaveUtilizationDays: number;
  payrollCost: number;
  averageEmployeeCost: number;
  openPositions: number;
  openVacancies: number;
  recruitmentCandidates: number;
  offersCount: number;
  hiresCount: number;
  timeToFillDays: number;
  performanceReviewCompletion: number;
  averageRating: number;
  workforcePlanVariance: number;
  expenseCost: number;
  outstandingAssets: number;
  expiringDocuments: number;
  pendingApprovals: number;
  generatedAt: string;
}

export interface SavedReportFilter {
  id: string;
  companyId: string;
  userId: string;
  reportCode: string;
  nameAr: string;
  nameEn?: string;
  filters: ReportFilterState;
  selectedColumns?: string[];
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  isShared: boolean;
  createdAt: string;
}

export interface ReportDataResponse<T = Record<string, unknown>> {
  reportCode: string;
  companyId: string;
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  data: T[];
  sensitiveDataMasked: boolean;
}

// ============================================================================
// 2. GOVERNED METRIC CATALOG DEFINITIONS
// ============================================================================

export const METRIC_CATALOG: readonly MetricCatalogItem[] = [
  {
    metricCode: "HEADCOUNT_TOTAL",
    nameAr: "إجمالي القوى العاملة",
    nameEn: "Total Headcount",
    businessDefinitionAr: "العدد الكلي للموظفين المقيدين في سجل المنشأة باستثناء من أنهيت خدماتهم نهائياً.",
    businessDefinitionEn: "Total active and on-service employees registered excluding terminated records.",
    sourceDomain: "employees",
    sourceTables: ["public.employees"],
    aggregationGrain: "Legal Entity / Company",
    formula: "COUNT(*) FILTER (WHERE status != 'terminated')",
    timeDimension: "Snapshot at Effective Date",
    applicableFilters: ["department", "status", "location"],
    owner: "People Analytics",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "HEADCOUNT_ACTIVE",
    nameAr: "الموظفون على رأس العمل",
    nameEn: "Active Employees",
    businessDefinitionAr: "الموظفون الذين يؤدون مهامهم الفعلية وتصدر لهم رواتب نشطة دون إيقاف أو انقطاع.",
    businessDefinitionEn: "Employees actively on service with an active contractual status.",
    sourceDomain: "employees",
    sourceTables: ["public.employees"],
    aggregationGrain: "Department / Cost Center",
    formula: "COUNT(*) FILTER (WHERE status = 'active')",
    timeDimension: "Current State",
    applicableFilters: ["department", "job_title", "location"],
    owner: "People Operations",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "SAUDIZATION_RATE",
    nameAr: "نسبة التوطين (نطاقات)",
    nameEn: "Saudization Rate (Nitaqat)",
    businessDefinitionAr: "نسبة الموظفين السعوديين من إجمالي القوى العاملة النشطة المحسوبة وفق ضوابط وزارة الموارد البشرية.",
    businessDefinitionEn: "Percentage of Saudi national employees relative to total active workforce.",
    sourceDomain: "employees",
    sourceTables: ["public.employees"],
    aggregationGrain: "Company / Nitaqat Entity",
    numerator: "COUNT(saudi_employees)",
    denominator: "COUNT(active_employees)",
    formula: "(COUNT(saudi) / NULLIF(COUNT(active), 0)) * 100",
    timeDimension: "Daily Effective",
    applicableFilters: ["department", "location"],
    owner: "HR Compliance & Governance",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "NEW_HIRES",
    nameAr: "التعيينات والمنضمون الجدد",
    nameEn: "New Hires",
    businessDefinitionAr: "عدد الموظفين الذين بدأت مباشرتهم وتاريخ تعيينهم ضمن الفترة الزمنية المحددة.",
    businessDefinitionEn: "Number of newly onboarded employees within the specified reporting period.",
    sourceDomain: "employees",
    sourceTables: ["public.employees"],
    aggregationGrain: "Period (Month/Quarter/Year)",
    formula: "COUNT(*) FILTER (WHERE hire_date BETWEEN start_date AND end_date)",
    timeDimension: "Date Window",
    applicableFilters: ["department", "date_range", "recruiter"],
    owner: "Talent Acquisition",
    securityClassification: "Internal",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "TURNOVER_RATE",
    nameAr: "معدل دوران العمل",
    nameEn: "Turnover Rate",
    businessDefinitionAr: "نسبة حالات إنهاء الخدمة والاستقالات خلال الفترة المحددة بالنسبة لمتوسط القوى العاملة.",
    businessDefinitionEn: "Rate of employee attrition relative to average total headcount in period.",
    sourceDomain: "employees",
    sourceTables: ["public.employees"],
    aggregationGrain: "Period",
    numerator: "COUNT(terminated_in_period)",
    denominator: "AVG(headcount_in_period)",
    formula: "(COUNT(terminated) / NULLIF(COUNT(total_headcount), 0)) * 100",
    timeDimension: "Quarterly / Annual",
    applicableFilters: ["department", "date_range"],
    owner: "People Analytics",
    securityClassification: "Confidential",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "ATTENDANCE_RATE",
    nameAr: "معدل الحضور والانضباط",
    nameEn: "Attendance Rate",
    businessDefinitionAr: "نسبة سجلات الحضور الفعلي المسجلة مقارنة بإجمالي أيام العمل المجدولة في الورديات.",
    businessDefinitionEn: "Percentage of scheduled work days attended vs. rostered shifts.",
    sourceDomain: "attendance",
    sourceTables: ["public.attendance_records"],
    aggregationGrain: "Daily / Monthly",
    numerator: "COUNT(present_records)",
    denominator: "COUNT(total_rostered_records)",
    formula: "(COUNT(present) / NULLIF(COUNT(total_attendance), 0)) * 100",
    timeDimension: "Date Window",
    applicableFilters: ["department", "shift", "date_range"],
    owner: "Workforce Management",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "ABSENCE_RATE",
    nameAr: "معدل الغياب غير المبرر",
    nameEn: "Unexcused Absence Rate",
    businessDefinitionAr: "نسبة أيام الغياب غير المبرر وغير المرتبط بإجازة معتمدة إلى إجمالي الأيام المجدولة.",
    businessDefinitionEn: "Unexcused absence records percentage against scheduled working capacity.",
    sourceDomain: "attendance",
    sourceTables: ["public.attendance_records"],
    aggregationGrain: "Period",
    formula: "(COUNT(absent) / NULLIF(COUNT(total_attendance), 0)) * 100",
    timeDimension: "Date Window",
    applicableFilters: ["department", "date_range"],
    owner: "Workforce Management",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "OVERTIME_HOURS",
    nameAr: "ساعات العمل الإضافي المعتمدة",
    nameEn: "Approved Overtime Hours",
    businessDefinitionAr: "إجمالي ساعات العمل التي تجاوزت ساعات العمل النظامية والمعتمدة طبقاً للمادة 107 من نظام العمل.",
    businessDefinitionEn: "Total confirmed overtime hours beyond standard roster compliant with Art 107.",
    sourceDomain: "attendance",
    sourceTables: ["public.attendance_records"],
    aggregationGrain: "Monthly Payroll Cycle",
    formula: "SUM(GREATEST(0, worked_hours - 8.0))",
    timeDimension: "Date Window",
    applicableFilters: ["department", "date_range"],
    owner: "Payroll & Operations",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "LEAVE_UTILIZATION",
    nameAr: "معدل استهلاك الإجازات",
    nameEn: "Leave Utilization Days",
    businessDefinitionAr: "إجمالي أيام الإجازات السنوية والمستحقة التي تم استهلاكها فعلياً من قبل الموظفين.",
    businessDefinitionEn: "Total leave days approved and consumed across the organization.",
    sourceDomain: "leaves",
    sourceTables: ["public.requests"],
    aggregationGrain: "Monthly / Annual",
    formula: "SUM(days) FILTER (WHERE type = 'leave' AND status = 'approved')",
    timeDimension: "Date Window",
    applicableFilters: ["department", "leave_type", "date_range"],
    owner: "HR Operations",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "PAYROLL_COST",
    nameAr: "التكلفة الإجمالية للأجور والرواتب",
    nameEn: "Total Payroll & Labor Cost",
    businessDefinitionAr: "إجمالي تكاليف مسيرات الرواتب المعتمدة متضمنة الرواتب الأساسية، البدلات واشتراكات التأمينات (GOSI).",
    businessDefinitionEn: "Consolidated payroll expenditures including earnings, allowances, and employer GOSI.",
    sourceDomain: "payroll",
    sourceTables: ["public.payroll_runs", "public.payroll_details"],
    aggregationGrain: "Monthly Payroll Run",
    formula: "SUM(total_net_salary + total_employer_gosi)",
    timeDimension: "Payroll Period",
    applicableFilters: ["cost_center", "department", "payroll_run"],
    owner: "Finance & Payroll",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "EMPLOYEE_COST_AVG",
    nameAr: "متوسط تكلفة الموظف",
    nameEn: "Average Employee Cost",
    businessDefinitionAr: "متوسط التكلفة المالية للموظف الواحد خلال دورة الرواتب المعتمدة.",
    businessDefinitionEn: "Mean financial outlay per active employee during finalized payroll cycles.",
    sourceDomain: "payroll",
    sourceTables: ["public.payroll_runs", "public.employees"],
    aggregationGrain: "Monthly",
    numerator: "SUM(payroll_cost)",
    denominator: "COUNT(active_employees)",
    formula: "payroll_cost / NULLIF(active_employees, 0)",
    timeDimension: "Payroll Period",
    applicableFilters: ["department", "cost_center"],
    owner: "Finance & People Analytics",
    securityClassification: "Restricted",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "OPEN_VACANCIES",
    nameAr: "الشواغر الوظيفية المعتمدة",
    nameEn: "Open Vacancies",
    businessDefinitionAr: "عدد الشواغر المعتمدة ضمن ميزانية التوظيف الجاهزة للاستقطاب والتعيين.",
    businessDefinitionEn: "Total active unfilled positions approved for recruitment.",
    sourceDomain: "recruitment",
    sourceTables: ["public.job_openings"],
    aggregationGrain: "Company / Department",
    formula: "SUM(openings_count) FILTER (WHERE status = 'open')",
    timeDimension: "Current State",
    applicableFilters: ["department", "job_title"],
    owner: "Talent Acquisition",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "CANDIDATE_PIPELINE",
    nameAr: "المرشحون في مسار الاستقطاب",
    nameEn: "Candidates in Pipeline",
    businessDefinitionAr: "عدد المرشحين النشطين في مراحل الفرز، المقابلات، والتقييم قيد الإجراء.",
    businessDefinitionEn: "Active candidates progressing through recruitment stages.",
    sourceDomain: "recruitment",
    sourceTables: ["public.candidates"],
    aggregationGrain: "Requisition / Department",
    formula: "COUNT(*) FILTER (WHERE stage NOT IN ('rejected', 'hired'))",
    timeDimension: "Current State",
    applicableFilters: ["department", "stage", "job_opening"],
    owner: "Talent Acquisition",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "EXPENSE_TOTAL",
    nameAr: "إجمالي المصروفات والعهد المستردة",
    nameEn: "Total Expense Outlay",
    businessDefinitionAr: "مجموع مبالغ مطالبات العهد والمصروفات المعتمدة خلال الفترة المحددة.",
    businessDefinitionEn: "Sum of approved employee expense reimbursements in period.",
    sourceDomain: "expenses",
    sourceTables: ["public.expense_claims"],
    aggregationGrain: "Date Window",
    formula: "SUM(amount) FILTER (WHERE status = 'approved')",
    timeDimension: "Date Window",
    applicableFilters: ["category", "department", "date_range"],
    owner: "Finance & Accounts",
    securityClassification: "Confidential",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "OUTSTANDING_ASSETS",
    nameAr: "العهد والأصول المسندة",
    nameEn: "Outstanding Custody Assets",
    businessDefinitionAr: "عدد الأجهزة والمعدات التقنية المسلمة بعهدة الموظفين دون إخلاء طرف.",
    businessDefinitionEn: "Company hardware and equipment assigned to active employees.",
    sourceDomain: "assets",
    sourceTables: ["public.assets"],
    aggregationGrain: "Company",
    formula: "COUNT(*) FILTER (WHERE status = 'assigned')",
    timeDimension: "Current State",
    applicableFilters: ["category", "location"],
    owner: "IT & Admin Operations",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "DOCUMENTS_EXPIRING",
    nameAr: "الوثائق الحكومية المقاربة على الانتهاء",
    nameEn: "Expiring Employee Documents",
    businessDefinitionAr: "عدد الإقامات، جوازات السفر والتأمينات الطبية التي تنتهي خلال الـ 60 يوماً القادمة.",
    businessDefinitionEn: "Count of employee compliance documents expiring within the next 60 days.",
    sourceDomain: "documents",
    sourceTables: ["public.employee_documents"],
    aggregationGrain: "Company",
    formula: "COUNT(*) FILTER (WHERE expiry_date BETWEEN CURRENT_DATE AND (CURRENT_DATE + 60))",
    timeDimension: "Rolling 60 Days",
    applicableFilters: ["document_type", "department"],
    owner: "Government Relations & HR",
    securityClassification: "Confidential",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "SUCCESSION_COVERAGE_RATE",
    nameAr: "معدل تغطية التعاقب للوظائف الحرجة",
    nameEn: "Succession Coverage Rate",
    businessDefinitionAr: "نسبة الوظائف والقيادات الحرجة التي لديها مرشح تعاقب واحد على الأقل معتمد.",
    businessDefinitionEn: "Percentage of critical roles with at least one approved succession candidate.",
    sourceDomain: "workforce",
    sourceTables: ["public.critical_roles", "public.succession_plans", "public.succession_candidates"],
    aggregationGrain: "Company",
    numerator: "COUNT(DISTINCT sp.job_position_id) FILTER (WHERE sc.id IS NOT NULL)",
    denominator: "COUNT(cr.id) FILTER (WHERE cr.is_active = true)",
    formula: "(COUNT(roles_with_successors) / NULLIF(COUNT(critical_roles), 0)) * 100",
    timeDimension: "Current State",
    applicableFilters: ["department", "criticality_tier"],
    owner: "Talent & Succession Committee",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "BENCH_STRENGTH_RATE",
    nameAr: "قوة مقاعد البدلاء (جاهز فوراً)",
    nameEn: "Bench Strength Rate",
    businessDefinitionAr: "نسبة الوظائف الحرجة التي تملك مرشح تعاقب جاهز للاستلام الفوري دون انقطاع.",
    businessDefinitionEn: "Percentage of critical roles with ready-now successor candidates.",
    sourceDomain: "workforce",
    sourceTables: ["public.critical_roles", "public.succession_plans", "public.succession_candidates"],
    aggregationGrain: "Company",
    numerator: "COUNT(DISTINCT sp.job_position_id) FILTER (WHERE sc.readiness_timeline = 'ready_now')",
    denominator: "COUNT(cr.id) FILTER (WHERE cr.is_active = true)",
    formula: "(COUNT(roles_with_ready_now) / NULLIF(COUNT(critical_roles), 0)) * 100",
    timeDimension: "Current State",
    applicableFilters: ["department", "criticality_tier"],
    owner: "Executive Leadership & HR",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "HIGH_POTENTIAL_COUNT",
    nameAr: "إجمالي المواهب عالية الإمكانيات (HiPo)",
    nameEn: "High Potential Talent Count",
    businessDefinitionAr: "عدد الموظفين المصنفين في فئة الإمكانيات العالية (خلايا 1A, 2A, 3A في مصفوفة 9-Box).",
    businessDefinitionEn: "Count of active employees categorized as High Potential in talent calibrations.",
    sourceDomain: "performance",
    sourceTables: ["public.talent_assessments"],
    aggregationGrain: "Company / Cycle",
    formula: "COUNT(DISTINCT employee_id) FILTER (WHERE potential_rating = 'high' OR calibrated_potential_rating = 'high')",
    timeDimension: "Latest Cycle",
    applicableFilters: ["department", "grade", "cycle_id"],
    owner: "Talent Management",
    securityClassification: "Confidential",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "INTERNAL_MOBILITY_HIRES",
    nameAr: "شواغر منجزة عبر التنقل الداخلي",
    nameEn: "Internal Mobility Fills",
    businessDefinitionAr: "عدد الفرص والشواغر الوظيفية التي تم شغلها بنجاح عبر التعيين والتنقل الداخلي للموظفين.",
    businessDefinitionEn: "Count of internal opportunities successfully filled by internal mobility placements.",
    sourceDomain: "workforce",
    sourceTables: ["public.internal_opportunities", "public.internal_applications"],
    aggregationGrain: "Period",
    formula: "COUNT(*) FILTER (WHERE status = 'selected' AND movement_id IS NOT NULL)",
    timeDimension: "Period",
    applicableFilters: ["department", "opportunity_type"],
    owner: "Internal Mobility & Career Development",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "SURVEY_PARTICIPATION_RATE",
    nameAr: "معدل المشاركة في استبيانات الارتباط",
    nameEn: "Survey Participation Rate",
    businessDefinitionAr: "نسبة الموظفين الذين أكملوا الاستبيان مقارنة بإجمالي الموظفين المؤهلين والمستهدفين.",
    businessDefinitionEn: "Percentage of targeted eligible employees who completed the engagement/pulse survey.",
    sourceDomain: "performance",
    sourceTables: ["public.survey_participants", "public.survey_instances"],
    aggregationGrain: "Survey / Period",
    numerator: "COUNT(*) FILTER (WHERE participation_status = 'completed')",
    denominator: "COUNT(*)",
    formula: "(COUNT(completed) / NULLIF(COUNT(eligible), 0)) * 100",
    timeDimension: "Survey Cycle",
    applicableFilters: ["department", "survey_type"],
    owner: "People Experience & Engagement",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "ENGAGEMENT_SCORE",
    nameAr: "المعدل العام للارتباط الوظيفي",
    nameEn: "Overall Engagement Score",
    businessDefinitionAr: "المتوسط المرجح لدرجات الرضا والارتباط عبر كافة محاور الاستبيان (مقياس 0-100).",
    businessDefinitionEn: "Weighted average favorability and satisfaction score across all survey dimensions (0-100).",
    sourceDomain: "performance",
    sourceTables: ["public.survey_responses", "public.survey_result_snapshots"],
    aggregationGrain: "Survey / Company",
    formula: "AVG(dim_score)",
    timeDimension: "Survey Cycle",
    applicableFilters: ["department", "dimension"],
    owner: "HR & Leadership",
    securityClassification: "Confidential",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "ENPS",
    nameAr: "مؤشر ولاء الموظفين (eNPS)",
    nameEn: "Employee Net Promoter Score",
    businessDefinitionAr: "مؤشر ولاء الموظفين وترشيح المنشأة (% المروجون 9-10 ناقص % المنتقدون 0-6).",
    businessDefinitionEn: "Employee willingness to recommend the workplace (% Promoters - % Detractors).",
    sourceDomain: "performance",
    sourceTables: ["public.survey_responses", "public.survey_result_snapshots"],
    aggregationGrain: "Survey / Company",
    formula: "((COUNT(promoters) - COUNT(detractors)) / NULLIF(COUNT(enps_responses), 0)) * 100",
    timeDimension: "Survey Cycle",
    applicableFilters: ["department"],
    owner: "Executive Leadership & HR",
    securityClassification: "Confidential",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "FAVORABILITY_RATE",
    nameAr: "نسبة الاستجابات الإيجابية (Favorability)",
    nameEn: "Favorability Rate",
    businessDefinitionAr: "نسبة الإجابات الإيجابية (موافق / موافق بشدة) من إجمالي الإجابات المسجلة.",
    businessDefinitionEn: "Percentage of favorable ratings (4 or 5 on 5-point Likert) across survey questions.",
    sourceDomain: "performance",
    sourceTables: ["public.survey_responses"],
    aggregationGrain: "Question / Dimension",
    formula: "(COUNT(ratings >= 4) / NULLIF(COUNT(all_ratings), 0)) * 100",
    timeDimension: "Survey Cycle",
    applicableFilters: ["department", "category"],
    owner: "People Analytics",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "ACTION_PLAN_COMPLETION_RATE",
    nameAr: "معدل إنجاز خطط عمل تحسين الارتباط",
    nameEn: "Action Plan Completion Rate",
    businessDefinitionAr: "نسبة مبادرات وخطط تحسين بيئة العمل المنفذة بنجاح في الموعد المحدد.",
    businessDefinitionEn: "Percentage of post-survey action plans and tasks successfully achieved.",
    sourceDomain: "workforce",
    sourceTables: ["public.engagement_action_plans"],
    aggregationGrain: "Company",
    formula: "(COUNT(status = 'completed') / NULLIF(COUNT(*), 0)) * 100",
    timeDimension: "Annual / Rolling",
    applicableFilters: ["department", "dimension"],
    owner: "Organizational Development",
    securityClassification: "Internal",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "RECOGNITION_PARTICIPATION_RATE",
    nameAr: "معدل المشاركة في التقدير المتبادل",
    nameEn: "Peer Recognition Participation Rate",
    businessDefinitionAr: "نسبة الموظفين الذين أرسلوا أو استقبلوا بطاقات شكر وتقدير خلال الفترة.",
    businessDefinitionEn: "Percentage of employees actively giving or receiving peer recognition.",
    sourceDomain: "employees",
    sourceTables: ["public.employee_recognitions"],
    aggregationGrain: "Monthly",
    formula: "(COUNT(DISTINCT active_recognizers) / NULLIF(COUNT(active_employees), 0)) * 100",
    timeDimension: "Monthly",
    applicableFilters: ["department"],
    owner: "Culture & Internal Comms",
    securityClassification: "Public",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "EMPLOYEES_RECOGNIZED_RATE",
    nameAr: "نسبة الموظفين المشمولين بالتكريم",
    nameEn: "Employees Recognized Rate",
    businessDefinitionAr: "نسبة الموظفين الذين تلقوا شكر أو شارة تقديرية واحدة على الأقل خلال العام.",
    businessDefinitionEn: "Proportion of workforce receiving at least one peer or manager recognition in period.",
    sourceDomain: "employees",
    sourceTables: ["public.employee_recognitions"],
    aggregationGrain: "Yearly",
    formula: "(COUNT(DISTINCT recipient_id) / NULLIF(COUNT(active_employees), 0)) * 100",
    timeDimension: "Year to Date",
    applicableFilters: ["department"],
    owner: "People Experience",
    securityClassification: "Public",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "OPEN_ER_CASES",
    nameAr: "القضايا العمالية المفتوحة",
    nameEn: "Open ER Cases",
    businessDefinitionAr: "العدد الإجمالي لقضايا العمل والشكاوى والتظلمات التي لا تزال قيد التحقيق أو المراجعة.",
    businessDefinitionEn: "Total active Employee Relations cases, grievances, and misconduct files pending resolution.",
    sourceDomain: "workflow",
    sourceTables: ["public.er_cases"],
    aggregationGrain: "Legal Entity / Company",
    formula: "COUNT(*) FILTER (WHERE status NOT IN ('resolved', 'closed', 'cancelled'))",
    timeDimension: "Realtime Snapshot",
    applicableFilters: ["severity", "case_type", "status"],
    owner: "Employee Relations & Legal",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "AVERAGE_CASE_RESOLUTION_DAYS",
    nameAr: "متوسط أيام إغلاق القضايا",
    nameEn: "Average Case Resolution Days",
    businessDefinitionAr: "متوسط المدة الزمنية المستغرقة من قيد الشكوى أو الواقعة حتى صدور القرار النهائي.",
    businessDefinitionEn: "Average elapsed days from case creation to resolution across all resolved matters.",
    sourceDomain: "workflow",
    sourceTables: ["public.er_cases"],
    aggregationGrain: "Company / Month",
    formula: "AVG(EXTRACT(DAY FROM (resolved_at - created_at)))",
    timeDimension: "Monthly Rolling",
    applicableFilters: ["case_type", "severity"],
    owner: "Employee Relations",
    securityClassification: "Internal",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "CASE_SLA_BREACH_RATE",
    nameAr: "معدل تجاوز مهلة حل القضايا (SLA Breach)",
    nameEn: "Case SLA Breach Rate",
    businessDefinitionAr: "نسبة القضايا التي تجاوزت المدة النظامية المحددة للبت والإغلاق.",
    businessDefinitionEn: "Percentage of cases unresolved past their statutory or policy target due date.",
    sourceDomain: "workflow",
    sourceTables: ["public.er_cases"],
    aggregationGrain: "Company",
    formula: "(COUNT(is_sla_breached = true) / NULLIF(COUNT(*), 0)) * 100",
    timeDimension: "Monthly",
    applicableFilters: ["severity", "case_type"],
    owner: "People Operations & Governance",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "GRIEVANCE_RESOLUTION_RATE",
    nameAr: "معدل البت في تظلمات الموظفين",
    nameEn: "Grievance Resolution Rate",
    businessDefinitionAr: "نسبة تظلمات الموظفين المعالجة والمحسومة نهائياً من إجمالي التظلمات المقيدة.",
    businessDefinitionEn: "Proportion of formal employee grievances investigated and resolved.",
    sourceDomain: "workflow",
    sourceTables: ["public.er_cases"],
    aggregationGrain: "Company",
    formula: "(COUNT(status IN ('resolved', 'closed') AND case_type = 'grievance') / NULLIF(COUNT(case_type = 'grievance'), 0)) * 100",
    timeDimension: "Quarterly",
    applicableFilters: ["department"],
    owner: "Employee Relations",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "APPEAL_RATE",
    nameAr: "معدل الاستئناف على القرارات التأديبية",
    nameEn: "Disciplinary Appeal Rate",
    businessDefinitionAr: "نسبة القرارات التأديبية التي تقدم الموظفون بطلبات استئناف وتظلم ضدها.",
    businessDefinitionEn: "Percentage of official disciplinary decisions appealed by employees.",
    sourceDomain: "workflow",
    sourceTables: ["public.er_case_decisions", "public.er_case_appeals"],
    aggregationGrain: "Company / Year",
    formula: "(COUNT(DISTINCT decision_id IN er_case_appeals) / NULLIF(COUNT(DISTINCT er_case_decisions.id), 0)) * 100",
    timeDimension: "Annual",
    applicableFilters: ["decision_type"],
    owner: "Appeals Committee",
    securityClassification: "Restricted",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "CORRECTIVE_ACTION_COMPLETION_RATE",
    nameAr: "معدل إنجاز خطط التصحيح السلوكي (CAP)",
    nameEn: "Corrective Action Plan Completion Rate",
    businessDefinitionAr: "نسبة خطط التطوير السلوكي المكتملة بنجاح وفق التقييم النهائي للمشرف.",
    businessDefinitionEn: "Percentage of Corrective Action Plans successfully completed by employees.",
    sourceDomain: "workflow",
    sourceTables: ["public.er_corrective_action_plans"],
    aggregationGrain: "Company",
    formula: "(COUNT(status = 'completed') / NULLIF(COUNT(*), 0)) * 100",
    timeDimension: "Annual",
    applicableFilters: ["department"],
    owner: "Organizational Development & ER",
    securityClassification: "Internal",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "AVERAGE_COMPA_RATIO",
    nameAr: "متوسط نسبة التنافسية (Compa-Ratio)",
    nameEn: "Average Compa Ratio",
    businessDefinitionAr: "متوسط نسبة الراتب الأساسي الفعلي للموظفين مقارنة بنقطة منتصف نطاق الراتب المعتمد.",
    businessDefinitionEn: "Average ratio of employee actual basic salary to the approved salary range midpoint.",
    sourceDomain: "payroll",
    sourceTables: ["public.employee_compensation_packages", "public.salary_ranges"],
    aggregationGrain: "Company / Grade / Department",
    formula: "AVG((basic_salary / midpoint_salary) * 100)",
    timeDimension: "Monthly Snapshot",
    applicableFilters: ["department", "grade", "country"],
    owner: "Compensation & Benefits",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "EMPLOYEES_BELOW_RANGE_RATE",
    nameAr: "نسبة الموظفين دون الحد الأدنى لنطاق الراتب",
    nameEn: "Employees Below Salary Range Rate",
    businessDefinitionAr: "نسبة الموظفين الذين تقل رواتبهم الأساسية عن الحد الأدنى لنطاق الدرجة الوظيفية.",
    businessDefinitionEn: "Percentage of employees whose basic salary is below the minimum of their grade salary range.",
    sourceDomain: "payroll",
    sourceTables: ["public.employee_compensation_packages"],
    aggregationGrain: "Company",
    formula: "(COUNT(range_status = 'below_minimum') / NULLIF(COUNT(*), 0)) * 100",
    timeDimension: "Monthly Snapshot",
    applicableFilters: ["department", "grade"],
    owner: "Compensation & Benefits",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "EMPLOYEES_ABOVE_RANGE_RATE",
    nameAr: "نسبة الموظفين أعلى من الحد الأقصى لنطاق الراتب",
    nameEn: "Employees Above Salary Range Rate",
    businessDefinitionAr: "نسبة الموظفين الذين تتجاوز رواتبهم الأساسية الحد الأقصى المعتمد لنطاق الدرجة الوظيفية.",
    businessDefinitionEn: "Percentage of employees whose basic salary exceeds the maximum of their grade salary range.",
    sourceDomain: "payroll",
    sourceTables: ["public.employee_compensation_packages"],
    aggregationGrain: "Company",
    formula: "(COUNT(range_status = 'above_maximum') / NULLIF(COUNT(*), 0)) * 100",
    timeDimension: "Monthly Snapshot",
    applicableFilters: ["department", "grade"],
    owner: "Compensation & Benefits",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "AVERAGE_MERIT_INCREASE",
    nameAr: "متوسط نسبة زيادة الجدارة والاستحقاق",
    nameEn: "Average Merit Increase Percentage",
    businessDefinitionAr: "متوسط نسبة الزيادة الممنوحة للموظفين في دورة المراجعة السنوية.",
    businessDefinitionEn: "Average percentage salary increase awarded across the annual review cycle.",
    sourceDomain: "payroll",
    sourceTables: ["public.compensation_review_recommendations"],
    aggregationGrain: "Cycle / Department",
    formula: "AVG(calibrated_increase_percentage)",
    timeDimension: "Annual",
    applicableFilters: ["cycle_id", "department"],
    owner: "Compensation & Benefits",
    securityClassification: "Restricted",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "COMPENSATION_REVIEW_BUDGET_UTILIZATION",
    nameAr: "معدل استهلاك ميزانية مراجعة الرواتب",
    nameEn: "Compensation Review Budget Utilization",
    businessDefinitionAr: "نسبة المبالغ الإجمالية المعتمدة للزيادات مقارنة بالميزانية المرصودة للدورة.",
    businessDefinitionEn: "Percentage of approved salary increase expenditures against allocated review budget.",
    sourceDomain: "payroll",
    sourceTables: ["public.compensation_review_cycles"],
    aggregationGrain: "Review Cycle",
    formula: "(total_approved_increase / NULLIF(allocated_budget, 0)) * 100",
    timeDimension: "Cycle Snapshot",
    applicableFilters: ["cycle_id"],
    owner: "Finance & HR",
    securityClassification: "Restricted",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "BENEFIT_ENROLLMENT_RATE",
    nameAr: "معدل تغطية والتسجيل في المزايا المؤسسية",
    nameEn: "Benefit Enrollment Rate",
    businessDefinitionAr: "نسبة الموظفين النشطين المسجلين في خطة واحدة على الأقل من خطط المزايا أو التأمين.",
    businessDefinitionEn: "Percentage of active employees enrolled in at least one corporate benefit or health plan.",
    sourceDomain: "payroll",
    sourceTables: ["public.employee_benefit_enrollments", "public.employees"],
    aggregationGrain: "Company",
    formula: "(COUNT(DISTINCT employee_id IN benefit_enrollments) / NULLIF(COUNT(DISTINCT employees.id), 0)) * 100",
    timeDimension: "Monthly Snapshot",
    applicableFilters: ["category_id", "tier_level"],
    owner: "Compensation & Benefits",
    securityClassification: "Internal",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "TOTAL_REWARDS_COST",
    nameAr: "إجمالي تكلفة المكافآت والمزايا الشاملة",
    nameEn: "Total Rewards Investment Cost",
    businessDefinitionAr: "المجموع الكلي السنوي للرواتب الأساسية والبدلات والمكافآت وتكاليف التأمين وحصة التأمينات الاجتماعية.",
    businessDefinitionEn: "Total annual employer investment across base pay, allowances, variable pay, benefits and statutory social insurance.",
    sourceDomain: "payroll",
    sourceTables: ["public.total_rewards_snapshots"],
    aggregationGrain: "Company / Year",
    formula: "SUM(total_employer_value_annual)",
    timeDimension: "Annual",
    applicableFilters: ["department", "grade"],
    owner: "Executive Leadership & Finance",
    securityClassification: "Restricted",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "VARIABLE_PAY_COST",
    nameAr: "إجمالي تكلفة الحوافز والمكافآت المتغيرة",
    nameEn: "Total Variable Pay Expenditure",
    businessDefinitionAr: "إجمالي مبالغ الحوافز السنوية والعمولات ومكافآت الأداء المصروفة للموظفين.",
    businessDefinitionEn: "Total annual disbursements for performance bonuses, sales incentives, and variable awards.",
    sourceDomain: "payroll",
    sourceTables: ["public.variable_pay_awards"],
    aggregationGrain: "Company / Cycle",
    formula: "SUM(final_award_amount) FILTER (WHERE status = 'approved')",
    timeDimension: "Annual",
    applicableFilters: ["plan_type", "department"],
    owner: "Compensation & Benefits",
    securityClassification: "Restricted",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "TOTAL_SOCIAL_INSURANCE_CONTRIBUTIONS",
    nameAr: "إجمالي اشتراكات التأمينات الاجتماعية والتقاعد",
    nameEn: "Total Statutory Social Insurance Contributions",
    businessDefinitionAr: "المجموع الكلي لاشتراكات التأمينات الاجتماعية المحسوبة (حصة الموظف وحصة المنشأة) لجميع الدول.",
    businessDefinitionEn: "Total aggregated statutory social insurance and pension contributions across all operating countries.",
    sourceDomain: "payroll",
    sourceTables: ["public.social_insurance_profiles", "public.payroll_details"],
    aggregationGrain: "Company / Country / Month",
    formula: "SUM(employee_si_contribution + employer_si_contribution)",
    timeDimension: "Monthly Snapshot",
    applicableFilters: ["country_code", "department"],
    owner: "Statutory Payroll & Compliance",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "TOTAL_PAYROLL_TAX_WITHHELD",
    nameAr: "إجمالي ضريبة كسب العمل المستقطعة (مصر)",
    nameEn: "Total Payroll Tax Withheld",
    businessDefinitionAr: "إجمالي المبالغ المستقطعة كضريبة كسب عمل على المرتبات وما في حكمها وفق الشرائح التصاعدية المعتمدة.",
    businessDefinitionEn: "Total progressive personal income tax withheld from employment earnings.",
    sourceDomain: "payroll",
    sourceTables: ["public.statutory_tax_brackets", "public.payroll_details"],
    aggregationGrain: "Company / Month",
    formula: "SUM(tax_withheld)",
    timeDimension: "Monthly Snapshot",
    applicableFilters: ["country_code", "department"],
    owner: "Statutory Payroll & Tax",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "WPS_COMPLIANCE_RATE",
    nameAr: "نسبة مطابقة والامتثال لنظام حماية الأجور (WPS)",
    nameEn: "Wage Protection System Compliance Rate",
    businessDefinitionAr: "نسبة الموظفين الذين تم تحويل رواتبهم عبر دفعات حماية الأجور المعتمدة دون ملاحظات أو أخطاء بنكية.",
    businessDefinitionEn: "Percentage of employees successfully processed through certified WPS batches without validation errors.",
    sourceDomain: "payroll",
    sourceTables: ["public.wps_batches", "public.wps_batch_records"],
    aggregationGrain: "Company / Country",
    formula: "(COUNT(validation_status = 'valid') / NULLIF(COUNT(*), 0)) * 100",
    timeDimension: "Monthly",
    applicableFilters: ["country_code", "status"],
    owner: "Compliance & Banking Operations",
    securityClassification: "Internal",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "STATUTORY_COMPLIANCE_SCORE",
    nameAr: "مؤشر الجاهزية والامتثال القانوني الشامل",
    nameEn: "Overall Statutory Compliance Score",
    businessDefinitionAr: "مؤشر يعكس مدى استيفاء متطلبات التأمينات، الآيبان، الهويات الوطنية، وغياب موانع إقفال مسيرات الرواتب.",
    businessDefinitionEn: "Composite index reflecting completeness of statutory IDs, IBANs, and clearance of pre-close blockers.",
    sourceDomain: "workflow",
    sourceTables: ["public.statutory_compliance_checks"],
    aggregationGrain: "Company / Country",
    formula: "CASE WHEN COUNT(check_type = 'BLOCK') = 0 THEN 100 ELSE GREATEST(0, 100 - (COUNT(check_type = 'BLOCK') * 20)) END",
    timeDimension: "Realtime",
    applicableFilters: ["country_code"],
    owner: "Enterprise Risk & Compliance",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "AI_REQUEST_VOLUME",
    nameAr: "إجمالي استعلامات مساعد MadarX الذكي",
    nameEn: "MadarX AI Copilot Query Volume",
    businessDefinitionAr: "المجموع الكلي للاستعلامات والأسئلة المعالجة عبر مساعد MadarX الذكي خلال الفترة.",
    businessDefinitionEn: "Total count of queries and interactions processed by MadarX AI Copilot.",
    sourceDomain: "workflow",
    sourceTables: ["public.ai_usage", "public.ai_conversations"],
    aggregationGrain: "Company / Month",
    formula: "COUNT(*)",
    timeDimension: "Monthly",
    applicableFilters: ["department"],
    owner: "Enterprise AI & Operations",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "AI_TOOL_SUCCESS_RATE",
    nameAr: "معدل نجاح تنفيذ أدوات الذكاء الاصطناعي",
    nameEn: "AI Tool Execution Success Rate",
    businessDefinitionAr: "نسبة استدعاءات الأدوات والعمليات المؤتمتة المنفذة بنجاح دون أخطاء برمجية أو حظر أمني.",
    businessDefinitionEn: "Percentage of governed AI tool invocations executed successfully without error.",
    sourceDomain: "workflow",
    sourceTables: ["public.ai_tool_calls"],
    aggregationGrain: "Company",
    formula: "(COUNT(execution_status = 'executed') / NULLIF(COUNT(*), 0)) * 100",
    timeDimension: "Monthly",
    applicableFilters: ["tool_name"],
    owner: "Enterprise AI & Architecture",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "AI_USAGE_COST_USD",
    nameAr: "إجمالي تكلفة استهلاك الذكاء الاصطناعي ($)",
    nameEn: "Total AI Token Expenditure (USD)",
    businessDefinitionAr: "المجموع الكلي لاستهلاك التوكنات والتكلفة المالية المقدرة بالدولار الأمريكي.",
    businessDefinitionEn: "Total aggregated cost of AI model tokens consumed in USD.",
    sourceDomain: "payroll",
    sourceTables: ["public.ai_usage"],
    aggregationGrain: "Company / Month",
    formula: "SUM(estimated_cost)",
    timeDimension: "Monthly",
    applicableFilters: ["provider", "model"],
    owner: "Enterprise Technology & Finance",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "AI_PROACTIVE_INSIGHTS_COUNT",
    nameAr: "عدد الرؤى والتنبيهات الاستباقية النشطة",
    nameEn: "Active Proactive AI Insights Count",
    businessDefinitionAr: "إجمالي التنبيهات المؤسسية المرصودة نظامياً دون اختلاق (فترة التجربة، انتهاء الوثائق، مخاطر التعاقب).",
    businessDefinitionEn: "Total count of active, un-snoozed factual insights and alerts requiring manager attention.",
    sourceDomain: "workforce",
    sourceTables: ["public.ai_insights"],
    aggregationGrain: "Company",
    formula: "COUNT(status = 'active')",
    timeDimension: "Realtime",
    applicableFilters: ["category", "severity"],
    owner: "Organizational Effectiveness",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "STATUTORY_COMPLIANCE_RATE",
    nameAr: "معدل الامتثال القانوني متعدد الدول",
    nameEn: "Multi-Country Statutory Compliance Rate",
    businessDefinitionAr: "نسبة الموظفين والمسيرات المستوفية لكافة المتطلبات القانونية والضريبية والتأمينية في الدول الخمس.",
    businessDefinitionEn: "Percentage of employee profiles and payroll runs passing all country-specific statutory checks.",
    sourceDomain: "payroll",
    sourceTables: ["public.statutory_compliance_checks", "public.employee_statutory_profiles"],
    aggregationGrain: "Company / Country / Legal Entity",
    formula: "(COUNT(compliant_records) / NULLIF(COUNT(total_records), 0)) * 100",
    timeDimension: "Monthly Snapshot",
    applicableFilters: ["country_code", "department"],
    owner: "Statutory Compliance & Governance",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "WPS_VALIDATION_SUCCESS_RATE",
    nameAr: "نسبة نجاح التحقق من دفعات حماية الأجور",
    nameEn: "WPS Batch Validation Success Rate",
    businessDefinitionAr: "نسبة سجلات دفعات حماية الأجور المجتازة لفحص الآيبان والهوية وصافي الراتب من أول مرة.",
    businessDefinitionEn: "Percentage of WPS salary file records passing pre-export validation without errors.",
    sourceDomain: "payroll",
    sourceTables: ["public.wps_batches", "public.wps_batch_records"],
    aggregationGrain: "Company / Country / Payroll Run",
    formula: "(COUNT(*) FILTER (WHERE validation_status = 'valid') / NULLIF(COUNT(*), 0)) * 100",
    timeDimension: "Payroll Period",
    applicableFilters: ["country_code", "status"],
    owner: "Payroll & Banking Operations",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "MISSING_IDENTIFIER_RATE",
    nameAr: "نسبة نقص المعرفات والهويات النظامية",
    nameEn: "Missing Statutory Identifier Rate",
    businessDefinitionAr: "نسبة الموظفين النشطين الذين تنقصهم أرقام الهوية الوطنية أو الإقامة أو QID أو CPR أو الرقم المدني أو التأميني.",
    businessDefinitionEn: "Percentage of active employees missing mandatory country-specific national or social insurance IDs.",
    sourceDomain: "employees",
    sourceTables: ["public.employees", "public.employee_statutory_profiles"],
    aggregationGrain: "Company / Country",
    formula: "(COUNT(*) FILTER (WHERE residency_or_national_id IS NULL) / NULLIF(COUNT(*), 0)) * 100",
    timeDimension: "Realtime Snapshot",
    applicableFilters: ["country_code", "department"],
    owner: "People Operations & Compliance",
    securityClassification: "Confidential",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "EXPIRED_DOCUMENT_RATE",
    nameAr: "نسبة الوثائق والإقامات المنتهية",
    nameEn: "Expired Statutory Document Rate",
    businessDefinitionAr: "نسبة الوثائق الرسمية وتصاريح العمل والإقامات المنتهية الصلاحية مقارنة بإجمالي الوثائق النشطة.",
    businessDefinitionEn: "Percentage of employee residency, work permit, and statutory documents past expiry date.",
    sourceDomain: "documents",
    sourceTables: ["public.employee_documents"],
    aggregationGrain: "Company / Country",
    formula: "(COUNT(*) FILTER (WHERE expiry_date < CURRENT_DATE) / NULLIF(COUNT(*), 0)) * 100",
    timeDimension: "Daily Rolling",
    applicableFilters: ["country_code", "document_type"],
    owner: "Government Relations",
    securityClassification: "Confidential",
    refreshBehavior: "daily_batch",
  },
  {
    metricCode: "STATUTORY_EMPLOYER_COST",
    nameAr: "إجمالي التكلفة النظامية لصاحب العمل",
    nameEn: "Total Statutory Employer Contribution Cost",
    businessDefinitionAr: "إجمالي حصة المنشأة في التأمينات الاجتماعية، التقاعد، ساند، إصابات العمل، وصندوق الطوارئ.",
    businessDefinitionEn: "Total employer statutory contributions across GOSI, NOSI, GRSIA, SPF, and SIO schemes.",
    sourceDomain: "payroll",
    sourceTables: ["public.payroll_statutory_snapshots", "public.payroll_details"],
    aggregationGrain: "Company / Country / Month",
    formula: "SUM(employer_social_insurance)",
    timeDimension: "Payroll Period",
    applicableFilters: ["country_code", "department"],
    owner: "Finance & Payroll",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "STATUTORY_EMPLOYEE_DEDUCTION",
    nameAr: "إجمالي الاستقطاعات النظامية من الموظفين",
    nameEn: "Total Statutory Employee Deductions",
    businessDefinitionAr: "مجموع حصة الموظف في التأمينات الاجتماعية وضريبة كسب العمل وصندوق تكريم الشهداء والتعطل.",
    businessDefinitionEn: "Total statutory deductions withheld from employees for social insurance and income tax.",
    sourceDomain: "payroll",
    sourceTables: ["public.payroll_statutory_snapshots", "public.payroll_details"],
    aggregationGrain: "Company / Country / Month",
    formula: "SUM(employee_social_insurance + monthly_income_tax)",
    timeDimension: "Payroll Period",
    applicableFilters: ["country_code", "department"],
    owner: "Finance & Payroll",
    securityClassification: "Restricted",
    refreshBehavior: "realtime",
  },
  {
    metricCode: "LOCALIZATION_EXCEPTION_COUNT",
    nameAr: "عدد استثناءات وموانع الامتثال المحلي",
    nameEn: "Localization Compliance Exception Count",
    businessDefinitionAr: "العدد الإجمالي لموانع واستثناءات الامتثال المفتوحة عبر محركات الدول الخمس.",
    businessDefinitionEn: "Total open localization compliance blockers and warnings across all active country packs.",
    sourceDomain: "workflow",
    sourceTables: ["public.localization_compliance_exceptions", "public.statutory_compliance_checks"],
    aggregationGrain: "Company / Country",
    formula: "COUNT(*) FILTER (WHERE resolution_status = 'open')",
    timeDimension: "Realtime Snapshot",
    applicableFilters: ["country_code", "severity"],
    owner: "Enterprise Risk & Compliance",
    securityClassification: "Internal",
    refreshBehavior: "realtime",
  },
];

// ============================================================================
// 3. CANONICAL REPORT CATALOG DEFINITIONS (ALL 11 DOMAINS COVERED)
// ============================================================================

export const REPORT_CATALOG: readonly ReportCatalogItem[] = [
  // --------------------------------------------------------------------------
  // 1. Employee Master & Workforce Group
  // --------------------------------------------------------------------------
  {
    id: "rep-emp-dir",
    code: "EMP_DIR",
    nameAr: "دليل الموظفين الموحد",
    nameEn: "Employee Directory",
    module: "employees",
    categoryNameAr: "شؤون الموظفين",
    categoryNameEn: "Employees",
    descriptionAr: "بيانات الموظفين العامة، الأرقام الوظيفية، المسميات والإدارات وحالات الخدمة.",
    descriptionEn: "Comprehensive directory of active and onboarded workforce members.",
    requiredRoles: ["super_admin", "hr_manager", "payroll_officer", "attendance_officer", "finance_officer", "line_manager", "auditor"],
    availableFilters: ["department", "status", "search"],
    availableColumns: ["employee_no", "full_name_ar", "department_name_ar", "job_title_ar", "status", "hire_date", "nationality"],
    defaultColumns: ["employee_no", "full_name_ar", "department_name_ar", "job_title_ar", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "employees",
    isActive: true,
    iconName: "badge",
  },
  {
    id: "rep-emp-master",
    code: "EMP_MASTER",
    nameAr: "سجل بيانات الموظفين والرواتب التعاقدية",
    nameEn: "Employee Master & Compensation",
    module: "employees",
    categoryNameAr: "شؤون الموظفين",
    categoryNameEn: "Employees",
    descriptionAr: "الملف الموحد الشامل متضمناً الراتب الأساسي، البدلات، الهوية والبيانات المالية.",
    descriptionEn: "Master employee records with detailed salary and contractual parameters.",
    requiredRoles: ["super_admin", "hr_manager", "payroll_officer", "finance_officer"],
    availableFilters: ["department", "status", "search"],
    availableColumns: ["employee_no", "full_name_ar", "department_name_ar", "job_title_ar", "basic_salary", "housing_allowance", "total_salary", "national_id_or_iqama"],
    defaultColumns: ["employee_no", "full_name_ar", "department_name_ar", "total_salary"],
    exportFormats: ["csv", "excel"],
    isSensitive: true,
    drillDownCapability: "employees",
    isActive: true,
    iconName: "manage_accounts",
  },
  {
    id: "rep-emp-headcount",
    code: "EMP_HEADCOUNT",
    nameAr: "تعداد القوى العاملة والتركيبة السكانية",
    nameEn: "Headcount & Demographics",
    module: "employees",
    categoryNameAr: "شؤون الموظفين",
    categoryNameEn: "Employees",
    descriptionAr: "تحليل نسب التوطين، الجنسيات، أنماط العمل (عن بعد/حضوري) وأنواع العقود.",
    descriptionEn: "Headcount breakdown by nationality, employment type, and contracts.",
    requiredRoles: ["super_admin", "hr_manager", "payroll_officer", "finance_officer", "auditor"],
    availableFilters: ["department", "status", "search"],
    availableColumns: ["employee_no", "full_name_ar", "nationality", "contract_type", "work_type", "status"],
    defaultColumns: ["employee_no", "full_name_ar", "nationality", "contract_type", "work_type"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "employees",
    isActive: true,
    iconName: "groups",
  },
  {
    id: "rep-emp-joiners",
    code: "EMP_JOINERS",
    nameAr: "تقرير المنضمين الجدد",
    nameEn: "New Joiners Report",
    module: "employees",
    categoryNameAr: "شؤون الموظفين",
    categoryNameEn: "Employees",
    descriptionAr: "الموظفون الذين تمت مباشرتهم خلال الفترة المحددة مع تفاصيل فترة التجربة.",
    descriptionEn: "Employees onboarded within the selected date window and probation status.",
    requiredRoles: ["super_admin", "hr_manager", "payroll_officer", "finance_officer", "auditor"],
    availableFilters: ["department", "date_range", "search"],
    availableColumns: ["employee_no", "full_name_ar", "department_name_ar", "job_title_ar", "hire_date", "status"],
    defaultColumns: ["employee_no", "full_name_ar", "department_name_ar", "hire_date"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "employees",
    isActive: true,
    iconName: "person_add",
  },
  {
    id: "rep-emp-leavers",
    code: "EMP_LEAVERS",
    nameAr: "تقرير المنتهية خدماتهم والاستقالات",
    nameEn: "Leavers & Separations Report",
    module: "employees",
    categoryNameAr: "شؤون الموظفين",
    categoryNameEn: "Employees",
    descriptionAr: "الموظفون المنفصلون عن العمل، تاريخ نهاية الخدمة وأسباب انتهاء العلاقة العمالية.",
    descriptionEn: "Separations, termination reasons, and offboarding completion tracking.",
    requiredRoles: ["super_admin", "hr_manager", "payroll_officer", "finance_officer", "auditor"],
    availableFilters: ["department", "date_range", "search"],
    availableColumns: ["employee_no", "full_name_ar", "department_name_ar", "hire_date", "status"],
    defaultColumns: ["employee_no", "full_name_ar", "department_name_ar", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "employees",
    isActive: true,
    iconName: "person_remove",
  },

  // --------------------------------------------------------------------------
  // 2. Attendance & Roster Group
  // --------------------------------------------------------------------------
  {
    id: "rep-att-summary",
    code: "ATT_SUMMARY",
    nameAr: "ملخص الحضور والانضباط الشهري (الإحصائي)",
    nameEn: "Attendance Statistical Summary",
    module: "attendance",
    categoryNameAr: "الحضور والانصراف",
    categoryNameEn: "Attendance",
    descriptionAr: "إجمالي أيام الحضور، الغياب، ساعات العمل الفعلية ومعدل الالتزام لكل موظف.",
    descriptionEn: "Aggregated monthly attendance, punctuality rate, and worked hours.",
    requiredRoles: ["super_admin", "hr_manager", "attendance_officer", "line_manager", "auditor"],
    availableFilters: ["department", "date_range", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "department_name_ar", "work_date", "worked_hours", "status"],
    defaultColumns: ["employee_no", "employee_name_ar", "department_name_ar", "work_date", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "attendance",
    isActive: true,
    iconName: "fact_check",
  },
  {
    id: "rep-att-detailed",
    code: "ATT_DETAILED",
    nameAr: "سجل الحضور والانصراف التفصيلي",
    nameEn: "Detailed Attendance Log",
    module: "attendance",
    categoryNameAr: "الحضور والانصراف",
    categoryNameEn: "Attendance",
    descriptionAr: "كشف حركات الدخول والخروج اليومية، البصمات، وساعات العمل المسجلة.",
    descriptionEn: "Daily punch records, check-in, check-out timestamps, and daily hours.",
    requiredRoles: ["super_admin", "hr_manager", "attendance_officer", "line_manager", "auditor"],
    availableFilters: ["department", "status", "date_range", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "department_name_ar", "work_date", "check_in", "check_out", "worked_hours", "status"],
    defaultColumns: ["employee_no", "employee_name_ar", "work_date", "check_in", "check_out", "status"],
    exportFormats: ["csv", "excel"],
    isSensitive: false,
    drillDownCapability: "attendance",
    isActive: true,
    iconName: "schedule",
  },
  {
    id: "rep-att-comprehensive",
    code: "ATT_COMPREHENSIVE",
    nameAr: "التقرير الشامل للبصمات والتأخير والإضافي",
    nameEn: "Comprehensive Punch & Overtime",
    module: "attendance",
    categoryNameAr: "الحضور والانصراف",
    categoryNameEn: "Attendance",
    descriptionAr: "تحليل متكامل يربط بين جداول الورديات، دقائق التأخير، وساعات العمل الإضافي المعتمدة.",
    descriptionEn: "Integrated report of rostered shifts, delay minutes, and overtime metrics.",
    requiredRoles: ["super_admin", "hr_manager", "attendance_officer", "payroll_officer", "auditor"],
    availableFilters: ["department", "date_range", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "department_name_ar", "work_date", "check_in", "check_out", "worked_hours", "overtime_hours", "status"],
    defaultColumns: ["employee_no", "employee_name_ar", "work_date", "worked_hours", "overtime_hours", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "attendance",
    isActive: true,
    iconName: "browse_activity",
  },
  {
    id: "rep-att-lateness",
    code: "ATT_LATENESS",
    nameAr: "تقرير التأخير الصباحي ومخالفات الحضور",
    nameEn: "Daily Lateness & Punctuality",
    module: "attendance",
    categoryNameAr: "الحضور والانصراف",
    categoryNameEn: "Attendance",
    descriptionAr: "كشف حركات الدخول المتأخرة عن الوردية ومحسوبة وفقاً للائحة الجزاءات والخصم.",
    descriptionEn: "Tardiness events, grace-period infractions, and deduction-ready counts.",
    requiredRoles: ["super_admin", "hr_manager", "attendance_officer", "line_manager", "auditor"],
    availableFilters: ["department", "date_range", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "department_name_ar", "work_date", "check_in", "status", "note"],
    defaultColumns: ["employee_no", "employee_name_ar", "work_date", "check_in", "note"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "attendance",
    isActive: true,
    iconName: "alarm",
  },
  {
    id: "rep-att-absence",
    code: "ATT_ABSENCE",
    nameAr: "تقرير الغياب والانقطاع عن العمل",
    nameEn: "Absence & Unexcused Leave",
    module: "attendance",
    categoryNameAr: "الحضور والانصراف",
    categoryNameEn: "Attendance",
    descriptionAr: "حالات الغياب غير المبرر والانقطاع المستمر أو المتقطع لاتخاذ الإجراء النظامي.",
    descriptionEn: "Unexcused absences and consecutive missing days for compliance.",
    requiredRoles: ["super_admin", "hr_manager", "attendance_officer", "line_manager", "auditor"],
    availableFilters: ["department", "date_range", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "department_name_ar", "work_date", "status", "note"],
    defaultColumns: ["employee_no", "employee_name_ar", "department_name_ar", "work_date", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "attendance",
    isActive: true,
    iconName: "person_off",
  },
  {
    id: "rep-att-overtime",
    code: "ATT_OVERTIME",
    nameAr: "تقرير ساعات العمل الإضافي المعتمدة",
    nameEn: "Approved Overtime Hours",
    module: "attendance",
    categoryNameAr: "الحضور والانصراف",
    categoryNameEn: "Attendance",
    descriptionAr: "ساعات العمل الإضافي المعتمدة (المادة 107 من نظام العمل) الجاهزة للاحتساب بالمسير.",
    descriptionEn: "Statutory Article 107 overtime hours confirmed for payroll inclusion.",
    requiredRoles: ["super_admin", "hr_manager", "attendance_officer", "payroll_officer", "finance_officer"],
    availableFilters: ["department", "date_range", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "department_name_ar", "work_date", "worked_hours", "overtime_hours"],
    defaultColumns: ["employee_no", "employee_name_ar", "work_date", "overtime_hours"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "attendance",
    isActive: true,
    iconName: "more_time",
  },

  // --------------------------------------------------------------------------
  // 3. Leave & Absences Group
  // --------------------------------------------------------------------------
  {
    id: "rep-lev-balances",
    code: "LEV_BALANCES",
    nameAr: "أرصدة الإجازات السنوية والمستحقة",
    nameEn: "Leave Balances & Accruals",
    module: "leaves",
    categoryNameAr: "الإجازات والغياب",
    categoryNameEn: "Leaves",
    descriptionAr: "الرصيد الافتتاحي، الاستحقاق الشهري، المستهلك، المتبقي والمرحل لكل موظف.",
    descriptionEn: "Opening, accrued, consumed, and remaining leave balances per employee.",
    requiredRoles: ["super_admin", "hr_manager", "payroll_officer", "finance_officer", "auditor"],
    availableFilters: ["department", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "department_name_ar", "entitlement_days", "used_days", "remaining_days"],
    defaultColumns: ["employee_no", "employee_name_ar", "department_name_ar", "remaining_days"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "leaves",
    isActive: true,
    iconName: "beach_access",
  },
  {
    id: "rep-lev-requests",
    code: "LEV_REQUESTS",
    nameAr: "سجل طلبات الإجازات والغياب المعتمد",
    nameEn: "Leave Requests & History",
    module: "leaves",
    categoryNameAr: "الإجازات والغياب",
    categoryNameEn: "Leaves",
    descriptionAr: "كافة طلبات الإجازات المقدمة، الحالات، فترات الغياب والمسؤول المعتمد.",
    descriptionEn: "Chronological log of leave applications, statuses, and approver details.",
    requiredRoles: ["super_admin", "hr_manager", "line_manager", "auditor"],
    availableFilters: ["department", "status", "date_range", "search"],
    availableColumns: ["reference", "employee_no", "employee_name_ar", "start_date", "end_date", "days", "status"],
    defaultColumns: ["reference", "employee_name_ar", "start_date", "end_date", "days", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "leaves",
    isActive: true,
    iconName: "event_available",
  },

  // --------------------------------------------------------------------------
  // 4. Payroll & Compensation Group (Strict Financial Permission)
  // --------------------------------------------------------------------------
  {
    id: "rep-pay-register",
    code: "PAY_REGISTER",
    nameAr: "مسير الرواتب المعتمد (Payroll Register)",
    nameEn: "Approved Payroll Register",
    module: "payroll",
    categoryNameAr: "الرواتب والبدلات",
    categoryNameEn: "Payroll",
    descriptionAr: "كشف مسير الرواتب الشهري المعتمد، إجمالي المستحقات، الاستقطاعات وصافي التحويل.",
    descriptionEn: "Complete payroll run register with earnings, deductions, and net payout.",
    requiredRoles: ["super_admin", "hr_manager", "payroll_officer", "finance_officer"],
    availableFilters: ["department", "search"],
    availableColumns: ["period_year", "period_month", "employee_no", "employee_name_ar", "basic_salary", "housing_allowance", "gross_salary", "total_deductions", "net_salary"],
    defaultColumns: ["employee_no", "employee_name_ar", "gross_salary", "total_deductions", "net_salary"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: true,
    drillDownCapability: "payroll",
    isActive: true,
    iconName: "payments",
  },
  {
    id: "rep-pay-summary",
    code: "PAY_SUMMARY",
    nameAr: "ملخص الرواتب والبدلات حسب مراكز التكلفة",
    nameEn: "Payroll Summary by Cost Center",
    module: "payroll",
    categoryNameAr: "الرواتب والبدلات",
    categoryNameEn: "Payroll",
    descriptionAr: "توزيع تكلفة الأجور الإجمالية حسب مراكز التكلفة والإدارات للأغراض المحاسبية.",
    descriptionEn: "Cost center payroll variance, allocation summary, and financial overhead.",
    requiredRoles: ["super_admin", "hr_manager", "payroll_officer", "finance_officer", "auditor"],
    availableFilters: ["department", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "department_name_ar", "gross_salary", "statutory_employer", "net_salary"],
    defaultColumns: ["employee_name_ar", "department_name_ar", "gross_salary", "net_salary"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: true,
    drillDownCapability: "payroll",
    isActive: true,
    iconName: "pie_chart",
  },
  {
    id: "rep-pay-components",
    code: "PAY_COMPONENTS",
    nameAr: "تفاصيل بنود الراتب والبدلات والاستقطاعات",
    nameEn: "Salary Components Breakdown",
    module: "payroll",
    categoryNameAr: "الرواتب والبدلات",
    categoryNameEn: "Payroll",
    descriptionAr: "تحليل البنود: السكن، النقل، الإضافي، المكافآت، الخصومات واسترداد أقساط السلف.",
    descriptionEn: "Line-by-line component ledger for earnings, allowances, and loan repayments.",
    requiredRoles: ["super_admin", "hr_manager", "payroll_officer", "finance_officer"],
    availableFilters: ["department", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "basic_salary", "housing_allowance", "transport_allowance", "overtime_amount", "total_deductions"],
    defaultColumns: ["employee_no", "employee_name_ar", "basic_salary", "housing_allowance", "transport_allowance"],
    exportFormats: ["csv", "excel"],
    isSensitive: true,
    drillDownCapability: "payroll",
    isActive: true,
    iconName: "view_list",
  },
  {
    id: "rep-pay-gosi",
    code: "PAY_GOSI",
    nameAr: "تقرير التأمينات الاجتماعية وحماية الأجور (WPS)",
    nameEn: "Social Insurance (GOSI) & WPS",
    module: "payroll",
    categoryNameAr: "الرواتب والبدلات",
    categoryNameEn: "Payroll",
    descriptionAr: "اشتراكات فرع المعاشات وساند والأخطار المهنية، وحسابات ملف الـ SIF المعتمد.",
    descriptionEn: "Statutory GOSI/SANED liabilities, employer contributions, and WPS file data.",
    requiredRoles: ["super_admin", "hr_manager", "payroll_officer", "finance_officer", "auditor"],
    availableFilters: ["department", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "iban", "gross_salary", "statutory_employee", "statutory_employer"],
    defaultColumns: ["employee_no", "employee_name_ar", "statutory_employee", "statutory_employer"],
    exportFormats: ["csv", "excel"],
    isSensitive: true,
    drillDownCapability: "payroll",
    isActive: true,
    iconName: "security",
  },

  // --------------------------------------------------------------------------
  // 5. Recruitment & ATS Group
  // --------------------------------------------------------------------------
  {
    id: "rep-rec-reqs",
    code: "REC_REQUISITIONS",
    nameAr: "شواغر التوظيف والاحتياج الوظيفي",
    nameEn: "Open Job Requisitions",
    module: "recruitment",
    categoryNameAr: "التوظيف والاستقطاب",
    categoryNameEn: "Recruitment",
    descriptionAr: "الوظائف الشاغرة المعتمدة، عدد الشواغر، الإدارات المستفيدة والمواعيد المستهدفة.",
    descriptionEn: "Approved job postings, opening counts, and recruitment targets.",
    requiredRoles: ["super_admin", "hr_manager", "finance_officer", "auditor"],
    availableFilters: ["department", "status", "search"],
    availableColumns: ["title_ar", "department_name_ar", "openings_count", "hired_count", "status", "target_date"],
    defaultColumns: ["title_ar", "department_name_ar", "openings_count", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "recruitment",
    isActive: true,
    iconName: "work",
  },
  {
    id: "rep-rec-pipeline",
    code: "REC_CANDIDATES",
    nameAr: "مسار المرشحين ومراحل الاستقطاب",
    nameEn: "Candidate Pipeline & Stages",
    module: "recruitment",
    categoryNameAr: "التوظيف والاستقطاب",
    categoryNameEn: "Recruitment",
    descriptionAr: "كشف المرشحين ومراحل التقييم: الفرز الأولي، المقابلات، العروض الوظيفية والقبول.",
    descriptionEn: "Applicant tracking pipeline across screening, interview, and offer stages.",
    requiredRoles: ["super_admin", "hr_manager", "auditor"],
    availableFilters: ["department", "status", "search"],
    availableColumns: ["candidate_name_ar", "email", "phone", "job_title_ar", "stage", "rating", "source"],
    defaultColumns: ["candidate_name_ar", "job_title_ar", "stage", "rating"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "recruitment",
    isActive: true,
    iconName: "recent_actors",
  },

  // --------------------------------------------------------------------------
  // 6. Performance & Appraisal Group
  // --------------------------------------------------------------------------
  {
    id: "rep-prf-results",
    code: "PRF_RESULTS",
    nameAr: "نتائج تقييم الأداء والمراجعات السنوية",
    nameEn: "Performance Evaluation Results",
    module: "performance",
    categoryNameAr: "تقييم الأداء",
    categoryNameEn: "Performance",
    descriptionAr: "سجل نتائج دورات التقييم، التقديرات النهائية، تقييم المدير والتقييم الذاتي.",
    descriptionEn: "Performance appraisal outcomes, scores, and finalized rating bands.",
    requiredRoles: ["super_admin", "hr_manager", "finance_officer", "auditor"],
    availableFilters: ["department", "status", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "department_name_ar", "score", "rating_band", "status"],
    defaultColumns: ["employee_no", "employee_name_ar", "score", "rating_band"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "performance",
    isActive: true,
    iconName: "military_tech",
  },

  // --------------------------------------------------------------------------
  // 7. Workforce Planning Group
  // --------------------------------------------------------------------------
  {
    id: "rep-wfp-plan",
    code: "WFP_PLAN_VS_ACTUAL",
    nameAr: "مقارنة خطة القوى العاملة بالواقع الفعلي",
    nameEn: "Workforce Plan vs. Actual",
    module: "workforce",
    categoryNameAr: "تخطيط القوى العاملة",
    categoryNameEn: "Workforce Planning",
    descriptionAr: "مقارنة الميزانية التقديرية للشواغر وأعداد الموظفين المستهدفة بالواقع التشغيلي.",
    descriptionEn: "Headcount budget variance and target vs. actual capacity alignment.",
    requiredRoles: ["super_admin", "hr_manager", "finance_officer", "auditor"],
    availableFilters: ["department", "search"],
    availableColumns: ["department_name_ar", "planned_headcount", "actual_headcount", "variance", "budget_status"],
    defaultColumns: ["department_name_ar", "planned_headcount", "actual_headcount", "variance"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "workforce",
    isActive: true,
    iconName: "insights",
  },

  // --------------------------------------------------------------------------
  // 8. Expense & Reimbursements Group
  // --------------------------------------------------------------------------
  {
    id: "rep-exp-claims",
    code: "EXP_CLAIMS",
    nameAr: "مطالبات العهد والمصروفات المستردة",
    nameEn: "Expense Claims & Reimbursements",
    module: "expenses",
    categoryNameAr: "النفقات والعهد",
    categoryNameEn: "Expenses",
    descriptionAr: "كشف مطالبات المصروفات المقدمة، المبالغ، الفواتير المرفقة وحالات الاعتماد والصرف.",
    descriptionEn: "Employee expense submissions, receipts status, and reimbursement batches.",
    requiredRoles: ["super_admin", "hr_manager", "finance_officer", "auditor"],
    availableFilters: ["status", "date_range", "search"],
    availableColumns: ["claim_number", "employee_name_ar", "category_name_ar", "merchant_name", "amount", "vat_amount", "total_amount", "status"],
    defaultColumns: ["claim_number", "employee_name_ar", "category_name_ar", "total_amount", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "expenses",
    isActive: true,
    iconName: "receipt_long",
  },

  // --------------------------------------------------------------------------
  // 9. Assets & Custody Group
  // --------------------------------------------------------------------------
  {
    id: "rep-ast-inventory",
    code: "AST_INVENTORY",
    nameAr: "جرد الأصول والمعدات التقنية",
    nameEn: "Hardware & IT Asset Inventory",
    module: "assets",
    categoryNameAr: "العهد والأصول",
    categoryNameEn: "Assets",
    descriptionAr: "سجل الأجهزة، الحواسيب، الأرقام التسلسلية، باركود التتبع والحالة التشغيلية.",
    descriptionEn: "Complete inventory of hardware assets, serial numbers, and condition.",
    requiredRoles: ["super_admin", "hr_manager", "auditor"],
    availableFilters: ["status", "search"],
    availableColumns: ["asset_tag", "serial_number", "name_ar", "category", "condition", "status", "location"],
    defaultColumns: ["asset_tag", "name_ar", "category", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "assets",
    isActive: true,
    iconName: "devices",
  },
  {
    id: "rep-ast-custody",
    code: "AST_CUSTODY",
    nameAr: "سجل العهد العينية المسندة للموظفين",
    nameEn: "Employee Asset Custody Log",
    module: "assets",
    categoryNameAr: "العهد والأصول",
    categoryNameEn: "Assets",
    descriptionAr: "العهد المسلمة للموظفين، تاريخ التسليم، وتأكيدات إخلاء الطرف عند نهاية الخدمة.",
    descriptionEn: "Custody assignment records and clearance verification compliance.",
    requiredRoles: ["super_admin", "hr_manager", "auditor"],
    availableFilters: ["search"],
    availableColumns: ["asset_tag", "name_ar", "assigned_employee_no", "assigned_employee_name_ar", "acquisition_date", "status"],
    defaultColumns: ["asset_tag", "name_ar", "assigned_employee_name_ar", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "assets",
    isActive: true,
    iconName: "assignment_ind",
  },

  // --------------------------------------------------------------------------
  // 10. Documents & Compliance Group
  // --------------------------------------------------------------------------
  {
    id: "rep-doc-status",
    code: "DOC_STATUS",
    nameAr: "صلاحية وثائق الموظفين والتنبيهات",
    nameEn: "Employee Documents Expiry Status",
    module: "documents",
    categoryNameAr: "الوثائق والشهادات",
    categoryNameEn: "Documents",
    descriptionAr: "متابعة تواريخ انتهاء الإقامات، جوازات السفر، رخص العمل، والتأمينات الطبية.",
    descriptionEn: "Iqama, passport, work permit, and compliance expiry monitoring.",
    requiredRoles: ["super_admin", "hr_manager", "auditor"],
    availableFilters: ["status", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "document_type", "document_number", "issue_date", "expiry_date", "status"],
    defaultColumns: ["employee_no", "employee_name_ar", "document_type", "expiry_date", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "documents",
    isActive: true,
    iconName: "folder_shared",
  },

  // --------------------------------------------------------------------------
  // 11. Workflow & Approvals Group
  // --------------------------------------------------------------------------
  {
    id: "rep-wkf-pending",
    code: "WKF_PENDING",
    nameAr: "المعاملات والطلبات المعلقة للاعتماد",
    nameEn: "Pending Approvals & Requests",
    module: "workflow",
    categoryNameAr: "إجراءات العمل والاعتماد",
    categoryNameEn: "Workflow",
    descriptionAr: "قائمة الطلبات العالقة، الموظف مقدم الطلب، المسؤول المعني ومدة الانتظار.",
    descriptionEn: "Pending approval backlog, request duration, and assigned decision-makers.",
    requiredRoles: ["super_admin", "hr_manager", "line_manager", "auditor"],
    availableFilters: ["status", "search"],
    availableColumns: ["reference", "type", "employee_no", "employee_name_ar", "department_name_ar", "created_at", "status"],
    defaultColumns: ["reference", "type", "employee_name_ar", "created_at", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "workflow",
    isActive: true,
    iconName: "pending_actions",
  },
  // --------------------------------------------------------------------------
  // 12. Multi-Country Statutory Localization & Compliance Reports (Prompt 34)
  // --------------------------------------------------------------------------
  {
    id: "rep-loc-country-workforce",
    code: "COUNTRY_WORKFORCE_SUMMARY",
    nameAr: "ملخص القوى العاملة حسب الدولة والكيان القانوني",
    nameEn: "Country Workforce Summary",
    module: "workforce",
    categoryNameAr: "الامتثال الدولي متعدد الدول",
    categoryNameEn: "Multi-Country Localization",
    descriptionAr: "توزيع الموظفين النشطين والمواطنين والوافدين والعملات عبر مصر والسعودية وقطر وعمان والبحرين.",
    descriptionEn: "Workforce distribution across Egypt, Saudi Arabia, Qatar, Oman, and Bahrain by citizenship and legal entity.",
    requiredRoles: ["super_admin", "hr_manager", "finance_officer", "auditor"],
    availableFilters: ["department", "status", "search"],
    availableColumns: ["country_code", "country_name_ar", "currency_code", "active_employees", "national_count", "expat_count"],
    defaultColumns: ["country_code", "country_name_ar", "currency_code", "active_employees", "national_count", "expat_count"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "employees",
    isActive: true,
    iconName: "public",
  },
  {
    id: "rep-loc-statutory-contrib",
    code: "STATUTORY_CONTRIBUTION_SUMMARY",
    nameAr: "ملخص الاشتراكات التأمينية والنظامية حسب الدولة",
    nameEn: "Statutory Contribution Summary by Country",
    module: "payroll",
    categoryNameAr: "الامتثال الدولي متعدد الدول",
    categoryNameEn: "Multi-Country Localization",
    descriptionAr: "إجمالي حصص الموظفين وأصحاب العمل في التأمينات الاجتماعية والتقاعد وصناديق الحماية لكل دولة.",
    descriptionEn: "Aggregated employee and employer social insurance contributions by country and scheme.",
    requiredRoles: ["super_admin", "hr_manager", "finance_officer", "auditor"],
    availableFilters: ["department", "date_range", "search"],
    availableColumns: ["country_code", "rule_version", "insurable_wage_total", "employee_contribution", "employer_contribution", "currency_code"],
    defaultColumns: ["country_code", "rule_version", "employee_contribution", "employer_contribution", "currency_code"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: true,
    drillDownCapability: "payroll",
    isActive: true,
    iconName: "account_balance",
  },
  {
    id: "rep-loc-egypt-tax",
    code: "EGYPT_TAX_REGISTER",
    nameAr: "سجل ضريبة كسب العمل والشرائح التصاعدية (مصر)",
    nameEn: "Tax Deduction Register (Egypt)",
    module: "payroll",
    categoryNameAr: "الامتثال الدولي متعدد الدول",
    categoryNameEn: "Multi-Country Localization",
    descriptionAr: "كشف تفصيلي بضريبة المرتبات المصرية والإعفاء الشخصي والشرائح التصاعدية طبقاً للقانون 7 لسنة 2024.",
    descriptionEn: "Detailed Egyptian progressive payroll income tax register with personal exemption and bracket breakdown.",
    requiredRoles: ["super_admin", "hr_manager", "finance_officer", "auditor"],
    availableFilters: ["department", "date_range", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "taxable_annual", "personal_exemption", "monthly_tax", "effective_rate"],
    defaultColumns: ["employee_no", "employee_name_ar", "taxable_annual", "monthly_tax", "effective_rate"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: true,
    drillDownCapability: "payroll",
    isActive: true,
    iconName: "receipt_long",
  },
  {
    id: "rep-loc-si-register",
    code: "SOCIAL_INSURANCE_REGISTER",
    nameAr: "سجل التأمينات الاجتماعية (GOSI / NOSI / GRSIA / SPF / SIO)",
    nameEn: "GOSI / Social Insurance Register",
    module: "payroll",
    categoryNameAr: "الامتثال الدولي متعدد الدول",
    categoryNameEn: "Multi-Country Localization",
    descriptionAr: "سجل المشتركين في GOSI وNOSI وGRSIA وSPF وSIO والأجور الخاضعة للاشتراك.",
    descriptionEn: "Unified multi-country social insurance subscriber register with wage basis and contribution breakdown.",
    requiredRoles: ["super_admin", "hr_manager", "finance_officer", "auditor"],
    availableFilters: ["department", "status", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "country_code", "insurable_wage", "employee_share", "employer_share"],
    defaultColumns: ["employee_no", "employee_name_ar", "country_code", "insurable_wage", "employee_share", "employer_share"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: true,
    drillDownCapability: "payroll",
    isActive: true,
    iconName: "verified_user",
  },
  {
    id: "rep-loc-wps-status",
    code: "WPS_READINESS_BATCH_STATUS",
    nameAr: "تقرير جاهزية وحالة دفعات نظام حماية الأجور (WPS)",
    nameEn: "WPS Readiness & Batch Status Report",
    module: "payroll",
    categoryNameAr: "الامتثال الدولي متعدد الدول",
    categoryNameEn: "Multi-Country Localization",
    descriptionAr: "متابعة دفعات حماية الأجور وإصدارات ملفات SIF / Mudad / CBO / LMRA ونتائج التحقق البنكي.",
    descriptionEn: "WPS batch validation status, file versions, superseded batches, and banking readiness across 5 countries.",
    requiredRoles: ["super_admin", "hr_manager", "finance_officer", "auditor"],
    availableFilters: ["status", "date_range", "search"],
    availableColumns: ["batch_reference", "country_code", "file_format", "file_version", "employee_count", "total_salaries", "status"],
    defaultColumns: ["batch_reference", "country_code", "file_version", "employee_count", "total_salaries", "status"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: true,
    drillDownCapability: "payroll",
    isActive: true,
    iconName: "payments",
  },
  {
    id: "rep-loc-missing-ids",
    code: "MISSING_STATUTORY_IDS",
    nameAr: "تقرير نواقص المعرفات والهويات النظامية",
    nameEn: "Missing Statutory Identifiers Report",
    module: "employees",
    categoryNameAr: "الامتثال الدولي متعدد الدول",
    categoryNameEn: "Multi-Country Localization",
    descriptionAr: "حصر الموظفين الذين تنقصهم أرقام الهوية الوطنية أو الإقامة أو QID أو CPR أو الرقم المدني أو الآيبان.",
    descriptionEn: "Audit of employees missing National ID, Iqama, QID, CPR, Civil Number, or IBAN.",
    requiredRoles: ["super_admin", "hr_manager", "auditor"],
    availableFilters: ["department", "status", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "country_code", "missing_field", "severity"],
    defaultColumns: ["employee_no", "employee_name_ar", "country_code", "missing_field", "severity"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "employees",
    isActive: true,
    iconName: "badge",
  },
  {
    id: "rep-loc-expiring-permits",
    code: "EXPIRING_RESIDENCY_WORK_PERMITS",
    nameAr: "تقرير الإقامات ورخص العمل المقاربة على الانتهاء",
    nameEn: "Expiring Residency / Work Permits Report",
    module: "documents",
    categoryNameAr: "الامتثال الدولي متعدد الدول",
    categoryNameEn: "Multi-Country Localization",
    descriptionAr: "تنبيهات انتهاء الإقامة وتصاريح العمل والبطاقات المدنية في الدول الخمس.",
    descriptionEn: "Multi-country residency, work permit, QID, CPR, and civil card expiry tracker.",
    requiredRoles: ["super_admin", "hr_manager", "auditor"],
    availableFilters: ["status", "date_range", "search"],
    availableColumns: ["employee_no", "employee_name_ar", "country_code", "document_type", "expiry_date", "days_remaining"],
    defaultColumns: ["employee_no", "employee_name_ar", "country_code", "document_type", "expiry_date", "days_remaining"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: false,
    drillDownCapability: "documents",
    isActive: true,
    iconName: "event_busy",
  },
  {
    id: "rep-loc-eos-liability",
    code: "EOS_LIABILITY_BY_COUNTRY",
    nameAr: "مخصص والتزامات مكافأة نهاية الخدمة حسب الدولة",
    nameEn: "EOS Liability by Country",
    module: "payroll",
    categoryNameAr: "الامتثال الدولي متعدد الدول",
    categoryNameEn: "Multi-Country Localization",
    descriptionAr: "حساب التزامات مكافأة نهاية الخدمة المتراكمة وفق قوانين العمل في مصر والسعودية وقطر وعمان والبحرين.",
    descriptionEn: "Accrued End-of-Service gratuity liability breakdown by country labor law and currency precision.",
    requiredRoles: ["super_admin", "hr_manager", "finance_officer", "auditor"],
    availableFilters: ["department", "search"],
    availableColumns: ["country_code", "currency_code", "employee_count", "accrued_eos_total", "rule_reference"],
    defaultColumns: ["country_code", "currency_code", "employee_count", "accrued_eos_total", "rule_reference"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: true,
    drillDownCapability: "payroll",
    isActive: true,
    iconName: "savings",
  },
  {
    id: "rep-loc-override-audit",
    code: "STATUTORY_OVERRIDE_AUDIT",
    nameAr: "سجل التدقيق للتعديلات والاستثناءات النظامية",
    nameEn: "Statutory Override Audit Report",
    module: "workflow",
    categoryNameAr: "الامتثال الدولي متعدد الدول",
    categoryNameEn: "Multi-Country Localization",
    descriptionAr: "سجل كامل لأي تعديل يدوي مصرح به على الاستقطاعات التأمينية أو الضريبية مع السبب والمسؤول المعتمد.",
    descriptionEn: "Immutable audit trail of authorized statutory overrides with original vs overridden amounts and justification.",
    requiredRoles: ["super_admin", "auditor", "finance_officer"],
    availableFilters: ["date_range", "search"],
    availableColumns: ["employee_no", "country_code", "rule_group", "original_amount", "overridden_amount", "override_reason", "authorized_by"],
    defaultColumns: ["employee_no", "country_code", "rule_group", "original_amount", "overridden_amount", "override_reason"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: true,
    drillDownCapability: "workflow",
    isActive: true,
    iconName: "gavel",
  },
  {
    id: "rep-loc-multi-country-cost",
    code: "MULTI_COUNTRY_PAYROLL_COMPARISON",
    nameAr: "مقارنة تكلفة الرواتب والأعباء النظامية متعددة الدول",
    nameEn: "Multi-Country Payroll Cost Comparison",
    module: "payroll",
    categoryNameAr: "الامتثال الدولي متعدد الدول",
    categoryNameEn: "Multi-Country Localization",
    descriptionAr: "مقارنة تحليلية لتكلفة الأجور الأساسية والبدلات وحصة صاحب العمل التأمينية ومخصص نهاية الخدمة لكل دولة.",
    descriptionEn: "Cross-country comparison of gross pay, employer social insurance, tax withholding, and net payout by currency.",
    requiredRoles: ["super_admin", "finance_officer", "hr_manager", "auditor"],
    availableFilters: ["department", "date_range"],
    availableColumns: ["country_code", "currency_code", "gross_payroll", "employer_statutory_cost", "employee_statutory_deduction", "net_payout"],
    defaultColumns: ["country_code", "currency_code", "gross_payroll", "employer_statutory_cost", "net_payout"],
    exportFormats: ["csv", "excel", "pdf"],
    isSensitive: true,
    drillDownCapability: "payroll",
    isActive: true,
    iconName: "query_stats",
  },
];

// ============================================================================
// 4. ALLOWLISTED SEMANTIC MODEL FOR AD-HOC REPORT BUILDER
// ============================================================================

export interface SemanticField {
  key: string;
  labelAr: string;
  labelEn: string;
  type: "string" | "number" | "date" | "boolean";
  isSensitive: boolean;
  requiredRoles?: AuthRole[];
}

export interface SemanticDomain {
  key: ReportCategory;
  nameAr: string;
  nameEn: string;
  fields: SemanticField[];
}

export const REPORT_SEMANTIC_DOMAINS: readonly SemanticDomain[] = [
  {
    key: "employees",
    nameAr: "سجل الموظفين والملفات الوظيفية",
    nameEn: "Employee Master & Profiles",
    fields: [
      { key: "employee_no", labelAr: "الرقم الوظيفي", labelEn: "Employee No", type: "string", isSensitive: false },
      { key: "full_name_ar", labelAr: "الاسم الكامل (عربي)", labelEn: "Full Name (Ar)", type: "string", isSensitive: false },
      { key: "email", labelAr: "البريد الإلكتروني", labelEn: "Email", type: "string", isSensitive: false },
      { key: "job_title_ar", labelAr: "المسمى الوظيفي", labelEn: "Job Title", type: "string", isSensitive: false },
      { key: "department_name_ar", labelAr: "الإدارة / القسم", labelEn: "Department", type: "string", isSensitive: false },
      { key: "status", labelAr: "حالة الخدمة", labelEn: "Status", type: "string", isSensitive: false },
      { key: "hire_date", labelAr: "تاريخ المباشرة", labelEn: "Hire Date", type: "date", isSensitive: false },
      { key: "nationality", labelAr: "الجنسية", labelEn: "Nationality", type: "string", isSensitive: false },
      { key: "national_id_or_iqama", labelAr: "الهوية / الإقامة", labelEn: "National ID", type: "string", isSensitive: true },
      { key: "basic_salary", labelAr: "الراتب الأساسي", labelEn: "Basic Salary", type: "number", isSensitive: true },
      { key: "housing_allowance", labelAr: "بدل السكن", labelEn: "Housing Allowance", type: "number", isSensitive: true },
      { key: "total_salary", labelAr: "إجمالي الراتب التعاقدي", labelEn: "Total Salary", type: "number", isSensitive: true },
    ],
  },
  {
    key: "attendance",
    nameAr: "كشوف الحضور والانصراف والورديات",
    nameEn: "Attendance & Rosters",
    fields: [
      { key: "work_date", labelAr: "تاريخ العمل", labelEn: "Work Date", type: "date", isSensitive: false },
      { key: "employee_no", labelAr: "الرقم الوظيفي", labelEn: "Employee No", type: "string", isSensitive: false },
      { key: "employee_name_ar", labelAr: "اسم الموظف", labelEn: "Employee Name", type: "string", isSensitive: false },
      { key: "department_name_ar", labelAr: "الإدارة", labelEn: "Department", type: "string", isSensitive: false },
      { key: "check_in", labelAr: "وقت الحضور", labelEn: "Check In", type: "string", isSensitive: false },
      { key: "check_out", labelAr: "وقت الانصراف", labelEn: "Check Out", type: "string", isSensitive: false },
      { key: "worked_hours", labelAr: "ساعات العمل الفعلية", labelEn: "Worked Hours", type: "number", isSensitive: false },
      { key: "overtime_hours", labelAr: "ساعات الإضافي", labelEn: "Overtime Hours", type: "number", isSensitive: false },
      { key: "status", labelAr: "الحالة (حاضر/متأخر/غائب)", labelEn: "Status", type: "string", isSensitive: false },
    ],
  },
  {
    key: "payroll",
    nameAr: "مسيرات الرواتب والمستحقات المالية",
    nameEn: "Payroll Registers & Payouts",
    fields: [
      { key: "period_year", labelAr: "سنة المسير", labelEn: "Year", type: "number", isSensitive: false },
      { key: "period_month", labelAr: "شهر المسير", labelEn: "Month", type: "number", isSensitive: false },
      { key: "employee_no", labelAr: "الرقم الوظيفي", labelEn: "Employee No", type: "string", isSensitive: false },
      { key: "employee_name_ar", labelAr: "اسم الموظف", labelEn: "Employee Name", type: "string", isSensitive: false },
      { key: "basic_salary", labelAr: "الراتب الأساسي", labelEn: "Basic Salary", type: "number", isSensitive: true },
      { key: "housing_allowance", labelAr: "بدل السكن", labelEn: "Housing Allowance", type: "number", isSensitive: true },
      { key: "transport_allowance", labelAr: "بدل النقل", labelEn: "Transport Allowance", type: "number", isSensitive: true },
      { key: "gross_salary", labelAr: "إجمالي الاستحقاق", labelEn: "Gross Salary", type: "number", isSensitive: true },
      { key: "total_deductions", labelAr: "إجمالي الخصومات", labelEn: "Deductions", type: "number", isSensitive: true },
      { key: "net_salary", labelAr: "صافي الراتب المحول", labelEn: "Net Payout", type: "number", isSensitive: true },
      { key: "iban", labelAr: "الآيبان البنكي (IBAN)", labelEn: "Bank IBAN", type: "string", isSensitive: true },
    ],
  },
  {
    key: "expenses",
    nameAr: "مطالبات النفقات والعهد المستردة",
    nameEn: "Expense Claims",
    fields: [
      { key: "claim_number", labelAr: "رقم المطالبة", labelEn: "Claim No", type: "string", isSensitive: false },
      { key: "employee_name_ar", labelAr: "الموظف", labelEn: "Employee", type: "string", isSensitive: false },
      { key: "category_name_ar", labelAr: "التصنيف", labelEn: "Category", type: "string", isSensitive: false },
      { key: "merchant_name", labelAr: "الجهة / المتجر", labelEn: "Merchant", type: "string", isSensitive: false },
      { key: "amount", labelAr: "المبلغ الأساسي", labelEn: "Amount", type: "number", isSensitive: false },
      { key: "total_amount", labelAr: "المبلغ الإجمالي (شامل الضريبة)", labelEn: "Total Amount", type: "number", isSensitive: false },
      { key: "spent_at", labelAr: "تاريخ الإنفاق", labelEn: "Date", type: "date", isSensitive: false },
      { key: "status", labelAr: "حالة الاعتماد", labelEn: "Status", type: "string", isSensitive: false },
    ],
  },
  {
    key: "assets",
    nameAr: "جرد الأصول والعهد العينية",
    nameEn: "Assets Inventory & Custody",
    fields: [
      { key: "asset_tag", labelAr: "رمز الأصل (الباركود)", labelEn: "Asset Tag", type: "string", isSensitive: false },
      { key: "name_ar", labelAr: "اسم الأصل / الجهاز", labelEn: "Asset Name", type: "string", isSensitive: false },
      { key: "serial_number", labelAr: "الرقم التسلسلي", labelEn: "Serial Number", type: "string", isSensitive: false },
      { key: "category", labelAr: "التصنيف", labelEn: "Category", type: "string", isSensitive: false },
      { key: "assigned_employee_name_ar", labelAr: "المسند إليه", labelEn: "Assigned To", type: "string", isSensitive: false },
      { key: "status", labelAr: "الحالة التشغيلية", labelEn: "Status", type: "string", isSensitive: false },
    ],
  },
];

// ============================================================================
// 5. SERVER FETCHERS & COMPUTATION LOGIC
// ============================================================================

function isMissingRpcOrTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string; details?: string; hint?: string };
  const code = String(err.code ?? "").toUpperCase();
  if (code === "42501" || code === "22023") {
    return false;
  }
  if (code === "PGRST202" || code === "42883" || code === "PGRST205" || code === "42P01") {
    return true;
  }
  const msg = `${err.message ?? ""} ${err.details ?? ""} ${err.hint ?? ""}`;
  return /could not find the (function|table)|schema cache|(function|relation) .* does not exist/i.test(msg);
}

function isMissingColumnError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string; details?: string; hint?: string };
  const code = String(err.code ?? "").toUpperCase();
  if (code === "42501" || code === "22023") {
    return false;
  }
  if (code === "PGRST204" || code === "42703") {
    return true;
  }
  const msg = `${err.message ?? ""} ${err.details ?? ""} ${err.hint ?? ""}`;
  return /could not find.*column|column .* does not exist/i.test(msg);
}

function computeNitaqatBand(saudizationRate: number): ExecutiveKpis["nitaqatBand"] {
  if (saudizationRate >= 40) return "platinum";
  if (saudizationRate >= 30) return "high_green";
  if (saudizationRate >= 20) return "mid_green";
  if (saudizationRate >= 10) return "low_green";
  return "red";
}

function isSaudiNationality(nationality?: string | null): boolean {
  const normalized = String(nationality ?? "").trim().toUpperCase();
  return (
    normalized === "SA" ||
    normalized === "SAU" ||
    normalized === "SAUDI" ||
    normalized === "SAUDI ARABIA" ||
    normalized === "سعودي" ||
    normalized === "سعودية" ||
    normalized === "المملكة العربية السعودية"
  );
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    if (typeof window === "undefined" || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or SSR errors
  }
}

async function safeSelectBaselineRows<T = Record<string, any>>(
  table: string,
  configure: (q: any) => any,
): Promise<T[]> {
  const query = configure((supabase as any).from(table).select("*"));
  const { data, error } = await query;
  if (error) {
    if (isMissingRpcOrTableError(error) || isMissingColumnError(error)) {
      return [];
    }
    throw error;
  }
  return Array.isArray(data) ? (data as T[]) : [];
}

function sortAndPaginateRows<T extends Record<string, unknown>>(
  rows: T[],
  sort: ReportSortState,
  page: number,
  pageSize: number,
): { pageRows: T[]; totalCount: number; totalPages: number } {
  const col = sort?.column || "created_at";
  const dir = sort?.direction === "asc" ? 1 : -1;
  const sorted = [...rows].sort((a, b) => {
    const va = a[col];
    const vb = b[col];
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === "number" && typeof vb === "number") {
      return (va - vb) * dir;
    }
    return String(va).localeCompare(String(vb), undefined, { numeric: true }) * dir;
  });

  const totalCount = sorted.length;
  const totalPages = totalCount > 0 ? Math.ceil(totalCount / pageSize) : 0;
  const offset = (page - 1) * pageSize;
  return {
    pageRows: sorted.slice(offset, offset + pageSize),
    totalCount,
    totalPages,
  };
}

export async function fetchExecutiveKpisServer(
  companyId: string,
  startDate?: string,
  endDate?: string,
): Promise<ExecutiveKpis> {
  const start = startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
  const end = endDate || new Date().toISOString().split("T")[0];

  const { data, error } = await supabase.rpc("get_executive_kpis" as any, {
    p_company_id: companyId,
    p_start_date: start,
    p_end_date: end,
  });

  if (!error && data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    const saudizationRate = Number(d.saudization_rate ?? 0);
    return {
      companyId: (d.company_id as string) || companyId,
      startDate: (d.start_date as string) || start,
      endDate: (d.end_date as string) || end,
      totalHeadcount: Number(d.total_headcount ?? 0),
      activeEmployees: Number(d.active_employees ?? 0),
      saudiCount: Number(d.saudi_count ?? 0),
      expatCount: Number(d.expat_count ?? 0),
      saudizationRate,
      nitaqatBand: (d.nitaqat_band as ExecutiveKpis["nitaqatBand"]) || computeNitaqatBand(saudizationRate),
      newHires: Number(d.new_hires ?? 0),
      turnoverCount: Number(d.turnover_count ?? 0),
      turnoverRate: Number(d.turnover_rate ?? 0),
      attendanceRate: Number(d.attendance_rate ?? 0),
      absenceCount: Number(d.absence_count ?? 0),
      absenceRate: Number(d.absence_rate ?? 0),
      latenessCount: Number(d.lateness_count ?? 0),
      overtimeHours: Number(d.overtime_hours ?? 0),
      leaveUtilizationDays: Number(d.leave_utilization_days ?? 0),
      payrollCost: Number(d.payroll_cost ?? 0),
      averageEmployeeCost: Number(d.average_employee_cost ?? 0),
      openPositions: Number(d.open_positions ?? 0),
      openVacancies: Number(d.open_vacancies ?? 0),
      recruitmentCandidates: Number(d.recruitment_candidates ?? 0),
      offersCount: Number(d.offers_count ?? 0),
      hiresCount: Number(d.hires_count ?? 0),
      timeToFillDays: Number(d.time_to_fill_days ?? 0),
      performanceReviewCompletion: Number(d.performance_review_completion ?? 0),
      averageRating: Number(d.average_rating ?? 0),
      workforcePlanVariance: Number(d.workforce_plan_variance ?? 0),
      expenseCost: Number(d.expense_cost ?? 0),
      outstandingAssets: Number(d.outstanding_assets ?? 0),
      expiringDocuments: Number(d.expiring_documents ?? 0),
      pendingApprovals: Number(d.pending_approvals ?? 0),
      generatedAt: (d.generated_at as string) || new Date().toISOString(),
    };
  }

  if (error && !isMissingRpcOrTableError(error)) {
    throw error;
  }

  // Guarded PGRST202/PGRST205 fallback: compute real live aggregates from baseline tables
  const { data: empRows, error: empErr } = await (supabase as any)
    .from("employees")
    .select("id, department_id, status, nationality, hire_date, exit_date, updated_at")
    .eq("company_id", companyId);
  if (empErr && !isMissingRpcOrTableError(empErr)) {
    throw empErr;
  }
  const employees: Record<string, any>[] = Array.isArray(empRows) ? empRows : [];
  const empIds = employees.map((e) => String(e.id));

  const departments = await safeSelectBaselineRows("departments", (q) => q.eq("company_id", companyId));
  const deptIds = new Set(departments.map((d) => String(d.id)));

  const nonTerminated = employees.filter((e) => e.status !== "terminated");
  const activeEmps = employees.filter((e) => e.status === "active");
  const totalHeadcount = nonTerminated.length;
  const activeEmployees = activeEmps.length;
  const saudiCount = activeEmps.filter((e) => isSaudiNationality(e.nationality)).length;
  const expatCount = activeEmployees - saudiCount;
  const saudizationRate =
    activeEmployees > 0 ? Number(((saudiCount / activeEmployees) * 100).toFixed(2)) : 0;
  const nitaqatBand = computeNitaqatBand(saudizationRate);

  const newHires = employees.filter(
    (e) => e.hire_date && String(e.hire_date) >= start && String(e.hire_date) <= end,
  ).length;
  const turnoverCount = employees.filter((e) => {
    if (e.status !== "terminated") return false;
    const refDate = String(e.exit_date || e.updated_at || "").slice(0, 10);
    return refDate ? refDate >= start && refDate <= end : true;
  }).length;
  const turnoverRate =
    totalHeadcount > 0 ? Number(((turnoverCount / totalHeadcount) * 100).toFixed(2)) : 0;

  let attendanceRows: Record<string, any>[] = [];
  let requestRows: Record<string, any>[] = [];
  let expenseRows: Record<string, any>[] = [];
  let docRows: Record<string, any>[] = [];

  if (empIds.length > 0) {
    attendanceRows = await safeSelectBaselineRows("attendance_records", (q) =>
      q.in("employee_id", empIds).gte("work_date", start).lte("work_date", end),
    );
    requestRows = await safeSelectBaselineRows("requests", (q) => q.in("employee_id", empIds));
    expenseRows = await safeSelectBaselineRows("expense_claims", (q) =>
      q.in("employee_id", empIds).eq("status", "approved"),
    );
    docRows = await safeSelectBaselineRows("employee_documents", (q) =>
      q.in("employee_id", empIds),
    );
  }

  const totalAtt = attendanceRows.length;
  const presentAtt = attendanceRows.filter(
    (a) => a.status === "present" || a.status === "late" || Boolean(a.check_in),
  ).length;
  const absenceCount = attendanceRows.filter((a) => a.status === "absent").length;
  const latenessCount = attendanceRows.filter(
    (a) => a.status === "late" || Number(a.late_minutes ?? 0) > 0,
  ).length;
  const overtimeHours = Number(
    attendanceRows
      .reduce((sum, a) => {
        const otMins = Number(a.overtime_minutes ?? 0);
        if (otMins > 0) return sum + otMins / 60;
        return sum + Math.max(0, Number(a.worked_hours ?? 0) - 8);
      }, 0)
      .toFixed(2),
  );
  const attendanceRate = totalAtt > 0 ? Number(((presentAtt / totalAtt) * 100).toFixed(2)) : 0;
  const absenceRate = totalAtt > 0 ? Number(((absenceCount / totalAtt) * 100).toFixed(2)) : 0;

  const leaveUtilizationDays = requestRows
    .filter((r) => {
      if (r.type !== "leave" || r.status !== "approved") return false;
      if (r.start_date && r.end_date) {
        return String(r.start_date) <= end && String(r.end_date) >= start;
      }
      return true;
    })
    .reduce((sum, r) => sum + Number(r.days ?? 0), 0);

  const pendingApprovals = requestRows.filter(
    (r) => r.status === "pending" || r.status === "submitted" || r.status === "pending_approval",
  ).length;

  const payrollRuns = await safeSelectBaselineRows("payroll_runs", (q) =>
    q.eq("company_id", companyId).in("status", ["locked", "approved", "paid"]),
  );
  const payrollCost = Number(
    payrollRuns
      .reduce(
        (sum, pr) => sum + Number(pr.total_net_salary ?? 0) + Number(pr.total_employer_gosi ?? 0),
        0,
      )
      .toFixed(2),
  );
  const averageEmployeeCost =
    activeEmployees > 0 && payrollCost > 0
      ? Number((payrollCost / activeEmployees).toFixed(2))
      : 0;

  const expenseCost = Number(
    expenseRows
      .filter((e) => {
        const spent = String(e.spent_at || e.expense_date || "").slice(0, 10);
        return !spent || (spent >= start && spent <= end);
      })
      .reduce((sum, e) => sum + Number(e.amount ?? 0), 0)
      .toFixed(2),
  );

  // Recruitment & assets/docs baseline reads (company-scoped where possible)
  const jobRows = await safeSelectBaselineRows("job_openings", (q) => q);
  const scopedJobs =
    deptIds.size > 0
      ? jobRows.filter((j) => !j.department_id || deptIds.has(String(j.department_id)))
      : jobRows;
  const openJobRows = scopedJobs.filter(
    (j) => j.status === "open" || j.status === "published" || j.published_status === "published",
  );
  const openPositions = openJobRows.length;
  const openVacancies = openJobRows.reduce(
    (sum, j) => sum + Math.max(0, Number(j.openings_count ?? j.headcount ?? 1) - Number(j.filled_count ?? 0)),
    0,
  );

  const candRows = await safeSelectBaselineRows("candidates", (q) => q);
  const scopedJobIds = new Set(scopedJobs.map((j) => String(j.id)));
  const scopedCands =
    scopedJobIds.size > 0
      ? candRows.filter((c) => !c.job_id || scopedJobIds.has(String(c.job_id)))
      : candRows;
  const recruitmentCandidates = scopedCands.filter(
    (c) => c.stage !== "rejected" && c.stage !== "hired",
  ).length;
  const hiresCount = scopedCands.filter((c) => c.stage === "hired").length;

  const offerRows = await safeSelectBaselineRows("job_offers", (q) => q);
  const scopedCandIds = new Set(scopedCands.map((c) => String(c.id)));
  const offersCount =
    scopedCandIds.size > 0
      ? offerRows.filter((o) => scopedCandIds.has(String(o.candidate_id))).length
      : offerRows.length;

  const assetRows = await safeSelectBaselineRows("hardware_assets", (q) =>
    q.eq("status", "assigned"),
  );
  const empIdSet = new Set(empIds);
  const outstandingAssets =
    empIdSet.size > 0
      ? assetRows.filter(
          (a) =>
            !a.assigned_to_employee_id ||
            empIdSet.has(String(a.assigned_to_employee_id)),
        ).length
      : 0;

  const todayIso = new Date().toISOString().slice(0, 10);
  const in60DaysIso = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const expiringDocuments = docRows.filter((doc) => {
    const exp = String(doc.expiry_date || doc.expires_at || "").slice(0, 10);
    return exp !== "" && exp >= todayIso && exp <= in60DaysIso;
  }).length;

  const planRows = await safeSelectBaselineRows("workforce_plans", (q) => q);
  const scopedPlans =
    deptIds.size > 0
      ? planRows.filter((p) => !p.department_id || deptIds.has(String(p.department_id)))
      : planRows;
  const plannedTarget = scopedPlans.reduce((sum, p) => sum + Number(p.target_headcount ?? 0), 0);
  const workforcePlanVariance =
    plannedTarget > 0
      ? Number((((totalHeadcount - plannedTarget) / plannedTarget) * 100).toFixed(2))
      : 0;

  return {
    companyId,
    startDate: start,
    endDate: end,
    totalHeadcount,
    activeEmployees,
    saudiCount,
    expatCount,
    saudizationRate,
    nitaqatBand,
    newHires,
    turnoverCount,
    turnoverRate,
    attendanceRate,
    absenceCount,
    absenceRate,
    latenessCount,
    overtimeHours,
    leaveUtilizationDays,
    payrollCost,
    averageEmployeeCost,
    openPositions,
    openVacancies,
    recruitmentCandidates,
    offersCount,
    hiresCount,
    timeToFillDays: 0,
    performanceReviewCompletion: 0,
    averageRating: 0,
    workforcePlanVariance,
    expenseCost,
    outstandingAssets,
    expiringDocuments,
    pendingApprovals,
    generatedAt: new Date().toISOString(),
  };
}

export async function fetchReportDataServer(
  reportCode: string,
  companyId: string,
  filters: ReportFilterState,
  pagination: ReportPaginationState,
  sort: ReportSortState,
  canViewSensitive: boolean,
): Promise<ReportDataResponse> {
  const page = Math.max(1, pagination.page || 1);
  const pageSize = Math.max(1, Math.min(1000, pagination.pageSize || 25));

  const { data, error } = await supabase.rpc("query_report_data_atomic" as any, {
    p_report_code: reportCode,
    p_company_id: companyId,
    p_filters: filters,
    p_page: page,
    p_page_size: pageSize,
    p_sort_col: sort.column || "created_at",
    p_sort_dir: sort.direction || "desc",
    p_can_view_sensitive: canViewSensitive,
  });

  if (!error && data && typeof data === "object") {
    const resp = data as Record<string, unknown>;
    return {
      reportCode: (resp.report_code as string) || reportCode,
      companyId: (resp.company_id as string) || companyId,
      page: Number(resp.page || page),
      pageSize: Number(resp.page_size || pageSize),
      totalCount: Number(resp.total_count || 0),
      totalPages: Number(resp.total_pages || 0),
      data: Array.isArray(resp.data) ? (resp.data as Record<string, unknown>[]) : [],
      sensitiveDataMasked: Boolean(resp.sensitive_data_masked),
    };
  }

  if (error && !isMissingRpcOrTableError(error)) {
    throw error;
  }

  // Guarded PGRST202/PGRST205 fallback: query live baseline tables based on report type
  const deptIdFilter =
    filters?.departmentId && filters.departmentId !== "all" ? String(filters.departmentId) : null;
  const statusFilter =
    filters?.status && filters.status !== "all" ? String(filters.status) : null;
  const startFilter = filters?.startDate ? String(filters.startDate) : null;
  const endFilter = filters?.endDate ? String(filters.endDate) : null;
  const searchTerm = filters?.search ? String(filters.search).trim().toLowerCase() : "";

  const employees = await safeSelectBaselineRows("employees", (q) => q.eq("company_id", companyId));
  const departments = await safeSelectBaselineRows("departments", (q) => q.eq("company_id", companyId));
  const deptMap = new Map<string, string>(
    departments.map((d) => [String(d.id), String(d.name_ar || d.name || d.name_en || "عام")]),
  );
  const empMap = new Map<string, Record<string, any>>(employees.map((e) => [String(e.id), e]));
  const empIds = employees.map((e) => String(e.id));

  const formatEmpName = (e?: Record<string, any> | null): string => {
    if (!e) return "—";
    const ar = [e.first_name_ar, e.last_name_ar].filter(Boolean).join(" ").trim();
    return ar || String(e.full_name || "—");
  };

  let mappedRows: Record<string, unknown>[] = [];
  const code = String(reportCode || "").toUpperCase();

  if (code.startsWith("EMP_") || code === "MISSING_STATUTORY_IDS") {
    mappedRows = employees
      .filter((e) => {
        if (deptIdFilter && String(e.department_id) !== deptIdFilter) return false;
        if (statusFilter && String(e.status) !== statusFilter) return false;
        if (searchTerm) {
          const hay = `${e.employee_no ?? ""} ${formatEmpName(e)} ${e.email ?? ""}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      })
      .map((e) => ({
        id: e.id,
        employee_no: e.employee_no,
        full_name_ar: formatEmpName(e),
        full_name_en: [e.first_name_en, e.last_name_en].filter(Boolean).join(" ").trim(),
        email: e.email || e.work_email || "",
        job_title_ar: e.job_title_ar || e.job_title || e.position_title || "",
        department_name_ar: deptMap.get(String(e.department_id)) || "عام",
        status: e.status,
        hire_date: e.hire_date,
        nationality: e.nationality,
        contract_type: e.contract_type,
        national_id_or_iqama: canViewSensitive ? e.national_id_or_iqama : "********",
        basic_salary: canViewSensitive ? Number(e.basic_salary ?? 0) : null,
        total_salary: canViewSensitive ? Number(e.total_salary ?? e.basic_salary ?? 0) : null,
        created_at: e.created_at,
      }));
  } else if (code.startsWith("ATT_")) {
    const attRows =
      empIds.length > 0
        ? await safeSelectBaselineRows("attendance_records", (q) => q.in("employee_id", empIds))
        : [];
    mappedRows = attRows
      .filter((a) => {
        const emp = empMap.get(String(a.employee_id));
        if (!emp) return false;
        if (deptIdFilter && String(emp.department_id) !== deptIdFilter) return false;
        if (startFilter && String(a.work_date) < startFilter) return false;
        if (endFilter && String(a.work_date) > endFilter) return false;
        if (code === "ATT_LATENESS" && !(a.status === "late" || Number(a.late_minutes ?? 0) > 0)) {
          return false;
        } else if (code === "ATT_ABSENCE" && a.status !== "absent") {
          return false;
        } else if (
          code === "ATT_OVERTIME" &&
          !(Number(a.overtime_minutes ?? 0) > 0 || Number(a.worked_hours ?? 0) > 8)
        ) {
          return false;
        } else if (
          !["ATT_LATENESS", "ATT_ABSENCE", "ATT_OVERTIME"].includes(code) &&
          statusFilter &&
          String(a.status) !== statusFilter
        ) {
          return false;
        }
        if (searchTerm) {
          const hay = `${emp.employee_no ?? ""} ${formatEmpName(emp)}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      })
      .map((a) => {
        const emp = empMap.get(String(a.employee_id));
        const workedHours = Number(a.worked_hours ?? 0);
        const overtimeHours =
          Number(a.overtime_minutes ?? 0) > 0
            ? Number((Number(a.overtime_minutes) / 60).toFixed(2))
            : Math.max(0, Number((workedHours - 8).toFixed(2)));
        return {
          id: a.id,
          work_date: a.work_date,
          employee_no: emp?.employee_no ?? "",
          employee_name_ar: formatEmpName(emp),
          department_name_ar: deptMap.get(String(emp?.department_id)) || "العمليات",
          check_in: a.check_in ?? null,
          check_out: a.check_out ?? null,
          worked_hours: workedHours,
          status: a.status,
          overtime_hours: overtimeHours,
          note: a.note ?? null,
          created_at: a.created_at,
        };
      });
  } else if (
    code.startsWith("PAY_") ||
    code === "SOCIAL_INSURANCE_REGISTER" ||
    code === "MULTI_COUNTRY_PAYROLL_COMPARISON" ||
    code === "EOS_LIABILITY_BY_COUNTRY"
  ) {
    const runs = await safeSelectBaselineRows("payroll_runs", (q) => q.eq("company_id", companyId));
    const runMap = new Map<string, Record<string, any>>(runs.map((r) => [String(r.id), r]));
    const runIds = runs.map((r) => String(r.id));
    const details =
      runIds.length > 0
        ? await safeSelectBaselineRows("payroll_details", (q) => q.in("payroll_run_id", runIds))
        : [];
    mappedRows = details
      .filter((pd) => {
        const emp = empMap.get(String(pd.employee_id));
        if (deptIdFilter && String(emp?.department_id) !== deptIdFilter) return false;
        if (searchTerm) {
          const hay = `${emp?.employee_no ?? ""} ${formatEmpName(emp)}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      })
      .map((pd) => {
        const run = runMap.get(String(pd.payroll_run_id));
        const emp = empMap.get(String(pd.employee_id));
        return {
          id: pd.id,
          period_year: run?.period_year ?? null,
          period_month: run?.period_month ?? null,
          employee_no: emp?.employee_no ?? "",
          employee_name_ar: formatEmpName(emp),
          department_name_ar: deptMap.get(String(emp?.department_id)) || "عام",
          is_saudi: isSaudiNationality(emp?.nationality),
          iban: canViewSensitive ? emp?.iban ?? "" : "SA******************",
          basic_salary: canViewSensitive ? Number(pd.basic_salary ?? 0) : null,
          housing_allowance: canViewSensitive ? Number(pd.housing_allowance ?? 0) : null,
          transport_allowance: canViewSensitive ? Number(pd.transport_allowance ?? 0) : null,
          other_allowances: canViewSensitive ? Number(pd.other_allowances ?? 0) : null,
          overtime_amount: canViewSensitive ? Number(pd.overtime_amount ?? 0) : null,
          gross_salary: canViewSensitive ? Number(pd.gross_salary ?? 0) : null,
          statutory_employee: canViewSensitive ? Number(pd.gosi_employee ?? 0) : null,
          statutory_employer: canViewSensitive ? Number(pd.gosi_employer ?? 0) : null,
          total_deductions: canViewSensitive ? Number(pd.total_deductions ?? 0) : null,
          net_salary: canViewSensitive ? Number(pd.net_salary ?? 0) : null,
          status: run?.status ?? "draft",
          created_at: pd.created_at,
        };
      });
  } else if (code.startsWith("LEV_") || code.startsWith("WKF_") || code === "STATUTORY_OVERRIDE_AUDIT") {
    const reqRows =
      empIds.length > 0
        ? await safeSelectBaselineRows("requests", (q) => q.in("employee_id", empIds))
        : [];
    mappedRows = reqRows
      .filter((r) => {
        if (code.startsWith("LEV_") && r.type !== "leave") return false;
        const emp = empMap.get(String(r.employee_id));
        if (deptIdFilter && String(emp?.department_id) !== deptIdFilter) return false;
        if (statusFilter && String(r.status) !== statusFilter) return false;
        if (startFilter && r.start_date && String(r.start_date) < startFilter) return false;
        if (endFilter && r.end_date && String(r.end_date) > endFilter) return false;
        if (searchTerm) {
          const hay = `${r.reference ?? ""} ${emp?.employee_no ?? ""} ${formatEmpName(emp)}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      })
      .map((r) => {
        const emp = empMap.get(String(r.employee_id));
        return {
          id: r.id,
          reference: r.reference,
          type: r.type,
          employee_no: emp?.employee_no ?? "",
          employee_name_ar: formatEmpName(emp),
          department_name_ar: deptMap.get(String(emp?.department_id)) || "عام",
          start_date: r.start_date,
          end_date: r.end_date,
          days: r.days,
          reason: r.reason,
          status: r.status,
          created_at: r.created_at,
        };
      });
  } else if (code.startsWith("EXP_")) {
    const expRows =
      empIds.length > 0
        ? await safeSelectBaselineRows("expense_claims", (q) => q.in("employee_id", empIds))
        : [];
    mappedRows = expRows
      .filter((c) => {
        if (statusFilter && String(c.status) !== statusFilter) return false;
        const spent = String(c.spent_at || c.expense_date || "").slice(0, 10);
        if (startFilter && spent && spent < startFilter) return false;
        if (endFilter && spent && spent > endFilter) return false;
        if (searchTerm) {
          const hay = `${c.claim_no ?? ""} ${c.merchant_name ?? c.merchant ?? ""}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      })
      .map((c) => {
        const emp = empMap.get(String(c.employee_id));
        return {
          id: c.id,
          claim_number: c.claim_no || c.id,
          employee_no: emp?.employee_no ?? "",
          employee_name_ar: formatEmpName(emp),
          merchant_name: c.merchant_name || c.merchant || "",
          amount: Number(c.amount ?? 0),
          total_amount: Number(c.amount ?? 0),
          currency: c.currency || "SAR",
          spent_at: c.spent_at || c.expense_date || null,
          status: c.status,
          description: c.description || "",
          created_at: c.created_at,
        };
      });
  } else if (code.startsWith("ASS_")) {
    const assetRows = await safeSelectBaselineRows("hardware_assets", (q) => q);
    mappedRows = assetRows
      .filter((a) => {
        if (statusFilter && String(a.status) !== statusFilter) return false;
        if (searchTerm) {
          const hay = `${a.asset_tag ?? ""} ${a.name_ar ?? a.name ?? ""} ${a.serial_number ?? ""}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      })
      .map((a) => {
        const emp = a.assigned_to_employee_id ? empMap.get(String(a.assigned_to_employee_id)) : null;
        return {
          id: a.id,
          asset_tag: a.asset_tag,
          name_ar: a.name_ar || a.name || "",
          serial_number: a.serial_number,
          category: a.category,
          assigned_employee_name_ar: emp ? formatEmpName(emp) : a.assigned_to || "—",
          status: a.status,
          created_at: a.created_at,
        };
      });
  } else if (code.startsWith("DOC_") || code === "EXPIRING_RESIDENCY_WORK_PERMITS") {
    const docRows =
      empIds.length > 0
        ? await safeSelectBaselineRows("employee_documents", (q) => q.in("employee_id", empIds))
        : [];
    mappedRows = docRows
      .filter((d) => {
        if (statusFilter && String(d.status) !== statusFilter) return false;
        if (searchTerm) {
          const emp = empMap.get(String(d.employee_id));
          const hay = `${d.document_number ?? d.doc_number ?? ""} ${d.title_ar ?? ""} ${formatEmpName(emp)}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      })
      .map((d) => {
        const emp = empMap.get(String(d.employee_id));
        return {
          id: d.id,
          employee_no: emp?.employee_no ?? "",
          employee_name_ar: formatEmpName(emp),
          document_type: d.document_type || d.doc_type,
          document_number: d.document_number || d.doc_number || "",
          expiry_date: d.expiry_date || d.expires_at || null,
          status: d.status,
          created_at: d.created_at,
        };
      });
  } else if (code.startsWith("REC_")) {
    const candRows = await safeSelectBaselineRows("candidates", (q) => q);
    mappedRows = candRows
      .filter((c) => {
        if (statusFilter && String(c.stage) !== statusFilter) return false;
        if (searchTerm) {
          const hay = `${c.full_name ?? ""} ${c.email ?? ""}`.toLowerCase();
          if (!hay.includes(searchTerm)) return false;
        }
        return true;
      })
      .map((c) => ({
        id: c.id,
        full_name: c.full_name,
        email: c.email,
        phone: c.phone,
        stage: c.stage,
        source: c.source || "website",
        rating: c.rating ?? c.rating_score ?? 0,
        created_at: c.created_at,
      }));
  } else if (code.startsWith("WRK_")) {
    const plans = await safeSelectBaselineRows("workforce_plans", (q) => q);
    mappedRows = plans
      .filter((p) => {
        if (deptIdFilter && String(p.department_id) !== deptIdFilter) return false;
        if (statusFilter && String(p.status) !== statusFilter) return false;
        return true;
      })
      .map((p) => ({
        id: p.id,
        title_ar: p.title_ar,
        plan_year: p.plan_year,
        department_name_ar: deptMap.get(String(p.department_id)) || "عام",
        current_headcount: Number(p.current_headcount ?? 0),
        target_headcount: Number(p.target_headcount ?? 0),
        planned_hires: Number(p.planned_hires ?? 0),
        projected_cost: Number(p.projected_cost ?? 0),
        status: p.status,
        created_at: p.created_at,
      }));
  }

  const { pageRows, totalCount, totalPages } = sortAndPaginateRows(mappedRows, sort, page, pageSize);
  return {
    reportCode,
    companyId,
    page,
    pageSize,
    totalCount,
    totalPages,
    data: pageRows,
    sensitiveDataMasked: !canViewSensitive,
  };
}

// ============================================================================
// 6. REACT HOOKS
// ============================================================================
// ============================================================================

export function useExecutiveKpis(filters?: { startDate?: string; endDate?: string }) {
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id || "00000000-0000-0000-0000-000000000000";

  return useQuery<ExecutiveKpis, Error>({
    queryKey: queryKeys.reports.executiveKpis({ companyId, ...filters }),
    queryFn: async () => {
      return await fetchExecutiveKpisServer(companyId, filters?.startDate, filters?.endDate);
    },
    staleTime: 60 * 1000,
  });
}

export function useReportData(
  reportCode: string,
  filters: ReportFilterState,
  pagination: ReportPaginationState,
  sort: ReportSortState,
) {
  const { role } = useAuth();
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id || "00000000-0000-0000-0000-000000000000";

  // Strict Field Permission Whitelist
  const canViewSensitive = ["super_admin", "hr_manager", "payroll_officer", "finance_officer"].includes(role);

  return useQuery<ReportDataResponse, Error>({
    queryKey: queryKeys.reports.data(reportCode, filters, pagination, sort),
    queryFn: async () => {
      return await fetchReportDataServer(reportCode, companyId, filters, pagination, sort, canViewSensitive);
    },
    enabled: Boolean(reportCode),
    staleTime: 30 * 1000,
  });
}

export function useSavedReportFilters(reportCode?: string) {
  const { session, isDemo } = useAuth();
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id || "00000000-0000-0000-0000-000000000000";

  return useQuery<SavedReportFilter[], Error>({
    queryKey: queryKeys.reports.savedFilters(reportCode),
    queryFn: async () => {
      if (!session || isDemo) {
        const demoFilters: SavedReportFilter[] = [
          {
            id: "flt-demo-1",
            companyId,
            userId: "demo-user",
            reportCode: "EMP_DIR",
            nameAr: "موظفو المقر الرئيسي النشطون",
            nameEn: "Active HQ Employees",
            filters: { status: "active" },
            isShared: true,
            createdAt: new Date().toISOString(),
          },
          {
            id: "flt-demo-2",
            companyId,
            userId: "demo-user",
            reportCode: "ATT_LATENESS",
            nameAr: "تأخيرات الأسبوع الماضي",
            nameEn: "Last Week Lateness",
            filters: { datePreset: "last_7_days" },
            isShared: false,
            createdAt: new Date().toISOString(),
          },
        ];
        return demoFilters.filter((f) => !reportCode || f.reportCode === reportCode);
      }

      let q = supabase
        .from("saved_report_filters" as any)
        .select("*")
        .eq("company_id", companyId);

      if (reportCode) {
        q = q.eq("report_code", reportCode);
      }

      const { data, error } = await q.order("created_at", { ascending: false });
      if (error) {
        if (isMissingRpcOrTableError(error)) {
          const stored = readLocalJson<SavedReportFilter[]>(
            `madarx_saved_report_filters_${companyId}`,
            [],
          );
          return stored.filter((f) => !reportCode || f.reportCode === reportCode);
        }
        throw error;
      }

      return (data || []).map((row: any) => ({
        id: row.id,
        companyId: row.company_id,
        userId: row.user_id,
        reportCode: row.report_code,
        nameAr: row.name_ar,
        nameEn: row.name_en,
        filters: row.filters || {},
        selectedColumns: row.selected_columns,
        sortBy: row.sort_by,
        sortOrder: row.sort_order,
        isShared: Boolean(row.is_shared),
        createdAt: row.created_at,
      }));
    },
    staleTime: 60 * 1000,
  });
}

export function useReportFavorites() {
  const { session, isDemo, user } = useAuth();
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id || "00000000-0000-0000-0000-000000000000";

  return useQuery<string[], Error>({
    queryKey: queryKeys.reports.favorites(user?.id),
    queryFn: async () => {
      if (!session || isDemo) {
        return ["EMP_DIR", "ATT_SUMMARY", "PAY_REGISTER"];
      }

      const { data, error } = await supabase
        .from("report_favorites" as any)
        .select("report_code")
        .eq("company_id", companyId);

      if (error) {
        if (isMissingRpcOrTableError(error)) {
          return readLocalJson<string[]>(
            `madarx_report_favorites_${companyId}_${user?.id || "anon"}`,
            [],
          );
        }
        throw error;
      }
      return (data || []).map((r: any) => r.report_code);
    },
    staleTime: 60 * 1000,
  });
}

export function useRecentReports() {
  const { session, isDemo, user } = useAuth();
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id || "00000000-0000-0000-0000-000000000000";

  return useQuery<{ reportCode: string; openedAt: string }[], Error>({
    queryKey: queryKeys.reports.recents(user?.id),
    queryFn: async () => {
      if (!session || isDemo) {
        return [
          { reportCode: "EMP_DIR", openedAt: new Date(Date.now() - 3600000).toISOString() },
          { reportCode: "ATT_LATENESS", openedAt: new Date(Date.now() - 7200000).toISOString() },
          { reportCode: "PAY_REGISTER", openedAt: new Date(Date.now() - 14400000).toISOString() },
        ];
      }

      const { data, error } = await supabase
        .from("report_recents" as any)
        .select("report_code, opened_at")
        .eq("company_id", companyId)
        .order("opened_at", { ascending: false })
        .limit(6);

      if (error) {
        if (isMissingRpcOrTableError(error)) {
          return readLocalJson<{ reportCode: string; openedAt: string }[]>(
            `madarx_report_recents_${companyId}_${user?.id || "anon"}`,
            [],
          ).slice(0, 6);
        }
        throw error;
      }
      return (data || []).map((r: any) => ({
        reportCode: r.report_code,
        openedAt: r.opened_at,
      }));
    },
    staleTime: 30 * 1000,
  });
}

export function useMetricCatalog() {
  return useQuery<readonly MetricCatalogItem[], Error>({
    queryKey: queryKeys.reports.metrics(),
    queryFn: async () => {
      return METRIC_CATALOG;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useReportMutations() {
  const queryClient = useQueryClient();
  const { session, isDemo, user } = useAuth();
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id || "00000000-0000-0000-0000-000000000000";

  const saveFilter = useMutation({
    mutationFn: async (input: {
      reportCode: string;
      nameAr: string;
      nameEn?: string;
      filters: ReportFilterState;
      selectedColumns?: string[];
      sortBy?: string;
      sortOrder?: "asc" | "desc";
      isShared?: boolean;
    }) => {
      if (!session || isDemo) {
        return { ok: true, filterId: `flt-${Date.now()}` };
      }

      const { data, error } = await supabase.rpc("save_report_filter_atomic" as any, {
        p_company_id: companyId,
        p_report_code: input.reportCode,
        p_name_ar: input.nameAr,
        p_name_en: input.nameEn || null,
        p_filters: input.filters,
        p_selected_columns: input.selectedColumns || null,
        p_sort_by: input.sortBy || null,
        p_sort_order: input.sortOrder || "asc",
        p_is_shared: input.isShared || false,
      });

      if (!error) return data;
      if (!isMissingRpcOrTableError(error)) throw error;

      const { data: inserted, error: insertErr } = await (supabase as any)
        .from("saved_report_filters")
        .insert({
          company_id: companyId,
          user_id: user?.id || null,
          report_code: input.reportCode,
          name_ar: input.nameAr,
          name_en: input.nameEn || null,
          filters: input.filters,
          selected_columns: input.selectedColumns || null,
          sort_by: input.sortBy || null,
          sort_order: input.sortOrder || "asc",
          is_shared: Boolean(input.isShared),
        })
        .select("id")
        .single();

      if (!insertErr && inserted) {
        return { ok: true, filterId: inserted.id, filter_id: inserted.id };
      }
      if (insertErr && !isMissingRpcOrTableError(insertErr)) {
        throw insertErr;
      }

      const storageKey = `madarx_saved_report_filters_${companyId}`;
      const existing = readLocalJson<SavedReportFilter[]>(storageKey, []);
      const filterId = `flt-${Date.now()}`;
      const newEntry: SavedReportFilter = {
        id: filterId,
        companyId,
        userId: user?.id || "local",
        reportCode: input.reportCode,
        nameAr: input.nameAr,
        nameEn: input.nameEn,
        filters: input.filters,
        selectedColumns: input.selectedColumns,
        sortBy: input.sortBy,
        sortOrder: input.sortOrder || "asc",
        isShared: Boolean(input.isShared),
        createdAt: new Date().toISOString(),
      };
      writeLocalJson(storageKey, [newEntry, ...existing]);
      return { ok: true, filterId, filter_id: filterId };
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.reports.savedFilters(variables.reportCode),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.reports.savedFilters(),
      });
    },
  });

  const deleteFilter = useMutation({
    mutationFn: async (filterId: string) => {
      if (!session || isDemo) {
        return { ok: true };
      }

      const { data, error } = await supabase.rpc("delete_saved_filter_atomic" as any, {
        p_filter_id: filterId,
      });

      if (!error) return data;
      if (!isMissingRpcOrTableError(error)) throw error;

      const { error: delErr } = await (supabase as any)
        .from("saved_report_filters")
        .delete()
        .eq("id", filterId)
        .eq("company_id", companyId);

      if (!delErr) return { ok: true };
      if (!isMissingRpcOrTableError(delErr)) throw delErr;

      const storageKey = `madarx_saved_report_filters_${companyId}`;
      const existing = readLocalJson<SavedReportFilter[]>(storageKey, []);
      writeLocalJson(
        storageKey,
        existing.filter((f) => f.id !== filterId),
      );
      return { ok: true };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.reports.savedFilters(),
      });
    },
  });

  const toggleFavorite = useMutation({
    mutationFn: async (reportCode: string) => {
      if (!session || isDemo) {
        return { ok: true, is_favorite: true };
      }

      const { data, error } = await supabase.rpc("toggle_report_favorite" as any, {
        p_company_id: companyId,
        p_report_code: reportCode,
      });

      if (!error) return data;
      if (!isMissingRpcOrTableError(error)) throw error;

      const { data: existingRow, error: checkErr } = await (supabase as any)
        .from("report_favorites")
        .select("id")
        .eq("company_id", companyId)
        .eq("report_code", reportCode)
        .maybeSingle();

      if (!checkErr) {
        if (existingRow?.id) {
          const { error: delErr } = await (supabase as any)
            .from("report_favorites")
            .delete()
            .eq("id", existingRow.id);
          if (delErr && !isMissingRpcOrTableError(delErr)) throw delErr;
          return { ok: true, is_favorite: false };
        }
        const { error: insErr } = await (supabase as any)
          .from("report_favorites")
          .insert({
            company_id: companyId,
            user_id: user?.id || null,
            report_code: reportCode,
          });
        if (insErr && !isMissingRpcOrTableError(insErr)) throw insErr;
        return { ok: true, is_favorite: true };
      }
      if (!isMissingRpcOrTableError(checkErr)) throw checkErr;

      const storageKey = `madarx_report_favorites_${companyId}_${user?.id || "anon"}`;
      const current = readLocalJson<string[]>(storageKey, []);
      const exists = current.includes(reportCode);
      const next = exists ? current.filter((c) => c !== reportCode) : [reportCode, ...current];
      writeLocalJson(storageKey, next);
      return { ok: true, is_favorite: !exists };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.reports.favorites(),
      });
    },
  });

  const logRecentAccess = useMutation({
    mutationFn: async (reportCode: string) => {
      if (!session || isDemo) return { ok: true };

      const { data, error } = await supabase.rpc("log_recent_report_access" as any, {
        p_company_id: companyId,
        p_report_code: reportCode,
      });
      if (!error) return data;
      if (!isMissingRpcOrTableError(error)) throw error;

      const { error: insErr } = await (supabase as any).from("report_recents").insert({
        company_id: companyId,
        user_id: user?.id || null,
        report_code: reportCode,
        opened_at: new Date().toISOString(),
      });
      if (!insErr) return { ok: true };
      if (!isMissingRpcOrTableError(insErr)) throw insErr;

      const storageKey = `madarx_report_recents_${companyId}_${user?.id || "anon"}`;
      const current = readLocalJson<{ reportCode: string; openedAt: string }[]>(storageKey, []);
      const filtered = current.filter((r) => r.reportCode !== reportCode);
      writeLocalJson(
        storageKey,
        [{ reportCode, openedAt: new Date().toISOString() }, ...filtered].slice(0, 20),
      );
      return { ok: true };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.reports.recents(),
      });
    },
  });

  const logReportGeneration = useMutation({
    mutationFn: async (input: {
      reportCode: string;
      filters: ReportFilterState;
      rowCount: number;
      exportFormat: "csv" | "excel" | "pdf" | "preview" | "wps_sif";
      sensitiveAccessed?: boolean;
    }) => {
      if (!session || isDemo) {
        return { ok: true };
      }

      const { data, error } = await supabase.rpc("log_report_generation_atomic" as any, {
        p_company_id: companyId,
        p_report_code: input.reportCode,
        p_filters: input.filters,
        p_row_count: input.rowCount,
        p_export_format: input.exportFormat,
        p_sensitive_accessed: input.sensitiveAccessed || false,
      });

      if (!error) return data;
      if (!isMissingRpcOrTableError(error)) throw error;
      return { ok: true, fallback: true };
    },
  });

  return {
    saveFilter,
    deleteFilter,
    toggleFavorite,
    logRecentAccess,
    logReportGeneration,
  };
}
