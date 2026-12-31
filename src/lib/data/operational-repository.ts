import type {
  AccountingJournalEntry,
  AppNotification,
  AttendanceCorrectionRequest,
  AuditLogEntry,
  Candidate,
  CandidateStage,
  CostCenter,
  CompanyProfile,
  CompanyDocument,
  DelegationRule,
  Employee,
  EmployeeDocument,
  EmployeeLeaveBalance,
  EmployeePayrollDetail,
  EvaluationRecord,
  ExpenseCategory,
  ExpenseClaim,
  FinalSettlementRecord,
  HardwareAsset,
  JobOffer,
  JobOpening,
  JobPosition,
  LoanRecord,
  OrgUnit,
  OvertimeRecord,
  ApprovalChain,
  PayrollGroup,
  PayrollRun,
  PerformanceCycle,
  ShiftDefinition,
  Subsidiary,
  RoleDefinition,
  WorkLocation,
  WorkforcePlan,
  TeamLeaveCalendarItem,
  ServiceRequest,
} from "../../types";
import { enterpriseSupabase } from "./enterprise-client";
import { supabase } from "../../integrations/supabase/client";
import { uploadSecureFile, rollbackUploadedFile } from "../storage/storage-service";
import { AppMutationError } from "./reliable-mutation";

export interface OperationalSnapshot {
  company: CompanyProfile | null;
  subsidiaries: Subsidiary[];
  workLocations: WorkLocation[];
  costCenters: CostCenter[];
  jobPositions: JobPosition[];
  roles: RoleDefinition[];
  approvalChains: ApprovalChain[];
  leaveTypes: Array<{
    id: string;
    code: string;
    nameAr: string;
    nameEn: string;
    color: string;
    isPaid: boolean;
    deductFromWorkingDaysOnly: boolean;
    maxDaysPerYear: number;
    allowHalfDay: boolean;
    allowNegativeBalance: boolean;
    requiresAttachment: boolean;
    accrualMethod: "yearly_frontloaded" | "monthly_accrual" | "contract_anniversary";
    carryoverLimitDays: number;
    carryoverExpiryMonths?: number;
    status: "active" | "inactive";
  }>;
  leaveBalances: EmployeeLeaveBalance[];
  shifts: ShiftDefinition[];
  payrollGroups: PayrollGroup[];
  payrollRuns: PayrollRun[];
  payrollDetails: EmployeePayrollDetail[];
  loans: LoanRecord[];
  settlements: FinalSettlementRecord[];
  expenseCategories: ExpenseCategory[];
  expenseClaims: ExpenseClaim[];
  performanceCycles: PerformanceCycle[];
  evaluations: EvaluationRecord[];
  workforcePlans: WorkforcePlan[];
  jobOpenings: JobOpening[];
  candidates: Candidate[];
  jobOffers: JobOffer[];
  assets: HardwareAsset[];
  companyDocs: CompanyDocument[];
  employeeDocs: EmployeeDocument[];
  auditLogs: AuditLogEntry[];
  notifications: AppNotification[];
  accountingJournals: AccountingJournalEntry[];
  delegationRules: DelegationRule[];
  attendanceCorrections: AttendanceCorrectionRequest[];
  overtimeRecords: OvertimeRecord[];
}

const numberValue = (value: unknown) => Number(value ?? 0);

function employeeName(employee?: Employee) {
  return employee ? `${employee.firstNameAr} ${employee.lastNameAr}` : "موظف";
}

function validCandidateStage(value: string): CandidateStage {
  const stages: CandidateStage[] = [
    "applied",
    "screening",
    "interview",
    "assessment",
    "job_offer",
    "hired",
    "rejected",
    "withdrawn",
  ];
  return stages.includes(value as CandidateStage) ? (value as CandidateStage) : "applied";
}

export function mapDelegationRule(
  row: Record<string, any>,
  employeeMap: Map<string, Employee>,
): DelegationRule {
  const delegator = employeeMap.get(row.delegator_id);
  const delegate = employeeMap.get(row.delegate_id);
  return {
    id: row.id,
    delegatorId: row.delegator_id,
    delegatorName: delegator ? `${delegator.firstNameAr} ${delegator.lastNameAr}` : "موظف",
    delegateId: row.delegate_id,
    delegateName: delegate ? `${delegate.firstNameAr} ${delegate.lastNameAr}` : "موظف",
    startDate: row.start_date,
    endDate: row.end_date,
    reason: row.reason || "",
    scope: (row.scope as DelegationRule["scope"]) || "all_requests",
    status: (row.status as DelegationRule["status"]) || "active",
    createdAt: row.created_at,
  };
}

export function mapOvertimeRecord(
  row: Record<string, any>,
  employeeMap: Map<string, Employee>,
): OvertimeRecord {
  const emp = employeeMap.get(row.employee_id);
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeNo: emp?.employeeNo || "EMP",
    employeeName: emp ? `${emp.firstNameAr} ${emp.lastNameAr}` : "موظف",
    departmentName: emp?.departmentName || "عام",
    workDate: row.work_date,
    startTime: row.start_time ? String(row.start_time).slice(0, 5) : "17:00",
    endTime: row.end_time ? String(row.end_time).slice(0, 5) : "20:00",
    hours: Number(row.hours || 0),
    rateMultiplier: Number(row.rate_multiplier || 1.5),
    rateType: (row.rate_type as OvertimeRecord["rateType"]) || "regular_150",
    reason: row.reason || "",
    hourlyRate: Number(row.hourly_rate || 0),
    totalAmount: Number(row.total_amount || 0),
    status: (row.status as OvertimeRecord["status"]) || "pending",
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    createdAt: row.created_at,
  };
}

export function mapAttendanceCorrection(
  row: Record<string, any>,
  employeeMap: Map<string, Employee>,
): AttendanceCorrectionRequest {
  const emp = employeeMap.get(row.employee_id);
  const payload = (
    typeof row.payload === "object" && row.payload !== null ? row.payload : {}
  ) as Record<string, any>;
  return {
    id: row.id,
    originalAttendanceId: payload.originalAttendanceId || undefined,
    employeeId: row.employee_id,
    employeeNo: emp?.employeeNo || "EMP",
    employeeName: emp ? `${emp.firstNameAr} ${emp.lastNameAr}` : "موظف",
    departmentName: emp?.departmentName || "عام",
    workDate: row.start_date || payload.workDate || new Date().toISOString().split("T")[0],
    originalIn: payload.originalIn || undefined,
    originalOut: payload.originalOut || undefined,
    correctInTime: payload.correctInTime || payload.correctIn || "08:00",
    correctOutTime: payload.correctOutTime || payload.correctOut || "17:00",
    reason: row.reason || payload.reason || "تصحيح بصمة",
    status:
      row.status === "approved" ? "approved" : row.status === "rejected" ? "rejected" : "pending",
    submittedAt: row.created_at,
    reviewedBy: row.decided_by,
    reviewedAt: row.decided_at,
  };
}

