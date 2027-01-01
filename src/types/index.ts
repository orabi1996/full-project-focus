// ============================================================================
// HRMS Enterprise Solution - Domain Types Specification (M01 - M20)
// ============================================================================

// ----------------------------------------------------------------------------
// Common & Core Types
// ----------------------------------------------------------------------------
export type Language = "ar" | "en";
export type Direction = "rtl" | "ltr";

export type UserRole =
  | "super_admin" // مشرف عام للنظام
  | "hr_manager" // مدير الموارد البشرية
  | "payroll_officer" // مسؤول الرواتب
  | "attendance_officer" // مسؤول الحضور
  | "line_manager" // مدير مباشر
  | "recruiter" // مسؤول التوظيف
  | "finance_officer" // مسؤول المالية والمصروفات
  | "performance_lead" // مسؤول الأداء
  | "employee" // موظف
  | "auditor"; // مدقق / قراءة فقط

export type DataScope = "self" | "team" | "department" | "subsidiary" | "all";

export type RequestStatus =
  | "draft"
  | "submitted"
  | "pending_approval"
  | "pending"
  | "returned"
  | "approved"
  | "rejected"
  | "in_execution"
  | "completed"
  | "cancelled"
  | "withdrawn";

// ----------------------------------------------------------------------------
// M02: Organization & Work Structure
// ----------------------------------------------------------------------------
export interface CompanyProfile {
  id: string;
  legalNameAr: string;
  legalNameEn: string;
  code?: string;
  entityType?: "establishment" | "limited_liability" | "joint_stock" | "government" | "non_profit";
  unifiedNumber?: string;
  taxNumber: string;
  crNumber: string;
  gosiNumber?: string;
  laborOfficeNumber?: string;
  industry?: string;
  email?: string;
  phone?: string;
  website?: string;
  country: string;
  city?: string;
  postalCode?: string;
  currency: string;
  timezone: string;
  logoUrl?: string;
  headquartersAddress: string;
  fiscalYearStartMonth: number;
  setupStatus?: "incomplete" | "complete" | string;
  workweekConfig?: WorkweekConfig;
}

export interface Subsidiary {
  id: string;
  companyId: string;
  nameAr: string;
  nameEn: string;
  code: string;
  managerEmployeeId?: string;
  managerName?: string;
  status: "active" | "inactive";
  employeeCount: number;
  crNumber?: string;
  taxNumber?: string;
  unifiedNumber?: string;
  address?: string;
  city?: string;
  email?: string;
  phone?: string;
}

export interface OrgUnit {
  id: string;
  companyId: string;
  parentId?: string | null;
  subsidiaryId?: string | null;
  costCenterId?: string | null;
  nameAr: string;
  nameEn: string;
  descriptionAr?: string;
  descriptionEn?: string;
  code: string;
  type: "division" | "department" | "section" | "unit";
  managerEmployeeId?: string;
  managerName?: string;
  status: "active" | "inactive";
  employeeCount: number;
}

export interface WorkLocation {
  id: string;
  companyId: string;
  subsidiaryId?: string | null;
  nameAr: string;
  nameEn: string;
  code: string;
  address: string;
  city?: string;
  country?: string;
  locationType?: "headquarters" | "branch" | "office" | "warehouse" | "remote";
  timezone?: string;
  latitude?: number;
  longitude?: number;
  radiusMeters: number;
  status: "active" | "inactive";
  defaultShiftId?: string;
}

export interface CostCenter {
  id: string;
  companyId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  managerEmployeeId?: string | null;
  managerName?: string;
  annualBudget: number;
  employeeCount: number;
  status: "active" | "inactive";
}

export interface JobPosition {
  id: string;
  companyId: string;
  subsidiaryId?: string | null;
  orgUnitId: string;
  costCenterId?: string | null;
  reportsToPositionId?: string | null;
  code: string;
  titleAr: string;
  titleEn: string;
  grade?: string;
  employmentType: "full_time" | "part_time" | "contractor" | "seasonal" | "internship";
  plannedHeadcount: number;
  filledHeadcount: number;
  status: "active" | "inactive";
}

// ----------------------------------------------------------------------------
// M03: Employee Master & 360° Profile
// ----------------------------------------------------------------------------
export type EmployeeStatus =
  "draft" | "preboarding" | "probation" | "active" | "on_leave" | "suspended" | "terminated";

export type ContractType = "full_time" | "part_time" | "contractor" | "seasonal" | "internship";
export type Gender = "male" | "female";
export type MaritalStatus = "single" | "married" | "divorced" | "widowed";

export interface EmployeeDocument {
  id: string;
  employeeId: string;
  type:
    "national_id" | "iqama" | "passport" | "contract" | "degree" | "medical_insurance" | "other";
  titleAr: string;
  titleEn: string;
  documentNumber: string;
  issueDate?: string;
  expiryDate?: string;
  fileUrl: string;
  fileId?: string;
  fileSize?: string;
  status:
    | "valid"
    | "expiring_soon"
    | "expired"
    | "pending_verification"
    | "pending_review"
    | "rejected"
    | "archived";
  confidentiality?: "public" | "internal" | "confidential" | "strictly_confidential";
  visibility?: "employee_visible" | "hr_only" | "restricted";
  verifiedBy?: string;
  verifiedAt?: string;
  rejectionReason?: string;
  issuingAuthority?: string;
  notes?: string;
}

export interface SalaryProfile {
  id: string;
  employeeId: string;
  effectiveFrom: string;
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowances: { name: string; amount: number }[];
  gosiDeductionEmployee: number;
  gosiDeductionEmployer: number;
  bankName: string;
  iban: string;
  payrollGroupId: string;
}

