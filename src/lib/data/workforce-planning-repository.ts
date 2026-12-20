import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "../query/query-keys";
import { useAuth } from "../auth/AuthContext";
import { AppMutationError, type MutationDataMode } from "./reliable-mutation";

// Suppress unused import warning â€” MutationDataMode is used by domain index
type _MDE = MutationDataMode;

// Typecast client to access RPCs & custom tables safely
const db = supabase as any;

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

function isMissingColumnOrRelationError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string; details?: string; hint?: string };
  const code = String(err.code ?? "").toUpperCase();
  if (code === "42501" || code === "22023") {
    return false;
  }
  if (code === "PGRST200" || code === "PGRST204" || code === "42703") {
    return true;
  }
  const msg = `${err.message ?? ""} ${err.details ?? ""} ${err.hint ?? ""}`;
  return /could not find.*(column|relationship)|column .* does not exist/i.test(msg);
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

function readLocalWfStore<T>(key: string, fallback: T): T {
  try {
    if (typeof window === "undefined" || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalWfStore<T>(key: string, value: T): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or SSR errors
  }
}

function makeWfUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
}

const LOCAL_WF_LINES_KEY = "madarx_wf_plan_lines";
const LOCAL_WF_FORECASTS_KEY = "madarx_wf_monthly_forecasts";
const LOCAL_WF_HCR_KEY = "madarx_wf_headcount_requests";

// ============================================================================
// 1. DOMAIN INTERFACES & TYPES
// ============================================================================

export type WorkforcePlanStatus = "draft" | "pending_approval" | "approved";
export type WorkforcePlanType = "annual" | "quarterly" | "project";
export type HeadcountRequestStatus =
  | "draft"
  | "submitted"
  | "approved"
  | "rejected"
  | "fulfilled"
  | "cancelled";
export type HeadcountRequestPriority = "low" | "normal" | "high" | "critical";