export async function fetchOperationalSnapshot(
  employees: Employee[],
  orgUnits: OrgUnit[],
): Promise<OperationalSnapshot> {
  const [
    companiesResult,
    subsidiariesResult,
    locationsResult,
    costCentersResult,
    jobPositionsResult,
    rolesResult,
    approvalChainsResult,
    leaveTypesResult,
    leaveBalancesResult,
    shiftsResult,
    payrollGroupsResult,
    payrollRunsResult,
    payrollDetailsResult,
    loansResult,
    settlementsResult,
    expenseCategoriesResult,
    expenseClaimsResult,
    performanceCyclesResult,
    evaluationsResult,
    workforcePlansResult,
    jobsResult,
    candidatesResult,
    offersResult,
    assetsResult,
    documentsResult,
    auditResult,
    notificationsResult,
    journalsResult,
    delegationRulesResult,
    overtimeResult,
    attendanceCorrectionsResult,
    employeeDocsResult,
  ] = await Promise.all([
    enterpriseSupabase.from("companies").select("*").limit(1),
    enterpriseSupabase.from("subsidiaries").select("*").order("name_ar"),
    enterpriseSupabase.from("work_locations").select("*").order("name_ar"),
    enterpriseSupabase.from("cost_centers").select("*").order("code"),
    enterpriseSupabase.from("job_positions").select("*").order("code"),
    enterpriseSupabase.from("role_definitions").select("*").order("name_ar"),
    enterpriseSupabase
      .from("approval_chains")
      .select("*")
      .order("created_at", { ascending: false }),
    enterpriseSupabase.from("leave_types").select("*").order("name_ar"),
    enterpriseSupabase
      .from("leave_balances")
      .select(
        "id, employee_id, leave_type_id, annual_entitlement, accrued_days, used_days, reserved_days, carried_over_days, carried_over_used_days, balance, year",
      )
      .eq("year", new Date().getFullYear())
      .limit(5000),
    enterpriseSupabase.from("shifts").select("*").order("start_time"),
    enterpriseSupabase.from("payroll_groups").select("*"),
    enterpriseSupabase.from("payroll_runs").select("*").order("created_at", { ascending: false }),
    enterpriseSupabase.from("payroll_details").select("*"),
    enterpriseSupabase.from("loans").select("*").order("created_at", { ascending: false }),
    enterpriseSupabase.from("settlements").select("*").order("created_at", { ascending: false }),
    enterpriseSupabase.from("expense_categories").select("*").order("name_ar"),
    enterpriseSupabase.from("expense_claims").select("*").order("created_at", { ascending: false }),
    enterpriseSupabase
      .from("performance_cycles")
      .select("*")
      .order("start_date", { ascending: false }),
    enterpriseSupabase
      .from("evaluation_records")
      .select("*")
      .order("submitted_at", { ascending: false }),
    enterpriseSupabase.from("workforce_plans").select("*").order("plan_year", { ascending: false }),
    enterpriseSupabase.from("job_openings").select("*").order("created_at", { ascending: false }),
    enterpriseSupabase.from("candidates").select("*").order("created_at", { ascending: false }),
    enterpriseSupabase.from("job_offers").select("*").order("created_at", { ascending: false }),
    enterpriseSupabase.from("hardware_assets").select("*").order("asset_tag"),
    enterpriseSupabase
      .from("company_documents")
      .select("*")
      .order("created_at", { ascending: false }),
    enterpriseSupabase
      .from("audit_events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500),
    enterpriseSupabase
      .from("notifications_inbox")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    enterpriseSupabase
      .from("accounting_journals")
      .select("*")
      .order("journal_date", { ascending: false }),
    enterpriseSupabase
      .from("delegation_rules")
      .select("*")
      .order("created_at", { ascending: false }),
    enterpriseSupabase
      .from("overtime_records")
      .select("*")
      .order("created_at", { ascending: false }),
    enterpriseSupabase
      .from("requests")
      .select("*")
      .eq("type", "attendance_fix")
      .order("created_at", { ascending: false }),
    enterpriseSupabase
      .from("employee_documents")
      .select("*")
      .order("created_at", { ascending: false }),
  ]);

  const results = [
    companiesResult,
    subsidiariesResult,
    locationsResult,
    costCentersResult,
    jobPositionsResult,
    rolesResult,
    approvalChainsResult,
    leaveTypesResult,
    leaveBalancesResult,
    shiftsResult,
    payrollGroupsResult,
    payrollRunsResult,
    payrollDetailsResult,
    loansResult,
    settlementsResult,
    expenseCategoriesResult,
    expenseClaimsResult,
    performanceCyclesResult,
    evaluationsResult,
    workforcePlansResult,
    jobsResult,
    candidatesResult,
    offersResult,
    assetsResult,
    documentsResult,
    auditResult,
    notificationsResult,
    journalsResult,
    delegationRulesResult,
    overtimeResult,
    attendanceCorrectionsResult,
    employeeDocsResult,
  ];
  // Log non-fatal query errors so individual table permission anomalies
  // (e.g. approval_chains/leave_balances) do not crash unrelated views like
  // Document Vault, Assets, Recruitment, etc.
  for (const result of results) {
    if (result.error) {
      console.warn(`[HRMS Operational] Query degraded: ${result.error.message}`);
    }
  }
  if (companiesResult.error) {
    throw new Error(companiesResult.error.message);
  }

  const employeeMap = new Map(employees.map((employee) => [employee.id, employee]));
  const unitMap = new Map(orgUnits.map((unit) => [unit.id, unit]));
  const categoryMap = new Map(
    (expenseCategoriesResult.data ?? []).map((category) => [category.id, category]),
  );
  const jobMap = new Map((jobsResult.data ?? []).map((job) => [job.id, job]));
  const candidateMap = new Map(
    (candidatesResult.data ?? []).map((candidate) => [candidate.id, candidate]),
  );
  const payrollGroupMap = new Map(
    (payrollGroupsResult.data ?? []).map((group) => [group.id, group]),
  );
  const locationMap = new Map(
    (locationsResult.data ?? []).map((location) => [location.id, location]),
  );

  const leaveTypes = (leaveTypesResult.data ?? [])
    .filter(
      (row) =>
        row.status !== "inactive" &&
        row.status !== "archived" &&
        (row as any).is_active !== false,
    )
    .map((row) => ({
      id: row.id,
      code: row.code,
      nameAr: row.name_ar,
      nameEn: row.name_en,
      color: row.color ?? "#365F91",
      isPaid: row.is_paid ?? true,
      deductFromWorkingDaysOnly: row.deduct_working_days_only ?? true,
      maxDaysPerYear: row.max_days_per_year ?? 30,
      allowHalfDay: row.allow_half_day ?? true,
      allowNegativeBalance: Boolean((row as any).allow_negative_balance ?? false),
      requiresAttachment: Boolean(row.requires_attachment ?? false),
      accrualMethod: (row.accrual_method === "monthly_accrual" ||
      row.accrual_method === "contract_anniversary"
        ? row.accrual_method
        : "yearly_frontloaded") as OperationalSnapshot["leaveTypes"][number]["accrualMethod"],
      carryoverLimitDays: Number((row as any).carryover_limit_days ?? 0),
      carryoverExpiryMonths: Number((row as any).carryover_expiry_months ?? 0),
      status: row.status === "inactive" ? ("inactive" as const) : ("active" as const),
    }));
  const leaveTypeMap = new Map(
    (leaveTypesResult.data ?? []).map((row) => [
      row.id,
      {
        code: row.code,
        nameAr: row.name_ar,
        nameEn: row.name_en,
        color: row.color ?? "#365F91",
      },
    ]),
  );

  return {
    company: companiesResult.data?.[0]
      ? {
          id: companiesResult.data[0].id,
          legalNameAr: companiesResult.data[0].legal_name_ar,
          legalNameEn: companiesResult.data[0].legal_name_en,
          code: companiesResult.data[0].code ?? undefined,
          entityType: (companiesResult.data[0].entity_type ||
            "limited_liability") as CompanyProfile["entityType"],
          unifiedNumber: companiesResult.data[0].unified_number ?? undefined,
          taxNumber: companiesResult.data[0].tax_number ?? "",
          crNumber: companiesResult.data[0].cr_number ?? "",
          gosiNumber: companiesResult.data[0].gosi_number ?? undefined,
          laborOfficeNumber: companiesResult.data[0].labor_office_number ?? undefined,
          industry: companiesResult.data[0].industry ?? undefined,
          email: companiesResult.data[0].email ?? undefined,
          phone: companiesResult.data[0].phone ?? undefined,
          website: companiesResult.data[0].website ?? undefined,
          country: companiesResult.data[0].country,
          city: companiesResult.data[0].city ?? undefined,
          postalCode: companiesResult.data[0].postal_code ?? undefined,
          currency: companiesResult.data[0].currency,
          timezone: companiesResult.data[0].timezone,
          logoUrl: companiesResult.data[0].logo_url ?? undefined,
          headquartersAddress: companiesResult.data[0].headquarters_address ?? "",
          fiscalYearStartMonth: companiesResult.data[0].fiscal_year_start_month,
          setupStatus: companiesResult.data[0].setup_status ?? "incomplete",
        }
      : null,
    subsidiaries: (subsidiariesResult.data ?? []).map((row) => ({
      id: row.id,
      companyId: row.company_id ?? "",
      nameAr: row.name_ar,
      nameEn: row.name_en,
      code: row.code,
      managerEmployeeId: row.manager_employee_id ?? undefined,
      managerName: row.manager_employee_id
        ? employeeName(employeeMap.get(row.manager_employee_id))
        : undefined,
      status: row.status === "inactive" ? "inactive" : "active",
      employeeCount: employees.filter((employee) => employee.subsidiaryId === row.id).length,
      crNumber: row.cr_number ?? undefined,
      taxNumber: row.tax_number ?? undefined,
      unifiedNumber: row.unified_number ?? undefined,
      address: row.address ?? undefined,
      city: row.city ?? undefined,
      email: row.email ?? undefined,
      phone: row.phone ?? undefined,
    })),
    workLocations: (locationsResult.data ?? []).map((row) => ({
      id: row.id,
      companyId: row.company_id ?? "",
      subsidiaryId: row.subsidiary_id,
      nameAr: row.name_ar,
      nameEn: row.name_en,
      code: row.code,
      address: row.address ?? "",
      city: row.city ?? undefined,
      country: row.country ?? undefined,
      locationType: (row.location_type || "branch") as WorkLocation["locationType"],
      timezone: row.timezone ?? undefined,
      latitude: row.latitude != null ? Number(row.latitude) : undefined,
      longitude: row.longitude != null ? Number(row.longitude) : undefined,
      radiusMeters: row.radius_meters,
      status: row.status === "inactive" ? "inactive" : "active",
      defaultShiftId: row.default_shift_id ?? undefined,
    })),
    costCenters: (costCentersResult.data ?? []).map((row) => ({
      id: row.id,
      companyId: row.company_id,
      code: row.code,
      nameAr: row.name_ar,
      nameEn: row.name_en,
      managerEmployeeId: row.manager_employee_id,
      managerName: row.manager_employee_id
        ? employeeName(employeeMap.get(row.manager_employee_id))
        : undefined,
      annualBudget: numberValue(row.annual_budget),
      employeeCount: orgUnits
        .filter((unit) => unit.costCenterId === row.id)
        .reduce((total, unit) => total + unit.employeeCount, 0),
      status: row.status === "inactive" ? "inactive" : "active",
    })),
    jobPositions: (jobPositionsResult.data ?? []).map((row) => ({
      id: row.id,
      companyId: row.company_id,
      subsidiaryId: row.subsidiary_id,
      orgUnitId: row.department_id,
      costCenterId: row.cost_center_id,
      reportsToPositionId: row.reports_to_position_id,
      code: row.code,
      titleAr: row.title_ar,
      titleEn: row.title_en,
      grade: row.grade ?? undefined,
      employmentType: (row.employment_type || "full_time") as JobPosition["employmentType"],
      plannedHeadcount: row.planned_headcount,
      filledHeadcount: employees.filter((employee) => employee.jobPositionId === row.id).length,
      status: row.status === "inactive" ? "inactive" : "active",
    })),
    roles: (rolesResult.data ?? []).map((row) => ({
      id: row.id,
      code: row.code,
      nameAr: row.name_ar,
      nameEn: row.name_en,
      descriptionAr: row.description_ar,
      descriptionEn: row.description_en,
      isSystem: row.is_system,
      userCount: 0,
      permissions: [],
    })),
    approvalChains: (approvalChainsResult.data ?? []).map((row) => ({
      id: row.id,
      requestType: row.request_type as ApprovalChain["requestType"],
      nameAr: row.name_ar,
      nameEn: row.name_en,
      scopeType: row.scope_type as ApprovalChain["scopeType"],
      scopeValues: Array.isArray(row.scope_values) ? row.scope_values.map(String) : [],
      steps: Array.isArray(row.steps) ? (row.steps as unknown as ApprovalChain["steps"]) : [],
      isDefault: row.is_default,
      status: row.status === "inactive" ? "inactive" : "active",
    })),
    leaveTypes,
    leaveBalances: (leaveBalancesResult.data ?? []).map((row) => {
      const type = leaveTypeMap.get(row.leave_type_id);
      const annual = numberValue(row.annual_entitlement);
      const accrued = numberValue(row.accrued_days);
      const used = numberValue(row.used_days);
      const reserved = numberValue(row.reserved_days);
      const carried = numberValue(row.carried_over_days);
      return {
        id: row.id,
        employeeId: row.employee_id,
        leaveTypeId: row.leave_type_id,
        leaveTypeCode: type?.code,
        leaveTypeNameAr: type?.nameAr ?? "إجازة",
        leaveTypeNameEn: type?.nameEn ?? "Leave",
        color: type?.color ?? "#365F91",
        annualEntitlement: annual,
        accruedDays: accrued,
        usedDays: used,
        reservedDays: reserved,
        carriedOverDays: carried,
        availableBalance: computeLeaveFallbackAvailableBalance(row),
        year: typeof row.year === "number" ? row.year : new Date().getFullYear(),
      };
    }),
    shifts: (shiftsResult.data ?? []).map((row) => ({
      id: row.id,
      code: row.code,
      nameAr: row.name_ar,
      nameEn: row.name_en,
      color: row.color ?? "#217A4A",
      type: row.type === "flexible" || row.type === "split" ? row.type : "fixed",
      startTime: row.start_time,
      endTime: row.end_time,
      flexibleHours: row.flexible_hours ?? undefined,
      splitSecondStartTime: row.split_second_start_time ?? undefined,
      splitSecondEndTime: row.split_second_end_time ?? undefined,
      graceMinutesArrival: row.grace_minutes_arrival ?? 15,
      graceMinutesDeparture: row.grace_minutes_departure ?? 15,
      allowSinglePunch: row.allow_single_punch,
      overtimeEligible: row.overtime_eligible ?? true,
      breakMinutes: typeof (row as Record<string, unknown>).break_minutes === "number" ? Number((row as Record<string, unknown>).break_minutes) : undefined,
      isOvernight: Boolean((row as Record<string, unknown>).is_overnight),
      workDays: Array.isArray((row as Record<string, unknown>).work_days)
        ? ((row as Record<string, unknown>).work_days as number[])
        : undefined,
      restDays: Array.isArray((row as Record<string, unknown>).rest_days)
        ? ((row as Record<string, unknown>).rest_days as number[])
        : undefined,
      status:
        (row as Record<string, unknown>).status === "draft" ||
        (row as Record<string, unknown>).status === "archived"
          ? ((row as Record<string, unknown>).status as "draft" | "archived")
          : "active",
    })),
    payrollGroups: (payrollGroupsResult.data ?? []).map((row) => ({
      id: row.id,
      nameAr: row.name_ar,
      nameEn: row.name_en,
      calculationBasis:
        row.calculation_basis === "calendar_days" ? "calendar_days" : "fixed_30_days",
      cutoffDay: row.cutoff_day,
      payday: row.payday,
      currency: row.currency,
      employeeCount: employees.length,
    })),
    payrollRuns: (payrollRunsResult.data ?? []).map((row) => ({
      id: row.id,
      payrollGroupId: row.payroll_group_id ?? "",
      payrollGroupName: row.payroll_group_id
        ? (payrollGroupMap.get(row.payroll_group_id)?.name_ar ?? "مجموعة الرواتب")
        : "مجموعة الرواتب",
      periodYear: row.period_year,
      periodMonth: row.period_month,
      status: (row.status === "locked" ? "confirmed_locked" : row.status) as PayrollRun["status"],
      totalEmployees: row.total_employees,
      totalBasicSalary: numberValue(row.total_basic_salary),
      totalAllowances: numberValue(row.total_allowances),
      totalOvertimeAmount: numberValue(row.total_overtime_amount),
      totalDeductions: numberValue(row.total_deductions),
      totalNetSalary: numberValue(row.total_net_salary),
      totalEmployerGosi: numberValue(row.total_employer_gosi),
      lockedAt: row.locked_at ?? undefined,
      paidAt: row.paid_at ?? undefined,
    })),
    payrollDetails: (payrollDetailsResult.data ?? []).map((row) => {
      const employee = employeeMap.get(row.employee_id);
      return {
        id: row.id,
        payrollRunId: row.payroll_run_id,
        employeeId: row.employee_id,
        employeeNo: employee?.employeeNo ?? "—",
        employeeName: employeeName(employee),
        jobTitle: employee?.jobTitleAr ?? "—",
        departmentName: employee?.departmentName ?? "—",
        bankName: "غير مسجل",
        iban: "",
        basicSalary: numberValue(row.basic_salary),
        housingAllowance: numberValue(row.housing_allowance),
        transportAllowance: numberValue(row.transport_allowance),
        otherAllowances: numberValue(row.other_allowances),
        overtimeHours: numberValue(row.overtime_hours),
        overtimeAmount: numberValue(row.overtime_amount),
        retroAdjustments: 0,
        bonusAmount: numberValue(row.bonus_amount),
        grossSalary: numberValue(row.gross_salary),
        unpaidLeaveDeduction: numberValue(row.unpaid_leave_deduction),
        absenceLateDeduction: numberValue(row.absence_late_deduction),
        loanInstallmentDeduction: numberValue(row.loan_deduction),
        gosiEmployeeDeduction: numberValue(row.gosi_employee_deduction),
        otherDeductions: numberValue(row.other_deductions),
        totalDeductions: numberValue(row.total_deductions),
        netSalary: numberValue(row.net_salary),
        notes: row.notes ?? undefined,
      };
    }),
    loans: (loansResult.data ?? []).map((row) => ({
      id: row.id,
      employeeId: row.employee_id,
      employeeName: employeeName(employeeMap.get(row.employee_id)),
      loanType:
        row.loan_type === "housing_advance" || row.loan_type === "emergency"
          ? row.loan_type
          : "personal_advance",
      principalAmount: numberValue(row.principal_amount),
      monthlyInstallment: numberValue(row.monthly_installment),
      totalInstallments: row.total_installments,
      paidInstallments: row.paid_installments,
      remainingBalance: numberValue(row.remaining_balance),
      startDate: row.created_at.split("T")[0],
      status: row.status as LoanRecord["status"],
    })),
    settlements: (settlementsResult.data ?? []).map((row) => ({
      id: row.id,
      employeeId: row.employee_id,
      employeeName: employeeName(employeeMap.get(row.employee_id)),
      terminationDate: row.termination_date,
      noticePeriodServed: true,
      serviceYears: row.service_years,
      serviceMonths: row.service_months,
      eosbAmount: numberValue(row.eosb_amount),
      leaveBalancePayoutDays: 0,
      leaveBalancePayoutAmount: numberValue(row.leave_payout_amount),
      pendingSalaryAmount: 0,
      loanDeductionAmount: 0,
      assetClearanceComplete: false,
      netSettlementAmount: numberValue(row.net_settlement_amount),
      status: row.status as FinalSettlementRecord["status"],
    })),
    expenseCategories: (expenseCategoriesResult.data ?? []).map((row) => ({
      id: row.id,
      nameAr: row.name_ar,
      nameEn: row.name_en,
      icon: "Receipt",
      maxLimitWarning: numberValue(row.max_limit_warning),
      maxLimitBlock: numberValue(row.max_limit_block),
      requiresReceipt: row.requires_receipt ?? true,
    })),
    expenseClaims: (expenseClaimsResult.data ?? []).map((row) => {
      const category = row.category_id ? categoryMap.get(row.category_id) : undefined;
      return {
        id: row.id,
        reportId: row.report_id ?? undefined,
        employeeId: row.employee_id,
        categoryId: row.category_id ?? "",
        categoryNameAr: category?.name_ar ?? "مصروفات عامة",
        categoryNameEn: category?.name_en ?? "General expense",
        amount: numberValue(row.amount),
        currency: row.currency,
        spentAt: row.spent_at,
        merchantName: row.merchant_name,
        receiptUrl: row.receipt_url ?? undefined,
        receiptFileId: (row as any).receipt_file_id ?? undefined,
        description: row.description ?? "",
        policyWarningTriggered: row.policy_warning_triggered,
        status: row.status as ExpenseClaim["status"],
      };
    }),
    performanceCycles: (performanceCyclesResult.data ?? []).map((row) => ({
      id: row.id,
      titleAr: row.title_ar,
      titleEn: row.title_en,
      periodType: row.period_type as PerformanceCycle["periodType"],
      startDate: row.start_date,
      endDate: row.end_date,
      status: row.status as PerformanceCycle["status"],
      participantsCount: row.participants_count,
      completionRate: numberValue(row.completion_rate),
    })),
    evaluations: (evaluationsResult.data ?? []).map((row) => ({
      id: row.id,
      cycleId: row.cycle_id,
      employeeId: row.employee_id,
      employeeName: employeeName(employeeMap.get(row.employee_id)),
      evaluatorId: row.evaluator_employee_id ?? "",
      evaluatorName: employeeName(
        row.evaluator_employee_id ? employeeMap.get(row.evaluator_employee_id) : undefined,
      ),
      evaluationType: row.evaluation_type as EvaluationRecord["evaluationType"],
      overallScore: numberValue(row.overall_score),
      competencyScores: (row.competency_scores as Record<string, number> | null) ?? {},
      notes: row.notes ?? undefined,
      status: row.status as EvaluationRecord["status"],
      submittedAt: row.submitted_at ?? undefined,
    })),
    workforcePlans: (workforcePlansResult.data ?? []).map((row) => ({
      id: row.id,
      titleAr: row.title_ar,
      titleEn: row.title_en,
      year: row.plan_year,
      departmentId: row.department_id ?? "",
      departmentName: row.department_id ? (unitMap.get(row.department_id)?.nameAr ?? "—") : "—",
      currentHeadcount: row.current_headcount,
      plannedHires: row.planned_hires,
      plannedExits: row.planned_exits,
      targetHeadcount: row.target_headcount,
      currentBudget: numberValue(row.current_budget),
      projectedCost: numberValue(row.projected_cost),
      status: row.status as WorkforcePlan["status"],
    })),
    jobOpenings: (jobsResult.data ?? []).map((row) => ({
      id: row.id,
      titleAr: row.title_ar,
      titleEn: row.title_en,
      departmentId: row.department_id ?? "",
      departmentName: row.department_id ? (unitMap.get(row.department_id)?.nameAr ?? "—") : "—",
      locationId: row.location_id ?? "",
      locationName: row.location_id ? (locationMap.get(row.location_id)?.name_ar ?? "—") : "—",
      employmentType: row.employment_type as JobOpening["employmentType"],
      openingsCount: row.openings_count,
      filledCount: row.filled_count,
      publishedStatus: row.published_status as JobOpening["publishedStatus"],
      salaryMin: row.salary_min ?? undefined,
      salaryMax: row.salary_max ?? undefined,
      descriptionAr: row.description_ar ?? "",
      descriptionEn: row.description_en ?? "",
      requirementsAr: row.requirements_ar ?? "",
      requirementsEn: row.requirements_en ?? "",
      publishedAt: row.published_at ?? undefined,
    })),
    candidates: (candidatesResult.data ?? []).map((row) => ({
      id: row.id,
      jobId: row.job_id ?? "",
      jobTitle: row.job_id ? (jobMap.get(row.job_id)?.title_ar ?? "—") : "—",
      fullName: row.full_name,
      email: row.email,
      phone: row.phone ?? "",
      stage: validCandidateStage(row.stage),
      ratingScore: numberValue(row.rating_score),
      appliedDate: row.created_at.split("T")[0],
      source:
        row.source === "linkedin" || row.source === "referral" || row.source === "agency"
          ? row.source
          : "website",
      cvUrl: row.cv_url ?? undefined,
      cvFileId: (row as any).cv_file_id ?? undefined,
      notesCount: row.notes_count,
    })),
    jobOffers: (offersResult.data ?? []).map((row) => {
      const candidate = candidateMap.get(row.candidate_id);
      return {
        id: row.id,
        candidateId: row.candidate_id,
        candidateName: candidate?.full_name ?? "مرشح",
        jobTitle: candidate?.job_id ? (jobMap.get(candidate.job_id)?.title_ar ?? "—") : "—",
        basicSalary: numberValue(row.basic_salary),
        housingAllowance: numberValue(row.housing_allowance),
        transportAllowance: numberValue(row.transport_allowance),
        proposedStartDate: row.proposed_start_date,
        offerFileId: (row as any).offer_file_id ?? undefined,
        offerFileUrl: (row as any).offer_file_url ?? undefined,
        status: row.status as JobOffer["status"],
      };
    }),
    assets: (assetsResult.data ?? []).map((row) => ({
      id: row.id,
      assetTag: row.asset_tag,
      nameAr: row.name_ar,
      nameEn: row.name_en,
      category: row.category as HardwareAsset["category"],
      serialNumber: row.serial_number,
      assignedToEmployeeId: row.assigned_to_employee_id,
      assignedToEmployeeName: row.assigned_to_employee_id
        ? employeeName(employeeMap.get(row.assigned_to_employee_id))
        : undefined,
      assignedDate: row.assigned_date ?? undefined,
      status: row.status as HardwareAsset["status"],
    })),
    companyDocs: (documentsResult.data ?? []).map((row) => ({
      id: row.id,
      titleAr: row.title_ar,
      titleEn: row.title_en,
      category: row.category as CompanyDocument["category"],
      version: row.version,
      fileUrl: row.file_url,
      fileId: (row as any).file_id ?? undefined,
      expiryDate: row.expiry_date ?? undefined,
      visibilityScope: row.visibility_scope as CompanyDocument["visibilityScope"],
      requiresAcknowledgment: row.requires_acknowledgment,
      acknowledgedCount: row.acknowledged_count,
      departmentId: (row as any).department_id ?? undefined,
      subsidiaryId: (row as any).subsidiary_id ?? undefined,
      status: ((row as any).status || "active") as CompanyDocument["status"],
    })),
    employeeDocs: (employeeDocsResult.data ?? []).map((row) => ({
      id: row.id,
      employeeId: row.employee_id,
      type: (row.document_type || (row as any).doc_type || "other") as EmployeeDocument["type"],
      titleAr: row.title_ar || (row as any).doc_type || "وثيقة موظف",
      titleEn: row.title_en || "",
      documentNumber: row.document_number || (row as any).doc_number || "",
      issueDate: row.issue_date || (row as any).issued_at || undefined,
      expiryDate: row.expiry_date || (row as any).expires_at || undefined,
      fileUrl: row.file_url || "",
      fileId: (row as any).file_id ?? undefined,
      status: (row.status || "valid") as EmployeeDocument["status"],
      confidentiality: ((row as any).confidentiality ||
        "internal") as EmployeeDocument["confidentiality"],
      visibility: ((row as any).visibility || "employee_visible") as EmployeeDocument["visibility"],
      verifiedBy: (row as any).verified_by ?? undefined,
      verifiedAt: (row as any).verified_at ?? undefined,
      rejectionReason: (row as any).rejection_reason ?? undefined,
      issuingAuthority: (row as any).issuing_authority ?? undefined,
      notes: row.notes ?? undefined,
    })),
    auditLogs: (auditResult.data ?? []).map((row) => ({
      id: row.id,
      actorId: row.actor_id ?? "system",
      actorName: row.actor_name ?? "النظام",
      actorRole: row.actor_role ?? "system",
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      timestamp: row.created_at,
      changesSummary: row.changes_summary ?? undefined,
    })),
    notifications: (notificationsResult.data ?? []).map((row) => ({
      id: row.id,
      recipientId: row.recipient_id,
      titleAr: row.title_ar,
      titleEn: row.title_en,
      messageAr: row.message_ar,
      messageEn: row.message_en,
      type: row.type as AppNotification["type"],
      isRead: row.is_read,
      createdAt: row.created_at,
    })),
    accountingJournals: (journalsResult.data ?? []).map((row) => ({
      id: row.id,
      journalNo: row.journal_no,
      sourceType: row.source_type as AccountingJournalEntry["sourceType"],
      sourceReference: row.source_reference,
      date: row.journal_date,
      totalDebit: numberValue(row.total_debit),
      totalCredit: numberValue(row.total_credit),
      status: row.status as AccountingJournalEntry["status"],
      erpIntegrationType: (row.erp_integration_type ??
        undefined) as AccountingJournalEntry["erpIntegrationType"],
    })),
    delegationRules: (delegationRulesResult.data ?? []).map((row) =>
      mapDelegationRule(row, employeeMap),
    ),
    overtimeRecords: (overtimeResult.data ?? []).map((row) => mapOvertimeRecord(row, employeeMap)),
    attendanceCorrections: (attendanceCorrectionsResult.data ?? []).map((row) =>
      mapAttendanceCorrection(row, employeeMap),
    ),
  };
}

async function callEnterpriseRpc<T = unknown>(
  fnName: string,
  args: Record<string, unknown>,
): Promise<{ data: T | null; error: { message: string; code?: string } | null }> {
  return (
    enterpriseSupabase as unknown as {
      rpc: (
        fn: string,
        params: Record<string, unknown>,
      ) => Promise<{ data: T | null; error: { message: string; code?: string } | null }>;
    }
  ).rpc(fnName, args);
}

function isMissingRpcError(error: { message?: string; code?: string } | null | undefined): boolean {
  if (!error) return false;
  const errCode = String(error.code ?? "");
  const errMsg = String(error.message ?? "");
  // Never bypass authorization (42501) or validation (22023) errors
  if (errCode === "42501" || errCode === "22023") return false;
  return (
    errCode === "PGRST202" ||
    errCode === "42883" ||
    /could not find the function|schema cache|function .* does not exist/i.test(errMsg)
  );
}

function isMissingColumnError(error: { message?: string; code?: string } | null | undefined): boolean {
  if (!error) return false;
  const errCode = String(error.code ?? "");
  const errMsg = String(error.message ?? "");
  if (errCode === "42501" || errCode === "22023") return false;
  return (
    errCode === "PGRST204" ||
    errCode === "42703" ||
    /could not find.*column|column .* does not exist/i.test(errMsg)
  );
}

function isMissingTableError(error: { message?: string; code?: string } | null | undefined): boolean {
  if (!error) return false;
  const errCode = String(error.code ?? "");
  const errMsg = String(error.message ?? "");
  if (errCode === "42501" || errCode === "22023") return false;
  return (
    errCode === "PGRST205" ||
    errCode === "42P01" ||
    /could not find the table|relation .* does not exist/i.test(errMsg)
  );
}

function isMissingRpcOrTableError(
  error: { message?: string; code?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const errCode = String(error.code ?? "");
  const errMsg = String(error.message ?? "");
  // Never bypass authorization (42501) or validation (22023) errors
  if (errCode === "42501" || errCode === "22023") return false;
  return (
    errCode === "PGRST202" ||
    errCode === "42883" ||
    errCode === "PGRST205" ||
    errCode === "42P01" ||
    /could not find the (function|table)|schema cache|(function|relation) .* does not exist/i.test(
      errMsg,
    )
  );
}

async function countMasterDataDependency(
  table: string,
  filterColumn: string,
  entityId: string,
  excludeStatus?: string,
): Promise<number> {
  let query = (enterpriseSupabase as any)
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq(filterColumn, entityId);
  if (excludeStatus) {
    query = query.neq("status", excludeStatus);
  }
  const { count, error } = await query;
  if (error) {
    if (isMissingRpcOrTableError(error) || isMissingColumnError(error)) {
      return 0;
    }
    throw new Error(error.message);
  }
  return Number(count ?? 0);
}

async function archiveMasterRowFallback(table: string, id: string): Promise<void> {
  let res = await (enterpriseSupabase as any)
    .from(table)
    .update({ status: "archived" })
    .eq("id", id);

  if (res.error && String(res.error.code ?? "") === "23514") {
    res = await (enterpriseSupabase as any)
      .from(table)
      .update({ status: "inactive" })
      .eq("id", id);
  }

  if (res.error) {
    throw new Error(res.error.message);
  }
}

function roundLeaveDays(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

async function resolveLeaveFallbackCompanyId(companyId?: string): Promise<string | null> {
  if (companyId?.trim()) return companyId.trim();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return null;
  const { data: empRow } = await supabase
    .from("employees")
    .select("company_id")
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle();
  return empRow?.company_id ?? null;
}

function computeLeaveFallbackAvailableBalance(row: {
  balance?: number | null;
  accrued_days?: number | null;
  carried_over_days?: number | null;
  carried_over_used_days?: number | null;
  used_days?: number | null;
  reserved_days?: number | null;
}): number {
  if (row.balance !== null && row.balance !== undefined) {
    return Number(row.balance);
  }
  return (
    Number(row.accrued_days ?? 0) +
    Math.max(0, Number(row.carried_over_days ?? 0) - Number(row.carried_over_used_days ?? 0)) -
    (Number(row.used_days ?? 0) + Number(row.reserved_days ?? 0))
  );
}

export async function calculateWorkingDaysRecord(
  startDate: string,
  endDate: string,
  leaveTypeId?: string,
  isHalfDay?: boolean,
  employeeId?: string,
): Promise<{ workingDays: number; calendarDays: number }> {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const diffTime = Math.abs(end.getTime() - start.getTime());
  const calendarDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

  try {
    const { data, error } = await callEnterpriseRpc<number>("calculate_working_days", {
      p_start_date: startDate,
      p_end_date: endDate,
      p_leave_type_id: leaveTypeId || null,
      p_is_half_day: Boolean(isHalfDay),
      p_employee_id: employeeId || null,
    });

    if (error) {
      let count = 0;
      const cur = new Date(start);
      while (cur <= end) {
        const day = cur.getDay();
        if (day !== 5 && day !== 6) count++;
        cur.setDate(cur.getDate() + 1);
      }
      return { workingDays: isHalfDay ? 0.5 : count, calendarDays };
    }

    return { workingDays: Number(data ?? (isHalfDay ? 0.5 : calendarDays)), calendarDays };
  } catch (_err: unknown) {
    let count = 0;
    const cur = new Date(start);
    while (cur <= end) {
      const day = cur.getDay();
      if (day !== 5 && day !== 6) count++;
      cur.setDate(cur.getDate() + 1);
    }
    return { workingDays: isHalfDay ? 0.5 : count, calendarDays };
  }
}

export async function submitLeaveRequestRecord(payload: {
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  isHalfDay?: boolean;
  halfDayPeriod?: "first_half" | "second_half";
  reason: string;
  replacementEmployeeId?: string;
  emergencyPhone?: string;
  attachmentFileId?: string;
  targetEmployeeId?: string;
}): Promise<{
  success: boolean;
  requestId: string;
  reference: string;
  referenceNo?: string;
  status?: string;
  chargeableDays: number;
  availableRemaining: number;
  message: string;
}> {
  const { data, error } = await callEnterpriseRpc<Record<string, unknown>>("submit_leave_request", {
    p_leave_type_id: payload.leaveTypeId,
    p_start_date: payload.startDate,
    p_end_date: payload.endDate,
    p_is_half_day: Boolean(payload.isHalfDay),
    p_half_day_period: payload.halfDayPeriod || null,
    p_reason: payload.reason || null,
    p_replacement_employee_id: payload.replacementEmployeeId || null,
    p_emergency_phone: payload.emergencyPhone || null,
    p_attachment_file_id: payload.attachmentFileId || null,
    p_target_employee_id: payload.targetEmployeeId || null,
  });

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }

    const start = new Date(payload.startDate);
    const end = new Date(payload.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      throw new Error("نطاق تواريخ الإجازة غير صالح.");
    }

    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id ?? null;

    let resolvedEmployeeId = payload.targetEmployeeId?.trim() || "";
    if (!resolvedEmployeeId && userId) {
      const { data: empRow, error: empError } = await supabase
        .from("employees")
        .select("id")
        .eq("user_id", userId)
        .limit(1)
        .maybeSingle();
      if (empError) {
        throw new Error(empError.message);
      }
      resolvedEmployeeId = empRow?.id ?? "";
    }

    if (!resolvedEmployeeId) {
      throw new Error("تعذر تحديد سجل الموظف لتقديم طلب الإجازة.");
    }

    let chargeableDays = 0.5;
    if (!payload.isHalfDay) {
      let workingCount = 0;
      const cur = new Date(start);
      while (cur <= end) {
        const day = cur.getDay();
        if (day !== 5 && day !== 6) workingCount++;
        cur.setDate(cur.getDate() + 1);
      }
      const calendarDays =
        Math.ceil(Math.abs(end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      chargeableDays = workingCount > 0 ? workingCount : Math.max(1, calendarDays);
    }

    const persistedDays = Math.max(1, Math.round(chargeableDays));

    const { data: inserted, error: insertError } = await supabase
      .from("requests")
      .insert({
        type: "leave",
        employee_id: resolvedEmployeeId,
        start_date: payload.startDate,
        end_date: payload.endDate,
        days: persistedDays,
        reason: payload.reason || null,
        status: "pending",
        created_by: userId,
      })
      .select("id, reference, status, days")
      .single();

    if (insertError) {
      throw new Error(insertError.message);
    }

    let availableRemaining = 0;
    const leaveYear = start.getUTCFullYear() || new Date().getFullYear();
    if (payload.leaveTypeId) {
      const { data: balanceRow } = await supabase
        .from("leave_balances")
        .select("accrued_days, carried_over_days, used_days, reserved_days, balance")
        .eq("employee_id", resolvedEmployeeId)
        .eq("leave_type_id", payload.leaveTypeId)
        .eq("year", leaveYear)
        .maybeSingle();
      if (balanceRow) {
        const currentAvailable =
          balanceRow.balance !== null && balanceRow.balance !== undefined
            ? Number(balanceRow.balance)
            : Number(balanceRow.accrued_days ?? 0) +
              Number(balanceRow.carried_over_days ?? 0) -
              (Number(balanceRow.used_days ?? 0) + Number(balanceRow.reserved_days ?? 0));
        availableRemaining = currentAvailable - chargeableDays;
      }
    }

    const referenceNo = inserted?.reference ?? "";
    return {
      success: true,
      requestId: inserted?.id ?? "",
      reference: referenceNo,
      referenceNo,
      status: inserted?.status ?? "pending",
      chargeableDays,
      availableRemaining,
      message: "تم تقديم الطلب بنجاح",
    };
  }

  return {
    success: (data?.success as boolean) ?? true,
    requestId: (data?.request_id as string) ?? "",
    reference: (data?.reference as string) ?? "",
    chargeableDays: Number(data?.chargeable_days ?? 0),
    availableRemaining: Number(data?.available_remaining ?? 0),
    message: (data?.message as string) ?? "تم تقديم الطلب بنجاح",
  };
}

export async function decideLeaveRequestRecord(
  requestId: string,
  decision: "approved" | "rejected" | "returned" | "withdrawn",
  note?: string,
): Promise<{
  success: boolean;
  status: string;
  chargeableDays: number;
  message: string;
}> {
  const { data, error } = await callEnterpriseRpc<Record<string, unknown>>("decide_leave_request", {
    p_request_id: requestId,
    p_decision: decision,
    p_note: note || null,
  });

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }

    const { data: userData } = await supabase.auth.getUser();
    const persistedStatus: "approved" | "rejected" | "returned" =
      decision === "approved" || (decision as string) === "approve"
        ? "approved"
        : decision === "returned"
          ? "returned"
          : "rejected";

    const { data: updated, error: updateError } = await supabase
      .from("requests")
      .update({
        status: persistedStatus,
        decision_note: note || null,
        decided_by: userData.user?.id ?? null,
        decided_at: new Date().toISOString(),
      })
      .eq("id", requestId)
      .select("id, status, days")
      .single();

    if (updateError) {
      throw new Error(updateError.message);
    }

    return {
      success: true,
      status: updated?.status ?? persistedStatus,
      chargeableDays: Number(updated?.days ?? 0),
      message: "تمت معالجة الطلب بنجاح",
    };
  }

  return {
    success: (data?.success as boolean) ?? true,
    status: (data?.status as string) ?? "",
    chargeableDays: Number(data?.chargeable_days ?? 0),
    message: (data?.message as string) ?? "تمت معالجة الطلب بنجاح",
  };
}

export async function resubmitLeaveRequestRecord(payload: {
  requestId: string;
  startDate: string;
  endDate: string;
  isHalfDay?: boolean;
  halfDayPeriod?: "first_half" | "second_half";
  reason: string;
  replacementEmployeeId?: string;
  emergencyPhone?: string;
  attachmentFileId?: string;
}): Promise<{
  success: boolean;
  requestId: string;
  reference: string;
  chargeableDays: number;
  availableRemaining: number;
  message: string;
}> {
  const { data, error } = await callEnterpriseRpc<Record<string, unknown>>("resubmit_leave_request", {
    p_request_id: payload.requestId,
    p_start_date: payload.startDate,
    p_end_date: payload.endDate,
    p_is_half_day: Boolean(payload.isHalfDay),
    p_half_day_period: payload.halfDayPeriod || null,
    p_reason: payload.reason || null,
    p_replacement_employee_id: payload.replacementEmployeeId || null,
    p_emergency_phone: payload.emergencyPhone || null,
    p_attachment_file_id: payload.attachmentFileId || null,
  });

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }

    const start = new Date(payload.startDate);
    const end = new Date(payload.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      throw new Error("نطاق تواريخ الإجازة غير صالح.");
    }
    if (payload.startDate.slice(0, 4) !== payload.endDate.slice(0, 4)) {
      throw new Error("طلب الإجازة يمتد عبر سنتين تقويميتين مختلفتين. يرجى تقديم طلب منفصل لكل سنة.");
    }

    let chargeableDays = 0.5;
    if (!payload.isHalfDay) {
      let workingCount = 0;
      const cur = new Date(start);
      while (cur <= end) {
        const day = cur.getDay();
        if (day !== 5 && day !== 6) workingCount++;
        cur.setDate(cur.getDate() + 1);
      }
      const calendarDays =
        Math.ceil(Math.abs(end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      chargeableDays = workingCount > 0 ? workingCount : Math.max(1, calendarDays);
    }

    const { data: updated, error: updateError } = await supabase
      .from("requests")
      .update({
        start_date: payload.startDate,
        end_date: payload.endDate,
        days: Math.max(1, Math.round(chargeableDays)),
        reason: payload.reason || null,
        status: "pending",
      })
      .eq("id", payload.requestId)
      .eq("type", "leave")
      .eq("status", "returned")
      .select("id, reference, days")
      .maybeSingle();

    if (updateError) {
      throw new Error(updateError.message);
    }
    if (!updated) {
      throw new Error("تعذر إعادة تقديم الطلب؛ تأكد من أن حالة الطلب (معاد للتعديل) وصلاحيتك عليها.");
    }

    return {
      success: true,
      requestId: updated.id,
      reference: updated.reference ?? "",
      chargeableDays,
      availableRemaining: 0,
      message: "تمت إعادة تقديم الطلب بنجاح",
    };
  }
  return {
    success: (data?.success as boolean) ?? true,
    requestId: (data?.request_id as string) ?? payload.requestId,
    reference: (data?.reference as string) ?? "",
    chargeableDays: Number(data?.chargeable_days ?? 0),
    availableRemaining: Number(data?.available_remaining ?? 0),
    message: (data?.message as string) ?? "تمت إعادة تقديم الطلب بنجاح",
  };
}

export async function fetchMyLeaveBalancesRecord(
  year?: number,
  employeeId?: string,
): Promise<EmployeeLeaveBalance[]> {
  const targetYear = year || new Date().getFullYear();
  const { data, error } = await callEnterpriseRpc<Record<string, unknown>[]>(
    "get_my_leave_balances",
    {
      p_year: targetYear,
      p_employee_id: employeeId || null,
    },
  );

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }

    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) return [];

    let targetEmp: { id: string; company_id: string | null } | null = null;
    if (employeeId?.trim()) {
      const empRes = await supabase
        .from("employees")
        .select("id, company_id")
        .eq("id", employeeId.trim())
        .maybeSingle();
      if (empRes.error) throw new Error(empRes.error.message);
      targetEmp = empRes.data;
    } else {
      const empRes = await supabase
        .from("employees")
        .select("id, company_id")
        .eq("user_id", userId)
        .limit(1)
        .maybeSingle();
      if (empRes.error) throw new Error(empRes.error.message);
      targetEmp = empRes.data;
    }

    if (!targetEmp) return [];

    let typesQuery = supabase
      .from("leave_types")
      .select(
        "id, code, name_ar, name_en, color, max_days_per_year, max_days, requires_attachment, deduct_working_days_only, status, company_id",
      )
      .eq("status", "active");
    if (targetEmp.company_id) {
      typesQuery = typesQuery.or(`company_id.eq.${targetEmp.company_id},company_id.is.null`);
    }
    const typesRes = await typesQuery.order("code", { ascending: true });
    if (typesRes.error) throw new Error(typesRes.error.message);
    const leaveTypes = typesRes.data ?? [];
    if (leaveTypes.length === 0) return [];

    const balRes = await supabase
      .from("leave_balances")
      .select(
        "id, employee_id, leave_type_id, annual_entitlement, accrued_days, used_days, reserved_days, carried_over_days, carried_over_used_days, balance, year",
      )
      .eq("employee_id", targetEmp.id)
      .eq("year", targetYear);
    if (balRes.error) throw new Error(balRes.error.message);

    const balanceByType = new Map(
      (balRes.data ?? []).map((row) => [row.leave_type_id ?? "", row]),
    );

    return leaveTypes.map((lt) => {
      const b = balanceByType.get(lt.id);
      const annualEntitlement = Number(
        b?.annual_entitlement ?? lt.max_days_per_year ?? lt.max_days ?? 0,
      );
      return {
        id: b?.id ?? `${targetEmp!.id}-${lt.id}-${targetYear}`,
        employeeId: targetEmp!.id,
        leaveTypeId: lt.id,
        leaveTypeCode: lt.code,
        leaveTypeNameAr: lt.name_ar,
        leaveTypeNameEn: lt.name_en || lt.name_ar,
        color: lt.color || "#004BCE",
        annualEntitlement,
        accruedDays: Number(b?.accrued_days ?? 0),
        usedDays: Number(b?.used_days ?? 0),
        reservedDays: Number(b?.reserved_days ?? 0),
        carriedOverDays: Number(b?.carried_over_days ?? 0),
        availableBalance: b ? computeLeaveFallbackAvailableBalance(b) : 0,
        year: Number(b?.year ?? targetYear),
        allowNegativeBalance: false,
        requiresAttachment: Boolean(lt.requires_attachment),
        deductFromWorkingDaysOnly: lt.deduct_working_days_only ?? true,
      };
    });
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    employeeId: row.employee_id as string,
    leaveTypeId: row.leave_type_id as string,
    leaveTypeCode: row.leave_type_code as string,
    leaveTypeNameAr: row.leave_type_name_ar as string,
    leaveTypeNameEn: row.leave_type_name_en as string,
    color: row.color as string,
    annualEntitlement: Number(row.annual_entitlement ?? 0),
    accruedDays: Number(row.accrued_days ?? 0),
    usedDays: Number(row.used_days ?? 0),
    reservedDays: Number(row.reserved_days ?? 0),
    carriedOverDays: Number(row.carried_over_days ?? 0),
    availableBalance: Number(row.available_balance ?? 0),
    year: row.year as number,
    allowNegativeBalance: row.allow_negative_balance as boolean,
    requiresAttachment: row.requires_attachment as boolean,
    deductFromWorkingDaysOnly: row.deduct_working_days_only as boolean,
  }));
}

