// ============================================================================
// EXTENDED EMPLOYEE METADATA, LIVE TABLE FALLBACK & DEMO PERSISTENCE STORE
// Preserves all 5-Step Wizard fields & supports both Live Supabase Table
// fallback (when custom RPCs are not in PostgREST schema cache) and Demo Mode.
// ============================================================================

import type {
  Employee,
  EmployeeDirectoryFilters,
  EmployeeDirectoryItem,
  EmployeeDirectoryKpis,
  EmployeeDirectoryResponse,
  EmployeeStatus,
  ContractType,
  Gender,
} from "../../../types";
import { supabase } from "../../../integrations/supabase/client";

const EXTENDED_STORAGE_KEY = "madarx_employee_extended_fields_v1";
const DEMO_EMPLOYEES_KEY = "madarx_demo_employees_v1";

const memoryExtendedStore = new Map<string, Partial<Employee>>();
const memoryDemoEmployees = new Map<string, Employee>();

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toValidUuidOrNull(val: string | null | undefined): string | null {
  if (!val || typeof val !== "string") return null;
  const trimmed = val.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : null;
}

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function loadExtendedMap(): Record<string, Partial<Employee>> {
  if (!canUseStorage()) return {};
  try {
    const raw = window.localStorage.getItem(EXTENDED_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, Partial<Employee>>) : {};
  } catch {
    return {};
  }
}