export interface WorkforcePlanEnriched {
  id: string;
  companyId?: string;
  titleAr: string;
  titleEn?: string;
  planYear: number;
  fiscalYear: number;
  planCode?: string;
  planType: WorkforcePlanType;
  versionNumber: number;
  parentPlanId?: string;
  isBaseline: boolean;
  scenarioLabel?: string;
  departmentId?: string;
  departmentName?: string;
  currentHeadcount: number;
  plannedHires: number;
  plannedExits: number;
  targetHeadcount: number;
  currentBudget: number;
  projectedCost: number;
  fteBudget: number;
  totalCompensationBudget: number;
  benefitsBudget: number;
  trainingBudget: number;
  recruitmentBudget: number;
  saudizationTargetPct: number;
  status: WorkforcePlanStatus;
  approvedBy?: string;
  approvedAt?: string;
  submittedAt?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkforcePlanLine {
  id: string;
  companyId: string;
  planId: string;
  jobPositionId?: string;
  departmentId?: string;
  departmentName?: string;
  costCenterId?: string;
  workLocationId?: string;
  positionTitleAr: string;
  positionTitleEn?: string;
  positionGrade?: string;
  employmentType: "full_time" | "part_time" | "contract" | "intern";
  plannedHeadcount: number;
  currentActualHeadcount: number;
  targetHeadcount: number;
  hiresPlanned: number;
  exitsPlanned: number;
  internalTransfersIn: number;
  internalTransfersOut: number;
  ftePerHead: number;
  avgMonthlyCompensation: number;
  lineStatus: "draft" | "active" | "approved" | "cancelled";
  lineNotes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkforcePlanMonthlyForecast {
  id: string;
  companyId: string;
  planId: string;
  planLineId?: string;
  departmentId?: string;
  forecastYear: number;
  forecastMonth: number;
  forecastHeadcount: number;
  forecastHires: number;
  forecastExits: number;
  forecastFte: number;
  forecastTotalCost: number;
  forecastBaseSalary: number;
  forecastAllowances: number;
  forecastBenefits: number;
  actualHeadcount?: number;
  actualCost?: number;
  varianceHeadcount?: number;
  varianceCost?: number;
}

export interface HeadcountRequest {
  id: string;
  companyId: string;
  requestNo: string;
  planId?: string;
  planLineId?: string;
  departmentId?: string;
  departmentName?: string;
  costCenterId?: string;
  jobPositionId?: string;
  positionTitleAr: string;
  positionTitleEn?: string;
  employmentType: "full_time" | "part_time" | "contract" | "intern";
  requestedHeadcount: number;
  approvedHeadcount?: number;
  justificationAr?: string;
  priority: HeadcountRequestPriority;
  targetStartDate?: string;
  minMonthlySalary?: number;
  maxMonthlySalary?: number;
  status: HeadcountRequestStatus;
  requestedBy?: string;
  approvedBy?: string;
  approvedAt?: string;
  linkedJobOpeningId?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkforceKPIs {
  ok: boolean;
  success: boolean;
  fiscalYear: number;
  // Headcount
  totalEmployed: number;
  totalActive: number;
  saudiCount: number;
  expatCount: number;
  fteTotal: number;
  saudizationPct: number;
  // Plans
  plansCount: number;
  approvedPlans: number;
  pendingPlans: number;
  totalPlannedHires: number;
  // Requests
  totalHeadcountRequests: number;
  approvedHcRequests: number;
  // Gaps & budget
  openVacancies: number;
  totalCompensationBudget: number;
  avgMonthlyPayroll: number;
}

export interface ActualHeadcountResult {
  ok: boolean;
  success: boolean;
  asOfDate: string;
  totalActive: number;
  totalProbation: number;
  totalOnLeave: number;
  totalEmployed: number;
  saudiCount: number;
  expatCount: number;
  fteTotal: number;
  saudizationPct: number;
  deptBreakdown: {
    department_id: string;
    department_name: string;
    active: number;
    probation: number;
    on_leave: number;
    total_employed: number;
  }[];
}

export interface PlanVsActualResult {
  ok: boolean;
  success: boolean;
  planId: string;
  planCode?: string;
  planStatus: string;
  fiscalYear: number;
  plannedTargetHeadcount: number;
  plannedFteBudget: number;
  actualEmployed: number;
  actualFte: number;
  headcountGap: number;
  fteGap: number;
  plannedTotalCompensationBudget: number;
  planLines: {
    line_id: string;
    position_title_ar: string;
    department_id?: string;
    employment_type: string;
    planned_headcount: number;
    target_headcount: number;
    hires_planned: number;
    exits_planned: number;
    avg_monthly_compensation: number;
    fte_per_head: number;
    actual_in_dept: number;
  }[];
}

// ============================================================================
// 2. MAPPER FUNCTIONS
// ============================================================================

function mapPlan(row: Record<string, unknown>): WorkforcePlanEnriched {
  return {
    id: row.id as string,
    companyId: row.company_id as string | undefined,
    titleAr: row.title_ar as string,
    titleEn: row.title_en as string | undefined,
    planYear: Number(row.plan_year),
    fiscalYear: Number(row.fiscal_year ?? row.plan_year),
    planCode: row.plan_code as string | undefined,
    planType: (row.plan_type ?? "annual") as WorkforcePlanType,
    versionNumber: Number(row.version_number ?? 1),
    parentPlanId: row.parent_plan_id as string | undefined,
    isBaseline: Boolean(row.is_baseline ?? true),
    scenarioLabel: row.scenario_label as string | undefined,
    departmentId: row.department_id as string | undefined,
    departmentName: row.department_name as string | undefined,
    currentHeadcount: Number(row.current_headcount ?? 0),
    plannedHires: Number(row.planned_hires ?? 0),
    plannedExits: Number(row.planned_exits ?? 0),
    targetHeadcount: Number(row.target_headcount ?? 0),
    currentBudget: Number(row.current_budget ?? 0),
    projectedCost: Number(row.projected_cost ?? 0),
    fteBudget: Number(row.fte_budget ?? 0),
    totalCompensationBudget: Number(row.total_compensation_budget ?? 0),
    benefitsBudget: Number(row.benefits_budget ?? 0),
    trainingBudget: Number(row.training_budget ?? 0),
    recruitmentBudget: Number(row.recruitment_budget ?? 0),
    saudizationTargetPct: Number(row.saudization_target_pct ?? 0),
    status: (row.status ?? "draft") as WorkforcePlanStatus,
    approvedBy: row.approved_by as string | undefined,
    approvedAt: row.approved_at as string | undefined,
    submittedAt: row.submitted_at as string | undefined,
    notes: row.notes as string | undefined,
    createdAt: row.created_at as string | undefined,
    updatedAt: row.updated_at as string | undefined,
  };
}

function mapLine(row: Record<string, unknown>): WorkforcePlanLine {
  return {
    id: row.id as string,
    companyId: row.company_id as string,
    planId: row.plan_id as string,
    jobPositionId: row.job_position_id as string | undefined,
    departmentId: row.department_id as string | undefined,
    departmentName: row.department_name as string | undefined,
    costCenterId: row.cost_center_id as string | undefined,
    workLocationId: row.work_location_id as string | undefined,
    positionTitleAr: row.position_title_ar as string,
    positionTitleEn: row.position_title_en as string | undefined,
    positionGrade: row.position_grade as string | undefined,
    employmentType: (row.employment_type ?? "full_time") as WorkforcePlanLine["employmentType"],
    plannedHeadcount: Number(row.planned_headcount ?? 0),
    currentActualHeadcount: Number(row.current_actual_headcount ?? 0),
    targetHeadcount: Number(row.target_headcount ?? 0),
    hiresPlanned: Number(row.hires_planned ?? 0),
    exitsPlanned: Number(row.exits_planned ?? 0),
    internalTransfersIn: Number(row.internal_transfers_in ?? 0),
    internalTransfersOut: Number(row.internal_transfers_out ?? 0),
    ftePerHead: Number(row.fte_per_head ?? 1),
    avgMonthlyCompensation: Number(row.avg_monthly_compensation ?? 0),
    lineStatus: (row.line_status ?? "draft") as WorkforcePlanLine["lineStatus"],
    lineNotes: row.line_notes as string | undefined,
    createdAt: row.created_at as string | undefined,
    updatedAt: row.updated_at as string | undefined,
  };
}

function mapForecast(row: Record<string, unknown>): WorkforcePlanMonthlyForecast {
  return {
    id: row.id as string,
    companyId: row.company_id as string,
    planId: row.plan_id as string,
    planLineId: row.plan_line_id as string | undefined,
    departmentId: row.department_id as string | undefined,
    forecastYear: Number(row.forecast_year),
    forecastMonth: Number(row.forecast_month),
    forecastHeadcount: Number(row.forecast_headcount ?? 0),
    forecastHires: Number(row.forecast_hires ?? 0),
    forecastExits: Number(row.forecast_exits ?? 0),
    forecastFte: Number(row.forecast_fte ?? 0),
    forecastTotalCost: Number(row.forecast_total_cost ?? 0),
    forecastBaseSalary: Number(row.forecast_base_salary ?? 0),
    forecastAllowances: Number(row.forecast_allowances ?? 0),
    forecastBenefits: Number(row.forecast_benefits ?? 0),
    actualHeadcount: row.actual_headcount != null ? Number(row.actual_headcount) : undefined,
    actualCost: row.actual_cost != null ? Number(row.actual_cost) : undefined,
    varianceHeadcount: row.variance_headcount != null ? Number(row.variance_headcount) : undefined,
    varianceCost: row.variance_cost != null ? Number(row.variance_cost) : undefined,
  };
}

function mapHeadcountRequest(row: Record<string, unknown>): HeadcountRequest {
  return {
    id: row.id as string,
    companyId: row.company_id as string,
    requestNo: row.request_no as string,
    planId: row.plan_id as string | undefined,
    planLineId: row.plan_line_id as string | undefined,
    departmentId: row.department_id as string | undefined,
    departmentName: row.department_name as string | undefined,
    costCenterId: row.cost_center_id as string | undefined,
    jobPositionId: row.job_position_id as string | undefined,
    positionTitleAr: row.position_title_ar as string,
    positionTitleEn: row.position_title_en as string | undefined,
    employmentType: (row.employment_type ?? "full_time") as HeadcountRequest["employmentType"],
    requestedHeadcount: Number(row.requested_headcount ?? 1),
    approvedHeadcount: row.approved_headcount != null ? Number(row.approved_headcount) : undefined,
    justificationAr: row.justification_ar as string | undefined,
    priority: (row.priority ?? "normal") as HeadcountRequestPriority,
    targetStartDate: row.target_start_date as string | undefined,
    minMonthlySalary: row.min_monthly_salary != null ? Number(row.min_monthly_salary) : undefined,
    maxMonthlySalary: row.max_monthly_salary != null ? Number(row.max_monthly_salary) : undefined,
    status: (row.status ?? "draft") as HeadcountRequestStatus,
    requestedBy: row.requested_by as string | undefined,
    approvedBy: row.approved_by as string | undefined,
    approvedAt: row.approved_at as string | undefined,
    linkedJobOpeningId: row.linked_job_opening_id as string | undefined,
    notes: row.notes as string | undefined,
    createdAt: row.created_at as string | undefined,
    updatedAt: row.updated_at as string | undefined,
  };
}

// ============================================================================
// 3. QUERY HOOKS
// ============================================================================

export function useWorkforcePlans(filters?: { fiscalYear?: number; status?: string }) {
  const { session } = useAuth();
  return useQuery({
    queryKey: queryKeys.workforce.plans(filters),
    enabled: Boolean(session),
    queryFn: async () => {
      let query = db
        .from("workforce_plans")
        .select(`
          *,
          departments!workforce_plans_department_id_fkey(name)
        `)
        .order("created_at", { ascending: false });

      if (filters?.fiscalYear) {
        query = query.eq("fiscal_year", filters.fiscalYear);
      }
      if (filters?.status) {
        query = query.eq("status", filters.status);
      }

      const { data, error } = await query;
      if (error) {
        if (isMissingRpcOrTableError(error)) return [] as WorkforcePlanEnriched[];
        if (isMissingColumnOrRelationError(error)) {
          let fbQuery = db
            .from("workforce_plans")
            .select("*")
            .order("created_at", { ascending: false });
          if (filters?.fiscalYear) fbQuery = fbQuery.eq("plan_year", filters.fiscalYear);
          if (filters?.status) fbQuery = fbQuery.eq("status", filters.status);
          const fb = await fbQuery;
          if (fb.error) {
            if (isMissingRpcOrTableError(fb.error)) return [] as WorkforcePlanEnriched[];
            throw new AppMutationError(fb.error.message, "backend", { code: fb.error.code });
          }
          return (fb.data ?? []).map((row: Record<string, unknown>) =>
            mapPlan(row),
          ) as WorkforcePlanEnriched[];
        }
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }

      return (data ?? []).map((row: Record<string, unknown>) =>
        mapPlan({
          ...row,
          department_name: (row.departments as { name?: string } | null)?.name,
        })
      ) as WorkforcePlanEnriched[];
    },
    staleTime: 30_000,
  });
}

export function useWorkforcePlan(planId: string | null) {
  const { session } = useAuth();
  return useQuery({
    queryKey: queryKeys.workforce.plan(planId ?? ""),
    enabled: Boolean(session && planId),
    queryFn: async () => {
      const { data, error } = await db
        .from("workforce_plans")
        .select(`
          *,
          departments!workforce_plans_department_id_fkey(name)
        `)
        .eq("id", planId)
        .maybeSingle();

      if (error) {
        if (isMissingRpcOrTableError(error)) return null;
        if (isMissingColumnOrRelationError(error)) {
          const fb = await db.from("workforce_plans").select("*").eq("id", planId).maybeSingle();
          if (fb.error) {
            if (isMissingRpcOrTableError(fb.error)) return null;
            throw new AppMutationError(fb.error.message, "backend", { code: fb.error.code });
          }
          return fb.data ? mapPlan(fb.data) : null;
        }
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }
      if (!data) return null;

      return mapPlan({
        ...data,
        department_name: (data.departments as { name?: string } | null)?.name,
      }) as WorkforcePlanEnriched;
    },
    staleTime: 30_000,
  });
}

export function useWorkforcePlanLines(planId: string | null) {
  const { session } = useAuth();
  return useQuery({
    queryKey: queryKeys.workforce.planLines(planId ?? ""),
    enabled: Boolean(session && planId),
    queryFn: async () => {
      const { data, error } = await db
        .from("workforce_plan_lines")
        .select(`
          *,
          departments!workforce_plan_lines_department_id_fkey(name)
        `)
        .eq("plan_id", planId)
        .order("created_at", { ascending: true });

      if (error) {
        if (isMissingRpcOrTableError(error)) {
          const stored = readLocalWfStore<WorkforcePlanLine[]>(LOCAL_WF_LINES_KEY, []);
          return stored.filter((l) => l.planId === planId);
        }
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }

      return (data ?? []).map((row: Record<string, unknown>) =>
        mapLine({
          ...row,
          department_name: (row.departments as { name?: string } | null)?.name,
        })
      ) as WorkforcePlanLine[];
    },
    staleTime: 30_000,
  });
}

export function useWorkforcePlanForecasts(planId: string | null, fiscalYear?: number) {
  const { session } = useAuth();
  return useQuery({
    queryKey: queryKeys.workforce.forecasts(planId ?? "", fiscalYear),
    enabled: Boolean(session && planId),
    queryFn: async () => {
      let query = db
        .from("workforce_plan_monthly_forecasts")
        .select("*")
        .eq("plan_id", planId)
        .order("forecast_year", { ascending: true })
        .order("forecast_month", { ascending: true });

      if (fiscalYear) {
        query = query.eq("forecast_year", fiscalYear);
      }

      const { data, error } = await query;
      if (error) {
        if (isMissingRpcOrTableError(error)) {
          const stored = readLocalWfStore<WorkforcePlanMonthlyForecast[]>(LOCAL_WF_FORECASTS_KEY, []);
          return stored
            .filter((f) => f.planId === planId && (!fiscalYear || f.forecastYear === fiscalYear))
            .sort((a, b) => a.forecastYear - b.forecastYear || a.forecastMonth - b.forecastMonth);
        }
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }

      return (data ?? []).map(mapForecast) as WorkforcePlanMonthlyForecast[];
    },
    staleTime: 30_000,
  });
}

export function useHeadcountRequests(filters?: { status?: string; planId?: string }) {
  const { session } = useAuth();
  return useQuery({
    queryKey: queryKeys.workforce.headcountRequests(filters),
    enabled: Boolean(session),
    queryFn: async () => {
      let query = db
        .from("headcount_requests")
        .select(`
          *,
          departments!headcount_requests_department_id_fkey(name)
        `)
        .order("created_at", { ascending: false });

      if (filters?.status) {
        query = query.eq("status", filters.status);
      }
      if (filters?.planId) {
        query = query.eq("plan_id", filters.planId);
      }

      const { data, error } = await query;
      if (error) {
        if (isMissingRpcOrTableError(error)) {
          const stored = readLocalWfStore<HeadcountRequest[]>(LOCAL_WF_HCR_KEY, []);
          return stored.filter((r) => {
            if (filters?.status && r.status !== filters.status) return false;
            if (filters?.planId && r.planId !== filters.planId) return false;
            return true;
          });
        }
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }

      return (data ?? []).map((row: Record<string, unknown>) =>
        mapHeadcountRequest({
          ...row,
          department_name: (row.departments as { name?: string } | null)?.name,
        })
      ) as HeadcountRequest[];
    },
    staleTime: 30_000,
  });
}

export function useWorkforceKPIs(companyId: string | null, fiscalYear?: number) {
  const { session } = useAuth();
  return useQuery({
    queryKey: queryKeys.workforce.kpis(companyId ?? "current", fiscalYear),
    enabled: Boolean(session && companyId),
    queryFn: async () => {
      const { data, error } = await db.rpc("get_workforce_kpis_atomic", {
        p_company_id: companyId,
        p_fiscal_year: fiscalYear ?? null,
      });

      if (error) {
        if (!isMissingRpcOrTableError(error)) {
          throw new AppMutationError(error.message, "backend", { code: error.code });
        }

        // Guarded PGRST202/PGRST205 fallback: compute real aggregates from baseline tables
        const targetYear = fiscalYear ?? new Date().getFullYear();
        const [empRes, plansRes, jobsRes, payrollRes] = await Promise.all([
          db.from("employees").select("id, status, nationality, contract_type, total_salary, basic_salary").eq("company_id", companyId),
          db.from("workforce_plans").select("*"),
          db.from("job_openings").select("openings_count, headcount, filled_count, status, published_status"),
          db.from("payroll_runs").select("total_net_salary, total_employer_gosi, status").eq("company_id", companyId),
        ]);

        if (empRes.error && !isMissingRpcOrTableError(empRes.error)) {
          throw new AppMutationError(empRes.error.message, "backend", { code: empRes.error.code });
        }
        if (plansRes.error && !isMissingRpcOrTableError(plansRes.error)) {
          throw new AppMutationError(plansRes.error.message, "backend", { code: plansRes.error.code });
        }

        const emps: Record<string, any>[] = Array.isArray(empRes.data) ? empRes.data : [];
        const employed = emps.filter((e) => e.status !== "terminated");
        const totalEmployed = employed.length;
        const totalActive = employed.filter((e) => e.status === "active").length;
        const saudiCount = employed.filter((e) => isSaudiNationality(e.nationality)).length;
        const expatCount = totalEmployed - saudiCount;
        const fteTotal = Number(
          employed
            .reduce((sum, e) => sum + (e.contract_type === "part_time" ? 0.5 : 1.0), 0)
            .toFixed(2),
        );
        const saudizationPct =
          totalEmployed > 0 ? Number(((saudiCount / totalEmployed) * 100).toFixed(2)) : 0;

        const allPlans: Record<string, any>[] = Array.isArray(plansRes.data) ? plansRes.data : [];
        const yearPlans = fiscalYear
          ? allPlans.filter((p) => Number(p.fiscal_year ?? p.plan_year) === fiscalYear)
          : allPlans;
        const plansCount = yearPlans.length;
        const approvedPlans = yearPlans.filter((p) => p.status === "approved").length;
        const pendingPlans = yearPlans.filter((p) => p.status === "pending_approval").length;
        const totalPlannedHires = yearPlans.reduce((sum, p) => sum + Number(p.planned_hires ?? 0), 0);
        const totalCompensationBudget = yearPlans.reduce(
          (sum, p) => sum + Number(p.total_compensation_budget ?? p.projected_cost ?? 0),
          0,
        );

        const localHcrs = readLocalWfStore<HeadcountRequest[]>(LOCAL_WF_HCR_KEY, []).filter(
          (r) => !companyId || r.companyId === companyId,
        );
        const totalHeadcountRequests = localHcrs.length;
        const approvedHcRequests = localHcrs.filter((r) => r.status === "approved").length;

        const jobs: Record<string, any>[] = Array.isArray(jobsRes.data) ? jobsRes.data : [];
        const openJobVacancies = jobs
          .filter((j) => j.status === "open" || j.status === "published" || j.published_status === "published")
          .reduce(
            (sum, j) =>
              sum + Math.max(0, Number(j.openings_count ?? j.headcount ?? 1) - Number(j.filled_count ?? 0)),
            0,
          );
        const approvedTarget = yearPlans
          .filter((p) => p.status === "approved")
          .reduce((sum, p) => sum + Number(p.target_headcount ?? 0), 0);
        const openVacancies =
          openJobVacancies > 0 ? openJobVacancies : Math.max(0, approvedTarget - totalEmployed);

        const runs: Record<string, any>[] = Array.isArray(payrollRes.data) ? payrollRes.data : [];
        const avgMonthlyPayroll =
          runs.length > 0
            ? Number(
                (
                  runs.reduce(
                    (sum, r) => sum + Number(r.total_net_salary ?? 0) + Number(r.total_employer_gosi ?? 0),
                    0,
                  ) / runs.length
                ).toFixed(2),
              )
            : Number(
                employed
                  .reduce((sum, e) => sum + Number(e.total_salary ?? e.basic_salary ?? 0), 0)
                  .toFixed(2),
              );

        return {
          ok: true,
          success: true,
          fiscalYear: targetYear,
          totalEmployed,
          totalActive,
          saudiCount,
          expatCount,
          fteTotal,
          saudizationPct,
          plansCount,
          approvedPlans,
          pendingPlans,
          totalPlannedHires,
          totalHeadcountRequests,
          approvedHcRequests,
          openVacancies,
          totalCompensationBudget,
          avgMonthlyPayroll,
        } as WorkforceKPIs;
      }

      const d = data as Record<string, unknown>;
      return {
        ok: Boolean(d.ok),
        success: Boolean(d.success),
        fiscalYear: Number(d.fiscal_year),
        totalEmployed: Number(d.total_employed ?? 0),
        totalActive: Number(d.total_active ?? 0),
        saudiCount: Number(d.saudi_count ?? 0),
        expatCount: Number(d.expat_count ?? 0),
        fteTotal: Number(d.fte_total ?? 0),
        saudizationPct: Number(d.saudization_pct ?? 0),
        plansCount: Number(d.plans_count ?? 0),
        approvedPlans: Number(d.approved_plans ?? 0),
        pendingPlans: Number(d.pending_plans ?? 0),
        totalPlannedHires: Number(d.total_planned_hires ?? 0),
        totalHeadcountRequests: Number(d.total_headcount_requests ?? 0),
        approvedHcRequests: Number(d.approved_hc_requests ?? 0),
        openVacancies: Number(d.open_vacancies ?? 0),
        totalCompensationBudget: Number(d.total_compensation_budget ?? 0),
        avgMonthlyPayroll: Number(d.avg_monthly_payroll ?? 0),
      } as WorkforceKPIs;
    },
    staleTime: 60_000,
  });
}

export function useActualHeadcount(
  companyId: string | null,
  departmentId?: string | null,
  asOfDate?: string
) {
  const { session } = useAuth();
  return useQuery({
    queryKey: queryKeys.workforce.actualHeadcount(companyId ?? "current", departmentId, asOfDate),
    enabled: Boolean(session && companyId),
    queryFn: async () => {
      const { data, error } = await db.rpc("calculate_actual_headcount_atomic", {
        p_company_id: companyId,
        p_department_id: departmentId ?? null,
        p_as_of_date: asOfDate ?? null,
      });

      if (error) {
        if (!isMissingRpcOrTableError(error)) {
          throw new AppMutationError(error.message, "backend", { code: error.code });
        }

        let empQ = db
          .from("employees")
          .select("id, department_id, status, nationality, contract_type, hire_date")
          .eq("company_id", companyId);
        if (departmentId) {
          empQ = empQ.eq("department_id", departmentId);
        }
        const [empRes, deptRes] = await Promise.all([
          empQ,
          db.from("departments").select("id, name, name_en").eq("company_id", companyId),
        ]);
        if (empRes.error && !isMissingRpcOrTableError(empRes.error)) {
          throw new AppMutationError(empRes.error.message, "backend", { code: empRes.error.code });
        }
        if (deptRes.error && !isMissingRpcOrTableError(deptRes.error)) {
          throw new AppMutationError(deptRes.error.message, "backend", { code: deptRes.error.code });
        }

        const emps: Record<string, any>[] = Array.isArray(empRes.data) ? empRes.data : [];
        const depts: Record<string, any>[] = Array.isArray(deptRes.data) ? deptRes.data : [];
        const deptNames = new Map<string, string>(
          depts.map((d) => [String(d.id), String(d.name || d.name_en || "عام")]),
        );

        const employed = emps.filter((e) => {
          if (e.status === "terminated") return false;
          if (asOfDate && e.hire_date && String(e.hire_date) > asOfDate) return false;
          return true;
        });

        const totalActive = employed.filter((e) => e.status === "active").length;
        const totalProbation = employed.filter((e) => e.status === "probation").length;
        const totalOnLeave = employed.filter((e) => e.status === "on_leave").length;
        const totalEmployed = employed.length;
        const saudiCount = employed.filter((e) => isSaudiNationality(e.nationality)).length;
        const expatCount = totalEmployed - saudiCount;
        const fteTotal = Number(
          employed
            .reduce((sum, e) => sum + (e.contract_type === "part_time" ? 0.5 : 1.0), 0)
            .toFixed(2),
        );
        const saudizationPct =
          totalEmployed > 0 ? Number(((saudiCount / totalEmployed) * 100).toFixed(2)) : 0;

        const breakdownMap = new Map<
          string,
          { department_id: string; department_name: string; active: number; probation: number; on_leave: number; total_employed: number }
        >();
        for (const e of employed) {
          const dId = String(e.department_id || "unassigned");
          const current = breakdownMap.get(dId) || {
            department_id: dId,
            department_name: deptNames.get(dId) || "غير مصنف",
            active: 0,
            probation: 0,
            on_leave: 0,
            total_employed: 0,
          };
          if (e.status === "active") current.active += 1;
          if (e.status === "probation") current.probation += 1;
          if (e.status === "on_leave") current.on_leave += 1;
          current.total_employed += 1;
          breakdownMap.set(dId, current);
        }

        return {
          ok: true,
          success: true,
          asOfDate: asOfDate || new Date().toISOString().slice(0, 10),
          totalActive,
          totalProbation,
          totalOnLeave,
          totalEmployed,
          saudiCount,
          expatCount,
          fteTotal,
          saudizationPct,
          deptBreakdown: Array.from(breakdownMap.values()),
        } as ActualHeadcountResult;
      }

      const d = data as Record<string, unknown>;
      return {
        ok: Boolean(d.ok),
        success: Boolean(d.success),
        asOfDate: d.as_of_date as string,
        totalActive: Number(d.total_active ?? 0),
        totalProbation: Number(d.total_probation ?? 0),
        totalOnLeave: Number(d.total_on_leave ?? 0),
        totalEmployed: Number(d.total_employed ?? 0),
        saudiCount: Number(d.saudi_count ?? 0),
        expatCount: Number(d.expat_count ?? 0),
        fteTotal: Number(d.fte_total ?? 0),
        saudizationPct: Number(d.saudization_pct ?? 0),
        deptBreakdown: (d.dept_breakdown as ActualHeadcountResult["deptBreakdown"]) ?? [],
      } as ActualHeadcountResult;
    },
    staleTime: 30_000,
  });
}

export function usePlanVsActual(planId: string | null, companyId: string | null) {
  const { session } = useAuth();
  return useQuery({
    queryKey: queryKeys.workforce.planVsActual(planId ?? ""),
    enabled: Boolean(session && planId && companyId),
    queryFn: async () => {
      const { data, error } = await db.rpc("get_plan_vs_actual_atomic", {
        p_plan_id: planId,
        p_company_id: companyId,
      });

      if (error) {
        if (!isMissingRpcOrTableError(error)) {
          throw new AppMutationError(error.message, "backend", { code: error.code });
        }

        const [planRes, empRes] = await Promise.all([
          db.from("workforce_plans").select("*").eq("id", planId).maybeSingle(),
          db.from("employees").select("id, department_id, status, contract_type").eq("company_id", companyId),
        ]);
        if (planRes.error && !isMissingRpcOrTableError(planRes.error)) {
          throw new AppMutationError(planRes.error.message, "backend", { code: planRes.error.code });
        }
        if (empRes.error && !isMissingRpcOrTableError(empRes.error)) {
          throw new AppMutationError(empRes.error.message, "backend", { code: empRes.error.code });
        }
        if (!planRes.data) {
          throw new AppMutationError("plan_not_found", "backend");
        }

        const plan = planRes.data as Record<string, any>;
        const emps: Record<string, any>[] = Array.isArray(empRes.data) ? empRes.data : [];
        const employed = emps.filter((e) => e.status !== "terminated");
        const actualEmployed = employed.length;
        const actualFte = Number(
          employed
            .reduce((sum, e) => sum + (e.contract_type === "part_time" ? 0.5 : 1.0), 0)
            .toFixed(2),
        );

        const localLines = readLocalWfStore<WorkforcePlanLine[]>(LOCAL_WF_LINES_KEY, []).filter(
          (l) => l.planId === planId,
        );
        const plannedTargetHeadcount =
          localLines.length > 0
            ? localLines.reduce((sum, l) => sum + l.targetHeadcount, 0)
            : Number(plan.target_headcount ?? 0);
        const plannedFteBudget =
          localLines.length > 0
            ? Number(localLines.reduce((sum, l) => sum + l.targetHeadcount * l.ftePerHead, 0).toFixed(2))
            : Number(plan.fte_budget ?? plannedTargetHeadcount);

        return {
          ok: true,
          success: true,
          planId: plan.id as string,
          planCode: (plan.plan_code as string) || `WFP-${plan.plan_year}-${String(plan.id).slice(0, 4).toUpperCase()}`,
          planStatus: (plan.status as string) || "draft",
          fiscalYear: Number(plan.fiscal_year ?? plan.plan_year ?? new Date().getFullYear()),
          plannedTargetHeadcount,
          plannedFteBudget,
          actualEmployed,
          actualFte,
          headcountGap: plannedTargetHeadcount - actualEmployed,
          fteGap: Number((plannedFteBudget - actualFte).toFixed(2)),
          plannedTotalCompensationBudget: Number(plan.total_compensation_budget ?? plan.projected_cost ?? 0),
          planLines: localLines.map((l) => ({
            line_id: l.id,
            position_title_ar: l.positionTitleAr,
            department_id: l.departmentId,
            employment_type: l.employmentType,
            planned_headcount: l.plannedHeadcount,
            target_headcount: l.targetHeadcount,
            hires_planned: l.hiresPlanned,
            exits_planned: l.exitsPlanned,
            avg_monthly_compensation: l.avgMonthlyCompensation,
            fte_per_head: l.ftePerHead,
            actual_in_dept: l.departmentId
              ? employed.filter((e) => e.department_id === l.departmentId).length
              : actualEmployed,
          })),
        } as PlanVsActualResult;
      }

      const d = data as Record<string, unknown>;
      if (!d.ok) throw new AppMutationError(d.error as string ?? "rpc_failed", "backend");

      return {
        ok: true,
        success: true,
        planId: d.plan_id as string,
        planCode: d.plan_code as string | undefined,
        planStatus: d.plan_status as string,
        fiscalYear: Number(d.fiscal_year),
        plannedTargetHeadcount: Number(d.planned_target_headcount ?? 0),
        plannedFteBudget: Number(d.planned_fte_budget ?? 0),
        actualEmployed: Number(d.actual_employed ?? 0),
        actualFte: Number(d.actual_fte ?? 0),
        headcountGap: Number(d.headcount_gap ?? 0),
        fteGap: Number(d.fte_gap ?? 0),
        plannedTotalCompensationBudget: Number(d.planned_total_compensation_budget ?? 0),
        planLines: (d.plan_lines ?? []) as PlanVsActualResult["planLines"],
      } as PlanVsActualResult;
    },
    staleTime: 30_000,
  });
}

// ============================================================================
// 4. MUTATION HOOKS
// ============================================================================

export function useWorkforcePlanningMutations() {
  const queryClient = useQueryClient();

  const invalidateAll = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.workforce.all });
  }, [queryClient]);

  // Create plan
  const createPlan = useMutation({
    mutationFn: async (params: {
      companyId: string;
      titleAr: string;
      titleEn?: string;
      fiscalYear?: number;
      planType?: string;
      departmentId?: string;
      notes?: string;
      parentPlanId?: string;
      scenarioLabel?: string;
      fteBudget?: number;
      totalCompensationBudget?: number;
      saudizationTargetPct?: number;
    }) => {
      const { data, error } = await db.rpc("create_workforce_plan_atomic", {
        p_company_id: params.companyId,
        p_title_ar: params.titleAr,
        p_title_en: params.titleEn ?? null,
        p_fiscal_year: params.fiscalYear ?? null,
        p_plan_type: params.planType ?? "annual",
        p_department_id: params.departmentId ?? null,
        p_notes: params.notes ?? null,
        p_parent_plan_id: params.parentPlanId ?? null,
        p_scenario_label: params.scenarioLabel ?? null,
        p_fte_budget: params.fteBudget ?? 0,
        p_total_compensation_budget: params.totalCompensationBudget ?? 0,
        p_saudization_target_pct: params.saudizationTargetPct ?? 0,
      });
      if (!error) {
        const result = data as Record<string, unknown>;
        if (!result.ok) throw new AppMutationError(result.error as string ?? "create_plan_failed", "backend");
        return result;
      }
      if (!isMissingRpcOrTableError(error)) {
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }

      const year = params.fiscalYear ?? new Date().getFullYear();
      let empQ = db
        .from("employees")
        .select("id", { count: "exact", head: true })
        .eq("company_id", params.companyId)
        .neq("status", "terminated");
      if (params.departmentId) {
        empQ = empQ.eq("department_id", params.departmentId);
      }
      const { count: currentHeadcount } = await empQ;

      const { data: inserted, error: insErr } = await db
        .from("workforce_plans")
        .insert({
          title_ar: params.titleAr,
          title_en: params.titleEn ?? params.titleAr,
          plan_year: year,
          department_id: params.departmentId ?? null,
          current_headcount: currentHeadcount ?? 0,
          planned_hires: 0,
          planned_exits: 0,
          target_headcount: currentHeadcount ?? 0,
          current_budget: 0,
          projected_cost: params.totalCompensationBudget ?? 0,
          status: "draft",
        })
        .select("id")
        .single();

      if (insErr || !inserted) {
        throw new AppMutationError(insErr?.message ?? "create_plan_failed", "backend", {
          code: insErr?.code,
        });
      }
      const planCode = `WFP-${year}-${String(inserted.id).slice(0, 4).toUpperCase()}`;
      return { ok: true, success: true, plan_id: inserted.id, plan_code: planCode, version_number: 1 };
    },
    onSuccess: () => invalidateAll(),
  });

  // Submit plan
  const submitPlan = useMutation({
    mutationFn: async (params: { planId: string; companyId: string }) => {
      const { data, error } = await db.rpc("submit_workforce_plan_atomic", {
        p_plan_id: params.planId,
        p_company_id: params.companyId,
      });
      if (!error) {
        const result = data as Record<string, unknown>;
        if (!result.ok) throw new AppMutationError(result.error as string ?? "submit_failed", "backend");
        return result;
      }
      if (!isMissingRpcOrTableError(error)) {
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }

      const { data: plan, error: getErr } = await db
        .from("workforce_plans")
        .select("status")
        .eq("id", params.planId)
        .maybeSingle();
      if (getErr) throw new AppMutationError(getErr.message, "backend", { code: getErr.code });
      if (!plan) throw new AppMutationError("plan_not_found", "backend");
      if (plan.status !== "draft") throw new AppMutationError("plan_not_in_draft", "backend");

      const { error: updErr } = await db
        .from("workforce_plans")
        .update({ status: "pending_approval" })
        .eq("id", params.planId);
      if (updErr) throw new AppMutationError(updErr.message, "backend", { code: updErr.code });
      return { ok: true, success: true, status: "pending_approval" };
    },
    onSuccess: () => invalidateAll(),
  });

  // Approve / reject plan
  const approvePlan = useMutation({
    mutationFn: async (params: {
      planId: string;
      companyId: string;
      action: "approve" | "reject";
      notes?: string;
    }) => {
      const { data, error } = await db.rpc("approve_workforce_plan_atomic", {
        p_plan_id: params.planId,
        p_company_id: params.companyId,
        p_action: params.action,
        p_notes: params.notes ?? null,
      });
      if (!error) {
        const result = data as Record<string, unknown>;
        if (!result.ok) throw new AppMutationError(result.error as string ?? "approve_failed", "backend");
        return result;
      }
      if (!isMissingRpcOrTableError(error)) {
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }

      const nextStatus: WorkforcePlanStatus = params.action === "approve" ? "approved" : "draft";
      const { error: updErr } = await db
        .from("workforce_plans")
        .update({ status: nextStatus })
        .eq("id", params.planId);
      if (updErr) throw new AppMutationError(updErr.message, "backend", { code: updErr.code });
      return { ok: true, success: true, status: nextStatus };
    },
    onSuccess: () => invalidateAll(),
  });

  // Upsert plan line
  const upsertPlanLine = useMutation({
    mutationFn: async (params: {
      companyId: string;
      planId: string;
      positionTitleAr: string;
      plannedHeadcount?: number;
      targetHeadcount?: number;
      hiresPlanned?: number;
      exitsPlanned?: number;
      employmentType?: string;
      avgMonthlyCompensation?: number;
      ftePerHead?: number;
      departmentId?: string;
      costCenterId?: string;
      jobPositionId?: string;
      positionTitleEn?: string;
      positionGrade?: string;
      lineNotes?: string;
      lineId?: string;
    }) => {
      const { data, error } = await db.rpc("upsert_plan_line_atomic", {
        p_company_id: params.companyId,
        p_plan_id: params.planId,
        p_position_title_ar: params.positionTitleAr,
        p_planned_headcount: params.plannedHeadcount ?? 1,
        p_target_headcount: params.targetHeadcount ?? 1,
        p_hires_planned: params.hiresPlanned ?? 0,
        p_exits_planned: params.exitsPlanned ?? 0,
        p_employment_type: params.employmentType ?? "full_time",
        p_avg_monthly_compensation: params.avgMonthlyCompensation ?? 0,
        p_fte_per_head: params.ftePerHead ?? 1.0,
        p_department_id: params.departmentId ?? null,
        p_cost_center_id: params.costCenterId ?? null,
        p_job_position_id: params.jobPositionId ?? null,
        p_position_title_en: params.positionTitleEn ?? null,
        p_position_grade: params.positionGrade ?? null,
        p_line_notes: params.lineNotes ?? null,
        p_line_id: params.lineId ?? null,
      });
      if (!error) {
        const result = data as Record<string, unknown>;
        if (!result.ok) throw new AppMutationError(result.error as string ?? "upsert_line_failed", "backend");
        return result;
      }
      if (!isMissingRpcOrTableError(error)) {
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }

      // Immutability check against real workforce_plans table
      const { data: planRow, error: planErr } = await db
        .from("workforce_plans")
        .select("status")
        .eq("id", params.planId)
        .maybeSingle();
      if (planErr && !isMissingRpcOrTableError(planErr)) {
        throw new AppMutationError(planErr.message, "backend", { code: planErr.code });
      }
      if (planRow?.status === "approved") {
        throw new AppMutationError("plan_approved_immutable", "backend");
      }

      const lineId = params.lineId || makeWfUuid();
      const now = new Date().toISOString();
      const stored = readLocalWfStore<WorkforcePlanLine[]>(LOCAL_WF_LINES_KEY, []);
      const nextLine: WorkforcePlanLine = {
        id: lineId,
        companyId: params.companyId,
        planId: params.planId,
        jobPositionId: params.jobPositionId,
        departmentId: params.departmentId,
        costCenterId: params.costCenterId,
        positionTitleAr: params.positionTitleAr,
        positionTitleEn: params.positionTitleEn,
        positionGrade: params.positionGrade,
        employmentType: (params.employmentType as WorkforcePlanLine["employmentType"]) || "full_time",
        plannedHeadcount: params.plannedHeadcount ?? 1,
        currentActualHeadcount: 0,
        targetHeadcount: params.targetHeadcount ?? 1,
        hiresPlanned: params.hiresPlanned ?? 0,
        exitsPlanned: params.exitsPlanned ?? 0,
        internalTransfersIn: 0,
        internalTransfersOut: 0,
        ftePerHead: params.ftePerHead ?? 1.0,
        avgMonthlyCompensation: params.avgMonthlyCompensation ?? 0,
        lineStatus: "draft",
        lineNotes: params.lineNotes,
        createdAt: now,
        updatedAt: now,
      };
      const existingIdx = stored.findIndex((l) => l.id === lineId);
      if (existingIdx !== -1) {
        stored[existingIdx] = nextLine;
      } else {
        stored.push(nextLine);
      }
      writeLocalWfStore(LOCAL_WF_LINES_KEY, stored);

      const planLines = stored.filter((l) => l.planId === params.planId);
      const targetHeadcount = planLines.reduce((sum, l) => sum + l.targetHeadcount, 0);
      const plannedHires = planLines.reduce((sum, l) => sum + l.hiresPlanned, 0);
      const plannedExits = planLines.reduce((sum, l) => sum + l.exitsPlanned, 0);
      const projectedCost = planLines.reduce(
        (sum, l) => sum + l.targetHeadcount * l.avgMonthlyCompensation * 12,
        0,
      );

      await db
        .from("workforce_plans")
        .update({
          target_headcount: targetHeadcount,
          planned_hires: plannedHires,
          planned_exits: plannedExits,
          projected_cost: projectedCost,
        })
        .eq("id", params.planId);

      return { ok: true, success: true, line_id: lineId };
    },
    onSuccess: () => invalidateAll(),
  });

  // Generate monthly forecast
  const generateForecast = useMutation({
    mutationFn: async (params: { companyId: string; planId: string; fiscalYear?: number }) => {
      const { data, error } = await db.rpc("generate_monthly_forecast_atomic", {
        p_company_id: params.companyId,
        p_plan_id: params.planId,
        p_forecast_year: params.fiscalYear ?? null,
      });
      if (!error) {
        const result = data as Record<string, unknown>;
        if (!result.ok) throw new AppMutationError(result.error as string ?? "forecast_failed", "backend");
        return result;
      }
      if (!isMissingRpcOrTableError(error)) {
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }

      const { data: planRow, error: planErr } = await db
        .from("workforce_plans")
        .select("*")
        .eq("id", params.planId)
        .maybeSingle();
      if (planErr && !isMissingRpcOrTableError(planErr)) {
        throw new AppMutationError(planErr.message, "backend", { code: planErr.code });
      }
      const forecastYear = params.fiscalYear ?? Number(planRow?.plan_year ?? new Date().getFullYear());
      const planLines = readLocalWfStore<WorkforcePlanLine[]>(LOCAL_WF_LINES_KEY, []).filter(
        (l) => l.planId === params.planId,
      );
      const totalTarget =
        planLines.length > 0
          ? planLines.reduce((s, l) => s + l.targetHeadcount, 0)
          : Number(planRow?.target_headcount ?? 0);
      const totalHires =
        planLines.length > 0
          ? planLines.reduce((s, l) => s + l.hiresPlanned, 0)
          : Number(planRow?.planned_hires ?? 0);
      const totalExits =
        planLines.length > 0
          ? planLines.reduce((s, l) => s + l.exitsPlanned, 0)
          : Number(planRow?.planned_exits ?? 0);
      const totalFte =
        planLines.length > 0
          ? planLines.reduce((s, l) => s + l.targetHeadcount * l.ftePerHead, 0)
          : totalTarget;
      const monthlyCost =
        planLines.length > 0
          ? planLines.reduce((s, l) => s + l.targetHeadcount * l.avgMonthlyCompensation, 0)
          : Number(planRow?.projected_cost ?? 0) / 12;

      const generated: WorkforcePlanMonthlyForecast[] = Array.from({ length: 12 }, (_, idx) => {
        const month = idx + 1;
        return {
          id: makeWfUuid(),
          companyId: params.companyId,
          planId: params.planId,
          departmentId: planRow?.department_id ?? undefined,
          forecastYear,
          forecastMonth: month,
          forecastHeadcount: totalTarget,
          forecastHires: month === 1 ? totalHires : 0,
          forecastExits: month === 12 ? totalExits : 0,
          forecastFte: Number(totalFte.toFixed(2)),
          forecastTotalCost: Number(monthlyCost.toFixed(2)),
          forecastBaseSalary: Number((monthlyCost * 0.75).toFixed(2)),
          forecastAllowances: Number((monthlyCost * 0.15).toFixed(2)),
          forecastBenefits: Number((monthlyCost * 0.1).toFixed(2)),
        };
      });

      const stored = readLocalWfStore<WorkforcePlanMonthlyForecast[]>(LOCAL_WF_FORECASTS_KEY, []);
      const others = stored.filter(
        (f) => !(f.planId === params.planId && f.forecastYear === forecastYear),
      );
      writeLocalWfStore(LOCAL_WF_FORECASTS_KEY, [...others, ...generated]);

      return { ok: true, success: true, months_generated: 12 };
    },
    onSuccess: () => invalidateAll(),
  });

  // Create headcount request
  const createHeadcountRequest = useMutation({
    mutationFn: async (params: {
      companyId: string;
      positionTitleAr: string;
      requestedHeadcount?: number;
      employmentType?: string;
      priority?: string;
      planId?: string;
      planLineId?: string;
      departmentId?: string;
      costCenterId?: string;
      jobPositionId?: string;
      positionTitleEn?: string;
      justificationAr?: string;
      targetStartDate?: string;
      minMonthlySalary?: number;
      maxMonthlySalary?: number;
      notes?: string;
    }) => {
      const { data, error } = await db.rpc("create_headcount_request_atomic", {
        p_company_id: params.companyId,
        p_position_title_ar: params.positionTitleAr,
        p_requested_headcount: params.requestedHeadcount ?? 1,
        p_employment_type: params.employmentType ?? "full_time",
        p_priority: params.priority ?? "normal",
        p_plan_id: params.planId ?? null,
        p_plan_line_id: params.planLineId ?? null,
        p_department_id: params.departmentId ?? null,
        p_cost_center_id: params.costCenterId ?? null,
        p_job_position_id: params.jobPositionId ?? null,
        p_position_title_en: params.positionTitleEn ?? null,
        p_justification_ar: params.justificationAr ?? null,
        p_target_start_date: params.targetStartDate ?? null,
        p_min_monthly_salary: params.minMonthlySalary ?? null,
        p_max_monthly_salary: params.maxMonthlySalary ?? null,
        p_notes: params.notes ?? null,
      });
      if (!error) {
        const result = data as Record<string, unknown>;
        if (!result.ok) throw new AppMutationError(result.error as string ?? "create_request_failed", "backend");
        return result;
      }
      if (!isMissingRpcOrTableError(error)) {
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }

      const stored = readLocalWfStore<HeadcountRequest[]>(LOCAL_WF_HCR_KEY, []);
      const year = new Date().getFullYear();
      const seq = String(stored.filter((r) => r.companyId === params.companyId).length + 1).padStart(4, "0");
      const requestNo = `HCR-${year}-${seq}`;

      const { data: inserted, error: insErr } = await db
        .from("headcount_requests")
        .insert({
          company_id: params.companyId,
          request_no: requestNo,
          plan_id: params.planId ?? null,
          department_id: params.departmentId ?? null,
          position_title_ar: params.positionTitleAr,
          position_title_en: params.positionTitleEn ?? null,
          employment_type: params.employmentType ?? "full_time",
          requested_headcount: params.requestedHeadcount ?? 1,
          priority: params.priority ?? "normal",
          justification_ar: params.justificationAr ?? null,
          target_start_date: params.targetStartDate ?? null,
          min_monthly_salary: params.minMonthlySalary ?? null,
          max_monthly_salary: params.maxMonthlySalary ?? null,
          notes: params.notes ?? null,
          status: "submitted",
        })
        .select("id, request_no")
        .single();

      if (!insErr && inserted) {
        return { ok: true, success: true, request_id: inserted.id, request_no: inserted.request_no };
      }
      if (insErr && !isMissingRpcOrTableError(insErr)) {
        throw new AppMutationError(insErr.message, "backend", { code: insErr.code });
      }

      const id = makeWfUuid();
      const now = new Date().toISOString();
      const entry: HeadcountRequest = {
        id,
        companyId: params.companyId,
        requestNo,
        planId: params.planId,
        planLineId: params.planLineId,
        departmentId: params.departmentId,
        costCenterId: params.costCenterId,
        jobPositionId: params.jobPositionId,
        positionTitleAr: params.positionTitleAr,
        positionTitleEn: params.positionTitleEn,
        employmentType: (params.employmentType as HeadcountRequest["employmentType"]) || "full_time",
        requestedHeadcount: params.requestedHeadcount ?? 1,
        justificationAr: params.justificationAr,
        priority: (params.priority as HeadcountRequestPriority) || "normal",
        targetStartDate: params.targetStartDate,
        minMonthlySalary: params.minMonthlySalary,
        maxMonthlySalary: params.maxMonthlySalary,
        status: "submitted",
        notes: params.notes,
        createdAt: now,
        updatedAt: now,
      };
      writeLocalWfStore(LOCAL_WF_HCR_KEY, [entry, ...stored]);
      return { ok: true, success: true, request_id: id, request_no: requestNo };
    },
    onSuccess: () => invalidateAll(),
  });

  // Approve / reject headcount request
  const approveHeadcountRequest = useMutation({
    mutationFn: async (params: {
      requestId: string;
      companyId: string;
      action: "approve" | "reject";
      approvedHeadcount?: number;
      notes?: string;
    }) => {
      const { data, error } = await db.rpc("approve_headcount_request_atomic", {
        p_request_id: params.requestId,
        p_company_id: params.companyId,
        p_action: params.action,
        p_approved_headcount: params.approvedHeadcount ?? null,
        p_notes: params.notes ?? null,
      });
      if (!error) {
        const result = data as Record<string, unknown>;
        if (!result.ok) throw new AppMutationError(result.error as string ?? "approve_request_failed", "backend");
        return result;
      }
      if (!isMissingRpcOrTableError(error)) {
        throw new AppMutationError(error.message, "backend", { code: error.code });
      }

      const nextStatus: HeadcountRequestStatus = params.action === "approve" ? "approved" : "rejected";
      const now = new Date().toISOString();
      const { error: updErr } = await db
        .from("headcount_requests")
        .update({
          status: nextStatus,
          approved_headcount: params.approvedHeadcount ?? null,
          approved_at: params.action === "approve" ? now : null,
          notes: params.notes ?? null,
          updated_at: now,
        })
        .eq("id", params.requestId)
        .eq("company_id", params.companyId);

      if (!updErr) {
        return { ok: true, success: true, status: nextStatus };
      }
      if (!isMissingRpcOrTableError(updErr)) {
        throw new AppMutationError(updErr.message, "backend", { code: updErr.code });
      }

      const stored = readLocalWfStore<HeadcountRequest[]>(LOCAL_WF_HCR_KEY, []);
      const idx = stored.findIndex(
        (r) => r.id === params.requestId && r.companyId === params.companyId,
      );
      if (idx === -1) {
        throw new AppMutationError("headcount_request_not_found", "backend");
      }
      stored[idx] = {
        ...stored[idx],
        status: nextStatus,
        approvedHeadcount:
          params.action === "approve"
            ? params.approvedHeadcount ?? stored[idx].requestedHeadcount
            : undefined,
        approvedAt: params.action === "approve" ? now : undefined,
        notes: params.notes ?? stored[idx].notes,
        updatedAt: now,
      };
      writeLocalWfStore(LOCAL_WF_HCR_KEY, stored);
      return { ok: true, success: true, status: nextStatus };
    },
    onSuccess: () => invalidateAll(),
  });

  return {
    createPlan,
    submitPlan,
    approvePlan,
    upsertPlanLine,
    generateForecast,
    createHeadcountRequest,
    approveHeadcountRequest,
  };
}