export async function fetchCompanyLeaveBalancesRecord(
  year?: number,
  departmentId?: string,
  companyId?: string,
): Promise<EmployeeLeaveBalance[]> {
  // The deployed schema exposes company balances through RLS. Keep department reads on their RPC.
  // Paginate in 1,000-row pages so large workforces (e.g. 500 employees × 8 leave types = 4,000 rows)
  // are never truncated by PostgREST's default 1,000-row limit.
  if (companyId && !departmentId) {
    const targetYear = year || new Date().getFullYear();
    const PAGE_SIZE = 1000;
    const allRows: Array<Record<string, any>> = [];
    let offset = 0;

    while (offset < 20_000) {
      let q: any = supabase
        .from("leave_balances")
        .select(
          "id, employee_id, leave_type_id, annual_entitlement, accrued_days, used_days, reserved_days, carried_over_days, carried_over_used_days, balance, year, leave_types!leave_balances_leave_type_id_fkey(name_ar, name_en, code, color)",
        )
        .eq("company_id", companyId)
        .eq("year", targetYear);

      const canPage = typeof q?.range === "function";
      if (canPage) {
        q = q.order("id", { ascending: true }).range(offset, offset + PAGE_SIZE - 1);
      }

      const result = await q;
      if (result.error) throw new Error(result.error.message);
      const batch = (result.data ?? []) as Array<Record<string, any>>;
      allRows.push(...batch);
      if (!canPage || batch.length < PAGE_SIZE) {
        break;
      }
      offset += PAGE_SIZE;
    }

    return allRows.map((item) => ({
      id: item.id,
      employeeId: item.employee_id || "",
      employeeNo: "",
      employeeNameAr: "",
      employeeNameEn: "",
      departmentNameAr: "",
      leaveTypeId: item.leave_type_id || "",
      leaveTypeCode: item.leave_types?.code || "",
      leaveTypeNameAr: item.leave_types?.name_ar || "—",
      leaveTypeNameEn: item.leave_types?.name_en || "",
      color: item.leave_types?.color || "",
      annualEntitlement: Number(item.annual_entitlement ?? 0),
      accruedDays: Number(item.accrued_days ?? 0),
      usedDays: Number(item.used_days ?? 0),
      reservedDays: Number(item.reserved_days ?? 0),
      carriedOverDays: Number(item.carried_over_days ?? 0),
      availableBalance: computeLeaveFallbackAvailableBalance(item),
      year: item.year ?? targetYear,
    }));
  }
  const { data, error } = await callEnterpriseRpc<Record<string, unknown>[]>(
    "get_company_leave_balances",
    {
      p_year: year || new Date().getFullYear(),
      p_department_id: departmentId || null,
    },
  );

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }

    const targetYear = year || new Date().getFullYear();
    const resolvedCompanyId = await resolveLeaveFallbackCompanyId(companyId);
    let balQuery = supabase
      .from("leave_balances")
      .select(
        "id, employee_id, leave_type_id, annual_entitlement, accrued_days, used_days, reserved_days, carried_over_days, carried_over_used_days, balance, year, leave_types!leave_balances_leave_type_id_fkey(name_ar, name_en, code, color)",
      )
      .eq("year", targetYear);
    if (resolvedCompanyId) {
      balQuery = balQuery.eq("company_id", resolvedCompanyId);
    }
    const balRes = await balQuery;
    if (balRes.error) throw new Error(balRes.error.message);
    const balRows = balRes.data ?? [];
    if (balRows.length === 0) return [];

    const employeeIds = Array.from(
      new Set(balRows.map((row) => row.employee_id).filter((id): id is string => Boolean(id))),
    );
    const empMap = new Map<
      string,
      { employeeNo: string; nameAr: string; nameEn: string; departmentId: string | null }
    >();
    if (employeeIds.length > 0) {
      const empRes = await supabase
        .from("employees")
        .select("id, employee_no, full_name, first_name_ar, last_name_ar, first_name_en, last_name_en, department_id")
        .in("id", employeeIds);
      if (empRes.error) throw new Error(empRes.error.message);
      for (const e of empRes.data ?? []) {
        const nameAr =
          e.first_name_ar && e.last_name_ar
            ? `${e.first_name_ar} ${e.last_name_ar}`.trim()
            : e.full_name || "موظف";
        const nameEn =
          e.first_name_en && e.last_name_en
            ? `${e.first_name_en} ${e.last_name_en}`.trim()
            : nameAr;
        empMap.set(e.id, {
          employeeNo: e.employee_no || "",
          nameAr,
          nameEn,
          departmentId: e.department_id,
        });
      }
    }

    const deptIds = Array.from(
      new Set(Array.from(empMap.values()).map((e) => e.departmentId).filter((id): id is string => Boolean(id))),
    );
    const deptNameMap = new Map<string, string>();
    if (deptIds.length > 0) {
      const deptRes = await supabase.from("departments").select("id, name").in("id", deptIds);
      if (!deptRes.error) {
        for (const d of deptRes.data ?? []) {
          deptNameMap.set(d.id, d.name);
        }
      }
    }

    return balRows
      .filter((item) => {
        if (!departmentId) return true;
        return empMap.get(item.employee_id || "")?.departmentId === departmentId;
      })
      .map((item) => {
        const emp = empMap.get(item.employee_id || "");
        return {
          id: item.id,
          employeeId: item.employee_id || "",
          employeeNo: emp?.employeeNo || "",
          employeeNameAr: emp?.nameAr || "",
          employeeNameEn: emp?.nameEn || "",
          departmentNameAr: (emp?.departmentId && deptNameMap.get(emp.departmentId)) || "—",
          leaveTypeId: item.leave_type_id || "",
          leaveTypeCode: item.leave_types?.code || "",
          leaveTypeNameAr: item.leave_types?.name_ar || "—",
          leaveTypeNameEn: item.leave_types?.name_en || "",
          color: item.leave_types?.color || "#004BCE",
          annualEntitlement: Number(item.annual_entitlement ?? 0),
          accruedDays: Number(item.accrued_days ?? 0),
          usedDays: Number(item.used_days ?? 0),
          reservedDays: Number(item.reserved_days ?? 0),
          carriedOverDays: Number(item.carried_over_days ?? 0),
          availableBalance: computeLeaveFallbackAvailableBalance(item),
          year: Number(item.year ?? targetYear),
        };
      });
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    employeeId: row.employee_id as string,
    employeeNo: row.employee_no as string,
    employeeNameAr: row.employee_name_ar as string,
    employeeNameEn: row.employee_name_en as string,
    departmentNameAr: row.department_name_ar as string,
    leaveTypeId: row.leave_type_id as string,
    leaveTypeCode: row.leave_type_code as string,
    leaveTypeNameAr: row.leave_type_name_ar as string,
    leaveTypeNameEn: (row.leave_type_name_en as string) || (row.leave_type_name_ar as string),
    color: row.color as string,
    annualEntitlement: Number(row.annual_entitlement ?? 0),
    accruedDays: Number(row.accrued_days ?? 0),
    usedDays: Number(row.used_days ?? 0),
    reservedDays: Number(row.reserved_days ?? 0),
    carriedOverDays: Number(row.carried_over_days ?? 0),
    availableBalance: Number(row.available_balance ?? 0),
    year: row.year as number,
  }));
}