export interface EmployeeContract {
  id: string;
  companyId: string;
  employeeId: string;
  contractNumber?: string;
  contractType: ContractType;
  contractStatus: "active" | "expired" | "terminated" | "draft" | "renewed";
  startDate: string;
  endDate?: string;
  probationEndDate?: string;
  documentId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Employee {
  missingLetterAmounts?: { basic: boolean; total: boolean };
  id: string;
  companyId?: string;
  employeeNo: string;
  fullName?: string;
  firstNameAr: string;
  lastNameAr: string;
  firstNameEn: string;
  lastNameEn: string;
  email: string;
  personalEmail?: string;
  phone: string;
  nationalIdOrIqama: string;
  nationality: string;
  gender?: Gender | null;
  birthDate: string;
  maritalStatus?: MaritalStatus | null;
  avatarUrl?: string;
  avatarStoragePath?: string | null;

  // Organization Placement
  subsidiaryId: string;
  subsidiaryName?: string;
  departmentId: string;
  departmentName?: string;
  jobTitleAr: string;
  jobTitleEn: string;
  jobPositionId?: string | null;
  managerId?: string | null;
  managerName?: string;
  workLocationId: string;
  workLocationName?: string;
  payrollGroupId?: string | null;
  payrollGroupName?: string;

  // Employment Details
  hireDate: string;
  contractType?: ContractType | null;
  probationEndDate?: string;
  status: EmployeeStatus;
  completionScore: number; // 0 to 100%

  // Termination & Rehire Details
  terminationDate?: string;
  lastWorkingDate?: string;
  terminationReason?: string;
  terminationType?: string;
  rehireDate?: string;
  payrollHold?: boolean;
  payrollHoldReason?: string | null;
  isSettled?: boolean;

  // Financial Summary
  basicSalary: number;
  totalSalary: number;
  housingAllowance?: number;
  transportAllowance?: number;
  otherAllowances?: number;
  bankName?: string;
  iban?: string;
  gosiNumber?: string;
  gosiRegistrationDate?: string;
  gosiCohortOverride?: "saudi_new_entrant" | "saudi_legacy" | "non_saudi";
  gosiEmployeeDeduction?: number;
  gosiEmployerContribution?: number;
  gosiDeductionPercentage?: number;
  isGosiEnrolled?: boolean;

  // Identity & Civil
  identityType?: "national_id" | "iqama" | "passport" | "border_number";
  biometricId?: string;
  religion?: string;
  birthPlace?: string;
  secondaryPhone?: string;
  workPhone?: string;
  homeCountryAddress?: {
    country?: string;
    city?: string;
    detailedAddress?: string;
    phone?: string;
  };
  currentResidenceAddress?: string;
  shortNationalAddress?: string;
  region?: string;
  mainDepartment?: string;
  careerTrack?: string;
  sector?: string;
  currentRoleName?: string;
  specialization?: string;
  annualLeaveCalculation?: string;
  experienceYears?: number;
  probationDays?: number;
  kingdomEntryDate?: string;
  highestQualification?: string;
  jobCategory?: string;
  sponsorName?: string;
  paymentMethod?: "cash" | "bank" | "exchange";
  bankCommissionStatus?: "deducted" | "not_deducted";
  bankAccountNumber?: string;
  lockBankData?: boolean;
  contractDurationType?: "fixed_term" | "indefinite" | "ajeer" | "part_time" | "seasonal";
  contractAnnualLeaveDays?: number;
  annualLeavePolicy?: string;
  annualLeavePolicyId?: string;
  annualLeavePolicyCode?: string;
  contractWorkPattern?: "full_time" | "part_time" | "remote" | "voluntary";
  workJurisdiction?: "inside_kingdom" | "outside_kingdom";
  weeklyWorkDays?: number;
  workHoursStandard?: "daily" | "weekly";
  standardWorkHoursCount?: number;
  weeklyRestDays?: number;
  qiwaContractClauses?: string;
  contractAttachmentName?: string;
  contractAttachmentUrl?: string;
  contractNotes?: string;
  contractAutoRenew?: boolean;
  customAllowances?: {
    id: string;
    name: string;
    amount: number;
    regulationId?: string;
    code?: string;
    calcType?: string;
    value?: number;
    isTaxableGosi?: boolean;
    includeInEosb?: boolean;
    includeInLeavePay?: boolean;
  }[];
  customDeductions?: {
    id: string;
    name: string;
    amount: number;
    regulationId?: string;
    code?: string;
    category?: string;
    calcType?: string;
    value?: number;
    subjectToArt93Cap?: boolean;
  }[];
  passportNo?: string;
  passportExpiry?: string;
  nationalIdExpiry?: string;
  bloodType?: string;
  dependentsCount?: number;

  // National Address & Emergency
  nationalAddress?: {
    buildingNo: string;
    street: string;
    district: string;
    city: string;
    postalCode: string;
    additionalNo: string;
  };
  emergencyContact?: {
    name: string;
    relation: string;
    phone: string;
  };

  // Job Structure & Career
  jobGrade?: string;
  costCenter?: string;
  costCenterId?: string | null;
  contractStartDate?: string;
  contractEndDate?: string;
  qiwaContractNo?: string;
  yearsOfService?: number;
  workType?: "on_site" | "hybrid" | "remote" | null;
  shiftId?: string;
  joiningDate?: string;

  // Education & Skills
  educationDegree?: string;
  university?: string;
  graduationYear?: number;
  certifications?: string[];
  languages?: string[];

  // Assigned Assets & Digital Documents
  assignedAssets?: {
    id?: string;
    name: string;
    type: string;
    serialNo: string;
    assignedDate: string;
    status?: "assigned" | "returned";
    returnedDate?: string;
    condition?: string;
    notes?: string;
  }[];
  probationStatus?: "active" | "passed" | "extended" | "waived";
  onboardingChecklist?: {
    id: string;
    titleAr: string;
    completed: boolean;
    completedAt?: string;
  }[];
  documentsList?: {
    id?: string;
    type: string;
    title: string;
    docNo: string;
    expiryDate: string;
    status: "valid" | "expiring" | "expired";
    category?: string;
    storagePath?: string;
    fileUrl?: string;
    fileName?: string;
    uploadedAt?: string;
  }[];

  // Custom Fields
  customFields?: Record<string, unknown>;

  // Auth user link & Extended Structured Records
  userId?: string | null;
  shiftNameAr?: string;
  contractAttachmentStoragePath?: string;
  contractHistory?: EmployeeContractRecord[];
  educationRecords?: EmployeeEducationRecord[];
  certificationRecords?: EmployeeCertificationRecord[];
}

export interface EmployeeContractRecord {
  id: string;
  qiwaContractNo?: string;
  contractDurationType?: "fixed_term" | "indefinite" | "ajeer" | "part_time" | "seasonal";
  contractType?: ContractType | null;
  startDate: string;
  endDate?: string;
  annualLeaveDays?: number;
  annualLeavePolicy?: string;
  annualLeavePolicyId?: string;
  annualLeavePolicyCode?: string;
  autoRenew?: boolean;
  renewalMode?: "auto_renewal" | "new_contract";
  weeklyWorkDays?: number;
  weeklyRestDays?: number;
  standardWorkHoursCount?: number;
  workHoursStandard?: "daily" | "weekly";
  clauses?: string;
  notes?: string;
  attachmentName?: string;
  attachmentUrl?: string;
  attachmentStoragePath?: string;
  status: "active" | "renewed" | "expired" | "terminated";
  createdAt?: string;
}

export interface EmployeeEducationRecord {
  id: string;
  degree: string;
  major?: string;
  institution: string;
  graduationYear?: number;
  gradeOrGpa?: string;
  country?: string;
  attachmentName?: string;
  attachmentStoragePath?: string;
  attachmentUrl?: string;
  addedAt?: string;
}

export interface EmployeeCertificationRecord {
  id: string;
  title: string;
  issuer?: string;
  credentialId?: string;
  issueDate?: string;
  expiryDate?: string;
  attachmentName?: string;
  attachmentStoragePath?: string;
  attachmentUrl?: string;
  addedAt?: string;
}

export interface EmployeeDirectoryItem {
  id: string;
  employeeNo: string;
  firstNameAr: string;
  lastNameAr: string;
  firstNameEn?: string | null;
  lastNameEn?: string | null;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  jobTitle: string;
  jobTitleAr?: string | null;
  jobTitleEn?: string | null;
  status: EmployeeStatus;
  hireDate: string;
  contractType?: ContractType | null;
  workType?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  subsidiaryId?: string | null;
  subsidiaryName?: string | null;
  workLocationId?: string | null;
  workLocationName?: string | null;
  avatarUrl?: string | null;
  avatarStoragePath?: string | null;
  completionScore: number;
  nationality?: string | null;
  qiwaContractNo?: string | null;
  nationalIdOrIqama?: string | null;
  basicSalary?: number | null;
  housingAllowance?: number | null;
  transportAllowance?: number | null;
  totalSalary?: number | null;
  jobGrade?: string | null;
  jobCategory?: string | null;
  careerTrack?: string | null;
  specialization?: string | null;
  mainDepartment?: string | null;
  sector?: string | null;
  gender?: Gender | null;
  payrollHold?: boolean;
  payrollHoldReason?: string | null;
  isSettled?: boolean;
}

export interface EmployeeDirectoryFilters {
  search?: string;
  status?: string;
  departmentId?: string;
  subsidiaryId?: string;
  locationId?: string;
  gender?: string;
  page?: number;
  pageSize?: number;
  sort?: string;
  contractType?: string;
  nationality?: string;
  quickPreset?: string;
  minSalary?: number;
  maxSalary?: number;
  jobCategory?: string;
  jobGrade?: string;
  specialization?: string;
  mainDepartment?: string;
  workType?: string;
  sector?: string;
}

export interface EmployeeDirectoryResponse {
  items: EmployeeDirectoryItem[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface EmployeeDirectoryKpis {
  available: boolean;
  totalEmployees: number;
  totalEmployed?: number;
  activeEmployees?: number;
  saudiEmployees: number;
  expatEmployees: number;
  nonSaudiEmployees?: number;
  unknownNationalityCount?: number;
  saudizationRate: number;
  probationCount: number;
  onLeaveCount: number;
  expiringDocsCount: number;
  suspendedCount?: number;
  payrollHoldCount?: number;
  settledCount?: number;
  terminatedCount?: number;
  hrRestricted?: boolean;
  reason?: string;
}

// ----------------------------------------------------------------------------
// M04: RBAC, Roles & Permissions
// ----------------------------------------------------------------------------
export interface AppPermission {
  id: string;
  module: string;
  action: "view" | "create" | "edit" | "delete" | "approve" | "export" | "pay" | "configure";
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
}

export interface RoleDefinition {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  isSystem: boolean;
  userCount: number;
  dataScope?: DataScope;
  permissions: {
    permissionId: string;
    dataScope: DataScope;
  }[];
}

// ----------------------------------------------------------------------------
// M05: Requests, Tasks & Approval Engine
// ----------------------------------------------------------------------------
export type RequestCategory =
  | "leave"
  | "attendance_correction"
  | "permission_request"
  | "overtime"
  | "expense_claim"
  | "loan_advance"
  | "aid_allowance"
  | "dependents_request"
  | "salary_certificate"
  | "document_request"
  | "resignation"
  | "asset_request"
  | "shift_swap"
  | "general";

export interface ApprovalStep {
  sequence: number;
  resolverType:
    | "direct_manager"
    | "department_head"
    | "hr_manager"
    | "finance_manager"
    | "specific_user"
    | "specific_employee"
    | "custom_role"
    | "role";
  resolverValue?: string;
  stepNameAr: string;
  stepNameEn: string;
}

export interface ApprovalChain {
  id: string;
  requestType: RequestCategory;
  nameAr: string;
  nameEn: string;
  scopeType: "all_employees" | "department" | "subsidiary" | "specific_employees";
  scopeValues?: string[];
  steps: ApprovalStep[];
  isDefault: boolean;
  status: "active" | "inactive" | "archived";
  version?: number;
  priority?: number;
  effectiveFrom?: string;
  effectiveTo?: string;
  departmentId?: string;
  description?: string;
}

export interface DelegationRule {
  id: string;
  delegatorId: string;
  delegatorName: string;
  delegateId: string;
  delegateName: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: "active" | "expired" | "revoked";
  scope: "all_requests" | "leave" | "expense_claim" | "loan_advance";
  createdAt: string;
}

export interface RequestTimelineEvent {
  id: string;
  stepNumber: number;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: "submitted" | "approved" | "rejected" | "returned" | "delegated";
  note?: string;
  timestamp: string;
  revisionNumber?: number;
}

export interface ServiceRequest {
  id: string;
  referenceNo: string;
  reference?: string;
  employeeId?: string;
  type: RequestCategory;
  requesterId: string;
  requesterName: string;
  requesterJobTitle?: string;
  requesterAvatar?: string;
  departmentName?: string;
  subjectEmployeeId?: string;
  status: RequestStatus;
  currentStepIndex: number;
  totalSteps: number;
  currentApproverRole?: string;
  submittedAt: string;
  createdAt?: string;
  updatedAt: string;
  payload: Record<string, string | number | boolean | null | undefined>;
  timeline: RequestTimelineEvent[];
  attachmentUrls?: string[];
  dueAt?: string;
  isOverdue?: boolean;
  decisionNote?: string;
  revisionNumber?: number;
}

// ----------------------------------------------------------------------------
// M06: Leaves & Holidays
// ----------------------------------------------------------------------------
export type LeaveAccrualMethod = "yearly_frontloaded" | "monthly_accrual" | "contract_anniversary";

export interface LeaveTypePolicy {
  id: string;
  code: string;
  companyId?: string;
  nameAr: string;
  nameEn: string;
  color: string;
  isPaid: boolean;
  deductFromWorkingDaysOnly: boolean;
  maxDaysPerYear: number;
  allowHalfDay: boolean;
  allowNegativeBalance: boolean;
  requiresAttachment: boolean;
  accrualMethod: LeaveAccrualMethod;
  carryoverLimitDays: number;
  carryoverExpiryMonths?: number | null;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  jurisdiction?: string;
  status: "active" | "inactive";
}

export interface EmployeeLeaveBalance {
  id?: string;
  employeeId?: string;
  companyId?: string;
  leaveTypeId: string;
  leaveTypeCode?: string;
  leaveTypeNameAr: string;
  leaveTypeNameEn: string;
  color: string;
  annualEntitlement: number;
  accruedDays: number;
  usedDays: number;
  reservedDays: number; // In pending requests
  carriedOverDays: number;
  availableBalance: number;
  allowNegativeBalance?: boolean;
  requiresAttachment?: boolean;
  allowHalfDay?: boolean;
  year?: number;
}

export interface LeaveBalanceTransaction {
  id: string;
  companyId: string;
  employeeId: string;
  leaveTypeId: string;
  year: number;
  transactionType:
    | "opening"
    | "entitlement"
    | "accrual"
    | "carryover"
    | "reservation"
    | "reservation_release"
    | "usage"
    | "adjustment"
    | "expiry"
    | "reversal";
  days: number;
  requestId?: string | null;
  reason?: string | null;
  metadata?: Record<string, unknown>;
  createdBy?: string | null;
  createdAt: string;
}

export interface LeaveAccrualRun {
  id: string;
  companyId: string;
  leaveTypeId: string;
  periodYear: number;
  periodMonth: number;
  employeesProcessed: number;
  totalDaysAccrued: number;
  executedBy?: string | null;
  executedAt: string;
}

export interface CompanyHoliday {
  id: string;
  companyId: string;
  nameAr: string;
  nameEn?: string | null;
  startDate: string;
  endDate: string;
  isPaid: boolean;
  jurisdiction?: string;
  createdAt: string;
}

export interface TeamLeaveCalendarItem {
  id: string;
  requestId?: string;
  employeeId: string;
  employeeName: string;
  color?: string;
  avatarUrl?: string | null;
  avatarStoragePath?: string | null;
  departmentName?: string | null;
  leaveTypeId?: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  workingDays: number;
  status: string;
}

export interface LeaveRequestPayload {
  leaveTypeId: string;
  leaveTypeCode?: string;
  leaveTypeNameAr: string;
  leaveTypeNameEn: string;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  halfDayPeriod?: "morning" | "evening";
  totalDays: number;
  reason: string;
  replacementEmployeeId?: string;
  replacementEmployeeName?: string;
  emergencyContactPhone?: string;
  attachmentFileId?: string;
}

// ----------------------------------------------------------------------------
// M07, M08, M09: Time, Shifts & Attendance
// ----------------------------------------------------------------------------
export type AttendanceStatus =
  | "present"
  | "late"
  | "early_departure"
  | "absent"
  | "on_leave"
  | "leave"
  | "holiday"
  | "rest_day"
  | "missing_punch"
  | "remote"
  | "schedule_not_configured"
  | "authoritative_schedule_integrity_error";

export interface WorkweekConfig {
  weekendDays: number[]; // e.g. [5, 6] (Friday = 5, Saturday = 6)
  maxConsecutiveWorkDays?: number; // e.g. 6
  minWeeklyRestHours?: number; // e.g. 24 or 36
  defaultDailyHours?: number; // e.g. 8
}

export type ShiftType = "fixed" | "flexible" | "split" | "overnight";
export type ShiftStatus = "draft" | "active" | "archived";
export type ShiftBreakType = "paid" | "unpaid" | "none";

export interface ShiftSegment {
  id?: string;
  shiftId?: string;
  segmentOrder: number;
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  segmentType: "work" | "break";
  isOvernight: boolean;
  paid: boolean;
}

export interface ShiftDefinition {
  id: string;
  companyId?: string;
  code: string;
  nameAr: string;
  nameEn: string;
  color: string;
  type: ShiftType;
  startTime: string; // "09:00"
  endTime: string; // "17:00"
  flexibleHours?: number; // 8 hours
  splitSecondStartTime?: string;
  splitSecondEndTime?: string;
  graceMinutesArrival: number; // 15 mins
  graceMinutesDeparture: number; // 15 mins
  allowSinglePunch: boolean;
  overtimeEligible: boolean;
  version?: number;
  status?: ShiftStatus;
  effectiveFrom?: string;
  effectiveTo?: string;
  breakType?: ShiftBreakType;
  breakMinutes?: number;
  autoDeductBreaks?: boolean;
  isOvernight?: boolean;
  workDays?: number[];
  restDays?: number[];
  minRestHoursAfter?: number;
  createdBy?: string;
  segments?: ShiftSegment[];
}

export type RosterPeriodStatus =
  | "draft"
  | "validation_failed"
  | "ready"
  | "published"
  | "superseded"
  | "locked"
  | "archived";

export interface RosterPeriod {
  id: string;
  companyId: string;
  name: string;
  startDate: string;
  endDate: string;
  timezone: string;
  status: RosterPeriodStatus;
  version: number;
  publishedAt?: string | null;
  publishedBy?: string | null;
  lockedAt?: string | null;
  createdBy?: string | null;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ScheduleAssignment {
  id: string;
  companyId?: string;
  employeeId: string;
  rosterPeriodId?: string;
  rosterVersion?: number;
  date: string;
  shiftId: string;
  shiftVersion?: number;
  shiftNameAr: string;
  shiftColor: string;
  workLocationId?: string | null;
  isRestDay: boolean;
  status: "draft" | "published";
  source?: "direct" | "template" | "rotation" | "swap" | "copy";
  createdBy?: string;
  publishedAt?: string;
  notes?: string;
}

export interface EffectivePublishedSchedule {
  assignmentId: string;
  companyId: string;
  rosterPeriodId: string;
  rosterVersion: number;
  employeeId: string;
  workDate: string;
  shiftId: string | null;
  shiftVersion: number;
  isRestDay: boolean;
  workLocationId?: string | null;
  shiftCode?: string | null;
  shiftNameAr?: string | null;
  shiftNameEn?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  graceMinutesArrival?: number;
  graceMinutesDeparture?: number;
  overtimeEligible?: boolean;
  breakType?: string;
  breakMinutes?: number;
  isOvernight?: boolean;
  shiftType?: string;
  flexibleHours?: number | null;
}

export interface RosterTemplate {
  id: string;
  companyId: string;
  name: string;
  description?: string;
  templateType?: "weekly" | "rotating" | "custom";
  patternType?: "weekly" | "rotating" | "custom";
  cycleDays: number;
  pattern?: any;
  templateData?: Record<string, any>;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface RotationPattern {
  id: string;
  companyId: string;
  name: string;
  description?: string;
  cycleDays: number;
  pattern?: { day: number; shiftId: string | null; isRestDay: boolean }[];
  patternSequence?: { day: number; shiftId: string | null; isRestDay: boolean }[];
  createdAt?: string;
  updatedAt?: string;
}

export interface RosterCoverageRequirement {
  id: string;
  companyId: string;
  rosterPeriodId?: string;
  name?: string;
  workLocationId?: string | null;
  departmentId?: string | null;
  jobPositionId?: string | null;
  shiftId?: string | null;
  dayOfWeek?: number | null; // 0-6 (0=Sunday, 1=Monday, ... 5=Friday, 6=Saturday)
  minHeadcount?: number;
  minStaff?: number;
  maxStaff?: number | null;
  isMandatory?: boolean;
  createdAt?: string;
}

export type RosterExceptionSeverity = "info" | "warning" | "error" | "fatal";
export type RosterExceptionType =
  | "overlap"
  | "insufficient_rest"
  | "excess_hours"
  | "under_staffed"
  | "unassigned_shift"
  | "contract_breach";

export interface RosterException {
  id: string;
  companyId: string;
  rosterPeriodId: string;
  assignmentId?: string | null;
  employeeId?: string | null;
  exceptionType: RosterExceptionType;
  severity: RosterExceptionSeverity;
  message: string;
  conflictDetails?: Record<string, any>;
  resolved: boolean;
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  createdAt?: string;
}

export type ShiftSwapStatus =
  | "draft"
  | "submitted"
  | "pending_approval"
  | "pending"
  | "peer_accepted"
  | "peer_rejected"
  | "approved"
  | "rejected"
  | "cancelled";

export interface ShiftSwapRequest {
  id: string;
  companyId: string;
  requesterId: string;
  requesterEmployeeId?: string;
  requesterAssignmentId: string;
  targetEmployeeId: string;
  targetAssignmentId: string;
  reason?: string | null;
  status: ShiftSwapStatus;
  reviewedBy?: string | null;
  approvedBy?: string | null;
  reviewNotes?: string | null;
  approvalNotes?: string | null;
  reviewedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  requesterName?: string;
  targetEmployeeName?: string;
  requesterDate?: string;
  targetDate?: string;
  requesterShiftName?: string;
  targetShiftName?: string;
}

export interface RosterAuditLog {
  id: string;
  companyId: string;
  rosterPeriodId?: string | null;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  diffSummary?: Record<string, any>;
  createdAt: string;
}

export interface DailyAttendanceRecord {
  id: string;
  employeeId: string;
  employeeNo: string;
  employeeName: string;
  departmentName: string;
  workDate: string;
  scheduledShift?: string;
  scheduledIn?: string;
  scheduledOut?: string;
  actualIn?: string;
  actualOut?: string;
  status: AttendanceStatus;
  lateMinutes: number;
  earlyDepartureMinutes: number;
  workedHours: number;
  overtimeHours: number;
  punchSource: "biometric_device" | "mobile_gps" | "manual_admin" | "correction_request";
  geofenceValid: boolean;
  violationsCount: number;
  reviewedByPayroll: boolean;
}

export interface AttendanceCorrectionPayload {
  originalAttendanceId: string;
  workDate: string;
  correctInTime?: string;
  correctOutTime?: string;
  reason: string;
}

export interface OvertimeRecord {
  id: string;
  employeeId: string;
  employeeNo: string;
  employeeName: string;
  departmentName: string;
  workDate: string;
  startTime: string;
  endTime: string;
  hours: number;
  rateMultiplier: number; // e.g. 1.5 for normal overtime, 2.0 for holiday/weekend
  rateType: "regular_150" | "holiday_200";
  reason: string;
  hourlyRate: number; // base hourly rate
  totalAmount: number; // hours * hourlyRate * rateMultiplier
  status: "pending" | "approved" | "rejected";
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

export interface AttendanceCorrectionRequest {
  id: string;
  originalAttendanceId?: string;
  employeeId: string;
  employeeNo: string;
  employeeName: string;
  departmentName: string;
  workDate: string;
  originalIn?: string;
  originalOut?: string;
  correctInTime: string;
  correctOutTime: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  submittedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface AttendancePolicy {
  id: string;
  companyId: string;
  nameAr: string;
  version: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  status: "active" | "draft" | "archived";
  jurisdiction?: string | null;
  maxGpsAccuracyMeters?: number | null;
  gpsAccuracyAction?: "reject" | "flag" | "allow";
  gracePeriodInMinutes: number | null;
  gracePeriodOutMinutes: number | null;
  overtimeRegularMultiplier: number | null;
  overtimeHolidayMultiplier: number | null;
  defaultWorkHoursPerDay: number | null;
  ramadanWorkHoursPerDay: number | null;
  maxWorkHoursPerWeek: number | null;
  ramadanMaxWorkHoursPerWeek: number | null;
  geofenceEnforced: boolean;
  geofenceRadiusMeters: number | null;
  autoDeductBreaks: boolean;
  breakDurationMinutes: number | null;
  maxConsecutiveHoursWithoutBreak: number | null;
  requireBiometricOrGps: boolean;
  allowMobilePunch: boolean;
  overtimePreApprovalRequired: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AttendancePeriod {
  id: string;
  companyId: string;
  periodYear: number;
  periodMonth: number;
  fromDate: string;
  toDate: string;
  status: "open" | "processing" | "review" | "closed" | "exported_to_payroll" | "reopened";
  version: number;
  closingNotes?: string | null;
  closedBy?: string;
  closedAt?: string;
  reopenedBy?: string;
  reopenedAt?: string;
  reopenReason?: string;
  createdAt: string;
}

export interface AttendancePayrollSnapshot {
  id: string;
  companyId: string;
  periodId: string;
  periodVersion: number;
  snapshotVersion: number;
  employeeId: string;
  employeeNo?: string;
  employeeName?: string;
  departmentName?: string;
  totalExpectedDays: number;
  expectedWorkMinutes: number;
  totalPresentDays: number;
  totalAbsentDays: number;
  totalRestDays: number;
  totalLeaveDays: number;
  totalLateMinutes: number;
  totalEarlyDepartureMinutes: number;
  totalWorkedHours: number;
  regularOvertimeHours: number;
  holidayOvertimeHours: number;
  approvedOvertimeMinutes: number;
  requestedOvertimeMinutes?: number;
  actualOvertimeMinutes: number;
  payableOvertimeMinutes: number;
  overtimeCategory?: string;
  overtimeCategories?: Record<string, unknown> | null;
  unexcusedAbsenceDays: number;
  violationsCount: number;
  snapshotHash: string;
  createdAt: string;
}

export type AttendanceExceptionType =
  | "late_arrival"
  | "early_departure"
  | "missing_in"
  | "missing_out"
  | "unexcused_absence"
  | "geofence_breach"
  | "overtime_without_approval"
  | "excessive_break"
  | "no_shift_assignment"
  | "low_gps_accuracy"
  | "unpaired_in"
  | "unpaired_out"
  | "duplicate_in"
  | "duplicate_out"
  | "policy_not_configured"
  | "timezone_not_configured"
  | "schedule_not_configured"
  | "authoritative_schedule_integrity_error";

export interface AttendanceException {
  id: string;
  companyId: string;
  employeeId: string;
  employeeNo?: string;
  employeeName?: string;
  departmentName?: string;
  workDate: string;
  exceptionType: AttendanceExceptionType;
  severity: "info" | "warning" | "violation";
  minutes: number;
  description: string;
  resolved: boolean;
  resolvedBy?: string;
  resolvedAt?: string;
  resolutionNote?: string;
  createdAt: string;
}

export interface PunchRecord {
  id: string;
  companyId?: string;
  clientEventId?: string | null;
  employeeId: string;
  employeeNo?: string;
  employeeName?: string;
  punchTime: string;
  punchType: "in" | "out";
  source: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  distanceFromLocationMeters?: number | null;
  geofenceValid: boolean;
  deviceId?: string;
  approvalStatus: "pending" | "approved" | "rejected";
  batchId?: string;
  createdAt: string;
}

export interface AttendanceDevice {
  id: string;
  companyId: string;
  locationId?: string | null;
  deviceName: string;
  vendor: string;
  model?: string | null;
  serialNumber?: string | null;
  deviceCode?: string | null;
  timezone?: string | null;
  status: "active" | "inactive" | "maintenance";
  lastSeenAt?: string | null;
  lastSyncAt?: string | null;
  healthStatus?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceDeviceEmployeeMapping {
  id: string;
  companyId: string;
  deviceId: string;
  externalUserId: string;
  employeeId: string;
  createdAt: string;
}

export interface AttendanceRecordFilters {
  page?: number;
  pageSize?: number;
  fromDate?: string;
  toDate?: string;
  employeeId?: string;
  departmentId?: string;
  locationId?: string;
  status?: AttendanceStatus | "all";
  shiftId?: string;
  searchTerm?: string;
}

export interface PaginatedAttendanceRecords {
  records: DailyAttendanceRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PunchImportBatch {
  id: string;
  companyId: string;
  deviceId?: string;
  importedBy?: string;
  totalRecords: number;
  successfulRecords: number;
  failedRecords: number;
  duplicateRecords: number;
  status: "processing" | "completed" | "failed";
  errorLog?: Array<{ employee_no?: string; error: string }>;
  createdAt: string;
}

export interface AttendanceSummaryKPIs {
  totalEmployees: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  leaveCount: number;
  attendanceRate: number;
  totalOvertimeHours: number;
  openExceptionsCount: number;
  isPolicyConfigured: boolean;
}

// ----------------------------------------------------------------------------
// M10 & M11: Payroll, Loans & Settlements (Prompt 15 Enhanced)
// ----------------------------------------------------------------------------
export type PayrollCalculationBasis = "fixed_30_days" | "calendar_days" | "working_days";

export interface PayrollGroup {
  id: string;
  companyId?: string;
  nameAr: string;
  nameEn: string;
  code?: string;
  calculationBasis: PayrollCalculationBasis;
  cutoffDay: number; // e.g. 25th of month
  payday: number; // e.g. 28th of month
  currency: string;
  employeeCount?: number;
  status?: "active" | "archived";
}

export type PayrollRunStatus =
  | "draft"
  | "calculating"
  | "calculated"
  | "ready_for_review"
  | "under_review"
  | "pending_approval"
  | "approved"
  | "confirmed_locked"
  | "locked"
  | "payment_processing"
  | "paid"
  | "closed"
  | "reversed";

export type PayrollPaymentStatus =
  | "not_processed"
  | "payment_ready"
  | "file_generated"
  | "sent_to_bank"
  | "partially_paid"
  | "paid"
  | "failed";

export interface CompanyPayrollConfig {
  companyId: string;
  currency: string;
  timezone: string;
  payFrequency: "monthly" | "bi_weekly" | "weekly";
  payrollCutoffDay: number;
  payday: number;
  calculationBasis: PayrollCalculationBasis;
  workingDaysPerMonth: number;
  roundingRule: "round_2" | "round_0" | "ceil_2" | "floor_2";
  prorationPolicy: "fixed_30" | "calendar_days" | "working_days";
  overtimeTreatment: "statutory_article_107" | "basic_only" | "gross_based" | "fixed_multiplier";
  overtimeCustomMultiplier?: number;
  unpaidLeaveTreatment: "fixed_30_basis" | "calendar_day_basis" | "working_day_basis";
  statutoryRegime: "saudi_gosi" | "egypt_social_insurance" | "generic_statutory" | "none";
  status: "active" | "suspended";
}

export interface SalaryComponent {
  id: string;
  companyId?: string;
  code: string;
  nameAr: string;
  nameEn: string;
  type: "earning" | "deduction" | "employer_contribution" | "employee_contribution" | "informational";
  calculationMethod: "fixed" | "percentage" | "formula";
  formulaExpression?: string;
  isTaxable: boolean;
  isStatutoryInsurable: boolean;
  isRecurring: boolean;
  effectiveFrom: string;
  effectiveTo?: string;
  rounding: string;
  displayOrder: number;
  status: "active" | "archived";
}

export interface SalaryStructure {
  id: string;
  companyId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  description?: string;
  version: number;
  effectiveFrom: string;
  effectiveTo?: string;
  status: "active" | "archived";
  components?: SalaryStructureComponent[];
}

export interface SalaryStructureComponent {
  id: string;
  structureId: string;
  componentId: string;
  defaultAmount?: number;
  percentageOfBasic?: number;
  isMandatory: boolean;
  component?: SalaryComponent;
}

export interface EmployeeCompensationVersion {
  id: string;
  employeeId: string;
  companyId: string;
  salaryStructureId?: string;
  version: number;
  effectiveFrom: string;
  effectiveTo?: string;
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowances: Array<{ code: string; nameAr: string; amount: number }>;
  currency: string;
  bankName?: string;
  iban?: string;
  payrollGroupId?: string;
  statutoryApplicable: boolean;
  statutoryScheme: string;
  gosiSchemeTier?: "legacy" | "new_1445";
  reason?: string;
  approvedBy?: string;
  approvedAt?: string;
  status: "draft" | "pending_approval" | "approved" | "superseded" | "cancelled";
}

export interface StatutoryRuleSet {
  id: string;
  jurisdictionCode: string; // e.g. SA, EG
  nameAr: string;
  nameEn: string;
  currency: string;
  status: "active" | "archived";
}

export interface StatutoryRuleVersion {
  id: string;
  ruleSetId: string;
  version: number;
  nameAr: string;
  nameEn: string;
  effectiveFrom: string;
  effectiveTo?: string;
  wageCeiling: number;
  wageFloor: number;
  wageBasis: "basic_plus_housing" | "basic_only" | "gross_salary";
  nationalPensionEmployeeRate: number;
  nationalPensionEmployerRate: number;
  sanedEmployeeRate: number;
  sanedEmployerRate: number;
  hazardsEmployerRate: number;
  expatHazardsRate: number;
  isActive: boolean;
}

export interface PayrollRun {
  countryCode?: string;
  countryPolicyId?: string;
  id: string;
  companyId?: string;
  payrollGroupId?: string;
  payrollGroupName?: string;
  periodYear: number;
  periodMonth: number; // 1 to 12
  periodId?: string;
  calculationBasis?: string;
  status: PayrollRunStatus;
  paymentStatus?: PayrollPaymentStatus;
  currency?: string;
  totalEmployees: number;
  totalBasicSalary: number;
  totalAllowances: number;
  totalOvertimeAmount: number;
  totalDeductions: number;
  totalNetSalary: number;
  totalEmployerGosi: number;
  blockingExceptionsCount?: number;
  warningsCount?: number;
  lockedAt?: string;
  lockedBy?: string;
  approvedAt?: string;
  approvedBy?: string;
  reopenedAt?: string;
  reopenedBy?: string;
  reopenReason?: string;
  paidAt?: string;
  // Extended Payroll Run Scope & Options
  branchId?: string;
  branchName?: string;
  departmentFilterId?: string;
  departmentFilterName?: string;
  jobCategoryFilter?: string;
  periodStartDate?: string;
  periodEndDate?: string;
  customDaysCount?: number;
  periodCalculationMode?: "full_month" | "custom_end_date" | "custom_days";
  selectedEmployeeIds?: string[];
  runNotes?: string;
}

export interface PayrollRunEmployee {
  incomeTax?: number;
  id: string;
  payrollRunId: string;
  employeeId: string;
  compensationVersionId?: string;
  employeeNo: string;
  employeeName: string;
  departmentName?: string;
  branchName?: string;
  jobTitle?: string;
  jobCategory?: string;
  nationality: string;
  isSaudi: boolean;
  bankName?: string;
  iban?: string;
  eligibleDays: number;
  daysInPeriod: number;
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  overtimeHours: number;
  overtimeAmount: number;
  bonusAmount: number;
  unpaidLeaveDays: number;
  unpaidLeaveDeduction: number;
  absenceDays: number;
  absenceDeduction: number;
  loanDeduction: number;
  gosiEmployee: number;
  gosiEmployer: number;
  otherDeductions: number;
  grossSalary: number;
  totalDeductions: number;
  netSalary: number;
  hasBlockingException: boolean;
  status: "calculated" | "under_review" | "approved" | "locked" | "excluded";
}

export interface PayrollRunLine {
  id: string;
  payrollRunId: string;
  runEmployeeId: string;
  componentId?: string;
  componentCode: string;
  componentNameAr: string;
  componentType: "earning" | "deduction" | "employer_contribution" | "employee_contribution" | "informational";
  quantity: number;
  rate: number;
  amount: number;
  isStatutoryInsurable: boolean;
  calculationTrace: string;
  sourceReference?: string;
}

export interface PayrollException {
  id: string;
  payrollRunId: string;
  employeeId?: string;
  employeeName?: string;
  code: string;
  titleAr: string;
  messageAr: string;
  severity: "warning" | "blocking";
  details?: Record<string, unknown>;
  isResolved: boolean;
  resolvedAt?: string;
}

export interface PayrollPaymentBatch {
  id: string;
  companyId: string;
  payrollRunId: string;
  batchNumber: string;
  bankAccountId?: string;
  totalCount: number;
  totalAmount: number;
  currency: string;
  status: "draft" | "file_generated" | "submitted" | "reconciled" | "failed";
  bankReference?: string;
  disbursedAt?: string;
}

export interface PayrollKpis {
  latestRunId?: string;
  latestPeriod: string;
  latestRunStatus: PayrollRunStatus;
  latestPaymentStatus: PayrollPaymentStatus;
  totalMonthlyNet: number;
  totalMonthlyEmployerGosi: number;
  activeLoansCount: number;
  activeLoansBalance: number;
  pendingApprovalRunsCount: number;
  blockingExceptionsCount: number;
}

export interface EmployeePayrollDetail {
  incomeTax?: number;
  id: string;
  payrollRunId: string;
  employeeId: string;
  employeeNo: string;
  employeeName: string;
  jobTitle: string;
  departmentName: string;
  bankName: string;
  iban: string;

  // Earnings
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowances: number;
  overtimeHours: number;
  overtimeAmount: number;
  retroAdjustments: number;
  bonusAmount: number;
  grossSalary: number;

  // Deductions
  unpaidLeaveDeduction: number;
  absenceLateDeduction: number;
  loanInstallmentDeduction: number;
  gosiEmployeeDeduction: number;
  gosiEmployerContribution?: number;
  otherDeductions: number;
  totalDeductions: number;

  // Net
  netSalary: number;
  notes?: string;

  // Granular attendance, leave & penalty breakdown
  absenceDays?: number;
  lateMinutes?: number;
  earlyDepartureMinutes?: number;
  earlyDepartureDeduction?: number;
  unpaidLeaveDays?: number;
  sickLeaveDays?: number;
  sickLeaveDeduction?: number;
  penaltiesAmount?: number;
}

export interface LoanRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  loanType: "personal_advance" | "housing_advance" | "emergency";
  principalAmount: number;
  monthlyInstallment: number;
  totalInstallments: number;
  paidInstallments: number;
  remainingBalance: number;
  startDate: string;
  reason?: string;
  status: "active" | "completed" | "paused" | "cancelled";
}

export interface FinalSettlementRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  terminationDate: string;
  noticePeriodServed: boolean;
  serviceYears: number;
  serviceMonths: number;
  eosbAmount: number; // End of service gratuity
  leaveBalancePayoutDays: number;
  leaveBalancePayoutAmount: number;
  pendingSalaryAmount: number;
  loanDeductionAmount: number;
  assetClearanceComplete: boolean;
  netSettlementAmount: number;
  eosbNotes?: string;
  status: "draft" | "pending_approval" | "approved" | "paid";
}

// ----------------------------------------------------------------------------
// M12: Expense Management
// ----------------------------------------------------------------------------
export interface ExpenseCategory {
  id: string;
  nameAr: string;
  nameEn: string;
  icon: string;
  maxLimitWarning: number;
  maxLimitBlock: number;
  requiresReceipt: boolean;
}

export interface ExpenseClaim {
  id: string;
  reportId?: string;
  employeeId: string;
  categoryId: string;
  categoryNameAr: string;
  categoryNameEn: string;
  amount: number;
  currency: string;
  spentAt: string;
  merchantName: string;
  receiptUrl?: string;
  receiptFileId?: string;
  description: string;
  policyWarningTriggered: boolean;
  status: "draft" | "submitted" | "approved" | "rejected" | "reimbursed";
}

export interface ExpenseReport {
  id: string;
  referenceNo: string;
  employeeId: string;
  employeeName: string;
  title: string;
  claimsCount: number;
  totalAmount: number;
  currency: string;
  status: RequestStatus;
  submittedAt?: string;
  approvedAt?: string;
}

// ----------------------------------------------------------------------------
// M13: Performance Management 360°
// ----------------------------------------------------------------------------
export interface PerformanceCycle {
  id: string;
  titleAr: string;
  titleEn: string;
  periodType: "annual" | "semi_annual" | "quarterly" | "probation";
  startDate: string;
  endDate: string;
  status: "draft" | "active" | "in_review" | "completed";
  participantsCount: number;
  completionRate: number;
}

export interface EvaluationRecord {
  id: string;
  cycleId: string;
  employeeId: string;
  employeeName: string;
  evaluatorId: string;
  evaluatorName: string;
  evaluationType: "self" | "manager" | "peer" | "subordinate";
  overallScore: number; // e.g. 4.2 / 5.0
  competencyScores?: Record<string, number>;
  notes?: string;
  status: "pending" | "submitted" | "acknowledged";
  submittedAt?: string;
}

// ----------------------------------------------------------------------------
// M14: Workforce Planning
// ----------------------------------------------------------------------------
export interface WorkforcePlan {
  id: string;
  titleAr: string;
  titleEn: string;
  year: number;
  departmentId: string;
  departmentName: string;
  currentHeadcount: number;
  plannedHires: number;
  plannedExits: number;
  targetHeadcount: number;
  currentBudget: number;
  projectedCost: number;
  status: "draft" | "pending_approval" | "approved";
}

// ----------------------------------------------------------------------------
// M15: ATS & Recruitment
// ----------------------------------------------------------------------------
export type CandidateStage =
  | "applied"
  | "screening"
  | "interview"
  | "assessment"
  | "job_offer"
  | "hired"
  | "rejected"
  | "withdrawn";

export interface JobOpening {
  id: string;
  titleAr: string;
  titleEn: string;
  departmentId: string;
  departmentName: string;
  locationId: string;
  locationName: string;
  employmentType: ContractType;
  openingsCount: number;
  filledCount: number;
  publishedStatus: "draft" | "published" | "closed";
  salaryMin?: number;
  salaryMax?: number;
  descriptionAr: string;
  descriptionEn: string;
  requirementsAr: string;
  requirementsEn: string;
  publishedAt?: string;
}

export interface Candidate {
  id: string;
  jobId: string;
  jobTitle: string;
  fullName: string;
  email: string;
  phone: string;
  stage: CandidateStage;
  ratingScore: number; // 1 to 5
  cvUrl?: string;
  cvFileId?: string;
  appliedDate: string;
  source: "website" | "linkedin" | "referral" | "agency";
  notesCount: number;
}

export interface JobOffer {
  id: string;
  candidateId: string;
  candidateName: string;
  jobTitle: string;
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  proposedStartDate: string;
  offerFileId?: string;
  offerFileUrl?: string;
  status: "draft" | "pending_approval" | "sent_to_candidate" | "accepted" | "declined";
}

// ----------------------------------------------------------------------------
// M16: Assets & Company Documents
// ----------------------------------------------------------------------------
export interface HardwareAsset {
  id: string;
  assetTag: string;
  nameAr: string;
  nameEn: string;
  category: "laptop" | "phone" | "vehicle" | "security_card" | "access_key" | "other";
  serialNumber: string;
  assignedToEmployeeId?: string | null;
  assignedToEmployeeName?: string;
  assignedDate?: string;
  status: "available" | "assigned" | "under_maintenance" | "retired";
}

export interface CompanyDocument {
  id: string;
  titleAr: string;
  titleEn: string;
  category: "policy" | "regulation" | "handbook" | "form" | "announcement";
  version: string;
  expiryDate?: string;
  fileUrl: string;
  fileId?: string;
  visibilityScope: "all" | "subsidiary" | "department" | "hr_only";
  requiresAcknowledgment: boolean;
  acknowledgedCount: number;
  departmentId?: string;
  subsidiaryId?: string;
  status?: "active" | "archived" | "inactive";
}

// ----------------------------------------------------------------------------
// M17, M18, M19: Reports, Accounting, Audit & Notifications
// ----------------------------------------------------------------------------
export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  entityName?: string;
  timestamp: string;
  ipAddress?: string;
  changesSummary?: string;
  details?: string;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  titleAr: string;
  titleEn: string;
  messageAr: string;
  messageEn: string;
  type: "request" | "leave" | "attendance" | "payroll" | "document" | "general";
  actionUrl?: string;
  isRead: boolean;
  createdAt: string;
}

export interface AccountingJournalEntry {
  id: string;
  journalNo: string;
  sourceType: "payroll_run" | "expense_report" | "eosb_settlement";
  sourceReference: string;
  date: string;
  totalDebit: number;
  totalCredit: number;
  status: "draft" | "posted" | "failed" | "synced_to_erp";
  erpIntegrationType?: "odoo" | "sap" | "zoho" | "quickbooks";
}