function saveExtendedMap(map: Record<string, Partial<Employee>>): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(EXTENDED_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function saveEmployeeExtendedFields(employeeId: string, fields: Partial<Employee>): void {
  if (!employeeId) return;
  const existing = getEmployeeExtendedFields(employeeId);
  const merged = { ...existing, ...fields };
  memoryExtendedStore.set(employeeId, merged);

  const map = loadExtendedMap();
  map[employeeId] = merged;
  saveExtendedMap(map);
}

export function getEmployeeExtendedFields(employeeId: string): Partial<Employee> {
  if (!employeeId) return {};
  const mem = memoryExtendedStore.get(employeeId);
  if (mem) return mem;

  const map = loadExtendedMap();
  return map[employeeId] || {};
}

export function getExtendedEmployee(employeeId: string): Partial<Employee> {
  return getEmployeeExtendedFields(employeeId);
}

export function getAllExtendedEmployees(): Record<string, Partial<Employee>> {
  const map = loadExtendedMap();
  for (const [k, v] of memoryExtendedStore.entries()) {
    map[k] = { ...(map[k] || {}), ...v };
  }
  return map;
}

export function mergeEmployeeWithExtendedFields(employee: Employee): Employee {
  const extById = getEmployeeExtendedFields(employee.id);
  const extByEmail = employee.email ? getEmployeeExtendedFields(employee.email) : {};
  const meta = (employee.customFields && typeof employee.customFields === "object"
    ? employee.customFields
    : {}) as Partial<Employee>;
  return {
    ...meta,
    ...extByEmail,
    ...extById,
    ...employee,
    housingAllowance:
      employee.housingAllowance || extById.housingAllowance || extByEmail.housingAllowance || Number(meta.housingAllowance || 0),
    transportAllowance:
      employee.transportAllowance || extById.transportAllowance || extByEmail.transportAllowance || Number(meta.transportAllowance || 0),
    otherAllowances:
      employee.otherAllowances || extById.otherAllowances || extByEmail.otherAllowances || Number(meta.otherAllowances || 0),
    workType: employee.workType ?? extById.workType ?? extByEmail.workType ?? meta.workType ?? null,
    jobGrade: employee.jobGrade || extById.jobGrade || extByEmail.jobGrade || meta.jobGrade,
    gosiNumber: employee.gosiNumber || extById.gosiNumber || extByEmail.gosiNumber || meta.gosiNumber,
    qiwaContractNo: employee.qiwaContractNo || extById.qiwaContractNo || extByEmail.qiwaContractNo || meta.qiwaContractNo,
    contractStartDate:
      employee.contractStartDate ?? extById.contractStartDate ?? extByEmail.contractStartDate ?? meta.contractStartDate,
    contractEndDate:
      employee.contractEndDate || extById.contractEndDate || extByEmail.contractEndDate || meta.contractEndDate,
    nationalIdExpiry:
      employee.nationalIdExpiry || extById.nationalIdExpiry || extByEmail.nationalIdExpiry || meta.nationalIdExpiry,
    passportNo: employee.passportNo || extById.passportNo || extByEmail.passportNo || meta.passportNo,
    passportExpiry:
      employee.passportExpiry || extById.passportExpiry || extByEmail.passportExpiry || meta.passportExpiry,
    bloodType: employee.bloodType || extById.bloodType || extByEmail.bloodType || meta.bloodType,
    dependentsCount:
      employee.dependentsCount || extById.dependentsCount || extByEmail.dependentsCount || Number(meta.dependentsCount || 0),
    identityType: extById.identityType ?? extByEmail.identityType ?? meta.identityType ?? employee.identityType,
    biometricId: extById.biometricId ?? extByEmail.biometricId ?? meta.biometricId ?? employee.biometricId,
    religion: extById.religion ?? extByEmail.religion ?? meta.religion ?? employee.religion,
    birthPlace: extById.birthPlace ?? extByEmail.birthPlace ?? meta.birthPlace ?? employee.birthPlace,
    secondaryPhone: extById.secondaryPhone ?? extByEmail.secondaryPhone ?? meta.secondaryPhone ?? employee.secondaryPhone,
    workPhone: extById.workPhone ?? extByEmail.workPhone ?? meta.workPhone ?? employee.workPhone,
    homeCountryAddress:
      extById.homeCountryAddress ?? extByEmail.homeCountryAddress ?? meta.homeCountryAddress ?? employee.homeCountryAddress,
    currentResidenceAddress:
      extById.currentResidenceAddress ??
      extByEmail.currentResidenceAddress ??
      meta.currentResidenceAddress ??
      employee.currentResidenceAddress,
    shortNationalAddress:
      extById.shortNationalAddress ??
      extByEmail.shortNationalAddress ??
      meta.shortNationalAddress ??
      employee.shortNationalAddress,
    nationalAddress:
      extById.nationalAddress ?? extByEmail.nationalAddress ?? meta.nationalAddress ?? employee.nationalAddress,
    emergencyContact:
      extById.emergencyContact ?? extByEmail.emergencyContact ?? meta.emergencyContact ?? employee.emergencyContact,
    region: extById.region ?? extByEmail.region ?? meta.region ?? employee.region,
    mainDepartment:
      extById.mainDepartment ?? extByEmail.mainDepartment ?? meta.mainDepartment ?? employee.mainDepartment,
    careerTrack: extById.careerTrack ?? extByEmail.careerTrack ?? meta.careerTrack ?? employee.careerTrack,
    sector: extById.sector ?? extByEmail.sector ?? meta.sector ?? employee.sector,
    currentRoleName:
      extById.currentRoleName ?? extByEmail.currentRoleName ?? meta.currentRoleName ?? employee.currentRoleName,
    specialization:
      extById.specialization ?? extByEmail.specialization ?? meta.specialization ?? employee.specialization,
    annualLeaveCalculation:
      extById.annualLeaveCalculation ??
      extByEmail.annualLeaveCalculation ??
      meta.annualLeaveCalculation ??
      employee.annualLeaveCalculation,
    experienceYears:
      extById.experienceYears ?? extByEmail.experienceYears ?? meta.experienceYears ?? employee.experienceYears,
    probationDays: extById.probationDays ?? extByEmail.probationDays ?? meta.probationDays ?? employee.probationDays,
    kingdomEntryDate:
      extById.kingdomEntryDate ?? extByEmail.kingdomEntryDate ?? meta.kingdomEntryDate ?? employee.kingdomEntryDate,
    highestQualification:
      extById.highestQualification ??
      extByEmail.highestQualification ??
      meta.highestQualification ??
      employee.highestQualification,
    jobCategory: extById.jobCategory ?? extByEmail.jobCategory ?? meta.jobCategory ?? employee.jobCategory,
    sponsorName: extById.sponsorName ?? extByEmail.sponsorName ?? meta.sponsorName ?? employee.sponsorName,
    paymentMethod: extById.paymentMethod ?? extByEmail.paymentMethod ?? meta.paymentMethod ?? employee.paymentMethod,
    bankCommissionStatus:
      extById.bankCommissionStatus ??
      extByEmail.bankCommissionStatus ??
      meta.bankCommissionStatus ??
      employee.bankCommissionStatus,
    bankAccountNumber:
      extById.bankAccountNumber ?? extByEmail.bankAccountNumber ?? meta.bankAccountNumber ?? employee.bankAccountNumber,
    lockBankData: extById.lockBankData ?? extByEmail.lockBankData ?? meta.lockBankData ?? employee.lockBankData,
    customAllowances:
      extById.customAllowances ?? extByEmail.customAllowances ?? meta.customAllowances ?? employee.customAllowances,
    customDeductions:
      extById.customDeductions ?? extByEmail.customDeductions ?? meta.customDeductions ?? employee.customDeductions,
    contractDurationType:
      extById.contractDurationType ??
      extByEmail.contractDurationType ??
      meta.contractDurationType ??
      employee.contractDurationType,
    contractAnnualLeaveDays:
      extById.contractAnnualLeaveDays ??
      extByEmail.contractAnnualLeaveDays ??
      meta.contractAnnualLeaveDays ??
      employee.contractAnnualLeaveDays,
    annualLeavePolicy:
      extById.annualLeavePolicy ?? extByEmail.annualLeavePolicy ?? meta.annualLeavePolicy ?? employee.annualLeavePolicy,
    contractWorkPattern:
      extById.contractWorkPattern ??
      extByEmail.contractWorkPattern ??
      meta.contractWorkPattern ??
      employee.contractWorkPattern,
    workJurisdiction:
      extById.workJurisdiction ?? extByEmail.workJurisdiction ?? meta.workJurisdiction ?? employee.workJurisdiction,
    weeklyWorkDays:
      extById.weeklyWorkDays ?? extByEmail.weeklyWorkDays ?? meta.weeklyWorkDays ?? employee.weeklyWorkDays,
    workHoursStandard:
      extById.workHoursStandard ?? extByEmail.workHoursStandard ?? meta.workHoursStandard ?? employee.workHoursStandard,
    standardWorkHoursCount:
      extById.standardWorkHoursCount ??
      extByEmail.standardWorkHoursCount ??
      meta.standardWorkHoursCount ??
      employee.standardWorkHoursCount,
    weeklyRestDays:
      extById.weeklyRestDays ?? extByEmail.weeklyRestDays ?? meta.weeklyRestDays ?? employee.weeklyRestDays,
    qiwaContractClauses:
      extById.qiwaContractClauses ??
      extByEmail.qiwaContractClauses ??
      meta.qiwaContractClauses ??
      employee.qiwaContractClauses,
    contractAttachmentName:
      extById.contractAttachmentName ??
      extByEmail.contractAttachmentName ??
      meta.contractAttachmentName ??
      employee.contractAttachmentName,
    contractAttachmentUrl:
      extById.contractAttachmentUrl ??
      extByEmail.contractAttachmentUrl ??
      meta.contractAttachmentUrl ??
      employee.contractAttachmentUrl,
    contractNotes: extById.contractNotes ?? extByEmail.contractNotes ?? meta.contractNotes ?? employee.contractNotes,
    contractAutoRenew:
      extById.contractAutoRenew ?? extByEmail.contractAutoRenew ?? meta.contractAutoRenew ?? employee.contractAutoRenew,
    avatarUrl: employee.avatarUrl || extById.avatarUrl || extByEmail.avatarUrl || meta.avatarUrl,
    payrollHold:
      employee.payrollHold ?? extById.payrollHold ?? extByEmail.payrollHold ?? meta.payrollHold,
    payrollHoldReason:
      employee.payrollHoldReason !== undefined
        ? employee.payrollHoldReason
        : (extById.payrollHoldReason ?? extByEmail.payrollHoldReason ?? meta.payrollHoldReason ?? null),
    isSettled:
      employee.isSettled ?? extById.isSettled ?? extByEmail.isSettled ?? meta.isSettled,
  };
}

export function saveDemoEmployee(employee: Employee): Employee {
  memoryDemoEmployees.set(employee.id, employee);
  if (canUseStorage()) {
    try {
      const list = getDemoEmployeesList();
      const idx = list.findIndex((e) => e.id === employee.id);
      if (idx >= 0) {
        list[idx] = employee;
      } else {
        list.unshift(employee);
      }
      window.localStorage.setItem(DEMO_EMPLOYEES_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
  }
  saveEmployeeExtendedFields(employee.id, employee);
  if (employee.email) {
    saveEmployeeExtendedFields(employee.email, employee);
  }
  return employee;
}

export function getDemoEmployeesList(): Employee[] {
  if (!canUseStorage()) {
    return Array.from(memoryDemoEmployees.values());
  }
  try {
    const raw = window.localStorage.getItem(DEMO_EMPLOYEES_KEY);
    const parsed = raw ? (JSON.parse(raw) as Employee[]) : [];
    return parsed.map((e) => mergeEmployeeWithExtendedFields(e));
  } catch {
    return Array.from(memoryDemoEmployees.values());
  }
}

export function getDemoEmployeeById(id: string): Employee | null {
  const fromMem = memoryDemoEmployees.get(id);
  if (fromMem) return mergeEmployeeWithExtendedFields(fromMem);
  const list = getDemoEmployeesList();
  const found = list.find((e) => e.id === id);
  return found ? mergeEmployeeWithExtendedFields(found) : null;
}

export function isOfflineBrowserFetchError(
  error: { message?: string; code?: string } | null | undefined
): boolean {
  if (!error || typeof window === "undefined") return false;
  // Never intercept in automated unit tests
  if ((import.meta as any).env?.VITEST || (globalThis as any).__vitest_worker__) {
    return false;
  }
  const msg = (error.message || "").toLowerCase();
  const code = (error.code || "").toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("fetch failed") ||
    msg.includes("networkerror") ||
    msg.includes("load failed") ||
    msg.includes("schema cache") ||
    msg.includes("could not find the function") ||
    code === "pgrst202" ||
    code === "42883" ||
    Boolean((import.meta as any).env?.VITE_ENABLE_DEMO_MODE === "true")
  );
}

/**
 * Inserts a newly onboarded employee directly into `public.employees` when the
 * `public.create_employee` RPC is not present in the PostgREST schema cache,
 * requiring a confirmed database insert in the selected company.
 */
export async function persistEmployeeWhenRpcUnavailable(
  employee: Employee,
  completionScore: number
): Promise<Employee> {
  const firstName = employee.firstNameAr?.trim() || "";
  const lastName = employee.lastNameAr?.trim() || "";
  const fullName = `${firstName} ${lastName}`.trim();
  const generatedNo =
    employee.employeeNo?.trim() || `MX-${Math.floor(100000 + Math.random() * 900000)}`;

  const basicSalary = Number(employee.basicSalary || 0);
  const housingAllowance = Number(employee.housingAllowance || 0);
  const transportAllowance = Number(employee.transportAllowance || 0);
  const otherAllowances = Number(employee.otherAllowances || 0);
  const totalSalary =
    Number(employee.totalSalary) ||
    basicSalary + housingAllowance + transportAllowance + otherAllowances;

  const validDbStatuses = new Set(["active", "on_leave", "suspended", "terminated", "draft"]);
  const dbStatus = validDbStatuses.has(employee.status) ? employee.status : "active";

  const metadataPayload: Record<string, unknown> = {
    ...(employee.customFields || {}),
    housingAllowance,
    transportAllowance,
    otherAllowances,
    jobTitleEn: employee.jobTitleEn || null,
    jobPositionId: employee.jobPositionId || null,
    costCenterId: employee.costCenterId || null,
    workType: employee.workType || null,
    jobGrade: employee.jobGrade || null,
    gosiNumber: employee.gosiNumber || null,
    qiwaContractNo: employee.qiwaContractNo || null,
    contractStartDate: employee.contractStartDate || null,
    contractEndDate: employee.contractEndDate || null,
    nationalIdExpiry: employee.nationalIdExpiry || null,
    passportNo: employee.passportNo || null,
    passportExpiry: employee.passportExpiry || null,
    bloodType: employee.bloodType || null,
    dependentsCount: employee.dependentsCount ?? 0,
    identityType: employee.identityType || null,
    biometricId: employee.biometricId || null,
    religion: employee.religion || null,
    birthPlace: employee.birthPlace || null,
    secondaryPhone: employee.secondaryPhone || null,
    workPhone: employee.workPhone || null,
    homeCountryAddress: employee.homeCountryAddress || null,
    currentResidenceAddress: employee.currentResidenceAddress || null,
    shortNationalAddress: employee.shortNationalAddress || null,
    nationalAddress: employee.nationalAddress || null,
    emergencyContact: employee.emergencyContact || null,
    region: employee.region || null,
    mainDepartment: employee.mainDepartment || null,
    careerTrack: employee.careerTrack || null,
    sector: employee.sector || null,
    currentRoleName: employee.currentRoleName || null,
    specialization: employee.specialization || null,
    annualLeaveCalculation: employee.annualLeaveCalculation || null,
    experienceYears: employee.experienceYears ?? null,
    probationDays: employee.probationDays ?? null,
    kingdomEntryDate: employee.kingdomEntryDate || null,
    highestQualification: employee.highestQualification || null,
    jobCategory: employee.jobCategory || null,
    sponsorName: employee.sponsorName || null,
    paymentMethod: employee.paymentMethod || null,
    bankCommissionStatus: employee.bankCommissionStatus || null,
    bankAccountNumber: employee.bankAccountNumber || null,
    lockBankData: employee.lockBankData ?? false,
    customAllowances: employee.customAllowances || [],
    customDeductions: employee.customDeductions || [],
    contractDurationType: employee.contractDurationType || null,
    contractAnnualLeaveDays: employee.contractAnnualLeaveDays ?? null,
    annualLeavePolicy: employee.annualLeavePolicy || null,
    contractWorkPattern: employee.contractWorkPattern || null,
    workJurisdiction: employee.workJurisdiction || null,
    weeklyWorkDays: employee.weeklyWorkDays ?? 5,
    workHoursStandard: employee.workHoursStandard || "daily",
    standardWorkHoursCount: employee.standardWorkHoursCount ?? 8,
    weeklyRestDays: employee.weeklyRestDays ?? 2,
    qiwaContractClauses: employee.qiwaContractClauses || null,
    contractAttachmentName: employee.contractAttachmentName || null,
    contractAttachmentUrl: employee.contractAttachmentUrl || null,
    contractNotes: employee.contractNotes || null,
    contractAutoRenew: employee.contractAutoRenew ?? true,
    avatarUrl: employee.avatarUrl || null,
    lifecycleStatus: employee.status || "active",
    departmentName: employee.departmentName || null,
    subsidiaryName: employee.subsidiaryName || null,
    workLocationName: employee.workLocationName || null,
    managerName: employee.managerName || null,
  };

  const resolvedCompanyId = toValidUuidOrNull(employee.companyId);
  if (!resolvedCompanyId) throw new Error("تعذر تحديد المنشأة الحالية. أعد تحميل الدليل قبل الحفظ.");
  const scope = await supabase.rpc("can_access_core_company" as any, { p_company_id: resolvedCompanyId });
  if (scope.error || scope.data !== true) throw new Error("تعذر التحقق من صلاحية المنشأة الحالية");

  const buildRowInsert = (empNo: string) => ({
    employee_no: empNo,
    full_name: fullName,
    first_name_ar: firstName || null,
    last_name_ar: lastName || null,
    first_name_en: employee.firstNameEn || null,
    last_name_en: employee.lastNameEn || null,
    email: employee.email || null,
    personal_email: employee.personalEmail || null,
    work_email: employee.email || null,
    phone: employee.phone || null,
    national_id_or_iqama: employee.nationalIdOrIqama || null,
    nationality: employee.nationality || null,
    gender: employee.gender || null,
    birth_date: employee.birthDate || null,
    marital_status: employee.maritalStatus || null,
    hire_date: employee.hireDate || new Date().toISOString().slice(0, 10),
    probation_end_date: employee.probationEndDate || null,
    contract_type: employee.contractType || "full_time",
    job_title: employee.jobTitleAr || employee.jobTitleEn || "موظف",
    position_title: employee.currentRoleName || employee.jobTitleEn || null,
    department_id: toValidUuidOrNull(employee.departmentId),
    subsidiary_id: toValidUuidOrNull(employee.subsidiaryId),
    work_location_id: toValidUuidOrNull(employee.workLocationId),
    location_id: toValidUuidOrNull(employee.workLocationId),
    manager_id: toValidUuidOrNull(employee.managerId),
    company_id: resolvedCompanyId,
    basic_salary: basicSalary,
    total_salary: totalSalary,
    bank_name: employee.bankName || null,
    iban: employee.iban || null,
    status: dbStatus as any,
    completion_score: completionScore,
    metadata: metadataPayload as any,
  });

  try {
    let { data: inserted, error: insertErr } = await supabase
      .from("employees")
      .insert(buildRowInsert(generatedNo) as any)
      .select("*")
      .single();

    // If duplicate employee_no, retry once with a fresh number
    if (insertErr && insertErr.code === "23505") {
      const retryNo = `MX-${Date.now().toString().slice(-6)}`;
      const retryRes = await supabase
        .from("employees")
        .insert(buildRowInsert(retryNo) as any)
        .select("*")
        .single();
      inserted = retryRes.data;
      insertErr = retryRes.error;
    }

    if (!insertErr && inserted && inserted.id) {
      const finalCreated: Employee = {
        ...employee,
        id: String(inserted.id),
        employeeNo: String(inserted.employee_no || generatedNo),
        companyId: inserted.company_id ? String(inserted.company_id) : employee.companyId,
        status: employee.status || (inserted.status as EmployeeStatus) || "active",
        completionScore,
      };
      saveEmployeeExtendedFields(finalCreated.id, finalCreated);
      return finalCreated;
    }
    throw new Error(insertErr?.code === "23505" ? "السجل مكرر. راجع بيانات الموظف." : "لم يتأكد حفظ الموظف. راجع الدليل قبل إعادة المحاولة.");
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error("تعذر تأكيد الحفظ. راجع الدليل قبل إعادة المحاولة.");
  }
}

/**
 * Updates an employee row directly in `public.employees` when an update RPC
 * (`update_employee_*` or `change_employee_status`) is missing from the schema cache.
 */
export async function updateEmployeeWhenRpcUnavailable(
  employeeId: string,
  dbColumns: Record<string, unknown>,
  extendedUpdates?: Partial<Employee>
): Promise<{ id: string }> {
  if (toValidUuidOrNull(employeeId)) {
    const { error } = await supabase
      .from("employees")
      .update({
        ...dbColumns,
        updated_at: new Date().toISOString(),
      } as any)
      .eq("id", employeeId);

    if (error) {
      throw new Error(error.message);
    }
  }

  if (extendedUpdates) {
    saveEmployeeExtendedFields(employeeId, extendedUpdates);
    const existingDemo = getDemoEmployeeById(employeeId);
    if (existingDemo) {
      saveDemoEmployee({ ...existingDemo, ...extendedUpdates });
    }
  }

  return { id: employeeId };
}

export interface PayrollHoldEntry {
  hold: boolean;
  reason: string | null;
  updatedAt: string;
}

export type PayrollHoldMap = Record<string, PayrollHoldEntry>;

export const PAYROLL_HOLDS_SETTINGS_KEY = "employee_payroll_holds";

const STANDARD_DB_STATUSES = new Set([
  "draft",
  "preboarding",
  "probation",
  "active",
  "on_leave",
  "suspended",
  "terminated",
]);

function isSaudiNationality(nationality: string | null | undefined): boolean {
  const nat = String(nationality || "").trim().toLowerCase();
  return nat === "سعودي" || nat === "سعودية" || nat === "saudi" || nat === "sa" || nat === "saudi arabia";
}

function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || "").toUpperCase();
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "PGRST204" ||
    code === "42703" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache") ||
    msg.includes("could not find the")
  );
}