export async function fetchTeamLeaveCalendarRecord(
  startDate: string,
  endDate: string,
  departmentId?: string,
): Promise<TeamLeaveCalendarItem[]> {
  const { data, error } = await callEnterpriseRpc<Record<string, unknown>[]>(
    "get_team_leave_calendar",
    {
      p_start_date: startDate,
      p_end_date: endDate,
      p_department_id: departmentId || null,
    },
  );

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }

    const reqRes = await supabase
      .from("requests")
      .select("id, employee_id, start_date, end_date, days, status")
      .eq("type", "leave")
      .in("status", ["approved", "pending"])
      .lte("start_date", endDate)
      .gte("end_date", startDate)
      .order("start_date", { ascending: true });
    if (reqRes.error) throw new Error(reqRes.error.message);
    const reqRows = reqRes.data ?? [];
    if (reqRows.length === 0) return [];

    const employeeIds = Array.from(new Set(reqRows.map((r) => r.employee_id).filter(Boolean)));
    const empMap = new Map<string, { name: string; departmentId: string | null }>();
    if (employeeIds.length > 0) {
      const empRes = await supabase
        .from("employees")
        .select("id, full_name, first_name_ar, last_name_ar, department_id")
        .in("id", employeeIds);
      if (empRes.error) throw new Error(empRes.error.message);
      for (const e of empRes.data ?? []) {
        const name =
          e.first_name_ar && e.last_name_ar
            ? `${e.first_name_ar} ${e.last_name_ar}`.trim()
            : e.full_name || "موظف";
        empMap.set(e.id, { name, departmentId: e.department_id });
      }
    }

    const deptIds = Array.from(
      new Set(Array.from(empMap.values()).map((e) => e.departmentId).filter((id): id is string => Boolean(id))),
    );
    const deptNameMap = new Map<string, string>();
    if (deptIds.length > 0) {
      const deptRes = await supabase.from("departments").select("id, name").in("id", deptIds);
      if (!deptRes.error) {
        for (const d of deptRes.data ?? []) {
          deptNameMap.set(d.id, d.name);
        }
      }
    }

    return reqRows
      .filter((r) => {
        if (!departmentId) return true;
        return empMap.get(r.employee_id)?.departmentId === departmentId;
      })
      .map((r) => {
        const emp = empMap.get(r.employee_id);
        return {
          id: r.id,
          requestId: r.id,
          employeeId: r.employee_id,
          employeeName: emp?.name || "موظف",
          departmentName: (emp?.departmentId && deptNameMap.get(emp.departmentId)) || "—",
          leaveTypeId: "",
          leaveTypeName: "إجازة",
          color: "#004BCE",
          startDate: r.start_date || "",
          endDate: r.end_date || "",
          workingDays: Number(r.days ?? 0),
          status: r.status,
        };
      });
  }

  return (data ?? []).map((row) => ({
    id: (row.request_id as string) || (row.id as string) || `cal-${Math.random()}`,
    requestId: (row.request_id as string) || (row.id as string),
    employeeId: row.employee_id as string,
    employeeName: row.employee_name as string,
    departmentName: row.department_name as string,
    leaveTypeId: row.leave_type_id as string,
    leaveTypeName: row.leave_type_name as string,
    color: row.color as string,
    startDate: row.start_date as string,
    endDate: row.end_date as string,
    workingDays: Number(row.working_days ?? 0),
    status: row.status as string,
  }));
}

export function normalizeLeaveTypeName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase();
}

async function hasDuplicateActiveLeaveType(
  nameAr: string,
  companyId?: string | null,
  excludeId?: string,
): Promise<boolean> {
  const normalizedTarget = normalizeLeaveTypeName(nameAr);
  if (!normalizedTarget) return false;

  try {
    const tableHandle = enterpriseSupabase.from("leave_types") as unknown as {
      select?: (cols: string) => Promise<{
        data: Array<Record<string, any>> | null;
        error: { message?: string; code?: string } | null;
      }>;
    };
    if (!tableHandle || typeof tableHandle.select !== "function") {
      return false;
    }

    let res = await tableHandle.select("id, name_ar, status, is_active, company_id");
    if (res?.error && isMissingColumnError(res.error)) {
      res = await tableHandle.select("id, name_ar, status, company_id");
    }
    if (res?.error || !Array.isArray(res?.data)) {
      return false;
    }

    let effectiveCompanyId = companyId ?? null;
    if (!effectiveCompanyId && excludeId) {
      const targetRow = res.data.find((row) => row && String(row.id) === excludeId);
      if (targetRow?.company_id) {
        effectiveCompanyId = String(targetRow.company_id);
      }
    }

    return res.data.some((row) => {
      if (!row) return false;
      if (excludeId && String(row.id) === excludeId) return false;
      const isActive =
        row.status !== "inactive" &&
        row.status !== "archived" &&
        row.is_active !== false;
      if (!isActive) return false;
      const rowCompanyId = row.company_id ? String(row.company_id) : null;
      const matchesScope =
        !effectiveCompanyId || !rowCompanyId || rowCompanyId === effectiveCompanyId;
      if (!matchesScope) return false;
      return normalizeLeaveTypeName(String(row.name_ar ?? "")) === normalizedTarget;
    });
  } catch {
    return false;
  }
}

export interface CreateLeaveTypeInput {
  nameAr: string;
  nameEn?: string | null;
  code?: string | null;
  color?: string;
  maxDaysPerYear: number;
  isPaid: boolean;
  deductFromWorkingDaysOnly: boolean;
  allowHalfDay: boolean;
  allowNegativeBalance: boolean;
  requiresAttachment: boolean;
  accrualMethod: "yearly_frontloaded" | "monthly_accrual" | "contract_anniversary";
  carryoverLimitDays: number;
  carryoverExpiryMonths: number;
  jurisdiction?: string;
  companyId?: string;
}

export interface UpdateLeaveTypeInput {
  nameAr: string;
  nameEn?: string | null;
  code?: string | null;
  color?: string;
  maxDaysPerYear: number;
  isPaid: boolean;
  deductFromWorkingDaysOnly: boolean;
  allowHalfDay: boolean;
  allowNegativeBalance: boolean;
  requiresAttachment: boolean;
  accrualMethod: "yearly_frontloaded" | "monthly_accrual" | "contract_anniversary";
  carryoverLimitDays: number;
  carryoverExpiryMonths: number;
  jurisdiction?: string;
  companyId?: string;
}

export async function createLeaveTypeRecord(input: CreateLeaveTypeInput) {
  const isDuplicate = await hasDuplicateActiveLeaveType(input.nameAr, input.companyId);
  if (isDuplicate) {
    throw new AppMutationError(
      `نوع الإجازة «${input.nameAr.trim()}» معرّف مسبقاً لهذه المنشأة — يمكنك تعديله بدلاً من تكراره.`,
      "conflict",
      { code: "23505" },
    );
  }

  const { data, error } = await callEnterpriseRpc("create_leave_type", {
    p_name_ar: input.nameAr,
    p_name_en: input.nameEn || null,
    p_code: input.code || null,
    p_color: input.color || "#365F91",
    p_is_paid: input.isPaid,
    p_deduct_working_days_only: input.deductFromWorkingDaysOnly,
    p_max_days_per_year: input.maxDaysPerYear,
    p_allow_half_day: input.allowHalfDay,
    p_allow_negative_balance: input.allowNegativeBalance,
    p_requires_attachment: input.requiresAttachment,
    p_accrual_method: input.accrualMethod,
    p_carryover_limit_days: input.carryoverLimitDays,
    p_carryover_expiry_months: input.carryoverExpiryMonths,
    p_jurisdiction: input.jurisdiction || null,
    p_company_id: input.companyId || null,
  });

  if (error) {
    const errCode = String((error as { code?: string }).code ?? "");
    const errMsg = String(error.message ?? "");
    const isMissingRpc =
      errCode === "PGRST202" ||
      errCode === "42883" ||
      /could not find the function|schema cache|function .* does not exist/i.test(errMsg);
    if (!isMissingRpc) {
      if (errCode === "23505") {
        throw new AppMutationError(error.message, "conflict", { code: "23505" });
      }
      throw new Error(error.message);
    }

    const trimmedAr = input.nameAr.trim();
    if (!trimmedAr) {
      throw new Error("اسم نوع الإجازة بالعربية مطلوب.");
    }
    if (input.maxDaysPerYear < 0) {
      throw new Error("الحد الأقصى لأيام الإجازة سنوياً مطلوب ويجب ألا يقل عن صفر.");
    }

    let resolvedCode = input.code?.trim().toUpperCase() || "";
    if (!resolvedCode) {
      const existingCodes = await enterpriseSupabase.from("leave_types").select("code");
      const maxNum = ((existingCodes.data as Array<{ code?: string }> | null) ?? []).reduce(
        (max, row) => {
          const m = String(row.code ?? "").match(/^LT-(\d+)$/i);
          const n = m ? Number.parseInt(m[1], 10) : 0;
          return n > max ? n : max;
        },
        0,
      );
      resolvedCode = `LT-${String(maxNum + 1).padStart(4, "0")}`;
    }

    const baseRow = {
      company_id: input.companyId || null,
      code: resolvedCode,
      name: trimmedAr,
      name_ar: trimmedAr,
      name_en: input.nameEn?.trim() || trimmedAr,
      color: input.color || "#365F91",
      is_paid: input.isPaid,
      deduct_working_days_only: input.deductFromWorkingDaysOnly,
      max_days: input.maxDaysPerYear,
      max_days_per_year: input.maxDaysPerYear,
      allow_half_day: input.allowHalfDay,
      requires_attachment: input.requiresAttachment,
      accrual_method: input.accrualMethod,
      is_active: true,
      status: "active",
    };

    const extendedRow = {
      ...baseRow,
      allow_negative_balance: input.allowNegativeBalance,
      carryover_limit_days: input.carryoverLimitDays,
      carryover_expiry_months: input.carryoverExpiryMonths,
      jurisdiction: input.jurisdiction || null,
    };

    let insertRes = await (enterpriseSupabase.from("leave_types") as any)
      .insert(extendedRow)
      .select("id, code")
      .single();

    if (
      insertRes.error &&
      (String(insertRes.error.code ?? "") === "PGRST204" ||
        String(insertRes.error.code ?? "") === "42703" ||
        /could not find.*column|does not exist|schema cache/i.test(String(insertRes.error.message ?? "")))
    ) {
      insertRes = await (enterpriseSupabase.from("leave_types") as any)
        .insert(baseRow)
        .select("id, code")
        .single();
    }

    if (insertRes.error) {
      throw new Error(insertRes.error.message);
    }

    return {
      ok: true,
      id: insertRes.data?.id,
      code: insertRes.data?.code ?? resolvedCode,
      message: "تم إنشاء نوع الإجازة بنجاح",
    };
  }
  return data;
}

export async function updateLeaveTypeRecord(id: string, input: UpdateLeaveTypeInput) {
  const { data, error } = await callEnterpriseRpc("update_leave_type", {
    p_id: id,
    p_name_ar: input.nameAr,
    p_name_en: input.nameEn || null,
    p_color: input.color || "#365F91",
    p_is_paid: input.isPaid,
    p_deduct_working_days_only: input.deductFromWorkingDaysOnly,
    p_max_days_per_year: input.maxDaysPerYear,
    p_allow_half_day: input.allowHalfDay,
    p_allow_negative_balance: input.allowNegativeBalance,
    p_requires_attachment: input.requiresAttachment,
    p_accrual_method: input.accrualMethod,
    p_carryover_limit_days: input.carryoverLimitDays,
    p_carryover_expiry_months: input.carryoverExpiryMonths,
  });

  if (error) {
    if (!isMissingRpcError(error)) {
      if (String(error.code ?? "") === "23505") {
        throw new AppMutationError(error.message, "conflict", { code: "23505" });
      }
      throw new Error(error.message);
    }

    const trimmedAr = input.nameAr.trim();
    if (!trimmedAr) {
      throw new Error("اسم نوع الإجازة بالعربية مطلوب.");
    }
    if (!Number.isFinite(input.maxDaysPerYear) || input.maxDaysPerYear < 0) {
      throw new Error("الحد الأقصى لأيام الإجازة سنوياً مطلوب ويجب ألا يقل عن صفر.");
    }

    const isDuplicate = await hasDuplicateActiveLeaveType(trimmedAr, input.companyId, id);
    if (isDuplicate) {
      throw new AppMutationError(
        `نوع الإجازة «${trimmedAr}» معرّف مسبقاً لهذه المنشأة — يرجى اختيار اسم مختلف.`,
        "conflict",
        { code: "23505" },
      );
    }

    const basePayload = {
      name: trimmedAr,
      name_ar: trimmedAr,
      name_en: input.nameEn?.trim() || trimmedAr,
      color: input.color || "#365F91",
      is_paid: input.isPaid,
      deduct_working_days_only: input.deductFromWorkingDaysOnly,
      max_days: input.maxDaysPerYear,
      max_days_per_year: input.maxDaysPerYear,
      allow_half_day: input.allowHalfDay,
      requires_attachment: input.requiresAttachment,
      accrual_method: input.accrualMethod,
    };

    const extendedPayload = {
      ...basePayload,
      allow_negative_balance: input.allowNegativeBalance,
      carryover_limit_days: input.carryoverLimitDays,
      carryover_expiry_months: input.carryoverExpiryMonths,
    };

    let updateRes = await (enterpriseSupabase.from("leave_types") as any)
      .update(extendedPayload)
      .eq("id", id);

    if (updateRes.error && isMissingColumnError(updateRes.error)) {
      updateRes = await (enterpriseSupabase.from("leave_types") as any)
        .update(basePayload)
        .eq("id", id);
    }

    if (updateRes.error) {
      throw new Error(updateRes.error.message);
    }

    return {
      ok: true,
      id,
      message: "تم تحديث سياسة الإجازة بنجاح",
    };
  }

  return (
    data ?? {
      ok: true,
      id,
      message: "تم تحديث سياسة الإجازة بنجاح",
    }
  );
}

export async function archiveLeaveTypeRecord(id: string) {
  const { data, error } = await callEnterpriseRpc("archive_leave_type", {
    p_id: id,
  });

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }

    let archiveRes = await (enterpriseSupabase.from("leave_types") as any)
      .update({ status: "inactive", is_active: false })
      .eq("id", id);

    if (archiveRes.error && isMissingColumnError(archiveRes.error)) {
      archiveRes = await (enterpriseSupabase.from("leave_types") as any)
        .update({ status: "inactive" })
        .eq("id", id);
    }

    if (archiveRes.error) {
      throw new Error(archiveRes.error.message);
    }

    return {
      ok: true,
      id,
      message: "تمت أرشفة وإزالة نوع الإجازة بنجاح",
    };
  }

  return (
    data ?? {
      ok: true,
      id,
      message: "تمت أرشفة وإزالة نوع الإجازة بنجاح",
    }
  );
}

export async function deduplicateLeaveTypesRecord(
  companyId?: string,
): Promise<{ removedCount: number; keptCount: number }> {
  let queryRes = await (enterpriseSupabase.from("leave_types") as any)
    .select("id, name_ar, status, is_active, company_id, created_at")
    .order("created_at", { ascending: true });

  if (queryRes.error && isMissingColumnError(queryRes.error)) {
    queryRes = await (enterpriseSupabase.from("leave_types") as any)
      .select("id, name_ar, status, company_id, created_at")
      .order("created_at", { ascending: true });
  }

  if (queryRes.error) {
    throw new Error(queryRes.error.message);
  }

  const rows = ((queryRes.data as Array<Record<string, any>> | null) ?? []).filter((row) => {
    if (!row?.id) return false;
    const isActive =
      row.status !== "inactive" &&
      row.status !== "archived" &&
      row.is_active !== false;
    if (!isActive) return false;
    if (companyId) {
      const rowCompanyId = row.company_id ? String(row.company_id) : null;
      if (rowCompanyId && rowCompanyId !== companyId) return false;
    }
    return true;
  });

  const seenByNormalizedName = new Map<string, string>();
  const duplicateIds: string[] = [];

  for (const row of rows) {
    const key = normalizeLeaveTypeName(String(row.name_ar ?? ""));
    if (!key) continue;
    if (!seenByNormalizedName.has(key)) {
      seenByNormalizedName.set(key, String(row.id));
    } else {
      duplicateIds.push(String(row.id));
    }
  }

  for (const dupId of duplicateIds) {
    await archiveLeaveTypeRecord(dupId);
  }

  return {
    removedCount: duplicateIds.length,
    keptCount: seenByNormalizedName.size,
  };
}

export async function adjustLeaveBalanceRecord(
  employeeId: string,
  leaveTypeId: string,
  days: number,
  reason?: string,
  year?: number,
) {
  const targetYear = year || new Date().getFullYear();
  const { data, error } = await callEnterpriseRpc("adjust_leave_balance", {
    p_employee_id: employeeId,
    p_leave_type_id: leaveTypeId,
    p_amount: days,
    p_reason: reason || "تسوية يدوية للرصيد",
    p_year: targetYear,
  });

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }

    const { data: existing, error: selectError } = await supabase
      .from("leave_balances")
      .select(
        "id, company_id, annual_entitlement, accrued_days, used_days, reserved_days, carried_over_days, balance",
      )
      .eq("employee_id", employeeId)
      .eq("leave_type_id", leaveTypeId)
      .eq("year", targetYear)
      .maybeSingle();

    if (selectError) {
      throw new Error(selectError.message);
    }

    if (existing) {
      const nextAnnualEntitlement = Number(existing.annual_entitlement ?? 0) + days;
      const nextAccruedDays = Number(existing.accrued_days ?? 0) + days;
      const currentBalance =
        existing.balance !== null && existing.balance !== undefined
          ? Number(existing.balance)
          : Number(existing.accrued_days ?? 0) +
            Number(existing.carried_over_days ?? 0) -
            (Number(existing.used_days ?? 0) + Number(existing.reserved_days ?? 0));
      const nextBalance = currentBalance + days;

      const { error: updateError } = await supabase
        .from("leave_balances")
        .update({
          annual_entitlement: nextAnnualEntitlement,
          accrued_days: nextAccruedDays,
          balance: nextBalance,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id);

      if (updateError) {
        throw new Error(updateError.message);
      }
    } else {
      const { data: empRow } = await supabase
        .from("employees")
        .select("company_id")
        .eq("id", employeeId)
        .maybeSingle();

      const { error: insertError } = await supabase.from("leave_balances").insert({
        company_id: empRow?.company_id ?? null,
        employee_id: employeeId,
        leave_type_id: leaveTypeId,
        year: targetYear,
        annual_entitlement: days,
        accrued_days: days,
        used_days: 0,
        reserved_days: 0,
        carried_over_days: 0,
        carried_over_used_days: 0,
        balance: days,
        updated_at: new Date().toISOString(),
      });

      if (insertError) {
        throw new Error(insertError.message);
      }
    }

    return {
      ok: true,
      employee_id: employeeId,
      leave_type_id: leaveTypeId,
      amount: days,
    };
  }
  return data;
}

export async function initializeCompanyLeaveBalancesRecord(options: {
  year: number;
  companyId?: string;
  includeStatutory?: boolean;
  educational30Policy?: boolean;
  prorateNewHires?: boolean;
  overwriteUnmodified?: boolean;
}) {
  const { data, error } = await callEnterpriseRpc<Record<string, unknown>>(
    "initialize_company_leave_balances",
    {
      p_year: options.year,
      p_company_id: options.companyId || null,
      p_include_statutory: options.includeStatutory ?? true,
      p_educational_30_policy: options.educational30Policy ?? true,
      p_prorate_new_hires: options.prorateNewHires ?? true,
      p_overwrite_unmodified: options.overwriteUnmodified ?? false,
    },
  );

  if (error) {
    throw new Error(error.message || "تعذر تشغيل محرك تأسيس أرصدة الإجازات");
  }
  return data;
}

export async function runLeaveAccrualRecord(
  year: number,
  periodMonth?: number,
  leaveTypeId?: string,
  companyId?: string,
) {
  const { data, error } = await callEnterpriseRpc("run_leave_accrual", {
    p_year: year,
    p_period_month: periodMonth || null,
    p_leave_type_id: leaveTypeId || null,
    p_company_id: companyId || null,
  });

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }

    const resolvedCompanyId = await resolveLeaveFallbackCompanyId(companyId);
    if (!resolvedCompanyId) {
      throw new Error("يرجى اختيار منشأة نشطة لتشغيل الاستحقاق.");
    }

    let ltQuery = supabase
      .from("leave_types")
      .select("id, code, name_ar, max_days_per_year, max_days, accrual_method, status, company_id")
      .or(`company_id.eq.${resolvedCompanyId},company_id.is.null`)
      .eq("status", "active");
    if (leaveTypeId) {
      ltQuery = ltQuery.eq("id", leaveTypeId);
    }
    const ltRes = await ltQuery;
    if (ltRes.error) throw new Error(ltRes.error.message);
    const leaveTypes = ltRes.data ?? [];
    if (leaveTypes.length === 0) {
      return {
        ok: true,
        success: true,
        year,
        total_processed: 0,
        total_days_credited: 0,
        message: "لا توجد أنواع إجازات معرّفة حالياً لتشغيل الاستحقاق — أضف أنواع الإجازات من تهيئة النظام أولاً.",
      };
    }

    const empRes = await supabase
      .from("employees")
      .select("id, hire_date, status")
      .eq("company_id", resolvedCompanyId)
      .in("status", ["active", "on_leave"]);
    if (empRes.error) throw new Error(empRes.error.message);
    const employees = empRes.data ?? [];
    if (employees.length === 0) {
      return {
        ok: true,
        success: true,
        year,
        total_processed: 0,
        total_days_credited: 0,
        message: "لا يوجد موظفون نشطون حالياً لتشغيل الاستحقاق.",
      };
    }

    const balRes = await supabase
      .from("leave_balances")
      .select(
        "id, employee_id, leave_type_id, annual_entitlement, accrued_days, used_days, reserved_days, carried_over_days, carried_over_used_days, balance",
      )
      .eq("company_id", resolvedCompanyId)
      .eq("year", year);
    if (balRes.error) throw new Error(balRes.error.message);

    const balMap = new Map(
      (balRes.data ?? []).map((b) => [`${b.employee_id ?? ""}:${b.leave_type_id ?? ""}`, b]),
    );
    const targetMonth = periodMonth || new Date().getMonth() + 1;
    let totalProcessed = 0;
    let totalCredited = 0;

    for (const lt of leaveTypes) {
      const annualEntitlement = Number(lt.max_days_per_year ?? lt.max_days ?? 0);
      const method = lt.accrual_method || "yearly_frontloaded";
      for (const emp of employees) {
        const key = `${emp.id}:${lt.id}`;
        const existing = balMap.get(key);
        const oldAccrued = Number(existing?.accrued_days ?? 0);
        const carriedOver = Number(existing?.carried_over_days ?? 0);
        const carriedUsed = Number(existing?.carried_over_used_days ?? 0);
        const used = Number(existing?.used_days ?? 0);
        const reserved = Number(existing?.reserved_days ?? 0);

        let newAccrued = oldAccrued;
        if (method === "yearly_frontloaded") {
          newAccrued = annualEntitlement;
        } else if (method === "monthly_accrual") {
          const monthlyRate = roundLeaveDays(annualEntitlement / 12);
          const cap = annualEntitlement + carriedOver;
          newAccrued = Math.min(cap, roundLeaveDays(oldAccrued + monthlyRate));
        } else if (method === "contract_anniversary" && emp.hire_date) {
          const hireMonth = Number(String(emp.hire_date).slice(5, 7));
          if (hireMonth === targetMonth) {
            newAccrued = roundLeaveDays(oldAccrued + annualEntitlement);
          }
        }

        const credit = Math.max(0, roundLeaveDays(newAccrued - oldAccrued));
        const nextBalance = roundLeaveDays(
          newAccrued + Math.max(0, carriedOver - carriedUsed) - (used + reserved),
        );

        if (existing) {
          if (credit > 0) {
            const upd = await supabase
              .from("leave_balances")
              .update({
                annual_entitlement: annualEntitlement,
                accrued_days: newAccrued,
                balance: nextBalance,
                updated_at: new Date().toISOString(),
              })
              .eq("id", existing.id);
            if (upd.error) throw new Error(upd.error.message);
            totalCredited += credit;
          }
        } else {
          const ins = await supabase.from("leave_balances").insert({
            company_id: resolvedCompanyId,
            employee_id: emp.id,
            leave_type_id: lt.id,
            year,
            annual_entitlement: annualEntitlement,
            accrued_days: newAccrued,
            used_days: 0,
            reserved_days: 0,
            carried_over_days: 0,
            carried_over_used_days: 0,
            balance: nextBalance,
            updated_at: new Date().toISOString(),
          });
          if (ins.error) throw new Error(ins.error.message);
          totalCredited += credit;
        }
        totalProcessed++;
      }
    }

    const roundedTotal = roundLeaveDays(totalCredited);
    return {
      ok: true,
      success: true,
      year,
      period_month: targetMonth,
      total_processed: totalProcessed,
      total_days_credited: roundedTotal,
      message: `تم تشغيل استحقاق الإجازات لسنة ${year} (معالجة ${totalProcessed} سجل، بإجمالي ${roundedTotal} يوماً مستحقاً).`,
    };
  }
  return data;
}

export async function runLeaveCarryoverRecord(
  sourceYear: number,
  targetYear: number,
  leaveTypeId?: string,
  companyId?: string,
) {
  const { data, error } = await callEnterpriseRpc("run_leave_carryover", {
    p_source_year: sourceYear,
    p_target_year: targetYear,
    p_leave_type_id: leaveTypeId || null,
    p_company_id: companyId || null,
  });

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }

    if (targetYear <= sourceYear) {
      throw new Error(`سنة الهدف للترحيل (${targetYear}) يجب أن تكون لاحقة لسنة المصدر (${sourceYear}).`);
    }

    const resolvedCompanyId = await resolveLeaveFallbackCompanyId(companyId);
    if (!resolvedCompanyId) {
      throw new Error("يرجى اختيار منشأة نشطة لترحيل أرصدة الإجازات.");
    }

    let ltRows: Array<{
      id: string;
      max_days_per_year: number | null;
      max_days: number | null;
      carryover_limit_days?: number | null;
    }> = [];

    let ltExtQuery = (enterpriseSupabase.from("leave_types") as any)
      .select("id, max_days_per_year, max_days, carryover_limit_days")
      .or(`company_id.eq.${resolvedCompanyId},company_id.is.null`)
      .eq("status", "active");
    if (leaveTypeId) ltExtQuery = ltExtQuery.eq("id", leaveTypeId);
    const ltExtRes = await ltExtQuery;

    if (ltExtRes.error) {
      if (!isMissingColumnError(ltExtRes.error)) {
        throw new Error(ltExtRes.error.message);
      }
      let ltBaseQuery = supabase
        .from("leave_types")
        .select("id, max_days_per_year, max_days")
        .or(`company_id.eq.${resolvedCompanyId},company_id.is.null`)
        .eq("status", "active");
      if (leaveTypeId) ltBaseQuery = ltBaseQuery.eq("id", leaveTypeId);
      const ltBaseRes = await ltBaseQuery;
      if (ltBaseRes.error) throw new Error(ltBaseRes.error.message);
      ltRows = ltBaseRes.data ?? [];
    } else {
      ltRows = (ltExtRes.data as typeof ltRows) ?? [];
    }

    if (ltRows.length === 0) {
      return {
        ok: true,
        success: true,
        source_year: sourceYear,
        target_year: targetYear,
        employees_processed: 0,
        total_carried: 0,
        total_expired: 0,
        message: "لا توجد أنواع إجازات معرّفة حالياً لترحيل الأرصدة — أضف أنواع الإجازات من تهيئة النظام أولاً.",
      };
    }

    const ltMap = new Map(ltRows.map((lt) => [lt.id, lt]));
    let srcQuery = supabase
      .from("leave_balances")
      .select(
        "id, employee_id, leave_type_id, annual_entitlement, accrued_days, used_days, reserved_days, carried_over_days, carried_over_used_days, balance",
      )
      .eq("company_id", resolvedCompanyId)
      .eq("year", sourceYear);
    if (leaveTypeId) srcQuery = srcQuery.eq("leave_type_id", leaveTypeId);
    const srcRes = await srcQuery;
    if (srcRes.error) throw new Error(srcRes.error.message);
    const sourceRows = (srcRes.data ?? []).filter(
      (r) => r.employee_id && r.leave_type_id && ltMap.has(r.leave_type_id),
    );

    if (sourceRows.length === 0) {
      return {
        ok: true,
        success: true,
        source_year: sourceYear,
        target_year: targetYear,
        employees_processed: 0,
        total_carried: 0,
        total_expired: 0,
        message: `لا توجد أرصدة إجازات مسجّلة لسنة ${sourceYear} لترحيلها إلى ${targetYear}.`,
      };
    }

    const tgtRes = await supabase
      .from("leave_balances")
      .select(
        "id, employee_id, leave_type_id, annual_entitlement, accrued_days, used_days, reserved_days, carried_over_days, carried_over_used_days, balance",
      )
      .eq("company_id", resolvedCompanyId)
      .eq("year", targetYear);
    if (tgtRes.error) throw new Error(tgtRes.error.message);
    const tgtMap = new Map(
      (tgtRes.data ?? []).map((b) => [`${b.employee_id ?? ""}:${b.leave_type_id ?? ""}`, b]),
    );

    let employeesProcessed = 0;
    let totalCarried = 0;
    let totalExpired = 0;

    for (const src of sourceRows) {
      const lt = ltMap.get(src.leave_type_id!);
      const unused = Math.max(0, computeLeaveFallbackAvailableBalance(src));
      if (unused > 0) {
        const limit = Math.max(0, Number(lt?.carryover_limit_days ?? 0));
        const carried = roundLeaveDays(Math.min(unused, limit));
        const expired = roundLeaveDays(Math.max(0, unused - carried));

        const srcUpd = await supabase
          .from("leave_balances")
          .update({
            balance: 0,
            updated_at: new Date().toISOString(),
          })
          .eq("id", src.id);
        if (srcUpd.error) throw new Error(srcUpd.error.message);

        if (carried > 0) {
          const tgtKey = `${src.employee_id}:${src.leave_type_id}`;
          const existingTgt = tgtMap.get(tgtKey);
          if (existingTgt) {
            const nextCarry = roundLeaveDays(Number(existingTgt.carried_over_days ?? 0) + carried);
            const nextBal = roundLeaveDays(
              Number(existingTgt.accrued_days ?? 0) +
                Math.max(0, nextCarry - Number(existingTgt.carried_over_used_days ?? 0)) -
                (Number(existingTgt.used_days ?? 0) + Number(existingTgt.reserved_days ?? 0)),
            );
            const tgtUpd = await supabase
              .from("leave_balances")
              .update({
                carried_over_days: nextCarry,
                balance: nextBal,
                updated_at: new Date().toISOString(),
              })
              .eq("id", existingTgt.id);
            if (tgtUpd.error) throw new Error(tgtUpd.error.message);
          } else {
            const tgtIns = await supabase.from("leave_balances").insert({
              company_id: resolvedCompanyId,
              employee_id: src.employee_id,
              leave_type_id: src.leave_type_id,
              year: targetYear,
              annual_entitlement: Number(lt?.max_days_per_year ?? lt?.max_days ?? 0),
              accrued_days: 0,
              used_days: 0,
              reserved_days: 0,
              carried_over_days: carried,
              carried_over_used_days: 0,
              balance: carried,
              updated_at: new Date().toISOString(),
            });
            if (tgtIns.error) throw new Error(tgtIns.error.message);
          }
        }

        totalCarried += carried;
        totalExpired += expired;
      }
      employeesProcessed++;
    }

    const roundedCarried = roundLeaveDays(totalCarried);
    const roundedExpired = roundLeaveDays(totalExpired);
    return {
      ok: true,
      success: true,
      source_year: sourceYear,
      target_year: targetYear,
      employees_processed: employeesProcessed,
      total_carried: roundedCarried,
      total_expired: roundedExpired,
      message: `تم ترحيل أرصدة الإجازات بنجاح (${employeesProcessed} سجل: ${roundedCarried} يوم مرحّل و ${roundedExpired} يوم منقضٍ).`,
    };
  }
  return data;
}

export async function runLeaveCarryoverExpiryRecord(
  year: number,
  asOfDate?: string,
  companyId?: string,
): Promise<{
  success: boolean;
  processedCount: number;
  expiredDaysTotal: number;
  message: string;
}> {
  const { data, error } = await callEnterpriseRpc<Record<string, unknown>>("run_leave_carryover_expiry", {
    p_year: year,
    p_as_of_date: asOfDate || null,
    p_company_id: companyId || null,
  });

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }

    const resolvedCompanyId = await resolveLeaveFallbackCompanyId(companyId);
    if (!resolvedCompanyId) {
      throw new Error("يرجى اختيار منشأة نشطة لإنهاء صلاحية الأرصدة المرحلة.");
    }

    const ltRes = await (enterpriseSupabase.from("leave_types") as any)
      .select("id, carryover_expiry_months")
      .or(`company_id.eq.${resolvedCompanyId},company_id.is.null`)
      .eq("status", "active");

    if (ltRes.error) {
      if (isMissingColumnError(ltRes.error)) {
        return {
          success: true,
          processedCount: 0,
          expiredDaysTotal: 0,
          message: "لا توجد سياسات مهلة انتهاء للأرصدة المرحلة معرّفة حالياً.",
        };
      }
      throw new Error(ltRes.error.message);
    }

    const asOf = asOfDate ? new Date(asOfDate) : new Date();
    const eligibleTypeIds = new Set<string>();
    for (const lt of ((ltRes.data as Array<{ id: string; carryover_expiry_months?: number | null }>) ?? [])) {
      const months = Number(lt.carryover_expiry_months ?? 0);
      if (months <= 0) continue;
      const expiryDate = new Date(Date.UTC(year, months, 1));
      if (asOf >= expiryDate) {
        eligibleTypeIds.add(lt.id);
      }
    }

    if (eligibleTypeIds.size === 0) {
      return {
        success: true,
        processedCount: 0,
        expiredDaysTotal: 0,
        message: "لا توجد أنواع إجازات بأرصدة مرحّلة مستحقة للانتهاء حالياً.",
      };
    }

    const balRes = await (enterpriseSupabase.from("leave_balances") as any)
      .select(
        "id, leave_type_id, accrued_days, used_days, reserved_days, carried_over_days, carried_over_used_days, carried_over_expired_days, balance",
      )
      .eq("company_id", resolvedCompanyId)
      .eq("year", year)
      .gt("carried_over_days", 0);

    if (balRes.error) {
      if (isMissingColumnError(balRes.error)) {
        return {
          success: true,
          processedCount: 0,
          expiredDaysTotal: 0,
          message: "لا توجد أرصدة مرحّلة منتهية الصلاحية حالياً (يرجى تطبيق الترحيل 0020 لتفعيل التتبع الكامل).",
        };
      }
      throw new Error(balRes.error.message);
    }

    const eligibleBalances = (
      (balRes.data as Array<{
        id: string;
        leave_type_id: string | null;
        accrued_days: number;
        used_days: number;
        reserved_days: number;
        carried_over_days: number;
        carried_over_used_days: number;
        carried_over_expired_days?: number;
        balance: number | null;
      }>) ?? []
    ).filter((b) => b.leave_type_id && eligibleTypeIds.has(b.leave_type_id));

    if (eligibleBalances.length === 0) {
      return {
        success: true,
        processedCount: 0,
        expiredDaysTotal: 0,
        message: "لا توجد أرصدة مرحلة منتهية الصلاحية حالياً.",
      };
    }

    let processedCount = 0;
    let expiredDaysTotal = 0;

    for (const b of eligibleBalances) {
      const alreadyExpired = Number(b.carried_over_expired_days ?? 0);
      const toExpire = Math.max(
        0,
        roundLeaveDays(
          Number(b.carried_over_days ?? 0) -
            Number(b.carried_over_used_days ?? 0) -
            alreadyExpired,
        ),
      );
      if (toExpire > 0) {
        const nextExpired = roundLeaveDays(alreadyExpired + toExpire);
        const nextBalance = roundLeaveDays(
          Number(b.accrued_days ?? 0) +
            Math.max(
              0,
              Number(b.carried_over_days ?? 0) -
                Number(b.carried_over_used_days ?? 0) -
                nextExpired,
            ) -
            (Number(b.used_days ?? 0) + Number(b.reserved_days ?? 0)),
        );
        const upd = await (enterpriseSupabase.from("leave_balances") as any)
          .update({
            carried_over_expired_days: nextExpired,
            balance: nextBalance,
            updated_at: new Date().toISOString(),
          })
          .eq("id", b.id);
        if (upd.error) throw new Error(upd.error.message);
        expiredDaysTotal += toExpire;
      }
      processedCount++;
    }

    const roundedExpired = roundLeaveDays(expiredDaysTotal);
    return {
      success: true,
      processedCount,
      expiredDaysTotal: roundedExpired,
      message: `تم إنهاء صلاحية الأرصدة المرحّلة بنجاح (معالجة ${processedCount} سجل بإجمالي ${roundedExpired} يوماً منقضياً).`,
    };
  }
  return {
    success: (data?.success as boolean) ?? true,
    processedCount: Number(data?.employees_processed ?? 0),
    expiredDaysTotal: Number(data?.total_days_expired ?? 0),
    message: (data?.message as string) ?? "تم تشغيل إنهاء صلاحية الأرصدة المرحلة بنجاح",
  };
}

export async function uploadLeaveAttachmentRecord(
  file: File,
  companyId: string,
  employeeId: string,
): Promise<{ fileId: string; fileName: string; fileSize: number }> {
  const fileObj = await uploadSecureFile({
    bucket: "leave-attachments",
    objectPath: `companies/${companyId}/employees/${employeeId}/leaves/${Date.now()}_${file.name}`,
    file,
    originalFilename: file.name,
    contentType: file.type,
    entityType: "leave_attachment_staging",
    companyId,
    employeeId,
  });

  try {
    const { error: stageError } = await callEnterpriseRpc<{ success: boolean; staging_id: string }>(
      "stage_leave_attachment",
      {
        p_file_id: fileObj.id,
        p_target_employee_id: employeeId || null,
      },
    );

    if (stageError) {
      if (!isMissingRpcError(stageError)) {
        throw new Error(stageError.message);
      }
      const { data: userData } = await supabase.auth.getUser();
      const stagingClient = enterpriseSupabase as unknown as {
        from(table: string): {
          insert(values: Record<string, unknown>): Promise<{ error: { message: string; code?: string } | null }>;
        };
      };
      const ins = await stagingClient.from("leave_attachment_staging").insert({
        file_id: fileObj.id,
        company_id: companyId,
        employee_id: employeeId,
        uploaded_by: userData.user?.id ?? null,
        is_finalized: false,
      });
      if (ins.error && !isMissingTableError(ins.error)) {
        throw new Error(ins.error.message);
      }
    }

    return {
      fileId: fileObj.id,
      fileName: fileObj.original_filename,
      fileSize: fileObj.size_bytes,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    await rollbackUploadedFile({
      fileId: fileObj.id,
      bucket: "leave-attachments",
      objectPath: fileObj.object_path,
      reason: `Staging metadata creation failed: ${msg}`,
    }).catch(() => {});
    throw new Error(`فشل تسجيل المرفق المؤقت: ${msg}`);
  }
}

export async function cleanupStagedLeaveAttachmentRecord(fileId: string): Promise<void> {
  type StagingDbClient = {
    from(table: string): {
      delete(): {
        eq(col1: string, val1: unknown): {
          eq(col2: string, val2: unknown): Promise<{ error: { message: string } | null }>;
        };
      };
    };
  };

  const stagingDb = enterpriseSupabase as unknown as StagingDbClient;
  await stagingDb
    .from("leave_attachment_staging")
    .delete()
    .eq("file_id", fileId)
    .eq("is_finalized", false);

  await rollbackUploadedFile({
    fileId,
    bucket: "leave-attachments",
    reason: "User cancelled or cleaned up staged leave attachment",
  }).catch(() => {});
}

async function fetchMyLeaveRequestsFallback(year?: number): Promise<ServiceRequest[]> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return [];

  const { data: ownEmployees, error: empError } = await supabase
    .from("employees")
    .select("id, full_name")
    .eq("user_id", userId);

  if (empError) throw new Error(empError.message);
  if (!ownEmployees || ownEmployees.length === 0) return [];

  const empNameMap = new Map(ownEmployees.map((e) => [e.id, e.full_name || "موظف"]));
  const ownEmployeeIds = ownEmployees.map((e) => e.id);

  const { data: rows, error: reqError } = await supabase
    .from("requests")
    .select(
      "id, reference, employee_id, type, status, start_date, end_date, days, reason, decision_note, decided_at, created_at, current_step_index, total_steps, current_approver_role",
    )
    .eq("type", "leave")
    .in("employee_id", ownEmployeeIds)
    .order("created_at", { ascending: false });

  if (reqError) throw new Error(reqError.message);

  const filteredRows = (rows ?? []).filter((r) => {
    if (!year) return true;
    const refYear = (r.start_date || r.created_at || "").slice(0, 4);
    return refYear === String(year);
  });

  const requestIds = filteredRows.map((r) => r.id);
  const timelineByRequest = new Map<string, ServiceRequest["timeline"]>();
  if (requestIds.length > 0) {
    const { data: timelineRows } = await supabase
      .from("request_timeline")
      .select("id, request_id, step_number, actor_id, actor_name, actor_role, action, note, created_at")
      .in("request_id", requestIds)
      .order("created_at", { ascending: true });

    for (const t of timelineRows ?? []) {
      const list = timelineByRequest.get(t.request_id) ?? [];
      list.push({
        id: String(t.id || ""),
        stepNumber: Number(t.step_number || 1),
        actorId: String(t.actor_id || ""),
        actorName: String(t.actor_name || "النظام"),
        actorRole: String(t.actor_role || "النظام"),
        action: (t.action as ServiceRequest["timeline"][number]["action"]) || "submitted",
        note: t.note ? String(t.note) : undefined,
        timestamp: String(t.created_at || new Date().toISOString()),
      });
      timelineByRequest.set(t.request_id, list);
    }
  }

  return filteredRows.map((row) => ({
    id: row.id,
    referenceNo: row.reference || "",
    type: "leave" as const,
    requesterId: row.employee_id || "",
    requesterName: empNameMap.get(row.employee_id) || "موظف",
    status: (row.status as ServiceRequest["status"]) || "pending",
    currentStepIndex: Number(row.current_step_index ?? 1),
    totalSteps: Number(row.total_steps ?? 1),
    currentApproverRole: row.current_approver_role || undefined,
    submittedAt: row.created_at || new Date().toISOString(),
    updatedAt: row.decided_at || row.created_at || new Date().toISOString(),
    payload: {
      startDate: row.start_date || "",
      endDate: row.end_date || "",
      totalDays: Number(row.days ?? 0),
      reason: row.reason || "",
      decisionNote: row.decision_note || "",
      decidedAt: row.decided_at || "",
    },
    timeline: timelineByRequest.get(row.id) ?? [],
  }));
}