/**
 * Reads employee payroll hold overrides from `public.org_settings` (`key = 'employee_payroll_holds'`)
 * for pre-migration environments where `employees.payroll_hold` is not yet deployed.
 * Fails safely to `{}` if restricted by RLS or unavailable.
 */
export async function fetchPayrollHoldMapFallback(): Promise<PayrollHoldMap> {
  try {
    const { data, error } = await supabase
      .from("org_settings")
      .select("value")
      .eq("key", PAYROLL_HOLDS_SETTINGS_KEY)
      .maybeSingle();

    if (error || !data?.value || typeof data.value !== "object" || Array.isArray(data.value)) {
      return {};
    }

    const rawMap = data.value as Record<string, unknown>;
    const normalized: PayrollHoldMap = {};
    for (const [empId, val] of Object.entries(rawMap)) {
      if (val && typeof val === "object" && !Array.isArray(val)) {
        const rec = val as Record<string, unknown>;
        normalized[empId] = {
          hold: Boolean(rec.hold),
          reason: rec.reason ? String(rec.reason) : null,
          updatedAt: rec.updatedAt ? String(rec.updatedAt) : "",
        };
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

/**
 * Persists an employee payroll hold entry into `public.org_settings` (`key = 'employee_payroll_holds'`)
 * when neither `set_employee_payroll_hold` RPC nor `employees.payroll_hold` column exists yet.
 */
export async function savePayrollHoldFallback(
  employeeId: string,
  hold: boolean,
  reason: string | null = null,
): Promise<PayrollHoldEntry> {
  const existingRes = await supabase
    .from("org_settings")
    .select("id, value")
    .eq("key", PAYROLL_HOLDS_SETTINGS_KEY)
    .maybeSingle();

  if (existingRes.error) {
    throw new Error(existingRes.error.message);
  }

  const currentMap: PayrollHoldMap =
    existingRes.data?.value &&
    typeof existingRes.data.value === "object" &&
    !Array.isArray(existingRes.data.value)
      ? { ...(existingRes.data.value as unknown as PayrollHoldMap) }
      : {};

  const entry: PayrollHoldEntry = {
    hold,
    reason: hold ? (reason ?? null) : null,
    updatedAt: new Date().toISOString(),
  };

  currentMap[employeeId] = entry;

  const persistRes = existingRes.data?.id
    ? await supabase
        .from("org_settings")
        .update({ value: currentMap as any, updated_at: entry.updatedAt })
        .eq("id", existingRes.data.id)
    : await supabase
        .from("org_settings")
        .insert({ key: PAYROLL_HOLDS_SETTINGS_KEY, value: currentMap as any, updated_at: entry.updatedAt });

  if (persistRes.error) {
    throw new Error(persistRes.error.message);
  }

  saveEmployeeExtendedFields(employeeId, {
    payrollHold: entry.hold,
    payrollHoldReason: entry.reason,
  });

  return entry;
}

/**
 * Queries `public.settlements` (respecting RLS) and returns employee IDs that have a
 * non-cancelled and non-rejected settlement record. Fails safely to an empty Set.
 */
export async function fetchSettledEmployeeIdsFallback(): Promise<Set<string>> {
  try {
    const { data, error } = await supabase
      .from("settlements")
      .select("employee_id, status")
      .limit(10000);

    if (error || !data) {
      return new Set<string>();
    }

    const ids = new Set<string>();
    for (const row of data as Array<{ employee_id?: string | null; status?: string | null }>) {
      if (!row.employee_id) continue;
      const st = String(row.status || "").trim().toLowerCase();
      if (st !== "cancelled" && st !== "canceled" && st !== "rejected") {
        ids.add(String(row.employee_id));
      }
    }
    return ids;
  } catch {
    return new Set<string>();
  }
}

/**
 * Lightweight RLS-respecting fallback counts for extended directory KPIs
 * (`suspendedCount`, `payrollHoldCount`, `settledCount`, `terminatedCount`)
 * when `get_employee_directory_kpis` has not been upgraded to migration 0017 yet.
 */
export async function fetchExtendedStatusKpisFallback(): Promise<{
  suspendedCount: number;
  payrollHoldCount: number;
  settledCount: number;
  terminatedCount: number;
}> {
  try {
    const [employeesRes, settledIds, payrollHoldMap] = await Promise.all([
      (async () => {
        const primary = await supabase
          .from("employees")
          .select("id, status, payroll_hold")
          .limit(10000);
        if (!primary.error) return primary;
        if (isMissingColumnError(primary.error)) {
          return await supabase
            .from("employees")
            .select("id, status")
            .limit(10000);
        }
        return primary;
      })(),
      fetchSettledEmployeeIdsFallback(),
      fetchPayrollHoldMapFallback(),
    ]);

    if (employeesRes.error || !employeesRes.data) {
      return {
        suspendedCount: 0,
        payrollHoldCount: 0,
        settledCount: 0,
        terminatedCount: 0,
      };
    }

    let suspendedCount = 0;
    let payrollHoldCount = 0;
    let settledCount = 0;
    let terminatedCount = 0;

    for (const row of employeesRes.data as Array<{
      id: string;
      status?: string | null;
      payroll_hold?: boolean | null;
    }>) {
      const empId = String(row.id);
      const st = String(row.status || "");
      if (st === "suspended") suspendedCount += 1;
      if (st === "terminated") terminatedCount += 1;
      if (st === "terminated" || settledIds.has(empId)) settledCount += 1;
      if (row.payroll_hold === true || Boolean(payrollHoldMap[empId]?.hold)) {
        payrollHoldCount += 1;
      }
    }

    return {
      suspendedCount,
      payrollHoldCount,
      settledCount,
      terminatedCount,
    };
  } catch {
    return {
      suspendedCount: 0,
      payrollHoldCount: 0,
      settledCount: 0,
      terminatedCount: 0,
    };
  }
}

/**
 * Queries `public.employees` directly when `get_employee_directory` RPC is missing from schema cache
 * or does not yet support extended status filters (`payroll_hold`, `settled`).
 */
export async function fetchDirectoryWhenRpcUnavailable(
  filters: EmployeeDirectoryFilters = {}
): Promise<EmployeeDirectoryResponse> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.max(1, filters.pageSize ?? 25);

  const isPayrollHoldFilter =
    filters.status === "payroll_hold" || filters.quickPreset === "payroll_hold";
  const isSettledFilter =
    filters.status === "settled" || filters.quickPreset === "settled";
  const isSaudiPreset = filters.quickPreset === "saudi";
  const isNonSaudiPreset = filters.quickPreset === "non_saudi";
  const hasSalaryRangeFilter =
    filters.minSalary !== undefined || filters.maxSalary !== undefined;

  const effectiveStandardStatus =
    filters.status && STANDARD_DB_STATUSES.has(filters.status)
      ? filters.status
      : !filters.status && filters.quickPreset && STANDARD_DB_STATUSES.has(filters.quickPreset)
        ? filters.quickPreset
        : undefined;

  const normalizeFilterVal = (val?: string): string | null => {
    const trimmed = val?.trim();
    if (!trimmed || trimmed.toLowerCase() === "all") return null;
    return trimmed.toLowerCase();
  };

  const jobCategoryFilter = normalizeFilterVal(filters.jobCategory);
  const jobGradeFilter = normalizeFilterVal(filters.jobGrade);
  const specializationFilter = normalizeFilterVal(filters.specialization);
  const mainDepartmentFilter = normalizeFilterVal(filters.mainDepartment);
  const workTypeFilter = normalizeFilterVal(filters.workType);
  const sectorFilter = normalizeFilterVal(filters.sector);

  const hasExtendedAttributeFilter = Boolean(
    jobCategoryFilter ||
    jobGradeFilter ||
    specializationFilter ||
    mainDepartmentFilter ||
    workTypeFilter ||
    sectorFilter,
  );

  const requiresClientFiltering =
    isPayrollHoldFilter ||
    isSettledFilter ||
    isSaudiPreset ||
    isNonSaudiPreset ||
    hasSalaryRangeFilter ||
    hasExtendedAttributeFilter;

  const matchesItemFilters = (item: EmployeeDirectoryItem, basicSalaryVal?: number | null): boolean => {
    if (isPayrollHoldFilter && !item.payrollHold) return false;
    if (isSettledFilter && !item.isSettled) return false;
    if (effectiveStandardStatus && item.status !== effectiveStandardStatus) return false;
    if (isSaudiPreset && !isSaudiNationality(item.nationality)) return false;
    if (isNonSaudiPreset && (!item.nationality || isSaudiNationality(item.nationality))) return false;
    if (filters.minSalary !== undefined && Number(basicSalaryVal ?? item.basicSalary ?? 0) < Number(filters.minSalary)) {
      return false;
    }
    if (filters.maxSalary !== undefined && Number(basicSalaryVal ?? item.basicSalary ?? 0) > Number(filters.maxSalary)) {
      return false;
    }
    if (jobCategoryFilter) {
      const cat = String(item.jobCategory || "").trim().toLowerCase();
      const track = String(item.careerTrack || "").trim().toLowerCase();
      if (!cat.includes(jobCategoryFilter) && !track.includes(jobCategoryFilter)) return false;
    }
    if (jobGradeFilter) {
      const grade = String(item.jobGrade || "").trim().toLowerCase();
      if (!grade.includes(jobGradeFilter)) return false;
    }
    if (specializationFilter) {
      const spec = String(item.specialization || "").trim().toLowerCase();
      if (!spec.includes(specializationFilter)) return false;
    }
    if (mainDepartmentFilter) {
      const mainDept = String(item.mainDepartment || "").trim().toLowerCase();
      const deptName = String(item.departmentName || "").trim().toLowerCase();
      if (!mainDept.includes(mainDepartmentFilter) && !deptName.includes(mainDepartmentFilter)) return false;
    }
    if (workTypeFilter) {
      const wt = String(item.workType || "").trim().toLowerCase();
      if (wt !== workTypeFilter) return false;
    }
    if (sectorFilter) {
      const sec = String(item.sector || "").trim().toLowerCase();
      if (!sec.includes(sectorFilter)) return false;
    }
    return true;
  };

  try {
    const [payrollHoldMap, settledIds, deptsRes, subsRes, locsRes] = await Promise.all([
      fetchPayrollHoldMapFallback(),
      fetchSettledEmployeeIdsFallback(),
      supabase.from("departments").select("id, name").then((r) => r, () => ({ data: null, error: null })),
      supabase.from("subsidiaries").select("id, name_ar").then((r) => r, () => ({ data: null, error: null })),
      supabase.from("work_locations").select("id, name_ar").then((r) => r, () => ({ data: null, error: null })),
    ]);

    const deptMap = new Map<string, string>(
      ((deptsRes.data as Array<{ id: string; name?: string | null }> | null) ?? []).map((d) => [
        String(d.id),
        String(d.name || ""),
      ]),
    );
    const subMap = new Map<string, string>(
      ((subsRes.data as Array<{ id: string; name_ar?: string | null }> | null) ?? []).map((s) => [
        String(s.id),
        String(s.name_ar || ""),
      ]),
    );
    const locMap = new Map<string, string>(
      ((locsRes.data as Array<{ id: string; name_ar?: string | null }> | null) ?? []).map((l) => [
        String(l.id),
        String(l.name_ar || ""),
      ]),
    );

    let query = supabase.from("employees").select("*", { count: "exact" });

    if (effectiveStandardStatus) {
      query = query.eq("status", effectiveStandardStatus as any);
    }
    if (filters.departmentId && toValidUuidOrNull(filters.departmentId)) {
      query = query.eq("department_id", filters.departmentId);
    }
    if (filters.subsidiaryId && toValidUuidOrNull(filters.subsidiaryId)) {
      query = query.eq("subsidiary_id", filters.subsidiaryId);
    }
    if (filters.locationId && toValidUuidOrNull(filters.locationId)) {
      query = query.eq("work_location_id", filters.locationId);
    }
    if (filters.gender) {
      query = query.eq("gender", filters.gender);
    }
    if (filters.nationality) {
      query = query.eq("nationality", filters.nationality);
    }
    if (filters.contractType) {
      query = query.eq("contract_type", filters.contractType);
    }
    if (filters.search?.trim()) {
      const s = filters.search.trim();
      query = query.or(
        `full_name.ilike.%${s}%,employee_no.ilike.%${s}%,job_title.ilike.%${s}%,email.ilike.%${s}%,national_id_or_iqama.ilike.%${s}%`
      );
    }

    if (filters.sort === "hire_date_desc") {
      query = query.order("hire_date", { ascending: false });
    } else if (filters.sort === "hire_date_asc") {
      query = query.order("hire_date", { ascending: true });
    } else if (filters.sort === "employee_no_desc") {
      query = query.order("employee_no", { ascending: false });
    } else if (filters.sort === "employee_no_asc") {
      query = query.order("employee_no", { ascending: true });
    } else if (filters.sort === "name_asc") {
      query = query.order("full_name", { ascending: true });
    } else if (filters.sort === "name_desc") {
      query = query.order("full_name", { ascending: false });
    } else {
      query = query.order("created_at", { ascending: false });
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, count, error } = requiresClientFiltering
      ? await query.limit(5000)
      : await query.range(from, to);

    if (!error && data) {
      const mappedRows: Array<{ item: EmployeeDirectoryItem; basicSalaryVal: number | null }> = data.map((row: any) => {
        const empId = String(row.id);
        const meta = (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<
          string,
          unknown
        >;
        const ext = getEmployeeExtendedFields(empId);
        const fullName = String(row.full_name || `${row.first_name_ar || ""} ${row.last_name_ar || ""}`).trim();
        const parts = fullName.split(/\s+/);
        const holdOverride = payrollHoldMap[empId];
        const payrollHold = row.payroll_hold === true || Boolean(holdOverride?.hold);
        const payrollHoldReason =
          row.payroll_hold === true
            ? (row.payroll_hold_reason ? String(row.payroll_hold_reason) : (holdOverride?.reason ?? null))
            : holdOverride?.hold
              ? (holdOverride.reason ?? null)
              : null;
        const resolvedStatus = ((ext.status || meta.lifecycleStatus || row.status) as EmployeeStatus) || "active";
        const isSettled = row.status === "terminated" || resolvedStatus === "terminated" || settledIds.has(empId);

        const departmentId = row.department_id ? String(row.department_id) : null;
        const subsidiaryId = row.subsidiary_id ? String(row.subsidiary_id) : null;
        const workLocationId = row.work_location_id ? String(row.work_location_id) : null;

        const item: EmployeeDirectoryItem = {
          id: empId,
          employeeNo: String(row.employee_no || ""),
          firstNameAr: String(row.first_name_ar || parts[0] || ""),
          lastNameAr: String(row.last_name_ar || parts.slice(1).join(" ") || ""),
          firstNameEn: row.first_name_en ? String(row.first_name_en) : null,
          lastNameEn: row.last_name_en ? String(row.last_name_en) : null,
          fullName,
          email: row.email ? String(row.email) : null,
          phone: row.phone ? String(row.phone) : null,
          jobTitle: String(row.job_title || ""),
          status: resolvedStatus,
          hireDate: String(row.hire_date || ""),
          contractType: (row.contract_type as ContractType | null) ?? null,
          workType: (ext.workType || meta.workType || row.work_type ? String(ext.workType || meta.workType || row.work_type) : null),
          departmentId,
          departmentName:
            (departmentId && deptMap.get(departmentId)) ||
            (ext.departmentName || meta.departmentName ? String(ext.departmentName || meta.departmentName) : null),
          subsidiaryId,
          subsidiaryName:
            (subsidiaryId && subMap.get(subsidiaryId)) ||
            (ext.subsidiaryName || meta.subsidiaryName ? String(ext.subsidiaryName || meta.subsidiaryName) : null),
          workLocationId,
          workLocationName:
            (workLocationId && locMap.get(workLocationId)) ||
            (ext.workLocationName || meta.workLocationName ? String(ext.workLocationName || meta.workLocationName) : null),
          avatarUrl: (ext.avatarUrl || meta.avatarUrl ? String(ext.avatarUrl || meta.avatarUrl) : null),
          avatarStoragePath: row.avatar_storage_path ? String(row.avatar_storage_path) : null,
          completionScore: Number(row.completion_score ?? 85),
          nationality: row.nationality ? String(row.nationality) : null,
          qiwaContractNo: (ext.qiwaContractNo || meta.qiwaContractNo ? String(ext.qiwaContractNo || meta.qiwaContractNo) : null),
          gender: (row.gender as Gender | null) ?? null,
          jobGrade: (ext.jobGrade || meta.jobGrade || row.job_grade ? String(ext.jobGrade || meta.jobGrade || row.job_grade) : null),
          jobCategory: (ext.jobCategory || meta.jobCategory || row.job_category ? String(ext.jobCategory || meta.jobCategory || row.job_category) : null),
          careerTrack: (ext.careerTrack || meta.careerTrack || row.career_track ? String(ext.careerTrack || meta.careerTrack || row.career_track) : null),
          specialization: (ext.specialization || meta.specialization || row.specialization ? String(ext.specialization || meta.specialization || row.specialization) : null),
          mainDepartment: (ext.mainDepartment || meta.mainDepartment || row.main_department ? String(ext.mainDepartment || meta.mainDepartment || row.main_department) : null),
          sector: (ext.sector || meta.sector || row.sector ? String(ext.sector || meta.sector || row.sector) : null),
          payrollHold,
          payrollHoldReason,
          isSettled,
        };

        return {
          item,
          basicSalaryVal: row.basic_salary !== undefined && row.basic_salary !== null ? Number(row.basic_salary) : null,
        };
      });

      const dbItems = requiresClientFiltering
        ? mappedRows.filter(({ item, basicSalaryVal }) => matchesItemFilters(item, basicSalaryVal)).map((r) => r.item)
        : mappedRows.map((r) => r.item);

      const dbIds = new Set(dbItems.map((item) => item.id));
      const localDemoExtras: EmployeeDirectoryItem[] = getDemoEmployeesList()
        .filter((e) => !dbIds.has(e.id))
        .map((e) => {
          const holdOverride = payrollHoldMap[e.id];
          const payrollHold = Boolean(e.payrollHold) || Boolean(holdOverride?.hold);
          const payrollHoldReason = e.payrollHold
            ? (e.payrollHoldReason ?? holdOverride?.reason ?? null)
            : holdOverride?.hold
              ? (holdOverride.reason ?? null)
              : null;
          const isSettled = Boolean(e.isSettled) || e.status === "terminated" || settledIds.has(e.id);
          return {
            id: e.id,
            employeeNo: e.employeeNo,
            firstNameAr: e.firstNameAr,
            lastNameAr: e.lastNameAr,
            firstNameEn: e.firstNameEn || null,
            lastNameEn: e.lastNameEn || null,
            fullName: `${e.firstNameAr} ${e.lastNameAr}`.trim(),
            email: e.email || null,
            phone: e.phone || null,
            jobTitle: e.jobTitleAr || "",
            status: e.status || "active",
            hireDate: e.hireDate || "",
            contractType: e.contractType ?? null,
            workType: e.workType ?? null,
            departmentId: e.departmentId || null,
            departmentName: e.departmentName || null,
            subsidiaryId: e.subsidiaryId || null,
            subsidiaryName: e.subsidiaryName || null,
            workLocationId: e.workLocationId || null,
            workLocationName: e.workLocationName || null,
            avatarUrl: e.avatarUrl || null,
            avatarStoragePath: e.avatarStoragePath ?? null,
            completionScore: e.completionScore ?? 85,
            nationality: e.nationality || null,
            qiwaContractNo: e.qiwaContractNo || null,
            gender: e.gender ?? null,
            jobGrade: e.jobGrade || null,
            jobCategory: e.jobCategory || null,
            careerTrack: e.careerTrack || null,
            specialization: e.specialization || null,
            mainDepartment: e.mainDepartment || null,
            sector: e.sector || null,
            payrollHold,
            payrollHoldReason,
            isSettled,
          };
        })
        .filter((item) => matchesItemFilters(item));

      if (requiresClientFiltering) {
        const allFiltered = [...localDemoExtras, ...dbItems];
        return {
          items: allFiltered.slice(from, from + pageSize),
          totalCount: allFiltered.length,
          page,
          pageSize,
        };
      }

      const pageDemoExtras = page === 1 ? localDemoExtras : [];
      const combinedItems = [...pageDemoExtras, ...dbItems];
      return {
        items: combinedItems,
        totalCount: (count ?? dbItems.length) + localDemoExtras.length,
        page,
        pageSize,
      };
    }
  } catch {
    // Fallback to demo list below
  }

  const demoList = getDemoEmployeesList();
  const demoItems: EmployeeDirectoryItem[] = demoList
    .map((e) => ({
      id: e.id,
      employeeNo: e.employeeNo,
      firstNameAr: e.firstNameAr,
      lastNameAr: e.lastNameAr,
      firstNameEn: e.firstNameEn || null,
      lastNameEn: e.lastNameEn || null,
      fullName: `${e.firstNameAr} ${e.lastNameAr}`.trim(),
      email: e.email || null,
      phone: e.phone || null,
      jobTitle: e.jobTitleAr || "",
      status: e.status || "active",
      hireDate: e.hireDate || "",
      contractType: e.contractType ?? null,
      workType: e.workType ?? null,
      departmentId: e.departmentId || null,
      departmentName: e.departmentName || null,
      subsidiaryId: e.subsidiaryId || null,
      subsidiaryName: e.subsidiaryName || null,
      workLocationId: e.workLocationId || null,
      workLocationName: e.workLocationName || null,
      avatarUrl: e.avatarUrl || null,
      avatarStoragePath: e.avatarStoragePath ?? null,
      completionScore: e.completionScore ?? 85,
      nationality: e.nationality || null,
      qiwaContractNo: e.qiwaContractNo || null,
      gender: e.gender ?? null,
      jobGrade: e.jobGrade || null,
      jobCategory: e.jobCategory || null,
      careerTrack: e.careerTrack || null,
      specialization: e.specialization || null,
      mainDepartment: e.mainDepartment || null,
      sector: e.sector || null,
      payrollHold: Boolean(e.payrollHold),
      payrollHoldReason: e.payrollHoldReason ?? null,
      isSettled: Boolean(e.isSettled) || e.status === "terminated",
    }))
    .filter((item) => matchesItemFilters(item));

  const from = (page - 1) * pageSize;
  return {
    items: demoItems.slice(from, from + pageSize),
    totalCount: demoItems.length,
    page,
    pageSize,
  };
}

/**
 * Computes Directory KPIs directly from `public.employees` when `get_employee_directory_kpis` RPC is missing.
 */
export async function fetchDirectoryKpisWhenRpcUnavailable(): Promise<EmployeeDirectoryKpis> {
  try {
    const [employeesRes, settledIds, payrollHoldMap] = await Promise.all([
      (async () => {
        const primary = await supabase
          .from("employees")
          .select("id, status, nationality, probation_end_date, payroll_hold")
          .limit(10000);
        if (!primary.error) return primary;
        if (isMissingColumnError(primary.error)) {
          return await supabase
            .from("employees")
            .select("id, status, nationality, probation_end_date")
            .limit(10000);
        }
        return primary;
      })(),
      fetchSettledEmployeeIdsFallback(),
      fetchPayrollHoldMapFallback(),
    ]);

    const { data, error } = employeesRes;

    if (!error && data && data.length > 0) {
      const rows = data as Array<any>;
      const employed = rows.filter((r) => r.status !== "terminated" && r.status !== "draft");
      const activeCount = rows.filter((r) => r.status === "active").length;
      const onLeaveCount = rows.filter((r) => r.status === "on_leave").length;
      const suspendedCount = rows.filter((r) => r.status === "suspended").length;
      const terminatedCount = rows.filter((r) => r.status === "terminated").length;
      const settledCount = rows.filter(
        (r) => r.status === "terminated" || settledIds.has(String(r.id)),
      ).length;
      const payrollHoldCount = rows.filter(
        (r) => r.payroll_hold === true || Boolean(payrollHoldMap[String(r.id)]?.hold),
      ).length;
      const probationCount = rows.filter(
        (r) =>
          r.status === "probation" ||
          (r.probation_end_date && new Date(r.probation_end_date) >= new Date())
      ).length;
      const saudiCount = employed.filter((r) => isSaudiNationality(r.nationality)).length;
      const nonSaudiCount = employed.filter((r) => {
        const nat = String(r.nationality || "").trim();
        return nat !== "" && !isSaudiNationality(nat);
      }).length;
      const knownTotal = saudiCount + nonSaudiCount;

      return {
        available: true,
        totalEmployees: rows.length,
        totalEmployed: employed.length,
        activeEmployees: activeCount,
        saudiEmployees: saudiCount,
        expatEmployees: nonSaudiCount,
        nonSaudiEmployees: nonSaudiCount,
        unknownNationalityCount: Math.max(0, employed.length - knownTotal),
        saudizationRate: knownTotal > 0 ? Math.round((saudiCount / knownTotal) * 100) : 0,
        probationCount,
        onLeaveCount,
        expiringDocsCount: 0,
        suspendedCount,
        payrollHoldCount,
        settledCount,
        terminatedCount,
        hrRestricted: false,
      };
    }
  } catch {
    // Fallback to demo list below
  }

  const demoList = getDemoEmployeesList();
  const saudiCount = demoList.filter((e) => e.nationality === "سعودي").length;
  return {
    available: true,
    totalEmployees: demoList.length,
    totalEmployed: demoList.length,
    activeEmployees: demoList.filter((e) => e.status === "active").length,
    saudiEmployees: saudiCount,
    expatEmployees: demoList.length - saudiCount,
    nonSaudiEmployees: demoList.length - saudiCount,
    unknownNationalityCount: 0,
    saudizationRate: demoList.length > 0 ? Math.round((saudiCount / demoList.length) * 100) : 0,
    probationCount: demoList.filter((e) => e.status === "probation").length,
    onLeaveCount: demoList.filter((e) => e.status === "on_leave").length,
    expiringDocsCount: 0,
    suspendedCount: demoList.filter((e) => e.status === "suspended").length,
    payrollHoldCount: demoList.filter((e) => Boolean(e.payrollHold)).length,
    settledCount: demoList.filter((e) => Boolean(e.isSettled) || e.status === "terminated").length,
    terminatedCount: demoList.filter((e) => e.status === "terminated").length,
    hrRestricted: false,
  };
}