export async function fetchMyLeaveRequestsRecord(
  year?: number,
): Promise<ServiceRequest[]> {
  const { data, error } = await callEnterpriseRpc<Record<string, unknown>[]>(
    "get_my_leave_requests",
    {
      p_year: year || null,
    },
  );

  if (error) {
    if (!isMissingRpcError(error)) {
      throw new Error(error.message);
    }
    return fetchMyLeaveRequestsFallback(year);
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    referenceNo: (row.reference as string) || "",
    type: "leave" as const,
    requesterId: (row.employee_id as string) || "",
    requesterName: "موظف",
    status: (row.status as ServiceRequest["status"]) || "pending",
    currentStepIndex: Number(row.current_step_index ?? 1),
    totalSteps: Number(row.total_steps ?? 1),
    currentApproverRole: (row.current_approver_role as string) || undefined,
    submittedAt: (row.created_at as string) || new Date().toISOString(),
    updatedAt: (row.updated_at as string) || (row.created_at as string) || new Date().toISOString(),
    payload: {
      startDate: (row.start_date as string) || "",
      endDate: (row.end_date as string) || "",
      totalDays: Number(row.days ?? 0),
      reason: (row.reason as string) || "",
      decisionNote: (row.decision_note as string) || "",
      decidedAt: (row.decided_at as string) || "",
      ...((row.payload as Record<string, string | number | boolean | null | undefined>) || {}),
    },
    timeline: Array.isArray(row.timeline)
      ? (row.timeline as Record<string, unknown>[]).map((t) => ({
          id: String(t.id || ""),
          stepNumber: Number(t.step_number || 1),
          actorId: String(t.actor_id || ""),
          actorName: String(t.actor_name || "النظام"),
          actorRole: String(t.actor_role || "النظام"),
          action: (t.action as ServiceRequest["timeline"][number]["action"]) || "submitted",
          note: t.note ? String(t.note) : undefined,
          timestamp: String(t.created_at || new Date().toISOString()),
        }))
      : [],
  }));
}

export async function createExpenseCategoryRecord(input: {
  nameAr: string;
  warningLimit: number;
  blockLimit: number;
}) {
  const { error } = await enterpriseSupabase.from("expense_categories").insert({
    name_ar: input.nameAr,
    name_en: input.nameAr,
    max_limit_warning: input.warningLimit,
    max_limit_block: input.blockLimit,
    requires_receipt: true,
  });
  if (error) throw new Error(error.message);
}

export async function createExpenseClaimRecord(
  claim: Omit<ExpenseClaim, "status" | "policyWarningTriggered"> & { id?: string },
) {
  const { error } = await enterpriseSupabase.from("expense_claims").insert({
    id: claim.id ?? undefined,
    employee_id: claim.employeeId,
    category_id: claim.categoryId,
    amount: claim.amount,
    currency: claim.currency,
    spent_at: claim.spentAt,
    merchant_name: claim.merchantName,
    receipt_url: claim.receiptUrl ?? null,
    receipt_file_id: claim.receiptFileId ?? null,
    description: claim.description,
    status: "submitted",
  });
  if (error) throw new Error(error.message);
}

export async function markNotificationReadRecord(id: string) {
  const { error } = await enterpriseSupabase
    .from("notifications_inbox")
    .update({ is_read: true })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function createOrganizationUnitRecord(
  unit: Omit<OrgUnit, "id" | "employeeCount">,
): Promise<OrgUnit> {
  const { data, error } = await enterpriseSupabase
    .from("departments")
    .insert({
      company_id: unit.companyId || null,
      parent_id: unit.parentId ?? null,
      subsidiary_id: unit.subsidiaryId ?? null,
      cost_center_id: unit.costCenterId ?? null,
      name: unit.nameAr,
      name_en: unit.nameEn,
      description_ar: unit.descriptionAr ?? null,
      description_en: unit.descriptionEn ?? null,
      code: unit.code,
      unit_type: unit.type,
      manager_employee_id: unit.managerEmployeeId ?? null,
      status: unit.status || "active",
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("كود الإدارة مستخدم بالفعل.");
    }
    throw new Error(error.message);
  }

  return {
    id: data.id,
    companyId: data.company_id ?? unit.companyId ?? "",
    parentId: data.parent_id ?? undefined,
    subsidiaryId: data.subsidiary_id ?? undefined,
    costCenterId: data.cost_center_id ?? undefined,
    nameAr: (data as any).name_ar ?? data.name ?? "",
    nameEn: data.name_en ?? "",
    code: data.code,
    type: (data.unit_type as any) || "department",
    managerEmployeeId: data.manager_employee_id ?? undefined,
    status: (data.status as any) || "active",
    employeeCount: 0,
  };
}

export async function createSubsidiaryRecord(
  subsidiary: Omit<Subsidiary, "id" | "employeeCount">,
): Promise<Subsidiary> {
  const { data, error } = await enterpriseSupabase
    .from("subsidiaries")
    .insert({
      company_id: subsidiary.companyId || null,
      name_ar: subsidiary.nameAr,
      name_en: subsidiary.nameEn,
      code: subsidiary.code,
      cr_number: subsidiary.crNumber ?? null,
      tax_number: subsidiary.taxNumber ?? null,
      unified_number: subsidiary.unifiedNumber ?? null,
      address: subsidiary.address ?? null,
      city: subsidiary.city ?? null,
      email: subsidiary.email ?? null,
      phone: subsidiary.phone ?? null,
      manager_employee_id: subsidiary.managerEmployeeId ?? null,
      status: subsidiary.status || "active",
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("كود الشركة التابعة مستخدم بالفعل.");
    }
    throw new Error(error.message);
  }

  return {
    id: data.id,
    companyId: data.company_id ?? subsidiary.companyId ?? "",
    nameAr: data.name_ar ?? "",
    nameEn: data.name_en,
    code: data.code,
    crNumber: data.cr_number ?? undefined,
    taxNumber: (data as any).tax_number ?? undefined,
    unifiedNumber: (data as any).unified_number ?? undefined,
    address: (data as any).address ?? undefined,
    city: (data as any).city ?? undefined,
    email: (data as any).email ?? undefined,
    phone: (data as any).phone ?? undefined,
    managerEmployeeId: data.manager_employee_id ?? undefined,
    status: (data.status as any) || "active",
    employeeCount: 0,
  };
}

export async function createWorkLocationRecord(
  location: Omit<WorkLocation, "id">,
): Promise<WorkLocation> {
  const { data, error } = await enterpriseSupabase
    .from("work_locations")
    .insert({
      company_id: location.companyId || null,
      subsidiary_id: location.subsidiaryId ?? null,
      name_ar: location.nameAr,
      name_en: location.nameEn,
      code: location.code,
      address: location.address,
      city: location.city ?? null,
      country: location.country ?? undefined,
      location_type: location.locationType ?? "branch",
      timezone: location.timezone ?? undefined,
      latitude: location.latitude,
      longitude: location.longitude,
      radius_meters: location.radiusMeters,
      default_shift_id: location.defaultShiftId ?? null,
      status: location.status || "active",
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("كود موقع العمل مستخدم بالفعل.");
    }
    throw new Error(error.message);
  }

  return {
    id: data.id,
    companyId: data.company_id ?? location.companyId ?? "",
    subsidiaryId: (data as any).subsidiary_id ?? undefined,
    nameAr: data.name_ar ?? "",
    nameEn: data.name_en,
    code: data.code,
    address: data.address ?? "",
    city: (data as any).city ?? undefined,
    country: (data as any).country ?? undefined,
    locationType: ((data as any).location_type as any) || "branch",
    timezone: (data as any).timezone ?? undefined,
    latitude: data.latitude != null ? Number(data.latitude) : (location.latitude ?? undefined),
    longitude: data.longitude != null ? Number(data.longitude) : (location.longitude ?? undefined),
    radiusMeters: data.radius_meters,
    defaultShiftId: data.default_shift_id ?? undefined,
    status: (data.status as any) || "active",
  };
}

export async function updateCompanyRecord(company: CompanyProfile) {
  const targetId = company.id || "a0000000-0000-0000-0000-000000000001";
  const { data, error } = await enterpriseSupabase
    .from("companies")
    .upsert({
      id: targetId,
      legal_name_ar: company.legalNameAr,
      legal_name_en: (company.legalNameEn || null) as any,
      code: company.code ?? null,
      entity_type: company.entityType ?? "limited_liability",
      unified_number: company.unifiedNumber ?? null,
      cr_number: company.crNumber || null,
      tax_number: company.taxNumber || null,
      gosi_number: company.gosiNumber ?? null,
      labor_office_number: company.laborOfficeNumber ?? null,
      industry: company.industry ?? null,
      email: company.email ?? null,
      phone: company.phone ?? null,
      website: company.website ?? null,
      country: company.country,
      city: company.city ?? null,
      postal_code: company.postalCode ?? null,
      logo_url: company.logoUrl ?? null,
      currency: company.currency || "SAR",
      timezone: company.timezone || "Asia/Riyadh",
      headquarters_address: company.headquartersAddress || "",
      fiscal_year_start_month: company.fiscalYearStartMonth || 1,
      setup_status: company.setupStatus || "incomplete",
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("تعذر حفظ بيانات المنشأة في قاعدة البيانات.");
}

export async function updateOrganizationUnitRecord(
  id: string,
  unit: Omit<OrgUnit, "id" | "employeeCount">,
): Promise<void> {
  const { data, error } = await enterpriseSupabase
    .from("departments")
    .update({
      company_id: unit.companyId || null,
      parent_id: unit.parentId ?? null,
      subsidiary_id: unit.subsidiaryId ?? null,
      cost_center_id: unit.costCenterId ?? null,
      name: unit.nameAr,
      name_en: unit.nameEn,
      description_ar: unit.descriptionAr ?? null,
      description_en: unit.descriptionEn ?? null,
      code: unit.code,
      unit_type: unit.type,
      manager_employee_id: unit.managerEmployeeId ?? null,
      status: unit.status,
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("كود الإدارة مستخدم بالفعل.");
    }
    if (error.code === "PGRST116") {
      throw new Error("تعذر تحديث الوحدة التنظيمية: السجل غير موجود أو تم حذفه مسبقاً.");
    }
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error("تعذر تحديث الوحدة التنظيمية: السجل غير موجود أو تم حذفه مسبقاً.");
  }
}

export async function updateSubsidiaryRecord(
  id: string,
  subsidiary: Omit<Subsidiary, "id" | "employeeCount">,
): Promise<void> {
  const { data, error } = await enterpriseSupabase
    .from("subsidiaries")
    .update({
      company_id: subsidiary.companyId || null,
      name_ar: subsidiary.nameAr,
      name_en: subsidiary.nameEn,
      code: subsidiary.code,
      cr_number: subsidiary.crNumber ?? null,
      tax_number: subsidiary.taxNumber ?? null,
      unified_number: subsidiary.unifiedNumber ?? null,
      address: subsidiary.address ?? null,
      city: subsidiary.city ?? null,
      email: subsidiary.email ?? null,
      phone: subsidiary.phone ?? null,
      manager_employee_id: subsidiary.managerEmployeeId ?? null,
      status: subsidiary.status,
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("كود الشركة التابعة مستخدم بالفعل.");
    }
    if (error.code === "PGRST116") {
      throw new Error("تعذر تحديث الشركة التابعة: السجل غير موجود أو تم حذفه مسبقاً.");
    }
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error("تعذر تحديث الشركة التابعة: السجل غير موجود أو تم حذفه مسبقاً.");
  }
}

export async function updateWorkLocationRecord(
  id: string,
  location: Omit<WorkLocation, "id">,
): Promise<void> {
  const { data, error } = await enterpriseSupabase
    .from("work_locations")
    .update({
      company_id: location.companyId || null,
      subsidiary_id: location.subsidiaryId ?? null,
      name_ar: location.nameAr,
      name_en: location.nameEn,
      code: location.code,
      address: location.address,
      city: location.city ?? null,
      country: location.country ?? undefined,
      location_type: location.locationType ?? "branch",
      timezone: location.timezone ?? undefined,
      latitude: location.latitude,
      longitude: location.longitude,
      radius_meters: location.radiusMeters,
      default_shift_id: location.defaultShiftId ?? null,
      status: location.status,
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("كود موقع العمل مستخدم بالفعل.");
    }
    if (error.code === "PGRST116") {
      throw new Error("تعذر تحديث موقع العمل: السجل غير موجود أو تم حذفه مسبقاً.");
    }
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error("تعذر تحديث موقع العمل: السجل غير موجود أو تم حذفه مسبقاً.");
  }
}

export async function createCostCenterRecord(
  center: Omit<CostCenter, "id" | "employeeCount" | "managerName">,
): Promise<CostCenter> {
  const { data, error } = await (enterpriseSupabase.from("cost_centers" as any) as any)
    .insert({
      company_id: center.companyId,
      code: center.code,
      name_ar: center.nameAr,
      name_en: center.nameEn,
      manager_employee_id: center.managerEmployeeId ?? null,
      annual_budget: center.annualBudget,
      status: center.status || "active",
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("كود مركز التكلفة مستخدم بالفعل.");
    }
    throw new Error(error.message);
  }

  return {
    id: data.id,
    companyId: data.company_id,
    code: data.code,
    nameAr: data.name_ar,
    nameEn: data.name_en,
    managerEmployeeId: data.manager_employee_id ?? undefined,
    annualBudget: Number(data.annual_budget) || 0,
    status: (data.status as any) || "active",
    employeeCount: 0,
  };
}

export async function updateCostCenterRecord(
  id: string,
  center: Omit<CostCenter, "id" | "employeeCount" | "managerName">,
): Promise<void> {
  const { data, error } = await (enterpriseSupabase.from("cost_centers" as any) as any)
    .update({
      company_id: center.companyId,
      code: center.code,
      name_ar: center.nameAr,
      name_en: center.nameEn,
      manager_employee_id: center.managerEmployeeId ?? null,
      annual_budget: center.annualBudget,
      status: center.status,
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("كود مركز التكلفة مستخدم بالفعل.");
    }
    if (error.code === "PGRST116") {
      throw new Error("تعذر تحديث مركز التكلفة: السجل غير موجود أو تم حذفه مسبقاً.");
    }
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error("تعذر تحديث مركز التكلفة: السجل غير موجود أو تم حذفه مسبقاً.");
  }
}

export async function createJobPositionRecord(
  position: Omit<JobPosition, "id" | "filledHeadcount">,
): Promise<JobPosition> {
  const { data, error } = await (enterpriseSupabase.from("job_positions" as any) as any)
    .insert({
      company_id: position.companyId,
      subsidiary_id: position.subsidiaryId ?? null,
      department_id: position.orgUnitId,
      cost_center_id: position.costCenterId ?? null,
      reports_to_position_id: position.reportsToPositionId ?? null,
      code: position.code,
      title_ar: position.titleAr,
      title_en: position.titleEn,
      grade: position.grade ?? null,
      employment_type: position.employmentType,
      planned_headcount: position.plannedHeadcount,
      status: position.status || "active",
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("كود المسمى الوظيفي مستخدم بالفعل.");
    }
    throw new Error(error.message);
  }

  return {
    id: data.id,
    companyId: data.company_id,
    subsidiaryId: data.subsidiary_id ?? undefined,
    orgUnitId: data.department_id,
    costCenterId: data.cost_center_id ?? undefined,
    reportsToPositionId: data.reports_to_position_id ?? undefined,
    code: data.code,
    titleAr: data.title_ar,
    titleEn: data.title_en,
    grade: data.grade ?? undefined,
    employmentType: (data.employment_type as any) || "full_time",
    plannedHeadcount: data.planned_headcount,
    filledHeadcount: 0,
    status: (data.status as any) || "active",
  };
}

export async function updateJobPositionRecord(
  id: string,
  position: Omit<JobPosition, "id" | "filledHeadcount">,
): Promise<void> {
  const { data, error } = await (enterpriseSupabase.from("job_positions" as any) as any)
    .update({
      company_id: position.companyId,
      subsidiary_id: position.subsidiaryId ?? null,
      department_id: position.orgUnitId,
      cost_center_id: position.costCenterId ?? null,
      reports_to_position_id: position.reportsToPositionId ?? null,
      code: position.code,
      title_ar: position.titleAr,
      title_en: position.titleEn,
      grade: position.grade ?? null,
      employment_type: position.employmentType,
      planned_headcount: position.plannedHeadcount,
      status: position.status,
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("كود المسمى الوظيفي مستخدم بالفعل.");
    }
    if (error.code === "PGRST116") {
      throw new Error("تعذر تحديث المسمى الوظيفي: السجل غير موجود أو تم حذفه مسبقاً.");
    }
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error("تعذر تحديث المسمى الوظيفي: السجل غير موجود أو تم حذفه مسبقاً.");
  }
}

export async function getMasterDataDependenciesRecord(
  entityType: "department" | "subsidiary" | "work_location" | "cost_center" | "job_position",
  entityId: string,
) {
  const { data, error } = await enterpriseSupabase.rpc(
    "get_master_data_dependencies" as any,
    {
      p_entity_type: entityType,
      p_entity_id: entityId,
    } as any,
  );
  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const tableMap: Record<typeof entityType, string> = {
      department: "departments",
      subsidiary: "subsidiaries",
      work_location: "work_locations",
      cost_center: "cost_centers",
      job_position: "job_positions",
    };

    const targetTable = tableMap[entityType];
    const { data: targetRow, error: targetErr } = await (enterpriseSupabase as any)
      .from(targetTable)
      .select("id")
      .eq("id", entityId)
      .maybeSingle();

    if (targetErr) {
      if (isMissingRpcOrTableError(targetErr)) {
        return {
          entity_type: entityType,
          entity_id: entityId,
          has_dependencies: false,
        };
      }
      throw new Error(targetErr.message);
    }
    if (!targetRow) {
      throw new Error("السجل المستهدف غير موجود");
    }

    if (entityType === "department") {
      const [employeesCount, childDepartmentsCount, jobPositionsCount] = await Promise.all([
        countMasterDataDependency("employees", "department_id", entityId, "terminated"),
        countMasterDataDependency("departments", "parent_id", entityId, "archived"),
        countMasterDataDependency("job_positions", "department_id", entityId, "archived"),
      ]);
      return {
        entity_type: "department",
        entity_id: entityId,
        employees_count: employeesCount,
        child_departments_count: childDepartmentsCount,
        job_positions_count: jobPositionsCount,
        has_dependencies:
          employeesCount > 0 || childDepartmentsCount > 0 || jobPositionsCount > 0,
      };
    }

    if (entityType === "subsidiary") {
      const [employeesCount, departmentsCount, workLocationsCount, jobPositionsCount] =
        await Promise.all([
          countMasterDataDependency("employees", "subsidiary_id", entityId, "terminated"),
          countMasterDataDependency("departments", "subsidiary_id", entityId, "archived"),
          countMasterDataDependency("work_locations", "subsidiary_id", entityId, "archived"),
          countMasterDataDependency("job_positions", "subsidiary_id", entityId, "archived"),
        ]);
      return {
        entity_type: "subsidiary",
        entity_id: entityId,
        employees_count: employeesCount,
        departments_count: departmentsCount,
        work_locations_count: workLocationsCount,
        job_positions_count: jobPositionsCount,
        has_dependencies:
          employeesCount > 0 ||
          departmentsCount > 0 ||
          workLocationsCount > 0 ||
          jobPositionsCount > 0,
      };
    }

    if (entityType === "work_location") {
      const employeesCount = await countMasterDataDependency(
        "employees",
        "work_location_id",
        entityId,
        "terminated",
      );
      return {
        entity_type: "work_location",
        entity_id: entityId,
        employees_count: employeesCount,
        has_dependencies: employeesCount > 0,
      };
    }

    if (entityType === "cost_center") {
      const [departmentsCount, jobPositionsCount] = await Promise.all([
        countMasterDataDependency("departments", "cost_center_id", entityId, "archived"),
        countMasterDataDependency("job_positions", "cost_center_id", entityId, "archived"),
      ]);
      return {
        entity_type: "cost_center",
        entity_id: entityId,
        departments_count: departmentsCount,
        job_positions_count: jobPositionsCount,
        has_dependencies: departmentsCount > 0 || jobPositionsCount > 0,
      };
    }

    const employeesCount = await countMasterDataDependency(
      "employees",
      "job_position_id",
      entityId,
      "terminated",
    );
    return {
      entity_type: "job_position",
      entity_id: entityId,
      employees_count: employeesCount,
      has_dependencies: employeesCount > 0,
    };
  }
  return data as {
    entity_type: string;
    entity_id: string;
    employees_count?: number;
    child_departments_count?: number;
    departments_count?: number;
    work_locations_count?: number;
    job_positions_count?: number;
    has_dependencies: boolean;
  };
}

interface ArchiveRpcResponse {
  success?: boolean;
  message?: string;
  [key: string]: unknown;
}

export async function archiveOrganizationUnitRecord(
  id: string,
  reassignDeptId?: string,
  reparentChildrenTo?: string,
) {
  const { data, error } = await enterpriseSupabase.rpc(
    "archive_organization_unit" as any,
    {
      p_department_id: id,
      p_reassign_department_id: reassignDeptId || null,
      p_reparent_children_to: reparentChildrenTo || null,
    } as any,
  );
  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: dept, error: deptErr } = await enterpriseSupabase
      .from("departments")
      .select("id, company_id, parent_id, status")
      .eq("id", id)
      .maybeSingle();

    if (deptErr) throw new Error(deptErr.message);
    if (!dept) throw new Error("الإدارة المستهدفة غير موجودة");
    if (dept.status === "archived") throw new Error("الإدارة مؤرشفة بالفعل");
    if (reassignDeptId && reassignDeptId === id) {
      throw new Error("لا يمكن إعادة تسكين الموظفين في نفس الإدارة المراد أرشفتها");
    }

    if (reassignDeptId) {
      const { data: targetDept, error: targetErr } = await enterpriseSupabase
        .from("departments")
        .select("id, company_id, status")
        .eq("id", reassignDeptId)
        .maybeSingle();
      if (targetErr) throw new Error(targetErr.message);
      if (!targetDept) throw new Error("إدارة إعادة التسكين المستهدفة غير موجودة");
      if (targetDept.status === "archived") {
        throw new Error("لا يمكن إعادة التسكين إلى إدارة مؤرشفة");
      }
      if (dept.company_id && targetDept.company_id && dept.company_id !== targetDept.company_id) {
        throw new Error("إدارة إعادة التسكين لا تتبع نفس المنشأة");
      }
    }

    const empCount = await countMasterDataDependency("employees", "department_id", id, "terminated");
    if (empCount > 0 && !reassignDeptId) {
      throw new Error(
        `يوجد ${empCount} موظف مسكن في هذه الإدارة - يجب اختيار إدارة بديلة لنقلهم قبل الأرشفة`,
      );
    }

    if (empCount > 0 && reassignDeptId) {
      const { error: reassignErr } = await enterpriseSupabase
        .from("employees")
        .update({ department_id: reassignDeptId })
        .eq("department_id", id)
        .neq("status", "terminated");
      if (reassignErr) throw new Error(reassignErr.message);
    }

    const childCount = await countMasterDataDependency("departments", "parent_id", id, "archived");
    if (childCount > 0) {
      if (reparentChildrenTo && reparentChildrenTo === id) {
        throw new Error("لا يمكن إعادة تعيين الإدارات التابعة لنفس الإدارة");
      }
      const reparentTarget = reparentChildrenTo || dept.parent_id || null;
      const { error: reparentErr } = await enterpriseSupabase
        .from("departments")
        .update({ parent_id: reparentTarget })
        .eq("parent_id", id)
        .neq("status", "archived");
      if (reparentErr) throw new Error(reparentErr.message);
    }

    await archiveMasterRowFallback("departments", id);

    return {
      success: true,
      archived_department_id: id,
      reassigned_employees_count: empCount,
      reparented_children_count: childCount,
    };
  }
  const res = data as ArchiveRpcResponse | null;
  if (!res || (typeof res === "object" && res.success === false)) {
    throw new Error("فشلت عملية أرشفة الإدارة التنظيمية");
  }
  return data;
}

export async function archiveSubsidiaryRecord(id: string, reassignSubId?: string) {
  const { data, error } = await enterpriseSupabase.rpc(
    "archive_subsidiary" as any,
    {
      p_subsidiary_id: id,
      p_reassign_subsidiary_id: reassignSubId || null,
    } as any,
  );
  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: sub, error: subErr } = await enterpriseSupabase
      .from("subsidiaries")
      .select("id, status")
      .eq("id", id)
      .maybeSingle();

    if (subErr) throw new Error(subErr.message);
    if (!sub) throw new Error("الشركة التابعة غير موجودة");
    if (sub.status === "archived") throw new Error("الشركة التابعة مؤرشفة بالفعل");

    const [empCount, deptCount] = await Promise.all([
      countMasterDataDependency("employees", "subsidiary_id", id, "terminated"),
      countMasterDataDependency("departments", "subsidiary_id", id, "archived"),
    ]);

    if ((empCount > 0 || deptCount > 0) && !reassignSubId) {
      throw new Error(
        `الشركة التابعة مرتبطة بـ ${empCount} موظف و ${deptCount} إدارة - يرجى فك الارتباط أو تحديد شركة بديلة`,
      );
    }

    if (reassignSubId) {
      const { error: empUpdErr } = await enterpriseSupabase
        .from("employees")
        .update({ subsidiary_id: reassignSubId })
        .eq("subsidiary_id", id);
      if (empUpdErr) throw new Error(empUpdErr.message);

      const deptUpd = await (enterpriseSupabase as any)
        .from("departments")
        .update({ subsidiary_id: reassignSubId })
        .eq("subsidiary_id", id);
      if (deptUpd.error && !isMissingColumnError(deptUpd.error)) {
        throw new Error(deptUpd.error.message);
      }

      const locUpd = await (enterpriseSupabase as any)
        .from("work_locations")
        .update({ subsidiary_id: reassignSubId })
        .eq("subsidiary_id", id);
      if (locUpd.error && !isMissingColumnError(locUpd.error)) {
        throw new Error(locUpd.error.message);
      }
    }

    await archiveMasterRowFallback("subsidiaries", id);
    return { success: true, archived_id: id };
  }
  const res = data as ArchiveRpcResponse | null;
  if (!res || (typeof res === "object" && res.success === false)) {
    throw new Error("فشلت عملية أرشفة الشركة التابعة");
  }
  return data;
}

export async function archiveWorkLocationRecord(id: string, reassignLocId?: string) {
  const { data, error } = await enterpriseSupabase.rpc(
    "archive_work_location" as any,
    {
      p_location_id: id,
      p_reassign_location_id: reassignLocId || null,
    } as any,
  );
  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: loc, error: locErr } = await enterpriseSupabase
      .from("work_locations")
      .select("id, status")
      .eq("id", id)
      .maybeSingle();

    if (locErr) throw new Error(locErr.message);
    if (!loc) throw new Error("موقع العمل غير موجود");
    if (loc.status === "archived") throw new Error("موقع العمل مؤرشف بالفعل");

    const empCount = await countMasterDataDependency(
      "employees",
      "work_location_id",
      id,
      "terminated",
    );

    if (empCount > 0 && !reassignLocId) {
      throw new Error(
        `الموقع مرتبط بـ ${empCount} موظف - يرجى تحديد موقع بديل لنقلهم قبل الأرشفة`,
      );
    }

    if (empCount > 0 && reassignLocId) {
      const { error: empUpdErr } = await enterpriseSupabase
        .from("employees")
        .update({ work_location_id: reassignLocId })
        .eq("work_location_id", id);
      if (empUpdErr) throw new Error(empUpdErr.message);
    }

    await archiveMasterRowFallback("work_locations", id);
    return { success: true, archived_id: id };
  }
  const res = data as ArchiveRpcResponse | null;
  if (!res || (typeof res === "object" && res.success === false)) {
    throw new Error("فشلت عملية أرشفة موقع العمل");
  }
  return data;
}

export async function archiveCostCenterRecord(id: string, reassignCcId?: string) {
  const { data, error } = await enterpriseSupabase.rpc(
    "archive_cost_center" as any,
    {
      p_cost_center_id: id,
      p_reassign_cost_center_id: reassignCcId || null,
    } as any,
  );
  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: cc, error: ccErr } = await (enterpriseSupabase as any)
      .from("cost_centers")
      .select("id, status")
      .eq("id", id)
      .maybeSingle();

    if (ccErr) {
      if (isMissingRpcOrTableError(ccErr)) {
        throw new Error("جدول مراكز التكلفة غير مفعّل في قاعدة البيانات الحالية.");
      }
      throw new Error(ccErr.message);
    }
    if (!cc) throw new Error("مركز التكلفة غير موجود");
    if (cc.status === "archived") throw new Error("مركز التكلفة مؤرشف بالفعل");

    const deptCount = await countMasterDataDependency("departments", "cost_center_id", id, "archived");
    if (deptCount > 0 && !reassignCcId) {
      throw new Error(
        `مركز التكلفة مرتبط بـ ${deptCount} إدارة - يرجى فك الارتباط أو تحديد مركز بديل قبل الأرشفة`,
      );
    }

    if (deptCount > 0 && reassignCcId) {
      const deptUpd = await (enterpriseSupabase as any)
        .from("departments")
        .update({ cost_center_id: reassignCcId })
        .eq("cost_center_id", id);
      if (deptUpd.error && !isMissingColumnError(deptUpd.error)) {
        throw new Error(deptUpd.error.message);
      }
    }

    await archiveMasterRowFallback("cost_centers", id);
    return { success: true, archived_id: id };
  }
  const res = data as ArchiveRpcResponse | null;
  if (!res || (typeof res === "object" && res.success === false)) {
    throw new Error("فشلت عملية أرشفة مركز التكلفة");
  }
  return data;
}

export async function archiveJobPositionRecord(id: string, reassignPosId?: string) {
  const { data, error } = await enterpriseSupabase.rpc(
    "archive_job_position" as any,
    {
      p_position_id: id,
      p_reassign_position_id: reassignPosId || null,
    } as any,
  );
  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: pos, error: posErr } = await (enterpriseSupabase as any)
      .from("job_positions")
      .select("id, status")
      .eq("id", id)
      .maybeSingle();

    if (posErr) {
      if (isMissingRpcOrTableError(posErr)) {
        throw new Error("جدول المسميات الوظيفية غير مفعّل في قاعدة البيانات الحالية.");
      }
      throw new Error(posErr.message);
    }
    if (!pos) throw new Error("المسمى الوظيفي غير موجود");
    if (pos.status === "archived") throw new Error("المسمى الوظيفي مؤرشف بالفعل");

    const empCount = await countMasterDataDependency(
      "employees",
      "job_position_id",
      id,
      "terminated",
    );
    if (empCount > 0 && !reassignPosId) {
      throw new Error(
        `المسمى الوظيفي مرتبط بـ ${empCount} موظف - يرجى تحديد مسمى بديل قبل الأرشفة`,
      );
    }

    if (empCount > 0 && reassignPosId) {
      const empUpd = await (enterpriseSupabase as any)
        .from("employees")
        .update({ job_position_id: reassignPosId })
        .eq("job_position_id", id);
      if (empUpd.error && !isMissingColumnError(empUpd.error)) {
        throw new Error(empUpd.error.message);
      }
    }

    await archiveMasterRowFallback("job_positions", id);
    return { success: true, archived_id: id };
  }
  const res = data as ArchiveRpcResponse | null;
  if (!res || (typeof res === "object" && res.success === false)) {
    throw new Error("فشلت عملية أرشفة المسمى الوظيفي");
  }
  return data;
}

export async function deleteOrganizationUnitRecord(id: string) {
  return archiveOrganizationUnitRecord(id);
}

export async function deleteSubsidiaryRecord(id: string) {
  return archiveSubsidiaryRecord(id);
}

export async function deleteWorkLocationRecord(id: string) {
  return archiveWorkLocationRecord(id);
}

export async function deleteCostCenterRecord(id: string) {
  return archiveCostCenterRecord(id);
}

export async function deleteJobPositionRecord(id: string) {
  return archiveJobPositionRecord(id);
}

export async function createRoleDefinitionRecord(
  role: Omit<RoleDefinition, "id" | "userCount" | "permissions"> & { dataScope: string },
) {
  const { error } = await enterpriseSupabase.from("role_definitions").insert({
    code: role.code,
    name_ar: role.nameAr,
    name_en: role.nameEn,
    description_ar: role.descriptionAr,
    description_en: role.descriptionEn,
    is_system: role.isSystem,
    data_scope: role.dataScope,
  } as unknown as never);
  if (error) throw new Error(error.message);
}

export async function createApprovalChainRecord(chain: Omit<ApprovalChain, "id">) {
  const { error } = await enterpriseSupabase.from("approval_chains").insert({
    request_type: chain.requestType,
    name_ar: chain.nameAr,
    name_en: chain.nameEn,
    scope_type: chain.scopeType,
    scope_values: chain.scopeValues ?? [],
    steps: chain.steps,
    is_default: chain.isDefault,
    status: chain.status,
  } as unknown as never);
  if (error) throw new Error(error.message);
}

export async function deleteApprovalChainRecord(id: string) {
  const { error } = await enterpriseSupabase.from("approval_chains").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function createShiftRecord(shift: Omit<ShiftDefinition, "id">) {
  const { createShiftDefinition } = await import("./shifts-repository");
  await createShiftDefinition(shift);
}

export async function createPayrollRunRecord(run: PayrollRun) {
  const { data, error } = await enterpriseSupabase
    .from("payroll_runs")
    .upsert(
      {
        payroll_group_id: run.payrollGroupId || null,
        period_year: run.periodYear,
        period_month: run.periodMonth,
        status: run.status,
        total_employees: run.totalEmployees,
        total_basic_salary: run.totalBasicSalary,
        total_allowances: run.totalAllowances,
        total_overtime_amount: run.totalOvertimeAmount,
        total_deductions: run.totalDeductions,
        total_net_salary: run.totalNetSalary,
        total_employer_gosi: run.totalEmployerGosi,
      },
      { onConflict: "payroll_group_id,period_year,period_month" },
    )
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

export async function createPayrollRunWithDetailsRecord(
  run: PayrollRun,
  details: EmployeePayrollDetail[],
) {
  const runId = await createPayrollRunRecord(run);
  const { error: deleteError } = await enterpriseSupabase
    .from("payroll_details")
    .delete()
    .eq("payroll_run_id", runId);
  if (deleteError) throw new Error(deleteError.message);
  if (details.length === 0) return;
  const { error } = await enterpriseSupabase.from("payroll_details").insert(
    details.map((detail) => ({
      payroll_run_id: runId,
      employee_id: detail.employeeId,
      basic_salary: detail.basicSalary,
      housing_allowance: detail.housingAllowance,
      transport_allowance: detail.transportAllowance,
      other_allowances: detail.otherAllowances,
      overtime_hours: detail.overtimeHours,
      overtime_amount: detail.overtimeAmount,
      bonus_amount: detail.bonusAmount,
      unpaid_leave_deduction: detail.unpaidLeaveDeduction,
      absence_late_deduction: detail.absenceLateDeduction,
      loan_deduction: detail.loanInstallmentDeduction,
      gosi_employee_deduction: detail.gosiEmployeeDeduction,
      other_deductions: detail.otherDeductions,
      gross_salary: detail.grossSalary,
      total_deductions: detail.totalDeductions,
      net_salary: detail.netSalary,
      notes: detail.notes ?? null,
    })),
  );
  if (error) throw new Error(error.message);
}

export async function updatePayrollRunStatusRecord(
  id: string,
  status: PayrollRun["status"],
  bankReference = "MANUAL-DISBURSEMENT",
) {
  if (status === "locked" || status === "confirmed_locked") {
    const { error } = await (enterpriseSupabase as any).rpc("lock_payroll_run_atomic", {
      p_payroll_run_id: id,
    });
    if (!error) return;
  } else if (status === "paid") {
    const { error } = await (enterpriseSupabase as any).rpc("confirm_payroll_disbursement_atomic", {
      p_payroll_run_id: id,
      p_bank_reference: bankReference,
    });
    if (!error) return;
  } else if (status === "draft") {
    const { error } = await (enterpriseSupabase as any).rpc("reopen_payroll_run_atomic", {
      p_payroll_run_id: id,
      p_reason: "طلب إعادة فتح مسيّر الرواتب للتعديل والمراجعة",
    });
    if (!error) return;
  } else if (status === "approved" || status === "under_review" || status === "ready_for_review") {
    const { error } = await (enterpriseSupabase as any).rpc("approve_payroll_run_atomic", {
      p_payroll_run_id: id,
      p_note: "اعتماد مسيّر الرواتب",
    });
    if (!error) return;
  }

  const now = new Date().toISOString();
  const { error } = await enterpriseSupabase
    .from("payroll_runs")
    .update({
      status,
      locked_at: status === "confirmed_locked" || status === "locked" ? now : undefined,
      paid_at: status === "paid" ? now : undefined,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function createSettlementRecord(settlement: {
  employeeId: string;
  terminationDate: string;
  separationType?: string;
  notes?: string;
  noticePeriodServed?: boolean;
  assetClearanceComplete?: boolean;
} | Omit<FinalSettlementRecord, "id">) {
  const { data, error } = await (enterpriseSupabase as any).rpc("create_final_settlement_atomic", {
    p_params: {
      employee_id: settlement.employeeId,
      termination_date: settlement.terminationDate,
      separation_type: (settlement as any).separationType || "contract_expiration",
      notes: (settlement as any).notes || (settlement as any).eosbNotes || null,
      notice_period_served: (settlement as any).noticePeriodServed ?? true,
      asset_clearance_complete: (settlement as any).assetClearanceComplete ?? false,
    },
  });
  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: empRow, error: empErr } = await supabase
      .from("employees")
      .select("id, hire_date, basic_salary, total_salary")
      .eq("id", settlement.employeeId)
      .maybeSingle();

    if (empErr) throw new Error(empErr.message);
    if (!empRow) throw new Error("الموظف المستهدف غير موجود");

    let serviceYears = Number((settlement as any).serviceYears ?? 0);
    let serviceMonths = Number((settlement as any).serviceMonths ?? 0);
    if (!serviceYears && !serviceMonths && empRow.hire_date && settlement.terminationDate) {
      const start = new Date(empRow.hire_date);
      const end = new Date(settlement.terminationDate);
      if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end >= start) {
        const totalMonths = Math.max(
          0,
          (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
            (end.getUTCMonth() - start.getUTCMonth()),
        );
        serviceYears = Math.floor(totalMonths / 12);
        serviceMonths = totalMonths % 12;
      }
    }

    const eosbAmount = Number((settlement as any).eosbAmount ?? 0);
    const leavePayoutAmount = Number((settlement as any).leaveBalancePayoutAmount ?? 0);
    const netSettlementAmount = Number(
      (settlement as any).netSettlementAmount ?? eosbAmount + leavePayoutAmount,
    );

    const { data: inserted, error: insertErr } = await supabase
      .from("settlements")
      .insert({
        employee_id: settlement.employeeId,
        termination_date: settlement.terminationDate,
        service_years: serviceYears,
        service_months: serviceMonths,
        eosb_amount: eosbAmount,
        leave_payout_amount: leavePayoutAmount,
        net_settlement_amount: netSettlementAmount,
        status: (settlement as any).status || "draft",
      })
      .select("id, net_settlement_amount, status")
      .single();

    if (insertErr) throw new Error(insertErr.message);
    return {
      ok: true,
      settlement_id: inserted.id,
      net_settlement_amount: Number(inserted.net_settlement_amount ?? 0),
      status: inserted.status,
    };
  }
  return data;
}

export async function createLoanRecord(loan: {
  employeeId?: string;
  principalAmount: number;
  monthlyInstallment?: number;
  totalInstallments: number;
  reason: string;
  loanType?: string;
}) {
  const { data, error } = await (enterpriseSupabase as any).rpc("submit_loan_request_atomic", {
    p_loan_type: loan.loanType || "personal_advance",
    p_amount: loan.principalAmount,
    p_installments: loan.totalInstallments,
    p_reason: loan.reason,
    p_employee_id: loan.employeeId || null,
  });
  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    if (!Number.isFinite(loan.principalAmount) || loan.principalAmount <= 0) {
      throw new Error("قيمة السلفة يجب أن تكون أكبر من صفر");
    }
    if (!Number.isFinite(loan.totalInstallments) || loan.totalInstallments < 1) {
      throw new Error("عدد الأقساط يجب أن لا يقل عن قسط واحد");
    }

    let targetEmployeeId = loan.employeeId?.trim() || "";
    if (!targetEmployeeId) {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;
      if (!userId) {
        throw new Error("يلزم تسجيل الدخول لتقديم طلب السلفة");
      }
      const { data: empRow, error: empErr } = await supabase
        .from("employees")
        .select("id")
        .eq("user_id", userId)
        .limit(1)
        .maybeSingle();
      if (empErr) throw new Error(empErr.message);
      targetEmployeeId = empRow?.id ?? "";
    }

    if (!targetEmployeeId) {
      throw new Error("لا يوجد ملف موظف مرتبط بحسابك الحالي لتقديم طلب السلفة");
    }

    const totalInstallments = Math.max(1, Math.round(loan.totalInstallments));
    const monthlyInstallment =
      loan.monthlyInstallment && Number.isFinite(loan.monthlyInstallment) && loan.monthlyInstallment > 0
        ? Math.round(loan.monthlyInstallment * 100) / 100
        : Math.round((loan.principalAmount / totalInstallments) * 100) / 100;

    const { data: inserted, error: insertErr } = await supabase
      .from("loans")
      .insert({
        employee_id: targetEmployeeId,
        loan_type: loan.loanType || "personal_advance",
        principal_amount: loan.principalAmount,
        monthly_installment: monthlyInstallment,
        installment_amount: monthlyInstallment,
        total_installments: totalInstallments,
        installments_total: totalInstallments,
        paid_installments: 0,
        installments_paid: 0,
        remaining_balance: loan.principalAmount,
        outstanding_amount: loan.principalAmount,
        reason: loan.reason || null,
        status: "pending",
        requested_at: new Date().toISOString(),
      })
      .select("id, status")
      .single();

    if (insertErr) throw new Error(insertErr.message);
    return {
      ok: true,
      loan_id: inserted.id,
      status: inserted.status,
    };
  }
  return data;
}

export async function createPerformanceCycleRecord(cycle: Omit<PerformanceCycle, "id">) {
  const { error } = await enterpriseSupabase.from("performance_cycles").insert({
    title_ar: cycle.titleAr,
    title_en: cycle.titleEn,
    period_type: cycle.periodType,
    start_date: cycle.startDate,
    end_date: cycle.endDate,
    status: cycle.status,
    participants_count: cycle.participantsCount,
    completion_rate: cycle.completionRate,
  } as unknown as never);
  if (error) throw new Error(error.message);
}

export async function createEvaluationRecord(evaluation: Omit<EvaluationRecord, "id">) {
  const { error } = await enterpriseSupabase.from("evaluation_records").insert({
    cycle_id: evaluation.cycleId,
    employee_id: evaluation.employeeId,
    evaluator_employee_id: evaluation.evaluatorId || null,
    evaluation_type: evaluation.evaluationType,
    competency_scores: evaluation.competencyScores ?? {},
    overall_score: evaluation.overallScore,
    notes: evaluation.notes ?? null,
    status: evaluation.status,
    submitted_at: evaluation.submittedAt ?? new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

export async function createJobOpeningRecord(job: Omit<JobOpening, "id">) {
  const { error } = await enterpriseSupabase.from("job_openings").insert({
    title_ar: job.titleAr,
    title_en: job.titleEn,
    department_id: job.departmentId || null,
    location_id: job.locationId || null,
    employment_type: job.employmentType,
    openings_count: job.openingsCount,
    filled_count: job.filledCount,
    published_status: job.publishedStatus,
    salary_min: job.salaryMin ?? null,
    salary_max: job.salaryMax ?? null,
    description_ar: job.descriptionAr,
    description_en: job.descriptionEn,
    requirements_ar: job.requirementsAr,
    requirements_en: job.requirementsEn,
    published_at: job.publishedAt ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function convertCandidateToEmployeeRecord(input: import("../domains/recruitment/candidate-conversion").CandidateConversionInput) {
  const { data, error } = await enterpriseSupabase.rpc("convert_candidate_to_employee", {
    p_candidate_id: input.candidateId, p_first_name_ar: input.firstNameAr,
    p_last_name_ar: input.lastNameAr, p_department_id: input.departmentId,
    p_work_location_id: input.workLocationId, p_hire_date: input.hireDate,
    p_contract_type: input.contractType, p_work_type: input.workType,
    p_basic_salary: input.basicSalary, p_housing_allowance: input.housingAllowance,
    p_transport_allowance: input.transportAllowance,
  });
  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const firstNameAr = input.firstNameAr.trim();
    const lastNameAr = input.lastNameAr.trim();
    if (!firstNameAr || !lastNameAr) {
      throw new Error("يرجى تأكيد الاسم الأول واسم العائلة للمرشح");
    }
    if (
      !input.departmentId ||
      !input.workLocationId ||
      !input.hireDate ||
      !input.contractType ||
      !input.workType
    ) {
      throw new Error("يرجى استكمال القسم ومقر العمل وتاريخ المباشرة ونوع العقد ونمط العمل");
    }
    if (
      [input.basicSalary, input.housingAllowance, input.transportAllowance].some(
        (n) => !Number.isFinite(n) || n < 0,
      )
    ) {
      throw new Error("قيم الراتب يجب أن تكون أرقاماً غير سالبة");
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const userId = authData.user?.id;
    if (authErr || !userId) {
      throw new Error("يجب تسجيل الدخول لتحويل المرشح");
    }

    const { data: candidate, error: candErr } = await supabase
      .from("candidates")
      .select("id, job_id, full_name, email, phone, stage")
      .eq("id", input.candidateId)
      .maybeSingle();

    if (candErr) throw new Error(candErr.message);
    if (!candidate) throw new Error("المرشح غير موجود");

    if (candidate.email) {
      const { data: existingByEmail } = await supabase
        .from("employees")
        .select("id, metadata")
        .eq("email", candidate.email);
      const alreadyLinked = (existingByEmail ?? []).find(
        (row) =>
          row.metadata &&
          typeof row.metadata === "object" &&
          !Array.isArray(row.metadata) &&
          (row.metadata as Record<string, unknown>).sourceCandidateId === candidate.id,
      );
      if (alreadyLinked?.id) {
        return alreadyLinked.id;
      }
    }

    if (candidate.stage === "hired") {
      throw new Error("المرشح معين سابقاً دون سجل ربط؛ يلزم مراجعة الموظف الموجود قبل التحويل");
    }
    if (candidate.stage !== "job_offer") {
      throw new Error("التحويل متاح للمرشحين في مرحلة العرض الوظيفي فقط");
    }

    const [deptRes, jobRes] = await Promise.all([
      supabase
        .from("departments")
        .select("id, company_id")
        .eq("id", input.departmentId)
        .maybeSingle(),
      candidate.job_id
        ? supabase
            .from("job_openings")
            .select("id, title_ar")
            .eq("id", candidate.job_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (deptRes.error) throw new Error(deptRes.error.message);
    const companyId = deptRes.data?.company_id ?? null;
    const jobTitle = jobRes.data?.title_ar || "";
    const totalSalary = input.basicSalary + input.housingAllowance + input.transportAllowance;
    const employeeNo = `EMP-${Date.now().toString().slice(-6)}`;

    const { data: insertedEmp, error: empInsertErr } = await supabase
      .from("employees")
      .insert({
        company_id: companyId,
        employee_no: employeeNo,
        full_name: `${firstNameAr} ${lastNameAr}`.trim(),
        first_name_ar: firstNameAr,
        last_name_ar: lastNameAr,
        email: candidate.email || null,
        phone: candidate.phone || null,
        department_id: input.departmentId,
        work_location_id: input.workLocationId,
        location_id: input.workLocationId,
        job_title: jobTitle,
        hire_date: input.hireDate,
        contract_type: input.contractType,
        status: "draft",
        basic_salary: input.basicSalary,
        total_salary: totalSalary,
        metadata: {
          sourceCandidateId: candidate.id,
          workType: input.workType,
          housing_allowance: input.housingAllowance,
          transport_allowance: input.transportAllowance,
        },
        created_by: userId,
      })
      .select("id")
      .single();

    if (empInsertErr) throw new Error(empInsertErr.message);

    const { error: stageUpdErr } = await supabase
      .from("candidates")
      .update({ stage: "hired" })
      .eq("id", candidate.id);

    if (stageUpdErr) throw new Error(stageUpdErr.message);
    return insertedEmp.id;
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || data.success !== true || typeof data.id !== "string") {
    throw new Error("تعذر تأكيد تحويل المرشح؛ يمكن إعادة المحاولة بأمان");
  }
  return data.id;
}

export async function createCandidateRecord(candidate: Omit<Candidate, "id"> & { id?: string }) {
  const { error } = await enterpriseSupabase.from("candidates").insert({
    id: candidate.id ?? undefined,
    job_id: candidate.jobId || null,
    full_name: candidate.fullName,
    email: candidate.email,
    phone: candidate.phone,
    stage: candidate.stage,
    rating_score: candidate.ratingScore,
    source: candidate.source,
    cv_url: candidate.cvUrl ?? null,
    cv_file_id: candidate.cvFileId ?? null,
    notes_count: candidate.notesCount,
  });
  if (error) throw new Error(error.message);
}

export async function updateCandidateRecord(
  candidateId: string,
  updates: { stage?: CandidateStage; ratingScore?: number },
) {
  const { error } = await enterpriseSupabase
    .from("candidates")
    .update({
      stage: updates.stage,
      rating_score: updates.ratingScore,
    })
    .eq("id", candidateId);
  if (error) throw new Error(error.message);
}

export async function createJobOfferRecord(offer: Omit<JobOffer, "status"> & { id?: string }) {
  const { error } = await enterpriseSupabase.from("job_offers").insert({
    id: offer.id ?? undefined,
    candidate_id: offer.candidateId,
    basic_salary: offer.basicSalary,
    housing_allowance: offer.housingAllowance,
    transport_allowance: offer.transportAllowance,
    proposed_start_date: offer.proposedStartDate,
    offer_file_id: offer.offerFileId ?? null,
    offer_file_url: offer.offerFileUrl ?? null,
    status: "sent_to_candidate",
  });
  if (error) throw new Error(error.message);
}

export async function createAssetRecord(asset: Omit<HardwareAsset, "id">) {
  const { error } = await enterpriseSupabase.from("hardware_assets").insert({
    asset_tag: asset.assetTag,
    name_ar: asset.nameAr,
    name_en: asset.nameEn,
    category: asset.category,
    serial_number: asset.serialNumber,
    assigned_to_employee_id: asset.assignedToEmployeeId ?? null,
    assigned_date: asset.assignedDate ?? null,
    status: asset.status,
  });
  if (error) throw new Error(error.message);
}

export async function assignAssetRecord(assetId: string, employeeId: string) {
  const today = new Date().toISOString().split("T")[0];
  const [{ error: assetError }, { error: assignmentError }] = await Promise.all([
    enterpriseSupabase
      .from("hardware_assets")
      .update({ assigned_to_employee_id: employeeId, assigned_date: today, status: "assigned" })
      .eq("id", assetId),
    enterpriseSupabase
      .from("asset_assignments")
      .insert({ asset_id: assetId, employee_id: employeeId }),
  ]);
  if (assetError || assignmentError)
    throw new Error((assetError ?? assignmentError)?.message ?? "تعذر تسليم العهدة");
}

export async function returnAssetRecord(assetId: string) {
  const now = new Date().toISOString();
  const { error: assetError } = await enterpriseSupabase
    .from("hardware_assets")
    .update({ assigned_to_employee_id: null, assigned_date: null, status: "available" })
    .eq("id", assetId);
  if (assetError) throw new Error(assetError.message);
  const { error } = await enterpriseSupabase
    .from("asset_assignments")
    .update({ returned_at: now })
    .eq("asset_id", assetId)
    .is("returned_at", null);
  if (error) throw new Error(error.message);
}

export async function createCompanyDocumentRecord(
  document: Omit<CompanyDocument, "acknowledgedCount"> & { id?: string },
) {
  const { error } = await enterpriseSupabase.from("company_documents").insert({
    id: document.id ?? undefined,
    title_ar: document.titleAr,
    title_en: document.titleEn,
    category: document.category,
    version: document.version,
    expiry_date: document.expiryDate ?? null,
    file_url: document.fileUrl ?? null,
    file_id: document.fileId ?? null,
    visibility_scope: document.visibilityScope,
    requires_acknowledgment: document.requiresAcknowledgment,
    acknowledged_count: 0,
    department_id: document.departmentId ?? null,
    subsidiary_id: document.subsidiaryId ?? null,
    status: document.status ?? "active",
  });
  if (error) throw new Error(error.message);
}

export async function createEmployeeDocumentRecord(
  document: Omit<EmployeeDocument, "id"> & { id?: string },
) {
  const { error } = await enterpriseSupabase.from("employee_documents").insert({
    id: document.id ?? undefined,
    employee_id: document.employeeId,
    document_type: document.type,
    doc_type: document.type,
    title_ar: document.titleAr,
    title_en: document.titleEn ?? null,
    document_number: document.documentNumber ?? null,
    doc_number: document.documentNumber ?? null,
    issue_date: document.issueDate ?? null,
    issued_at: document.issueDate ?? null,
    expiry_date: document.expiryDate ?? null,
    expires_at: document.expiryDate ?? null,
    file_url: document.fileUrl,
    file_id: document.fileId ?? null,
    status: document.status,
    confidentiality: document.confidentiality ?? "internal",
    visibility: document.visibility ?? "employee_visible",
    verified_by: document.verifiedBy ?? null,
    verified_at: document.verifiedAt ?? null,
    rejection_reason: document.rejectionReason ?? null,
    issuing_authority: document.issuingAuthority ?? null,
    notes: document.notes ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function archiveDocumentRecord(
  docId: string,
  type: "company" | "employee",
  _fileId?: string,
) {
  const { error } = await callEnterpriseRpc("archive_business_document", {
    p_document_id: docId,
    p_document_type: type,
  });

  if (error) {
    throw new Error(`تعذر أرشفة المستند: ${error.message}`);
  }
}

export async function verifyEmployeeDocumentRecord(
  docId: string,
  status: "valid" | "rejected" | "expired",
  verifiedBy: string = "مسؤول الموارد البشرية",
  rejectionReason?: string,
) {
  const { data, error } = await enterpriseSupabase
    .from("employee_documents")
    .update({
      status,
      verified_by: verifiedBy,
      verified_at: new Date().toISOString(),
      rejection_reason: rejectionReason ?? null,
    })
    .eq("id", docId)
    .select("id");

  if (error) throw new Error(error.message);

  if (!data || data.length === 0) {
    throw new Error(`وثيقة الموظف غير موجودة (${docId}) أو لم يتم تحديث أي سجل`);
  }
}

export async function acknowledgeDocumentRecord(documentId: string, employeeId: string) {
  const { error } = await enterpriseSupabase.from("document_acknowledgements").upsert(
    {
      document_id: documentId,
      employee_id: employeeId,
      acknowledged_at: new Date().toISOString(),
    },
    { onConflict: "document_id,employee_id", ignoreDuplicates: true },
  );
  if (error) throw new Error(error.message);
}

export async function createAuditEventRecord(entry: AuditLogEntry) {
  const { data } = await enterpriseSupabase.auth.getUser();
  const { error } = await enterpriseSupabase.from("audit_events").insert({
    actor_id: data.user?.id ?? null,
    actor_name: entry.actorName,
    actor_role: entry.actorRole,
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    changes_summary: entry.changesSummary ?? null,
  });
  if (error) throw new Error(error.message);
}

// ============================================================================
// Delegation Rules Persistence
// ============================================================================

export async function fetchDelegationRulesServer(employees: Employee[]): Promise<DelegationRule[]> {
  const { data, error } = await enterpriseSupabase
    .from("delegation_rules")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  const employeeMap = new Map(employees.map((e) => [e.id, e]));
  return (data ?? []).map((row) => mapDelegationRule(row, employeeMap));
}

export async function createDelegationRuleRecord(
  rule: Omit<DelegationRule, "id" | "createdAt" | "status">,
): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  const { data, error } = await enterpriseSupabase
    .from("delegation_rules")
    .insert({
      delegator_id: rule.delegatorId,
      delegate_id: rule.delegateId,
      start_date: rule.startDate,
      end_date: rule.endDate,
      reason: rule.reason,
      scope: rule.scope,
      status: "active",
      created_by: userData.user?.id ?? null,
    })
    .select("id")
    .single();

  if (error) throw new AppMutationError(error.message, "backend", { details: error });
  if (!data?.id) throw new AppMutationError("تعذر حفظ قاعدة التفويض", "backend");
  return data.id;
}

type RpcDecisionResult = { ok: boolean } | null;

export async function revokeDelegationRuleRecord(id: string): Promise<void> {
  const { data: raw, error } = await supabase.rpc("revoke_delegation_rule", {
    p_delegation_id: id,
  });
  const data = raw as RpcDecisionResult;

  if (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "23505" || code === "P0002") {
      throw new AppMutationError(error.message, "conflict", { details: error });
    }
    if (code === "42501") {
      throw new AppMutationError(error.message, "authorization", { details: error });
    }
    throw new AppMutationError(error.message, "backend", { details: error });
  }

  if (!data?.ok) {
    throw new AppMutationError("تعذر إلغاء قاعدة التفويض", "backend");
  }
}

// ============================================================================
// Overtime Records Persistence
// ============================================================================

export async function fetchOvertimeRecordsServer(employees: Employee[]): Promise<OvertimeRecord[]> {
  const { data, error } = await enterpriseSupabase
    .from("overtime_records")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  const employeeMap = new Map(employees.map((e) => [e.id, e]));
  return (data ?? []).map((row) => mapOvertimeRecord(row, employeeMap));
}

export async function createOvertimeRecord(
  record: Omit<OvertimeRecord, "id" | "status" | "createdAt">,
): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  const { data, error } = await enterpriseSupabase
    .from("overtime_records")
    .insert({
      employee_id: record.employeeId,
      work_date: record.workDate,
      start_time: record.startTime || "17:00:00",
      end_time: record.endTime || "20:00:00",
      hours: record.hours,
      rate_multiplier: record.rateMultiplier || 1.5,
      rate_type: record.rateType || "regular_150",
      reason: record.reason || "",
      hourly_rate: record.hourlyRate || 0,
      total_amount:
        record.totalAmount ||
        record.hours * (record.hourlyRate || 0) * (record.rateMultiplier || 1.5),
      status: "pending",
      created_by: userData.user?.id ?? null,
    })
    .select("id")
    .single();

  if (error) throw new AppMutationError(error.message, "backend", { details: error });
  if (!data?.id) throw new AppMutationError("تعذر تسجيل طلب العمل الإضافي", "backend");
  return data.id;
}

export async function approveOvertimeRecord(id: string): Promise<void> {
  const { data: raw, error } = await supabase.rpc("approve_overtime_request", {
    p_overtime_id: id,
  });
  const data = raw as RpcDecisionResult;

  if (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "23505" || code === "P0002") {
      throw new AppMutationError(error.message, "conflict", { details: error });
    }
    if (code === "42501") {
      throw new AppMutationError(error.message, "authorization", { details: error });
    }
    throw new AppMutationError(error.message, "backend", { details: error });
  }

  if (!data?.ok) {
    throw new AppMutationError("تعذر اعتماد العمل الإضافي", "backend");
  }
}

export async function rejectOvertimeRecord(id: string): Promise<void> {
  const { data: raw, error } = await supabase.rpc("reject_overtime_request", {
    p_overtime_id: id,
  });
  const data = raw as RpcDecisionResult;

  if (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "23505" || code === "P0002") {
      throw new AppMutationError(error.message, "conflict", { details: error });
    }
    if (code === "42501") {
      throw new AppMutationError(error.message, "authorization", { details: error });
    }
    throw new AppMutationError(error.message, "backend", { details: error });
  }

  if (!data?.ok) {
    throw new AppMutationError("تعذر رفض العمل الإضافي", "backend");
  }
}

// ============================================================================
// Attendance Correction Decisions Persistence
// ============================================================================

export async function fetchAttendanceCorrectionsServer(
  employees: Employee[],
): Promise<AttendanceCorrectionRequest[]> {
  const { data, error } = await enterpriseSupabase
    .from("requests")
    .select("*")
    .eq("type", "attendance_fix")
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  const employeeMap = new Map(employees.map((e) => [e.id, e]));
  return (data ?? []).map((row) => mapAttendanceCorrection(row, employeeMap));
}

export async function approveAttendanceCorrectionRecord(id: string): Promise<void> {
  const { data: raw, error } = await supabase.rpc("approve_attendance_correction", {
    p_request_id: id,
  });
  const data = raw as RpcDecisionResult;

  if (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "23505" || code === "P0002") {
      throw new AppMutationError(error.message, "conflict", { details: error });
    }
    if (code === "42501") {
      throw new AppMutationError(error.message, "authorization", { details: error });
    }
    if (code === "22023") {
      throw new AppMutationError(error.message, "validation", { details: error });
    }
    throw new AppMutationError(error.message, "backend", { details: error });
  }

  if (!data?.ok) {
    throw new AppMutationError("تعذر اعتماد تصحيح البصمة", "backend");
  }
}

export async function rejectAttendanceCorrectionRecord(id: string): Promise<void> {
  const { data: raw, error } = await supabase.rpc("reject_attendance_correction", {
    p_request_id: id,
  });
  const data = raw as RpcDecisionResult;

  if (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "23505" || code === "P0002") {
      throw new AppMutationError(error.message, "conflict", { details: error });
    }
    if (code === "42501") {
      throw new AppMutationError(error.message, "authorization", { details: error });
    }
    throw new AppMutationError(error.message, "backend", { details: error });
  }

  if (!data?.ok) {
    throw new AppMutationError("تعذر رفض تصحيح البصمة", "backend");
  }
}
